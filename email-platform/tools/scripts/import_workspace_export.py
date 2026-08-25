#!/usr/bin/env python3
"""Import a Google Workspace data export (Takeout zips) into the platform's /data stores.

Why Python and not TypeScript like the rest of tools/scripts: this runs on the VPS host, which has
python3 but no node/pnpm (node only exists inside the app containers, which ship a built Next.js
standalone without the repo source or tsx). The stdlib covers everything needed — zipfile, mailbox,
email (MIME), hashlib.scrypt (same KDF as packages/crypto), json.

It writes the SAME on-disk shapes the TypeScript adapters read:
  users.json          array of User            (identity-directory JsonKeyedStore)
  credentials.json    {email: scrypt$N$r$p$salt$hash}   (packages/authn FileCredentialStore)
  domains.json        array of DomainRegistration
  mailboxes/<safe>.json   one MailboxDoc per user       (mailbox FileMailboxRepo)
  attachments/<att_..>[+.json]   mail attachment bytes  (mailbox FileAttachmentBlobStore)
  drive/drive-nodes.json + drive/blobs/<driveblob_..>.bin[+.json]   (drive FileDriveRepo/BlobStore)

Every store is written atomically (temp + rename, 0600) and every pre-existing file is backed up
once before the first modification.
"""

from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import html
import json
import os
import re
import secrets
import shutil
import sys
import uuid
import zipfile
from dataclasses import dataclass, field
from datetime import datetime, timezone
from email import policy
from email.header import decode_header, make_header
from email.parser import BytesParser
from email.utils import getaddresses, parsedate_to_datetime

# --------------------------------------------------------------------------------------------
# scrypt password verifier — byte-for-byte the format packages/crypto/src/password.ts produces
# --------------------------------------------------------------------------------------------
SCRYPT_N = 16384
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_KEYLEN = 64
SCRYPT_MAXMEM = 64 * 1024 * 1024


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_KEYLEN,
        maxmem=SCRYPT_MAXMEM,
    )
    return "scrypt${}${}${}${}${}".format(
        SCRYPT_N,
        SCRYPT_R,
        SCRYPT_P,
        base64.b64encode(salt).decode(),
        base64.b64encode(derived).decode(),
    )


# Password alphabet without look-alike characters — these get read off a screen and typed.
PASSWORD_ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def generate_password(length: int = 16) -> str:
    return "".join(secrets.choice(PASSWORD_ALPHABET) for _ in range(length))


# --------------------------------------------------------------------------------------------
# atomic writes + one-time backups
# --------------------------------------------------------------------------------------------
class Writer:
    """Atomic file writes (temp + rename, 0600) with a one-time backup of each pre-existing file.

    Ownership matters here: the containers run as the non-root `nextjs` user (Dockerfile.next) and
    /data is chowned to it, but this script runs as root on the host. Anything written root:root
    0600 would be UNREADABLE to the app — imported mail would simply not appear. So every file and
    directory created is chowned to whoever owns the data directory.
    """

    def __init__(self, backup_dir: str, dry_run: bool = False, owner: tuple[int, int] | None = None) -> None:
        self.backup_dir = backup_dir
        self.dry_run = dry_run
        self.owner = owner
        self._backed_up: set[str] = set()

    def _chown(self, path: str) -> None:
        if self.owner is None:
            return
        try:
            os.chown(path, self.owner[0], self.owner[1])
        except PermissionError:
            pass

    def makedirs(self, path: str) -> None:
        """mkdir -p, chowning each level this call actually creates."""
        if self.dry_run or os.path.isdir(path):
            return
        missing: list[str] = []
        cur = path
        while cur and not os.path.isdir(cur):
            missing.append(cur)
            cur = os.path.dirname(cur)
        os.makedirs(path, exist_ok=True)
        for d in reversed(missing):
            os.chmod(d, 0o700)
            self._chown(d)

    def _backup_once(self, path: str) -> None:
        if path in self._backed_up or not os.path.exists(path):
            self._backed_up.add(path)
            return
        self.makedirs(self.backup_dir)
        dest = os.path.join(self.backup_dir, os.path.basename(path))
        shutil.copy2(path, dest)
        self._chown(dest)
        self._backed_up.add(path)

    def write_bytes(self, path: str, data: bytes, backup: bool = False) -> None:
        if self.dry_run:
            return
        if backup:
            self._backup_once(path)
        self.makedirs(os.path.dirname(path))
        tmp = path + ".tmp"
        with open(tmp, "wb") as fh:
            fh.write(data)
        os.chmod(tmp, 0o600)
        self._chown(tmp)
        os.replace(tmp, path)

    def write_json(self, path: str, obj: object, backup: bool = True) -> None:
        self.write_bytes(path, json.dumps(obj, indent=2).encode("utf-8"), backup=backup)


def read_json(path: str, default):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        return default


# --------------------------------------------------------------------------------------------
# blob stores — id shapes must match the TS regexes exactly
#   attachments: att_<base64url of 24 bytes>, files <id> and <id>.json
#   drive:       driveblob_<base64url of 18 bytes>, files <id>.bin and <id>.json
# --------------------------------------------------------------------------------------------
def _b64url(nbytes: int) -> str:
    return base64.urlsafe_b64encode(secrets.token_bytes(nbytes)).rstrip(b"=").decode()


class AttachmentBlobStore:
    def __init__(self, directory: str, writer: Writer) -> None:
        self.dir = directory
        self.writer = writer

    def put(self, data: bytes, content_type: str, filename: str) -> dict:
        blob_id = "att_" + _b64url(24)
        self.writer.write_bytes(
            os.path.join(self.dir, blob_id + ".json"),
            json.dumps({"contentType": content_type, "filename": filename}).encode(),
        )
        self.writer.write_bytes(os.path.join(self.dir, blob_id), data)
        return {
            "id": blob_id,
            "size": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
        }


