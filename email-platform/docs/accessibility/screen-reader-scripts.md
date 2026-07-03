# Screen-Reader Test Scripts (UI-A11Y-102)

Each script lists the steps and the **expected announcement**. Pass = announced as described with no
extra/again repetition and correct role/state.

## SR-1: Triage and open a conversation

1. Land on `/mail/shared`. → "Triage views, navigation. Mine, link, current page."
2. `Tab` to the list. → "Messages, list, N items."
3. Arrow to a row, `Enter`. → Conversation opens; focus moves to "Subject, heading level 1."

## SR-2: Reply vs internal note (collision)

1. In a conversation, `Tab` to "Message type, radio group."
2. Select "Internal note". → "Internal note, selected. Internal only — the customer will NOT see this."
3. If a colleague is replying → assertive: "Ada is replying — avoid a duplicate response."

## SR-3: Compose with DLP

1. Open composer; type a card number in the body.
2. → assertive alert: "Sensitive content detected. Looks like a payment card number…"

## SR-4: Bulk action with confirmation

1. In the queue, check "Select all conversations." → "2 selected."
2. Activate "Delete." → "Confirm Delete, dialog. Delete 2 conversations? This can't be undone."
3. `Esc` cancels and returns focus to "Delete, button."

## SR-5: Admin quarantine release/deny

1. Open a quarantined item. → "Sandboxed message preview (read-only)."
2. Activate "Deny (keep blocked)." → "Confirm deny, dialog…"; Release and Deny announced distinctly.

## SR-6: Notifications + session timeout

1. Toggle "Mute non-urgent notifications." → state announced; non-urgent items removed from list.
2. Near expiry → "Your session is about to expire, dialog… Stay signed in, button."
