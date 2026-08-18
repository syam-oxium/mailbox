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
    """Atomic file writes (temp + rename, 0600) with a one-time backup of each pre-existing file."""

    def __init__(self, backup_dir: str, dry_run: bool = False) -> None:
        self.backup_dir = backup_dir
        self.dry_run = dry_run
        self._backed_up: set[str] = set()

    def _backup_once(self, path: str) -> None:
        if path in self._backed_up or not os.path.exists(path):
            self._backed_up.add(path)
            return
        os.makedirs(self.backup_dir, exist_ok=True)
        shutil.copy2(path, os.path.join(self.backup_dir, os.path.basename(path)))
        self._backed_up.add(path)

    def write_bytes(self, path: str, data: bytes, backup: bool = False) -> None:
        if self.dry_run:
            return
        if backup:
            self._backup_once(path)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "wb") as fh:
            fh.write(data)
        os.chmod(tmp, 0o600)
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
            os.makedirs(self.dir, exist_ok=True)
            tmp = bin_path + ".tmp"
            with open(tmp, "wb") as out:
                while True:
                    chunk = src.read(1024 * 1024)
                    if not chunk:
                        break
                    digest.update(chunk)
                    out.write(chunk)
            os.chmod(tmp, 0o600)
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
    return plain[:limit]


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