class DriveBlobStore:
    def __init__(self, directory: str, writer: Writer) -> None:
        self.dir = directory
        self.writer = writer

    def put_stream(self, src, size: int, content_type: str, filename: str) -> dict:
        """Stream bytes from an open file object so multi-GB Drive files never sit in memory."""
        blob_id = "driveblob_" + _b64url(18)
        bin_path = os.path.join(self.dir, blob_id + ".bin")
        digest = hashlib.sha256()
        if not self.writer.dry_run:
            self.writer.makedirs(self.dir)
            tmp = bin_path + ".tmp"
            with open(tmp, "wb") as out:
                while True:
                    chunk = src.read(1024 * 1024)
                    if not chunk:
                        break
                    digest.update(chunk)
                    out.write(chunk)
            os.chmod(tmp, 0o600)
            self.writer._chown(tmp)
            os.replace(tmp, bin_path)
        self.writer.write_bytes(
            os.path.join(self.dir, blob_id + ".json"),
            json.dumps(
                {"contentType": content_type, "filename": filename[:255]}
            ).encode(),
        )
        return {"id": blob_id, "size": size, "sha256": digest.hexdigest()}


# --------------------------------------------------------------------------------------------
# address + text helpers
# --------------------------------------------------------------------------------------------
def decode_header_value(raw: str | None) -> str:
    """RFC 2047 -> unicode, defensively (malformed headers are common in real archives)."""
    if not raw:
        return ""
    try:
        return str(make_header(decode_header(raw))).strip()
    except Exception:
        return raw.strip()


class DomainMapper:
    """Rewrites addresses from the old domain to the new one, e.g. a@oxiumev.com -> a@oxium.org."""

    def __init__(self, mapping: dict[str, str]) -> None:
        # lower-cased old domain -> new domain
        self.mapping = {k.lower(): v.lower() for k, v in mapping.items()}

    def address(self, addr: str) -> str:
        addr = (addr or "").strip()
        if "@" not in addr:
            return addr.lower()
        local, _, domain = addr.rpartition("@")
        return "{}@{}".format(local, self.mapping.get(domain.lower(), domain.lower())).lower()

    def address_list(self, raw: str | None) -> list[str]:
        if not raw:
            return []
        out: list[str] = []
        for _name, addr in getaddresses([raw]):
            if addr and "@" in addr:
                mapped = self.address(addr)
                if mapped not in out:
                    out.append(mapped)
        return out

    def first_address(self, raw: str | None) -> str:
        addrs = self.address_list(raw)
        return addrs[0] if addrs else ""


def safe_name(email: str) -> str:
    """Mirror of webmail lib/platform.ts safeName(): lower-case, anything outside [a-z0-9._+-] -> _."""
    return re.sub(r"[^a-z0-9._+\-]", "_", email.lower())


def normalize_subject(subject: str) -> str:
    """Mirror of services/mailbox domain/message.ts normalizeSubject()."""
    return re.sub(r"^(\s*(re|fwd|fw)\s*:\s*)+", "", subject or "", flags=re.IGNORECASE).strip().lower()


TAG_RE = re.compile(r"<[^>]+>")
WS_RE = re.compile(r"\s+")


def make_snippet(text: str, limit: int = 200) -> str:
    plain = WS_RE.sub(" ", TAG_RE.sub(" ", text or "")).strip()
    # Bodies are stored as HTML, so the preview text has to come back through entity decoding —
    # otherwise the list shows raw "&mdash;"/"&nbsp;" to the user.
    return html.unescape(plain)[:limit]


def iso_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + "{:03d}Z".format(
        dt.astimezone(timezone.utc).microsecond // 1000
    )


def now_iso() -> str:
    return iso_utc(datetime.now(timezone.utc))


# --------------------------------------------------------------------------------------------
# Gmail label -> platform folder/flags
# --------------------------------------------------------------------------------------------
SYSTEM_FOLDERS = {"Inbox", "Starred", "Snoozed", "Sent", "Drafts", "Spam", "Trash", "Archive"}

# Gmail label names that carry meaning we map onto folders/flags rather than user labels.
_STRUCTURAL_LABELS = {
    "inbox", "sent", "draft", "drafts", "trash", "spam", "unread", "read",
    "starred", "important", "archived", "chat", "opened",
}


def parse_gmail_labels(raw: str | None) -> list[str]:
    """X-Gmail-Labels is a comma-separated list; label names may themselves contain escaped commas."""
    if not raw:
        return []
    return [lbl.strip() for lbl in raw.split(",") if lbl.strip()]


def folder_for(labels: list[str]) -> str:
    lower = {lbl.lower() for lbl in labels}
    # Most-specific first: a message in Trash is in Trash even if it is also labelled Inbox.
    if "trash" in lower:
        return "Trash"
    if "spam" in lower:
        return "Spam"
    if "draft" in lower or "drafts" in lower:
        return "Drafts"
    if "sent" in lower:
        return "Sent"
    if "inbox" in lower:
        return "Inbox"
    # Gmail's "Archived" == in All Mail but not Inbox.
    return "Archive"


def user_labels(labels: list[str]) -> list[str]:
    """The labels a human actually created — drop Gmail's structural and Category/IMAP ones."""
    out: list[str] = []
    for lbl in labels:
        low = lbl.lower()
        if low in _STRUCTURAL_LABELS:
            continue
        if low.startswith("category ") or low.startswith("imap_"):
            continue
        if lbl not in out:
            out.append(lbl)
    return out


# --------------------------------------------------------------------------------------------
# mbox -> StoredMessage
# --------------------------------------------------------------------------------------------
FROM_LINE = re.compile(rb"^From (?:[^\s]+ )?\w{3} \w{3} ", re.MULTILINE)


