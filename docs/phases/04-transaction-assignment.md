# Phase 04: Transaction assignment

**Status:** In review (built; technical design in [../assignments.md](../assignments.md)). Roadmap: [roadmap.md](../roadmap.md). Decisions from phases 02 and 03 are fixed.

## Objective and scope

Make assigning and categorising a statement's transactions faster than doing it in a spreadsheet.

In scope: transaction cards; one-click and swipe assignment; keyboard shortcuts; assignment to a member or to the combined group; categories independent of ownership; bulk assignment; undo and edit; skip and revisit; autosave; live progress; confirming card-default suggestions.

## User stories

1. I open a verified statement and see one transaction at a time as a card (date, description, amount, card), with the next ones queued.
2. I assign it with one click, a swipe, or a key: a member (1, 2, 3…), the combined group (G), or skip (S).
3. I pick a category for it separately from who owns it.
4. Transactions pre-suggested from their card's default appear badged "suggested"; I confirm them one by one or with "Accept all suggestions".
5. I select many rows in the list view (by search, card, amount, or ticking) and assign or categorise them together.
6. I undo my last action, and change any earlier assignment.
7. I skip a transaction and come back to the skipped ones later.
8. I always see progress ("84 of 120 assigned, 9 skipped") and my work is saved without pressing anything.
9. When every transaction is assigned, the create journey ends on "Complete": the statement's month with each person's total, and each person's own statement for that month, also reachable from the Statements list.
10. I can leave and return, on another device too, and carry on where I stopped.

## Business rules

- A1. Every transaction ends fully divided by integer **shares** among participants of this statement: one owner (all shares to one member), **Combined** (one share each, stored as a snapshot) or a custom split by shares (e.g. 9 shares to the person who collected from 8 outsiders). Outsiders are never recorded. A transaction can't be partly assigned. The server computes the cents (`split_cents`: integers only, remainder cents one each in participant order); the client never sends amounts.
- A2. Only the statement's participants (P3) can own transactions.
- A3. **Category is independent of owner.** A category is optional, also when finalising (phase 05, C7), and any transaction can have one. Categories belong to the owner's account: a starter list (e.g. Groceries, Dining, Transport, Utilities, Shopping, Entertainment, Travel, Health, Fees & interest, Other), editable. Deleting a category in use is blocked; archiving is allowed.
- A4. Statuses per transaction: **unassigned**, **suggested** (from a card default; not yet counting), **assigned**, **skipped**. Progress counts only _assigned_. Skipped and suggested are shown separately and block finalising.
- A5. Suggestions come only from the card's default (K3). A suggestion is never applied silently. A default pointing at a non-participant is dropped (K5).
- A6. **Payments and credits.** Payments and other credits carry the account's last 4, not a card's, so they get no suggestion. They're assigned like any row, and phase 05 decides how they're treated.
- A7. **Refunds follow their purchase.** When assigning a refund, the app offers the purchase it likely reverses (same merchant, matching amount) and defaults to the same owner and category. The user can accept or choose differently.
- A8. Every change is saved as it's made and is undoable. History of changes (who, what, when, before and after) is kept for the statement.
- A9. A finalised statement is read-only. An unfinalised one stays editable.
- A10. Changing participants (P2) when the removed member holds shares forces a choice first (409 `members_hold_shares`): give all their shares to one remaining participant, or unassign those transactions.
- A11. Undo and redo work across devices from stored events; undo is refused (409 `stale_undo`) if a row has since changed. A new change closes the redo chain.
- S1. Card defaults (Combined or a member) produce suggestions on first open and after participant changes; "ask" gives none; a refund's matching purchase is offered, never applied.

## Functional requirements

- FR1. Two views over the same data: **cards** (focus mode) and **list** (table with filters and bulk actions). Switching never loses state.
- FR2. Filters: status, card, category, amount range, text search, date range.
- FR3. Keyboard shortcuts for every action, shown in a help overlay; swipe gestures on touch screens; every action also available by button (accessibility).
- FR4. Undo and redo for the session's actions, plus per-row "change".
- FR5. Progress bar and counts, always visible.
- FR6. Autosave with a visible "saved" state; a failed save is shown inline and retried, never silently lost.
- FR7. Bulk actions confirm how many rows will change.
- FR8. Writes are confirmed by the server before the screen treats them as done, but the UI is optimistic enough to feel instant (assigned state rolls back with a message if the server refuses).
- FR9. Several tabs or devices on one statement: each save carries the statement's `version` (as in phase 03); a save based on an older version is refused with a conflict and a refresh notice, so nothing is overwritten silently.

## Edge cases

- A transaction twice with identical details (both real, handled separately).
- A row with a zero net after a refund.
- A refund with no matching purchase.
- A statement with only payments.
- A participant deactivated mid-assignment.
- 500+ transactions (the list must stay fast, cards pre-load the next ones).
- Two tabs.
- Connection lost mid-session (changes queue visibly or are refused, never lost silently).
- Keyboard shortcuts while typing in search.

## Acceptance criteria

- Every transaction on a verified statement can reach _assigned_ with an owner and optional category.
- Suggested and skipped transactions never count as assigned.
- A removed participant can't be left owning transactions.
- Undo restores the exact previous state, including category.
- Progress always equals the real count.
- Everything works with the keyboard alone and with a touch swipe.
- A 200-row statement can be fully assigned in a measured time target (target set at planning, e.g. under 5 minutes including suggestions).
- Cross-user access is a 404.

## Out of scope

Percentage and typed-amount splits (phase 08), learning from past statements (phase 06), merchant rules (phase 06), calculations and totals per person (phase 05).

## Open questions

Each has a proposed default so nothing blocks the roadmap.

Decided: categories belong to the owner's account; Combined is one share per participant, stored as a snapshot (not a pseudo-owner).

## Definition of done

- The `CLAUDE.md` checks pass on both sides.
- Every rule above (A1 to A10) has a test, written test-first.
- Security, financial accuracy and tests are built in, as for every phase ([roadmap.md](../roadmap.md#rules-for-every-phase)).
- The keyboard-only and touch-swipe paths are exercised, and the time target for a 200-row statement is measured.
- A real statement has been assigned end to end in the browser against the real backend.
- Docs are updated in the same change, and the PR describes its migrations and their rollback.
