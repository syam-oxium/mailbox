#!/usr/bin/env python3
"""Undo a workspace import from one domain after it has been re-imported somewhere else.

Companion to import_workspace_export.py. The oxiumev.com export was first loaded into @oxium.org;
once it has been re-imported into @oxiumev.com, this removes the oxium.org copies.

Two very different cases, and conflating them would destroy real mail:

  * Accounts the import CREATED (`created: true` in the import report) hold nothing but imported
    data, so the whole account goes: user row, credential, mailbox + sidecar, Drive nodes,
    calendar events.

  * Accounts that already EXISTED are live mailboxes belonging to real people. Only the messages
    the import added are removed, identified as (Message-ID present in the export) AND (message id
    absent from the pre-import backup). Mail that arrived after the import is in neither set, so it
    is never touched. Restoring the backup wholesale would silently discard it — hence this route.

Blob bytes are reclaimed by GARBAGE COLLECTION, not by tracking: after the rows are removed, any
blob no longer referenced by ANY mailbox or Drive node is deleted. That cannot orphan a live
reference, and it cleans up whatever earlier runs left behind.

Nothing is written without --apply; the default is a dry run that reports exactly what it would do.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import zipfile
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_workspace_export import (  # noqa: E402
    Writer,
    iter_mbox_messages,
    read_json,
    safe_name,
)


def parse_stamp(backup_dir: str) -> datetime:
    """import-backup-20260818T072152Z -> the moment the import began."""
    m = re.search(r"(\d{8}T\d{6})Z", os.path.basename(backup_dir.rstrip("/")))
    if not m:
        raise SystemExit("cannot read a timestamp out of %s" % backup_dir)
    return datetime.strptime(m.group(1), "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc)


MSGID_RE = re.compile(rb"^Message-ID:\s*(<[^>]+>)", re.IGNORECASE | re.MULTILINE)

# What import_workspace_export.py mints when a message carries no Message-ID header.
SYNTHETIC_ID = re.compile(r"^imported-[0-9a-fA-F-]{36}@", re.IGNORECASE)


def header_block(raw: bytes) -> bytes:
    """Everything up to the blank line that ends the headers.

    NOT a fixed-size prefix. Scanning only the first 8 KB missed the Message-ID on 190 of these
    messages — Outlook mail carries long ARC-Seal/DKIM/Received chains that push the header past
    that mark — which made them look absent from the export and stranded them in the live mailbox.
    The importer never had this problem: it runs a real MIME parser with no such window.
    """
    for sep in (b"\r\n\r\n", b"\n\n"):
        idx = raw.find(sep)
        if idx != -1:
            return raw[:idx]
    return raw


def export_message_ids(export_root: str, source_email: str, log) -> set[str]:
    """Every Message-ID in one account's export. Header scan only — no MIME parsing needed."""
    ids: set[str] = set()
    d = os.path.join(export_root, source_email)
    if not os.path.isdir(d):
        log("    !! no export dir for %s" % source_email)
        return ids
    for name in sorted(os.listdir(d)):
        if not name.lower().endswith(".zip"):
            continue
        try:
            with zipfile.ZipFile(os.path.join(d, name)) as zf:
                for info in zf.infolist():
                    if not info.filename.lower().endswith(".mbox"):
                        continue
                    with zf.open(info) as fh:
                        for raw in iter_mbox_messages(fh):
                            m = MSGID_RE.search(header_block(raw))
                            if m:
                                ids.add(m.group(1).decode("utf-8", "replace").strip())
        except Exception as exc:
            log("    !! %s: %s" % (name, exc))
    return ids


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--export-root", required=True)
    ap.add_argument("--report", required=True, help="import-report.json from the import being undone")
    ap.add_argument("--backup-dir", required=True, help="the pre-import backup that run created")
    ap.add_argument("--from-domain", default="oxiumev.com")
    ap.add_argument("--window-hours", type=float, default=6.0,
                    help="how long after the backup stamp a row still counts as import-created")
    ap.add_argument("--apply", action="store_true", help="actually write (default: dry run)")
    args = ap.parse_args()

    def log(msg: str) -> None:
        print(msg, flush=True)

    data = args.data_dir
    entries = read_json(args.report, None)
    if not entries:
        raise SystemExit("could not read %s" % args.report)
    started = parse_stamp(args.backup_dir)
    window_end = started + timedelta(hours=args.window_hours)
    log("import began %s; treating rows created before %s as import-created"
        % (started.isoformat(), window_end.isoformat()))
    if not args.apply:
        log("DRY RUN — nothing will be written (pass --apply to commit)")

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    writer = Writer(os.path.join(data, "revert-backup-" + stamp), dry_run=not args.apply,
                    owner=(os.stat(data).st_uid, os.stat(data).st_gid))

    users = read_json(os.path.join(data, "users.json"), [])
    creds = read_json(os.path.join(data, "credentials.json"), {})
    drive_path = os.path.join(data, "drive", "drive-nodes.json")
    nodes = read_json(drive_path, [])
    cal_path = os.path.join(data, "calendar", "calendar-events.json")
    events = read_json(cal_path, [])

    # name -> final doc, for mailboxes this run rewrites; names in `deleted_mailboxes` go away.
    # The blob GC consults these instead of re-reading disk, so a DRY RUN reports exactly what an
    # --apply would free rather than "0 unreferenced" (nothing has been written yet).
    final_mailboxes: dict[str, dict] = {}
    deleted_mailboxes: set[str] = set()

    drop_users: set[str] = set()
    surgical: list[dict] = []
    for e in entries:
        target = (e.get("target") or "").lower()
        if not target:
            continue
        (drop_users.add(target) if e.get("created") else surgical.append(e))

    log("")
    log("accounts to DELETE ENTIRELY (import-created): %d" % len(drop_users))
    for t in sorted(drop_users):
        log("   %s" % t)
    log("accounts to CLEAN SURGICALLY (pre-existing, live): %d" % len(surgical))
    for e in surgical:
        log("   %s" % e["target"])

    # ---- whole accounts -------------------------------------------------------------------
    removed_mailboxes = 0
    for email in sorted(drop_users):
        for suffix in (".json", ".bodies.json"):
            p = os.path.join(data, "mailboxes", safe_name(email) + suffix)
            if os.path.exists(p):
                deleted_mailboxes.add(os.path.basename(p))
                if args.apply:
                    writer._backup_once(p)
                    os.remove(p)
                removed_mailboxes += 1
    users_after = [u for u in users if (u.get("email") or "").lower() not in drop_users]
    creds_after = {k: v for k, v in creds.items() if k.lower() not in drop_users}
    log("")
    log("users %d -> %d, credentials %d -> %d, mailbox files removed: %d"
        % (len(users), len(users_after), len(creds), len(creds_after), removed_mailboxes))

    # ---- surgical message removal ---------------------------------------------------------
    total_msgs_removed = 0
    for e in surgical:
        target = e["target"].lower()
        source = e["source"]
        mb_path = os.path.join(data, "mailboxes", safe_name(target) + ".json")
        bodies_path = os.path.join(data, "mailboxes", safe_name(target) + ".bodies.json")
        doc = read_json(mb_path, None)
        if not doc:
            log("  %s: no mailbox file — skipping" % target)
            continue
        backup_doc = read_json(os.path.join(args.backup_dir, os.path.basename(mb_path)), None)
        if backup_doc is None:
            log("  !! %s: NO pre-import backup — refusing to guess; skipped" % target)
            continue
        pre_ids = {m.get("id") for m in backup_doc.get("messages", [])}
        log("  %s: scanning export for Message-IDs..." % target)
        exported = export_message_ids(args.export_root, source, log)
        keep, drop = [], []
        for m in doc.get("messages", []):
            if m.get("id") in pre_ids:
                keep.append(m)  # was there before the import — never ours to remove
                continue
            mid = m.get("messageIdHeader") or ""
            # Mail with no Message-ID header gets a synthetic `imported-<uuid>@...` id at import
            # time, so it can never match the export's set. Matching only on the export would strand
            # exactly those messages in the live mailbox — 190 of them on this data. They are
            # unambiguously import-created: nothing else mints that prefix, and anything predating
            # the import was already excluded above.
            imported = mid in exported or SYNTHETIC_ID.match(mid)
            (drop if imported else keep).append(m)
        log("     export ids=%d, mailbox=%d, pre-import=%d -> removing %d, keeping %d (reported import: %d)"
            % (len(exported), len(doc.get("messages", [])), len(pre_ids), len(drop), len(keep), e.get("messages", 0)))
        if drop:
            doc["messages"] = keep
            bodies = read_json(bodies_path, {}) or {}
            for m in drop:
                bodies.pop(m.get("id"), None)
            if bodies:
                writer.write_bytes(bodies_path, json.dumps(bodies).encode(), backup=True)
            writer.write_json(mb_path, doc, backup=True)
            final_mailboxes[os.path.basename(mb_path)] = doc
        total_msgs_removed += len(drop)

    # ---- Drive + calendar -----------------------------------------------------------------
    def created_in_window(iso: str | None) -> bool:
        if not iso:
            return False
        try:
            dt = datetime.fromisoformat(iso.replace("Z", "+00:00"))
        except ValueError:
            return False
        return started <= dt <= window_end

    backup_nodes = read_json(os.path.join(args.backup_dir, "drive-nodes.json"), [])
    pre_node_ids = {n.get("id") for n in backup_nodes}
    owners = drop_users | {e["target"].lower() for e in surgical}
    nodes_after = [
        n for n in nodes
        if not (
            (n.get("ownerEmail") or "").lower() in owners
            and n.get("id") not in pre_node_ids
            and created_in_window(n.get("createdAt"))
        )
    ]
    log("")
    log("drive nodes %d -> %d (removing %d)" % (len(nodes), len(nodes_after), len(nodes) - len(nodes_after)))

    backup_events = read_json(os.path.join(args.backup_dir, "calendar-events.json"), [])
    pre_event_ids = {x.get("id") for x in backup_events}
    cal_ids = {"cal:" + o for o in owners}
    events_after = [
        x for x in events
        if not (x.get("calendarId") in cal_ids and x.get("id") not in pre_event_ids)
    ]
    log("calendar events %d -> %d (removing %d)" % (len(events), len(events_after), len(events) - len(events_after)))

    if args.apply:
        writer.write_json(os.path.join(data, "users.json"), users_after)
        writer.write_bytes(os.path.join(data, "credentials.json"),
                           json.dumps(creds_after, indent=2).encode(), backup=True)
        writer.write_json(drive_path, nodes_after)
        writer.write_json(cal_path, events_after)

    # ---- blob GC: delete only what nothing references any more ------------------------------
    referenced_att: set[str] = set()
    mb_dir = os.path.join(data, "mailboxes")
    for name in sorted(os.listdir(mb_dir)) if os.path.isdir(mb_dir) else []:
        if not name.endswith(".json") or name.endswith(".bodies.json"):
            continue
        if name in deleted_mailboxes:
            continue  # this mailbox is going away; its attachments are no longer referenced
        doc_i = final_mailboxes.get(name) or read_json(os.path.join(mb_dir, name), {}) or {}
        for m in doc_i.get("messages", []):
            for a in m.get("attachments", []) or []:
                if a.get("blobId"):
                    referenced_att.add(a["blobId"])
    referenced_drive = {n.get("blobId") for n in nodes_after if n.get("blobId")}

    def gc(directory: str, referenced: set[str], key, label: str) -> tuple[int, int]:
        if not os.path.isdir(directory):
            return (0, 0)
        freed = count = 0
        for name in sorted(os.listdir(directory)):
            blob_id = key(name)
            if blob_id is None or blob_id in referenced:
                continue
            p = os.path.join(directory, name)
            try:
                freed += os.path.getsize(p)
                count += 1
                if args.apply:
                    os.remove(p)
            except OSError:
                pass
        log("%s: %d unreferenced file(s), %.1f GB" % (label, count, freed / 1073741824))
        return (count, freed)

    log("")
    gc(os.path.join(data, "attachments"),
       referenced_att,
       lambda n: n[:-5] if n.endswith(".json") else n,
       "attachment blobs")
    gc(os.path.join(data, "drive", "blobs"),
       referenced_drive,
       lambda n: n[:-4] if n.endswith(".bin") else (n[:-5] if n.endswith(".json") else None),
       "drive blobs")

    log("")
    log("messages removed from live mailboxes: %d" % total_msgs_removed)
    log("APPLIED" if args.apply else "DRY RUN — re-run with --apply to commit")
    return 0


if __name__ == "__main__":
    sys.exit(main())