def iter_mbox_messages(fh):
    """Yield raw RFC822 byte blobs from an open mbox file object, streaming.

    Takes a file object (not a path) so the archive can be read straight out of the zip — these
    exports total 33 GB and extracting them first would double the disk needed. Python's
    mailbox.mbox is avoided for the same reason: it builds an in-memory index of the whole file,
    and these archives run to 1.7 GB.
    """
    buf = bytearray()
    started = False
    for line in fh:
        if line.startswith(b"From ") and _looks_like_separator(line):
            if started and buf:
                yield bytes(buf)
                buf = bytearray()
            started = True
            continue
        if started:
            # mbox 'From ' unescaping (>From -> From) is not applied: the platform stores the
            # decoded body, and the escape only ever appears at line starts in the raw stream.
            buf += line
    if started and buf:
        yield bytes(buf)


_SEP_RE = re.compile(rb"^From \S* ?(Mon|Tue|Wed|Thu|Fri|Sat|Sun) ")


def _looks_like_separator(line: bytes) -> bool:
    """A real mbox separator is 'From <addr> <asctime date>'; body lines starting with 'From ' are not."""
    return bool(_SEP_RE.match(line))


@dataclass
class MailStats:
    scanned: int = 0
    imported: int = 0
    already_filed: int = 0
    skipped_over_cap: int = 0
    unparseable: int = 0
    attachments: int = 0
    attachment_bytes: int = 0
    body_bytes: int = 0


def extract_body(msg) -> tuple[str, list[tuple[str, str, bytes, bool, str | None]]]:
    """Return (body_html_or_text, attachments) for a parsed email message.

    attachments entries are (filename, content_type, bytes, inline, content_id).
    """
    html_parts: list[str] = []
    text_parts: list[str] = []
    attachments: list[tuple[str, str, bytes, bool, str | None]] = []

    for part in msg.walk():
        if part.is_multipart():
            continue
        ctype = (part.get_content_type() or "application/octet-stream").lower()
        disposition = (part.get_content_disposition() or "").lower()
        filename = part.get_filename()
        if filename:
            filename = decode_header_value(filename)

        is_body = disposition != "attachment" and ctype in ("text/plain", "text/html") and not filename
        if is_body:
            try:
                content = part.get_content()
            except Exception:
                payload = part.get_payload(decode=True) or b""
                content = payload.decode("utf-8", errors="replace")
            if ctype == "text/html":
                html_parts.append(content)
            else:
                text_parts.append(content)
            continue

        try:
            payload = part.get_payload(decode=True)
        except Exception:
            payload = None
        if not payload:
            continue
        cid = part.get("Content-ID")
        if cid:
            cid = cid.strip().strip("<>")
        attachments.append(
            (
                filename or "attachment",
                ctype,
                payload,
                disposition == "inline" or bool(cid),
                cid,
            )
        )

    if html_parts:
        body = "\n".join(html_parts)
    elif text_parts:
        # The renderer sanitizes HTML; wrap plain text so newlines survive as they did in Gmail.
        body = "<pre style=\"white-space:pre-wrap;font-family:inherit\">{}</pre>".format(
            "\n".join(text_parts)
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
        )
    else:
        body = ""
    return body, attachments


class MailboxBuilder:
    """Accumulates StoredMessages for one user and resolves threads the way the domain does."""

    def __init__(self, owner: str) -> None:
        self.owner = owner.lower()
        self.messages: list[dict] = []
        self.labels: list[dict] = []
        self._label_ids: dict[str, str] = {}
        # threading indexes — the linear scans in the TS domain are O(n^2) at import scale
        self._by_message_id: dict[str, str] = {}
        self._by_subject: dict[str, list[tuple[set[str], str]]] = {}

    def label_id(self, name: str) -> str:
        existing = self._label_ids.get(name.lower())
        if existing:
            return existing
        lid = "lbl-" + uuid.uuid4().hex[:12]
        self._label_ids[name.lower()] = lid
        self.labels.append({"id": lid, "name": name, "color": "#6b7280", "parentId": None})
        return lid

    def _correspondents(self, sender: str, recipients: list[str]) -> set[str]:
        people = set()
        for addr in [sender, *recipients]:
            norm = (addr or "").strip().lower()
            if norm and norm != self.owner:
                people.add(norm)
        return people

    def resolve_thread_id(self, message_id: str, references: list[str], subject: str,
                          sender: str, recipients: list[str]) -> str:
        for ref in references:
            hit = self._by_message_id.get(ref)
            if hit:
                return hit
        subj = normalize_subject(subject)
        if subj:
            people = self._correspondents(sender, recipients)
            for other_people, thread_id in self._by_subject.get(subj, ()):
                if people & other_people:
                    return thread_id
        return message_id

    def add(self, msg: dict, references: list[str]) -> None:
        self.messages.append(msg)
        self._by_message_id[msg["messageIdHeader"]] = msg["threadId"]
        subj = normalize_subject(msg["subject"])
        if subj:
            self._by_subject.setdefault(subj, []).append(
                (self._correspondents(msg["from"], msg["to"]), msg["threadId"])
            )


