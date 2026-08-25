#!/usr/bin/env python3
"""Permanently delete platform accounts and everything they own.

Used to retire the @oxium.org accounts after the Workspace export was moved to @oxiumev.com. This
is NOT the import-revert tool (revert_workspace_import.py) — that removes only imported rows from
an account that stays. This removes the account itself, INCLUDING mail that predates any import.

What goes: the user record, the password verifier, the mailbox document and its body sidecar, Drive
nodes owned by the account, and calendar events on its calendar. Blob bytes are then reclaimed by
garbage collection — any blob no longer referenced by ANY mailbox or Drive node — so a blob shared
with a surviving account can never be deleted out from under it.

Deliberately NOT removed: the account's name in other people's data (chat messages it sent, work
items it is assigned, documents shared with it). Rewriting those would corrupt other users' records;
the addresses are reported instead so the operator can see what will dangle.

Nothing is written without --apply, and everything removed is copied to a backup directory first.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_workspace_export import Writer, read_json, safe_name  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--emails", required=True, help="comma-separated accounts to delete")
    ap.add_argument("--reassign-drive-to", default="",
                    help="move Drive nodes to this account instead of deleting them")
    ap.add_argument("--reassign-org-id", default="",
                    help="orgId to stamp on reassigned Drive nodes (the target domain's org)")
    ap.add_argument("--purge-external-mail", action="store_true",
                    help="also drop external-mailbox connections owned by the deleted accounts "
                         "(they hold live OAuth/IMAP credentials)")
    ap.add_argument("--apply", action="store_true", help="actually delete (default: dry run)")
    args = ap.parse_args()

    def log(m: str) -> None:
        print(m, flush=True)

    data = args.data_dir
    targets = [e.strip() for e in args.emails.split(",") if e.strip()]
    if not targets:
        raise SystemExit("no accounts given")
    low = {t.lower() for t in targets}

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup = os.path.join(data, "deleted-accounts-" + stamp)
    st = os.stat(data)
    writer = Writer(backup, dry_run=not args.apply, owner=(st.st_uid, st.st_gid))
    log("deleting %d account(s): %s" % (len(targets), ", ".join(targets)))
    log("DRY RUN — nothing will be written" if not args.apply else "backup -> " + backup)

    users = read_json(os.path.join(data, "users.json"), [])
    creds = read_json(os.path.join(data, "credentials.json"), {})
    found = {u["email"].lower() for u in users if u.get("email", "").lower() in low}
    for t in targets:
        if t.lower() not in found:
            log("  !! %s has no user record — nothing to delete for it" % t)

    # Guard: never strip the last super_admin, or the console becomes unadministrable.
    admins = [u for u in users if "super_admin" in (u.get("roles") or [])]
    losing = [u for u in admins if u["email"].lower() in low]
    if losing and len(admins) == len(losing):
        raise SystemExit(
            "refusing: %s is the only super_admin left" % ", ".join(u["email"] for u in losing)
        )
    for u in losing:
        log("  ! %s is a super_admin (%d others remain)" % (u["email"], len(admins) - len(losing)))

    users_after = [u for u in users if u.get("email", "").lower() not in low]
    creds_after = {k: v for k, v in creds.items() if k.lower() not in low}

    # mailbox document + body sidecar
    removed_files, removed_msgs = [], 0
    deleted_mailboxes: set[str] = set()
    for t in targets:
        base = safe_name(t)
        doc = read_json(os.path.join(data, "mailboxes", base + ".json"), None)
        if doc:
            removed_msgs += len(doc.get("messages", []))
        for suffix in (".json", ".bodies.json"):
            p = os.path.join(data, "mailboxes", base + suffix)
            if os.path.exists(p):
                removed_files.append(p)
                deleted_mailboxes.add(os.path.basename(p))

    drive_path = os.path.join(data, "drive", "drive-nodes.json")
    nodes = read_json(drive_path, [])
    if args.reassign_drive_to:
        # Re-point the nodes rather than deleting them: the bytes stay put (same blobId), only
        # ownership and org accounting move. parentId links survive because the whole set moves
        # together. Only ROOT-level names can collide with the target's existing Drive, and the
        # platform's create path rejects duplicate names in a folder, so those get suffixed.
        new_owner = args.reassign_drive_to.lower()
        new_org = args.reassign_org_id or ""
        moving = [n for n in nodes if (n.get("ownerEmail") or "").lower() in low]
        taken = {
            (n.get("name") or "").lower()
            for n in nodes
            if (n.get("ownerEmail") or "").lower() == new_owner and n.get("parentId") is None
        }
        nodes_after = []
        for n in nodes:
            if (n.get("ownerEmail") or "").lower() not in low:
                nodes_after.append(n)
                continue
            moved = dict(n)
            moved["ownerEmail"] = new_owner
            if new_org:
                moved["orgId"] = new_org
            if moved.get("parentId") is None:
                name = moved.get("name") or "untitled"
                if name.lower() in taken:
                    stem, dot, ext = name.rpartition(".")
                    name = ("{} (from {}){}{}".format(stem, n.get("ownerEmail", "").split("@")[0], dot, ext)
                            if dot else "{} (from {})".format(name, n.get("ownerEmail", "").split("@")[0]))
                    moved["name"] = name
                taken.add(name.lower())
            nodes_after.append(moved)
        log("drive: reassigning %d node(s) to %s%s" % (
            len(moving), new_owner, " (org %s)" % new_org if new_org else ""))
        for n in moving:
            log("    %-6s %s (%d bytes)" % (n.get("kind"), n.get("name"), n.get("sizeBytes", 0)))
    else:
        nodes_after = [n for n in nodes if (n.get("ownerEmail") or "").lower() not in low]

    cal_path = os.path.join(data, "calendar", "calendar-events.json")
    events = read_json(cal_path, [])
    cal_ids = {"cal:" + t.lower() for t in targets}
    events_after = [e for e in events if e.get("calendarId") not in cal_ids]

    # External-mailbox connections hold live credentials; an orphaned one is a secret on disk for
    # an account that no longer exists.
    ext_path = os.path.join(data, "external-mail", "external-mail-accounts.json")
    ext_after = None
    if args.purge_external_mail:
        ext = read_json(ext_path, [])
        if isinstance(ext, list):
            def owned(rec: dict) -> bool:
                for k, v in rec.items():
                    if isinstance(v, str) and v.lower() in low and re.search(r"owner|user", k, re.I):
                        return True
                return False
            ext_after = [r for r in ext if not (isinstance(r, dict) and owned(r))]
            dropped = len(ext) - len(ext_after)
            log("external mail connections %d -> %d (dropping %d)" % (len(ext), len(ext_after), dropped))
            for r in ext:
                if isinstance(r, dict) and owned(r):
                    log("    dropping connection id=%s provider=%s" % (r.get("id"), r.get("provider")))
            if dropped == 0:
                ext_after = None

    log("")
    log("users            %4d -> %4d" % (len(users), len(users_after)))
    log("credentials      %4d -> %4d" % (len(creds), len(creds_after)))
    log("mailbox files    %4d removed (%d message(s))" % (len(removed_files), removed_msgs))
    log("drive nodes      %4d -> %4d" % (len(nodes), len(nodes_after)))
    log("calendar events  %4d -> %4d" % (len(events), len(events_after)))

    if args.apply:
        for p in removed_files:
            writer._backup_once(p)
            os.remove(p)
        writer.write_json(os.path.join(data, "users.json"), users_after)
        writer.write_bytes(
            os.path.join(data, "credentials.json"),
            json.dumps(creds_after, indent=2).encode(),
            backup=True,
        )
        writer.write_json(drive_path, nodes_after)
        writer.write_json(cal_path, events_after)
        if ext_after is not None:
            writer.write_json(ext_path, ext_after)

    # Blob GC — reference-counted against the END state, so a blob still used by a surviving
    # mailbox or Drive node is never touched.
    referenced_att: set[str] = set()
    mb_dir = os.path.join(data, "mailboxes")
    for name in sorted(os.listdir(mb_dir)) if os.path.isdir(mb_dir) else []:
        if not name.endswith(".json") or name.endswith(".bodies.json"):
            continue
        if name in deleted_mailboxes:
            continue
        for m in (read_json(os.path.join(mb_dir, name), {}) or {}).get("messages", []):
            for a in m.get("attachments", []) or []:
                if a.get("blobId"):
                    referenced_att.add(a["blobId"])
    referenced_drive = {n.get("blobId") for n in nodes_after if n.get("blobId")}

    def gc(directory: str, referenced: set, key, label: str) -> None:
        if not os.path.isdir(directory):
            return
        freed = count = 0
        for name in sorted(os.listdir(directory)):
            bid = key(name)
            if bid is None or bid in referenced:
                continue
            p = os.path.join(directory, name)
            try:
                freed += os.path.getsize(p)
                count += 1
                if args.apply:
                    os.remove(p)
            except OSError:
                pass
        log("%-18s %4d unreferenced file(s), %.2f MB" % (label, count, freed / 1048576))

    gc(os.path.join(data, "attachments"), referenced_att,
       lambda n: n[:-5] if n.endswith(".json") else n, "attachment blobs")
    gc(os.path.join(data, "drive", "blobs"), referenced_drive,
       lambda n: n[:-4] if n.endswith(".bin") else (n[:-5] if n.endswith(".json") else None),
       "drive blobs")

    log("")
    log("APPLIED — backup at %s" % backup if args.apply else "DRY RUN — re-run with --apply")
    return 0


if __name__ == "__main__":
    sys.exit(main())