def import_mail(
    mbox_fh,
    owner: str,
    mapper: DomainMapper,
    attachments: AttachmentBlobStore,
    max_body_bytes: int,
    already_filed: set[str],
    log,
) -> tuple[MailboxBuilder, MailStats]:
    """Parse one Takeout mbox into a MailboxBuilder.

    already_filed holds the Message-IDs the mailbox already contains; they are dropped during the
    scan, BEFORE any attachment bytes are written, so re-running the import cannot leak orphan
    blobs into the store.

    max_body_bytes caps the total inline body bytes for this mailbox. The platform holds a user's
    whole mailbox in ONE json document that is rewritten on every mutation, so an uncapped 1.7 GB
    archive would produce a file the app cannot practically load. Messages are imported
    newest-first, so the cap drops the OLDEST mail and the count is reported.
    """
    builder = MailboxBuilder(owner)
    stats = MailStats()
    parser = BytesParser(policy=policy.default)

    # Pass 1: index (date, offset) so we can import newest-first under the cap without holding
    # every parsed message in memory.
    parsed: list[dict] = []
    for raw in iter_mbox_messages(mbox_fh):
        stats.scanned += 1
        try:
            msg = parser.parsebytes(raw)
        except Exception:
            stats.unparseable += 1
            continue
        try:
            date_hdr = msg.get("Date")
            dt = parsedate_to_datetime(date_hdr) if date_hdr else None
            if dt is None:
                dt = datetime.now(timezone.utc)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
        except Exception:
            dt = datetime.now(timezone.utc)

        labels = parse_gmail_labels(msg.get("X-Gmail-Labels"))
        subject = decode_header_value(msg.get("Subject"))
        sender = mapper.first_address(msg.get("From"))
        recipients = mapper.address_list(msg.get("To"))
        cc = mapper.address_list(msg.get("Cc"))
        # Synthetic id for mail that carries no Message-ID header. Uses the OWNER's domain, not a
        # hardcoded one — the revert tool keys off this prefix to recognise import-created mail.
        message_id = (msg.get("Message-ID") or "").strip() or "imported-{}@{}".format(
            uuid.uuid4(), owner.split("@")[-1]
        )
        if message_id in already_filed:
            stats.already_filed += 1
            continue
        refs_raw = "{} {}".format(msg.get("References") or "", msg.get("In-Reply-To") or "")
        references = re.findall(r"<[^>]+>", refs_raw)

        body, atts = extract_body(msg)
        # Write attachment bytes to the blob store NOW and keep only the metadata. Holding the
        # decoded bytes for every message until the end would mean ~1.2 GB resident for the
        # largest archive here; bodies alone are an order of magnitude smaller.
        att_meta = []
        for filename, ctype, data, inline, cid in atts:
            stored = attachments.put(data, ctype, filename)
            entry = {
                "id": "att_" + uuid.uuid4().hex[:16],
                "blobId": stored["id"],
                "filename": filename,
                "contentType": ctype,
                "size": stored["size"],
                "inline": bool(inline),
                "sha256": stored["sha256"],
            }
            if cid:
                entry["contentId"] = cid
            att_meta.append(entry)
            stats.attachments += 1
            stats.attachment_bytes += stored["size"]
        del atts

        parsed.append(
            {
                "dt": dt,
                "subject": subject,
                "from": sender,
                "to": recipients + [a for a in cc if a not in recipients],
                "labels": labels,
                "messageIdHeader": message_id,
                "references": references,
                "body": body,
                "attachments": att_meta,
            }
        )

    # Newest first, so a cap sheds the oldest mail rather than truncating arbitrarily.
    parsed.sort(key=lambda p: p["dt"], reverse=True)

    used = 0
    kept: list[dict] = []
    for p in parsed:
        cost = len(p["body"].encode("utf-8", errors="ignore"))
        if used + cost > max_body_bytes and kept:
            stats.skipped_over_cap += 1
            continue
        used += cost
        kept.append(p)
    stats.body_bytes = used

    # Oldest-first insertion so thread resolution sees parents before replies.
    kept.sort(key=lambda p: p["dt"])
    for p in kept:
        att_meta = p["attachments"]
        thread_id = builder.resolve_thread_id(
            p["messageIdHeader"], p["references"], p["subject"], p["from"], p["to"]
        )
        label_ids = [builder.label_id(name) for name in user_labels(p["labels"])]
        lower = {lbl.lower() for lbl in p["labels"]}
        stored_msg = {
            "id": str(uuid.uuid4()),
            "threadId": thread_id,
            "folder": folder_for(p["labels"]),
            "from": p["from"],
            "to": p["to"],
            "subject": p["subject"],
            "snippet": make_snippet(p["body"]),
            "body": p["body"],
            "receivedAt": iso_utc(p["dt"]),
            "read": "unread" not in lower,
            "starred": "starred" in lower,
            "labelIds": label_ids,
            "messageIdHeader": p["messageIdHeader"],
            "references": p["references"],
        }
        if att_meta:
            stored_msg["attachments"] = att_meta
        builder.add(stored_msg, p["references"])
        stats.imported += 1

    log(
        "    mail: scanned={} imported={} already_filed={} skipped_over_cap={} unparseable={} "
        "attachments={} ({:.1f} MB) bodies={:.1f} MB".format(
            stats.scanned, stats.imported, stats.already_filed, stats.skipped_over_cap,
            stats.unparseable, stats.attachments, stats.attachment_bytes / 1048576,
            stats.body_bytes / 1048576,
        )
    )
    return builder, stats


# --------------------------------------------------------------------------------------------
# Drive
# --------------------------------------------------------------------------------------------
import mimetypes

# Takeout writes a metadata sidecar next to each Drive file and some bookkeeping files that are
# not user content.
_DRIVE_SKIP_SUFFIXES = ("-info.json",)
_DRIVE_SKIP_NAMES = {"archive_browser.html"}


def guess_content_type(filename: str) -> str:
    guessed, _ = mimetypes.guess_type(filename)
    return guessed or "application/octet-stream"


@dataclass
class DriveStats:
    folders: int = 0
    files: int = 0
    bytes: int = 0
    already_present: int = 0


class DriveImporter:
    """Rebuilds the Takeout Drive tree as DriveNodes owned by one user."""

    def __init__(self, owner: str, org_id: str, nodes: list[dict], blobs: DriveBlobStore) -> None:
        self.owner = owner.lower()
        self.org_id = org_id
        self.nodes = nodes
        self.blobs = blobs
        self.stats = DriveStats()
        # relative folder path -> node id, seeded with the Drive root
        self._folders: dict[str, str | None] = {"": None}
        self._existing_names: set[tuple[str | None, str]] = {
            (n.get("parentId"), n.get("name", "").lower())
            for n in nodes
            if n.get("ownerEmail", "").lower() == self.owner
        }
        # Re-running the import (a 33 GB job may well be resumed) must not duplicate Drive files
        # and double the storage, so index what this owner already has as path+size and skip it.
        self._existing_files = self._index_existing_files(nodes)
        # Adopt the folder ids already on disk so a resumed run extends the same tree rather than
        # building "Reports (2)" beside it.
        self._adopt_existing_folders(nodes)

    def _paths_by_id(self, nodes: list[dict]) -> dict[str, str]:
        by_id = {n["id"]: n for n in nodes if n.get("ownerEmail", "").lower() == self.owner}
        cache: dict[str, str] = {}

        def path_of(node_id: str, seen: frozenset = frozenset()) -> str:
            if node_id in cache:
                return cache[node_id]
            node = by_id.get(node_id)
            if node is None or node_id in seen:
                return ""
            parent = node.get("parentId")
            prefix = path_of(parent, seen | {node_id}) if parent else ""
            full = "{}/{}".format(prefix, node.get("name", "")) if prefix else node.get("name", "")
            cache[node_id] = full
            return full

        for nid in by_id:
            path_of(nid)
        return cache

    def _index_existing_files(self, nodes: list[dict]) -> set[tuple[str, int]]:
        paths = self._paths_by_id(nodes)
        return {
            (paths.get(n["id"], "").lower(), int(n.get("sizeBytes", 0)))
            for n in nodes
            if n.get("ownerEmail", "").lower() == self.owner and n.get("kind") == "file"
        }

    def _adopt_existing_folders(self, nodes: list[dict]) -> None:
        paths = self._paths_by_id(nodes)
        for n in nodes:
            if n.get("ownerEmail", "").lower() != self.owner or n.get("kind") != "folder":
                continue
            path = paths.get(n["id"])
            if path and path not in self._folders:
                self._folders[path] = n["id"]

    def _unique_name(self, parent_id: str | None, name: str) -> str:
        """Drive allows duplicate names but the platform's create path rejects them per folder."""
        candidate = name
        stem, dot, ext = name.rpartition(".")
        counter = 1
        while (parent_id, candidate.lower()) in self._existing_names:
            counter += 1
            candidate = (
                "{} ({}){}{}".format(stem, counter, dot, ext) if dot else "{} ({})".format(name, counter)
            )
        self._existing_names.add((parent_id, candidate.lower()))
        return candidate

    def ensure_folder(self, rel_path: str, when: str) -> str | None:
        if rel_path in self._folders:
            return self._folders[rel_path]
        parent_path, _, leaf = rel_path.rpartition("/")
        parent_id = self.ensure_folder(parent_path, when) if rel_path != leaf else None
        name = normalize_node_name(leaf)
        name = self._unique_name(parent_id, name)
        node_id = "drv-" + str(uuid.uuid4())
        self.nodes.append(
            {
                "id": node_id,
                "orgId": self.org_id,
                "ownerEmail": self.owner,
                "parentId": parent_id,
                "kind": "folder",
                "name": name,
                "sizeBytes": 0,
                "createdAt": when,
                "updatedAt": when,
                "trashedAt": None,
            }
        )
        self._folders[rel_path] = node_id
        self.stats.folders += 1
        return node_id

    def add_file(self, rel_dir: str, filename: str, src, size: int, when: str) -> None:
        full_path = "{}/{}".format(rel_dir, filename) if rel_dir else filename
        if (full_path.lower(), size) in self._existing_files:
            self.stats.already_present += 1
            return
        self._existing_files.add((full_path.lower(), size))
        parent_id = self.ensure_folder(rel_dir, when) if rel_dir else None
        content_type = guess_content_type(filename)
        stored = self.blobs.put_stream(src, size, content_type, filename)
        name = self._unique_name(parent_id, normalize_node_name(filename))
        self.nodes.append(
            {
                "id": "drv-" + str(uuid.uuid4()),
                "orgId": self.org_id,
                "ownerEmail": self.owner,
                "parentId": parent_id,
                "kind": "file",
                "name": name,
                "contentType": content_type,
                "sizeBytes": size,
                "blobId": stored["id"],
                "createdAt": when,
                "updatedAt": when,
                "trashedAt": None,
            }
        )
        self.stats.files += 1
        self.stats.bytes += size


_BAD_NAME_CHARS = re.compile(r"[/\\\x00-\x1f\x7f]")


def normalize_node_name(name: str) -> str:
    """Mirror of services/drive normalizeNodeName(): the platform rejects these outright, so
    sanitise rather than lose the file."""
    cleaned = _BAD_NAME_CHARS.sub("_", (name or "").strip())
    if cleaned in ("", ".", ".."):
        cleaned = "untitled"
    return cleaned[:255]


# --------------------------------------------------------------------------------------------
# Calendar (.ics -> CalendarEvent rows)
# --------------------------------------------------------------------------------------------
def unfold_ics(text: str) -> list[str]:
    """RFC 5545 line unfolding: a leading space/tab continues the previous line."""
    lines: list[str] = []
    for raw in text.splitlines():
        if raw[:1] in (" ", "\t") and lines:
            lines[-1] += raw[1:]
        else:
            lines.append(raw)
    return lines


def parse_ics_datetime(value: str, params: dict[str, str]) -> tuple[datetime | None, bool]:
    value = value.strip()
    all_day = params.get("VALUE", "").upper() == "DATE" or len(value) == 8
    for fmt in ("%Y%m%dT%H%M%SZ", "%Y%m%dT%H%M%S", "%Y%m%d"):
        try:
            dt = datetime.strptime(value, fmt)
            return dt.replace(tzinfo=timezone.utc), all_day
        except ValueError:
            continue
    return None, all_day


def import_calendar(text: str, owner: str, mapper: DomainMapper, existing_keys: set) -> list[dict]:
    """Parse VEVENTs out of a Takeout .ics into CalendarEvent rows for calendar-events.json.

    Dedup is keyed on (calendarId, uid), NOT uid alone. An iCalendar UID is unique per event in the
    SOURCE calendar, so the same export loaded for two different target addresses carries the same
    UIDs both times — keying on uid alone silently imported zero events the second time round.
    """
    events: list[dict] = []
    current: dict | None = None
    for line in unfold_ics(text):
        if line == "BEGIN:VEVENT":
            current = {"attendees": [], "exDates": [], "reminderMinutes": []}
            continue
        if line == "END:VEVENT":
            if current and current.get("start") and current.get("uid"):
                key = ("cal:{}".format(owner.lower()), current["uid"])
                if key not in existing_keys:
                    existing_keys.add(key)
                    events.append(current)
            current = None
            continue
        if current is None or ":" not in line:
            continue
        head, _, value = line.partition(":")
        parts = head.split(";")
        name = parts[0].upper()
        params = {}
        for p in parts[1:]:
            k, _, v = p.partition("=")
            params[k.upper()] = v

        if name == "UID":
            current["uid"] = value.strip()
        elif name == "SUMMARY":
            current["summary"] = value.strip()
        elif name == "LOCATION":
            current["location"] = value.strip()
        elif name == "DESCRIPTION":
            current["description"] = value.replace("\\n", "\n").strip()
        elif name == "DTSTART":
            dt, all_day = parse_ics_datetime(value, params)
            current["start"] = dt
            current["allDay"] = all_day
        elif name == "DTEND":
            dt, _ = parse_ics_datetime(value, params)
            current["end"] = dt
        elif name == "RRULE":
            current["rrule"] = value.strip()
        elif name == "EXDATE":
            dt, _ = parse_ics_datetime(value.split(",")[0], params)
            if dt:
                current["exDates"].append(dt)
        elif name == "ORGANIZER":
            current["organizer"] = mapper.address(value.replace("mailto:", "").strip())
        elif name == "ATTENDEE":
            email = mapper.address(value.replace("mailto:", "").strip())
            if email:
                current["attendees"].append(
                    {"email": email, "partstat": params.get("PARTSTAT", "NEEDS-ACTION").upper()}
                )

    rows: list[dict] = []
    for e in events:
        start = e["start"]
        end = e.get("end") or start
        rows.append(
            {
                "id": "evt-" + str(uuid.uuid4()),
                "uid": e["uid"],
                "calendarId": "cal:{}".format(owner.lower()),
                "organizer": e.get("organizer") or owner.lower(),
                "summary": e.get("summary", "(no title)"),
                **({"location": e["location"]} if e.get("location") else {}),
                **({"description": e["description"]} if e.get("description") else {}),
                **({"allDay": True} if e.get("allDay") else {}),
                "start": iso_utc(start),
                "end": iso_utc(end),
                **({"rrule": e["rrule"]} if e.get("rrule") else {}),
                "exDates": [iso_utc(d) for d in e["exDates"]],
                "attendees": e["attendees"],
                "reminderMinutes": [],
                "sequence": 0,
            }
        )
    return rows


# --------------------------------------------------------------------------------------------
# identity: create the oxium.org accounts (or reuse the ones already provisioned)
# --------------------------------------------------------------------------------------------
def display_name_for(local_part: str) -> str:
    cleaned = re.sub(r"[._\-]+", " ", local_part).strip()
    return " ".join(w.capitalize() if w.islower() else w for w in cleaned.split()) or local_part


@dataclass
class Account:
    source_dir: str
    source_email: str
    target_email: str
    created: bool = False
    password: str | None = None
    mail: MailStats = field(default_factory=MailStats)
    drive: DriveStats = field(default_factory=DriveStats)
    calendar_events: int = 0
    note: str = ""


def ensure_users(
    accounts: list[Account],
    data_dir: str,
    writer: Writer,
    org_id: str,
    log,
) -> None:
    users_path = os.path.join(data_dir, "users.json")
    creds_path = os.path.join(data_dir, "credentials.json")
    users = read_json(users_path, [])
    creds = read_json(creds_path, {})
    by_email = {u.get("email", "").lower(): u for u in users}

    for acct in accounts:
        existing = by_email.get(acct.target_email)
        if existing:
            # A live account: never touch its record or its password (it belongs to a real person).
            acct.created = False
            acct.note = "existing account — merged into, password untouched"
            if existing.get("status") != "active":
                log("    ! {} exists but status={}".format(acct.target_email, existing.get("status")))
            continue
        local = acct.target_email.split("@")[0]
        password = generate_password()
        users.append(
            {
                "id": str(uuid.uuid4()),
                "email": acct.target_email,
                "displayName": display_name_for(local),
                "roles": ["user"],
                "orgUnitId": None,
                "status": "active",
                # Imported archives are handed over with a known password for verification, so the
                # forced first-login change is deliberately NOT armed here.
                "mustChangePassword": False,
                "createdAt": now_iso(),
            }
        )
        creds[acct.target_email] = hash_password(password)
        acct.created = True
        acct.password = password
        acct.note = "created"

    writer.write_json(users_path, users)
    writer.write_bytes(creds_path, json.dumps(creds, indent=2).encode(), backup=True)


# --------------------------------------------------------------------------------------------
# per-account pipeline
# --------------------------------------------------------------------------------------------
def zips_for(account_dir: str) -> list[str]:
    return [
        os.path.join(account_dir, n)
        for n in sorted(os.listdir(account_dir))
        if n.lower().endswith(".zip")
    ]


def import_account(
    acct: Account,
    data_dir: str,
    mapper: DomainMapper,
    writer: Writer,
    org_id: str,
    max_body_bytes: int,
    do_mail: bool,
    do_drive: bool,
    do_calendar: bool,
    drive_nodes: list[dict],
    calendar_events: list[dict],
    calendar_uids: set[str],
    log,
) -> None:
    attachments = AttachmentBlobStore(os.path.join(data_dir, "attachments"), writer)
    drive_blobs = DriveBlobStore(os.path.join(data_dir, "drive", "blobs"), writer)
    mailbox_path = os.path.join(data_dir, "mailboxes", safe_name(acct.target_email) + ".json")
    bodies_path = os.path.join(data_dir, "mailboxes", safe_name(acct.target_email) + ".bodies.json")

    # Read the mailbox BEFORE parsing so already-filed messages are skipped ahead of any blob write.
    existing_doc = read_json(mailbox_path, None)
    already_filed = {
        m.get("messageIdHeader")
        for m in (existing_doc or {}).get("messages", [])
        if m.get("messageIdHeader")
    }

    builder: MailboxBuilder | None = None
    drive_importer = DriveImporter(acct.target_email, org_id, drive_nodes, drive_blobs)

    for zip_path in zips_for(acct.source_dir):
        try:
            zf = zipfile.ZipFile(zip_path)
        except Exception as exc:
            log("    !! unreadable zip {}: {}".format(os.path.basename(zip_path), exc))
            continue
        with zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                name = info.filename
                parts = name.split("/")
                if len(parts) < 2:
                    continue
                product = parts[1]

                if do_mail and product == "Mail" and name.lower().endswith(".mbox"):
                    log("    reading {} ({:.1f} MB)".format(name, info.file_size / 1048576))
                    with zf.open(info) as fh:
                        builder, acct.mail = import_mail(
                            fh, acct.target_email, mapper, attachments, max_body_bytes,
                            already_filed, log,
                        )

                elif do_drive and product == "Drive":
                    leaf = parts[-1]
                    if leaf in _DRIVE_SKIP_NAMES or leaf.endswith(_DRIVE_SKIP_SUFFIXES):
                        continue
                    rel_dir = "/".join(parts[2:-1])
                    with zf.open(info) as fh:
                        drive_importer.add_file(
                            rel_dir, leaf, fh, info.file_size, now_iso()
                        )

                elif do_calendar and product == "Calendar" and name.lower().endswith(".ics"):
                    with zf.open(info) as fh:
                        text = fh.read().decode("utf-8", errors="replace")
                    rows = import_calendar(text, acct.target_email, mapper, calendar_uids)
                    calendar_events.extend(rows)
                    acct.calendar_events += len(rows)

    acct.drive = drive_importer.stats
    if acct.drive.files or acct.drive.already_present:
        log(
            "    drive: {} files ({:.1f} MB) in {} folders, {} already present".format(
                acct.drive.files, acct.drive.bytes / 1048576, acct.drive.folders,
                acct.drive.already_present,
            )
        )
    if acct.calendar_events:
        log("    calendar: {} events".format(acct.calendar_events))

    if builder and builder.messages:
        # Merge into whatever the mailbox already holds — these are live accounts; the existing
        # document is preserved verbatim and imported mail is appended.
        # Re-read immediately before writing, NOT the copy taken before the (slow) parse: for a
        # live mailbox that parse can run for an hour, and anything webmail filed meanwhile would
        # be erased by writing back the stale document. Re-filter against the fresh id set too.
        doc = read_json(mailbox_path, None) or existing_doc or {
            "messages": [], "drafts": [], "labels": [], "rules": [], "outbox": [], "settings": {}
        }
        current_ids = {
            m.get("messageIdHeader") for m in doc.get("messages", []) if m.get("messageIdHeader")
        }
        fresh = [m for m in builder.messages if m["messageIdHeader"] not in current_ids]
        doc["messages"] = doc.get("messages", []) + fresh
        known_labels = {l.get("name", "").lower() for l in doc.get("labels", [])}
        doc["labels"] = doc.get("labels", []) + [
            l for l in builder.labels if l["name"].lower() not in known_labels
        ]

        # SPLIT-BODY FORMAT (FileMailboxRepo): bodies live in a `<name>.bodies.json` sidecar keyed by
        # message id, and the metadata document carries every field EXCEPT `body`. Writing the legacy
        # inline form would still load — the repo re-joins per message and splits on its next write —
        # but it would leave a 240 MB hot document until something happens to rewrite it, which is
        # exactly the cost that motivated the split. So write the current format directly.
        #
        # Existing messages are left EXACTLY as they are on disk: the repo's re-join is per message
        # (`if (!m.body) m.body = bodies[m.id]`), so a file mixing inline legacy bodies with sidecar
        # ones is read correctly. The sidecar is MERGED, never replaced, or a merge into an already
        # split mailbox would erase the bodies of every message already there.
        bodies = read_json(bodies_path, {}) or {}
        for m in fresh:
            body = m.pop("body", "")
            if body:
                bodies[m["id"]] = body
        # Sidecar BEFORE metadata, matching the repo's ordering: metadata in body-less form must
        # never become durable ahead of the bodies it points at.
        writer.write_bytes(bodies_path, json.dumps(bodies).encode(), backup=True)
        writer.write_json(mailbox_path, doc, backup=True)
        acct.mail.imported = len(fresh)


# --------------------------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------------------------
def human(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024:
            return "{:.1f} {}".format(n, unit)
        n /= 1024
    return "{:.1f} TB".format(n)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--export-root", required=True, help="dir holding <account>/*.zip")
    ap.add_argument("--data-dir", required=True, help="the platform data volume (mounted /data)")
    ap.add_argument("--from-domain", default="oxiumev.com")
    ap.add_argument("--to-domain", default="oxium.org")
    ap.add_argument("--org-id", default="org-default")
    ap.add_argument("--accounts", default="", help="comma-separated source local-parts; default all")
    ap.add_argument(
        "--max-mailbox-body-bytes",
        type=int,
        default=256 * 1024 * 1024,
        help="cap on inline body bytes per mailbox (the platform stores one JSON doc per user)",
    )
    ap.add_argument("--skip-mail", action="store_true")
    ap.add_argument("--skip-drive", action="store_true")
    ap.add_argument("--skip-calendar", action="store_true")
    ap.add_argument("--dry-run", action="store_true", help="parse and report, write nothing")
    ap.add_argument("--report", default="", help="write a JSON summary here")
    args = ap.parse_args()

    def log(msg: str) -> None:
        print(msg, flush=True)

    if not os.path.isdir(args.export_root):
        log("export root not found: {}".format(args.export_root))
        return 1
    if not os.path.isdir(args.data_dir):
        log("data dir not found: {}".format(args.data_dir))
        return 1

    mapper = DomainMapper({args.from_domain: args.to_domain})
    suffix = "@" + args.from_domain.lower()
    wanted = {a.strip().lower() for a in args.accounts.split(",") if a.strip()}

    accounts: list[Account] = []
    for entry in sorted(os.listdir(args.export_root)):
        path = os.path.join(args.export_root, entry)
        if not os.path.isdir(path):
            continue
        low = entry.lower()
        # Skip Google's guest shadow accounts and calendar resources — not mailboxes.
        if not low.endswith(suffix) or ".guest.google" in low:
            continue
        local = entry[: -len(suffix)]
        if wanted and local.lower() not in wanted:
            continue
        accounts.append(
            Account(
                source_dir=path,
                source_email=entry.lower(),
                target_email="{}@{}".format(local.lower(), args.to_domain.lower()),
            )
        )

    if not accounts:
        log("no accounts matched {} under {}".format(suffix, args.export_root))
        return 1

    log("importing {} account(s) from {} -> {}".format(len(accounts), args.from_domain, args.to_domain))
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_dir = os.path.join(args.data_dir, "import-backup-" + stamp)
    data_stat = os.stat(args.data_dir)
    owner = (data_stat.st_uid, data_stat.st_gid)
    writer = Writer(backup_dir, dry_run=args.dry_run, owner=owner)
    log("writing as uid:gid {}:{} (owner of {})".format(owner[0], owner[1], args.data_dir))
    if args.dry_run:
        log("DRY RUN — nothing will be written")
    else:
        log("backups of every modified store -> {}".format(backup_dir))

    ensure_users(accounts, args.data_dir, writer, args.org_id, log)

    drive_path = os.path.join(args.data_dir, "drive", "drive-nodes.json")
    drive_nodes = read_json(drive_path, [])
    drive_before = len(drive_nodes)
    drive_baseline_ids = {n.get("id") for n in drive_nodes}

    cal_path = os.path.join(args.data_dir, "calendar", "calendar-events.json")
    calendar_events = read_json(cal_path, [])
    cal_before = len(calendar_events)
    cal_baseline_ids = {e.get("id") for e in calendar_events}
    calendar_uids = {
        (e.get("calendarId"), e.get("uid")) for e in calendar_events if e.get("uid")
    }

    for acct in accounts:
        log("  {} -> {} [{}]".format(acct.source_email, acct.target_email, acct.note or "new"))
        try:
            import_account(
                acct,
                args.data_dir,
                mapper,
                writer,
                args.org_id,
                args.max_mailbox_body_bytes,
                not args.skip_mail,
                not args.skip_drive,
                not args.skip_calendar,
                drive_nodes,
                calendar_events,
                calendar_uids,
                log,
            )
        except Exception as exc:  # one bad archive must not abort the whole migration
            acct.note = (acct.note + "; " if acct.note else "") + "FAILED: {}".format(exc)
            log("    !! {} failed: {}".format(acct.target_email, exc))

    # These two stores are shared across ALL users and webmail owns them, so an upload or a new
    # calendar event during the (long) import would be erased by writing back the copy read at the
    # start. Re-read now and append only the rows THIS run added, keyed by id — the same
    # read-just-before-write discipline the mailbox merge uses. Doing this is what lets the import
    # run with webmail up instead of behind an outage.
    def merge_shared(path: str, accumulated: list[dict], baseline_ids: set, label: str) -> int:
        mine = [row for row in accumulated if row.get("id") not in baseline_ids]
        if not mine:
            return 0
        current = read_json(path, [])
        seen = {row.get("id") for row in current}
        appended = [row for row in mine if row.get("id") not in seen]
        if len(current) != len(accumulated) - len(mine):
            log(
                "    note: {} changed during the import ({} rows on disk vs {} at start) — "
                "merging rather than overwriting".format(label, len(current), len(accumulated) - len(mine))
            )
        writer.write_json(path, current + appended)
        return len(appended)

    added_nodes = merge_shared(drive_path, drive_nodes, drive_baseline_ids, "drive-nodes.json")
    added_events = merge_shared(cal_path, calendar_events, cal_baseline_ids, "calendar-events.json")
    log("wrote {} new drive node(s), {} new calendar event(s)".format(added_nodes, added_events))

    log("")
    log("=" * 78)
    log("{:<26} {:>9} {:>9} {:>7} {:>9} {:>5}".format("account", "messages", "attach", "drive", "driveMB", "cal"))
    total_msgs = total_drive = 0
    for a in accounts:
        log(
            "{:<26} {:>9} {:>9} {:>7} {:>9.1f} {:>5}".format(
                a.target_email[:26], a.mail.imported, a.mail.attachments,
                a.drive.files, a.drive.bytes / 1048576, a.calendar_events,
            )
        )
        total_msgs += a.mail.imported
        total_drive += a.drive.bytes
    log("-" * 78)
    log("totals: {} messages, {} of Drive".format(total_msgs, human(total_drive)))
    dropped = sum(a.mail.skipped_over_cap for a in accounts)
    if dropped:
        log("NOTE: {} message(s) exceeded the per-mailbox body cap and were NOT imported".format(dropped))

    log("")
    log("NEW ACCOUNTS (hand these over):")
    any_new = False
    for a in accounts:
        if a.created and a.password:
            any_new = True
            log("  {:<34} {}".format(a.target_email, a.password))
    if not any_new:
        log("  (none — every target account already existed)")

    if args.report:
        writer.write_bytes(
            args.report,
            json.dumps(
                [
                    {
                        "source": a.source_email,
                        "target": a.target_email,
                        "created": a.created,
                        "password": a.password,
                        "messages": a.mail.imported,
                        "messagesSkippedOverCap": a.mail.skipped_over_cap,
                        "attachments": a.mail.attachments,
                        "driveFiles": a.drive.files,
                        "driveBytes": a.drive.bytes,
                        "calendarEvents": a.calendar_events,
                        "note": a.note,
                    }
                    for a in accounts
                ],
                indent=2,
            ).encode(),
        )
        log("report -> {}".format(args.report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
