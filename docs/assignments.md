# Transaction assignment

Who owns each transaction of a verified statement, and in what proportion. The product rules are in [phases/04-transaction-assignment.md](phases/04-transaction-assignment.md); this file is how it is built. Backend app `backend/assignments/`, frontend feature `src/features/assignments/`.

## The model: shares

A transaction is divided by integer **shares** per participant. The client never sends amounts; the server computes them.

- **Single owner**: all shares to one member (`{member}` = 1 share).
- **Combined**: one share each for every participant of the statement, stored as a snapshot (later participant changes do not rewrite it; they go through the resolution below).
- **Split by shares**: any `{memberId: n}` with 1 to 100 shares in all (`{shares}`), e.g. a dinner for ten where one person holds 9 shares because they collected from 8 outsiders. Outsiders are never recorded.
- Only participants of the statement can hold shares. Percentages and typed amounts stay in phase 08.

`split_cents(amount_cents, shares)` (`assignments/split.py`) is integer-only; it exists only on the backend, and the browser does no money arithmetic: a row just assigned shows who holds it at once and its amounts once the backend answers, and the split-by-shares table asks `POST statements/{id}/assignments/preview/` (`{amountCents, allocation}` to `{parts, allocatedCents}`, nothing saved, the assign limits apply) a moment after the last tap. Each holder gets `amount * shares // total`; the remaining cents go one each in fixed participant order (oldest participant first). The parts always sum to the amount, also for refunds (negative amounts). It is property-tested and is what phase 05 consumes.

## Backend

Models (`models.py`):

- `Category`: owned by a person (`PROTECT`), name up to 40, unique case-insensitively per owner, `order`, `archived_at`. A starter list is seeded on first use.
- `RowAssignment`: one per transaction row. `status` (`assigned`, `suggested`, `skipped`; no row means unassigned), `category` (`PROTECT`), `suggested_by` (only suggestions have a source), `version`.
- `ShareLine`: `assignment`, `member` (`PROTECT`, so `member_in_use` also covers assigned shares), `shares` 1..100, unique per assignment and member.
- `AssignmentEvent`: one per action (a batch). Holds `row_ids`, a `before` and `after` snapshot per row (`{status, categoryId, suggestedBy, shares}`), `kind`, `actor`, `at`, and `state`: `applied` (undo stack), `undone` (redo stack), `closed` (history only).

Rules (`services.py`):

- Every change is one event. A new change closes the redo chain.
- **Undo** restores the `before` snapshots, **redo** the `after` ones, across devices. If any row no longer equals the event's `after` (or `before` for redo), the answer is 409 `stale_undo` and nothing changes.
- **Two guards**: a required `version` equal to `Statement.version` (bumped only by corrections and participant changes, never by assignments), and optional per-row `rowVersions` (409 `stale_rows`). A stale `version` is 409 `stale_version`.
- The first change moves a `verified` statement to `assigning`; it never moves back. A finalised statement is read-only.
- **Card payments are never split.** A row of kind `payment` is not an expense: it is never a card, never ticked (Select all skips it), refused with 400 if sent to any write, and left out of the progress counts and of "every row assigned" (backend `progress`, the summary's `complete` and the statement's `assignmentComplete`; the store counts the same way). The list still shows it, tagged "Payment, not split", and the totals page reports the amount apart.
- **Suggestions** come only from the card's default (`GroupCard`): Combined or a member; "ask" gives none. Payments and rows carrying the account's own last 4 get none. A default for a non-participant is dropped. A suggestion never counts until accepted (`accept-suggestions` can take all or chosen rows). `rebuild_suggestions` runs after participant changes.
- **Refund candidate**: the latest earlier purchase with the same normalised description and the same absolute amount. It is offered (`refundCandidateId`), never applied automatically.
- **Participant removal** (`statements.services.set_participants`): if the removed members hold shares, the answer is 409 `members_hold_shares` with `holders: [{memberId, rows}]`. The retry carries `resolution`: `{mode: 'give', memberId}` (every share they hold goes to that participant) or `{mode: 'unassign'}`. Both are one undoable-by-history event; nothing is left owned by a non-participant.
- **Categories**: deleting one in use is 409 `category_in_use` (archive instead). Re-seeding the starter list happens only if a person deleted every category.
- No statement text (descriptions, amounts) is written to logs.

## API

Base `/api/v1/`. JSON is camelCase; other people's statements and categories are 404.

| Request                                                 | Body / query                                                                                             | Answer                                                                                                                                                               |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET statements/{id}/assignments/`                      | `status, card, category, minAmount, maxAmount, q, from, to, page, pageSize` (max 500)                    | paginated rows with owners, `amountCents` per holder, suggestion                                                                                                     |
| `POST statements/{id}/assignments/`                     | `version, rowIds, allocation` (`{member}`, `{combined:true}`, `{shares}`), `categoryId?`, `rowVersions?` | the changed rows, progress                                                                                                                                           |
| `POST .../assignments/preview/`                         | `amountCents, allocation`                                                                                | `parts` (`memberId, shares, amountCents`), `allocatedCents`; writes nothing                                                                                          |
| `POST .../assignments/skip/` and `unskip/`              | `version, rowIds`                                                                                        | changed rows, progress                                                                                                                                               |
| `POST .../assignments/category/`                        | `version, rowIds, categoryId` (null clears)                                                              | changed rows, progress                                                                                                                                               |
| `POST .../assignments/accept-suggestions/`              | `version, rowIds?`                                                                                       | changed rows, progress                                                                                                                                               |
| `POST .../assignments/suggest/`                         | `version`                                                                                                | rows that got a suggestion                                                                                                                                           |
| `POST .../assignments/undo/` and `redo/`                | `version`                                                                                                | changed rows, progress; 409 `stale_undo` or nothing to undo                                                                                                          |
| `GET statements/{id}/summary/`                          |                                                                                                          | `month` (the month the statement closes in), `periodStart`, `periodEnd`, `complete`, `progress`, `paymentsCents`, `people: [{memberId, name, totalCents, rowCount}]` |
| `GET statements/{id}/progress/`                         |                                                                                                          | counts, `canUndo`, `canRedo`, `status`, `version`                                                                                                                    |
| `GET POST categories/`, `PATCH DELETE categories/{id}/` | `name`, `archived`                                                                                       | `Category`                                                                                                                                                           |

Throttles: assignment writes use their own scope, `assignments` (`DJANGO_THROTTLE_ASSIGNMENTS`, 240/minute, replacing the general 30/minute write limit on those views, since one tap is one write); suggest and accept-all use `assignment_bulk` (`DJANGO_THROTTLE_ASSIGNMENT_BULK`, 30/minute).

Migration: one new migration in `assignments` (new tables only). Rolling back means unapplying it, which drops those tables; no PDF or statement data is touched.

## Frontend

- `services/assignment.service.ts` validates every response (`parseX`) and throws `ApiError`; the fake is `src/test/mocks/assignmentService.ts`.
- `stores/assignments.ts` (setup store, `createSessionScope`): all rows of a statement are loaded once (pageSize 500) and filtered client-side. Writes are **optimistic**: the row changes at once, writes go through a serial queue, a refusal rolls back with a notice, a stale answer reloads. `saveState` drives the "Saved / Saving / Failed" indicator; a failed save is shown and can be retried, never silently dropped. Offline changes are refused visibly, not queued.
- Composables hold the logic: `useAssignSession` (deck of to-do, skipped or all rows; suggestions on first open), `useAssignList` (filters, selection with shift-range, "show more" 100 at a time), `useShortcuts`, `useSwipe`.
- Screens: `AssignView` (`/statements/:id/assign`, cards by default, `?view=list`) and `CategoriesView` (`/categories`). Entry points: the statement screen (green "Assign" and "People" buttons in the bottom bar once the statement is verified and has people) and Home ("Ready to assign").
- Participant changes on the statement screen open `ParticipantResolutionDialog` when the API answers `members_hold_shares`.

### The journey's end

The create journey is Bank, Group, Files, Members, **Assign**, **Complete** (`JourneySteps`, also shown on the statement screen once it is verified, and hidden there once every transaction is assigned). When every transaction is assigned, the Assign screen offers **Complete**, which opens `StatementSummaryView` (`/statements/:id/summary`): the statement's month and, for each person, their total (the sum of their shares of every assigned row, worked out by the backend with `split_cents`; card payments are not expenses and are reported apart, phase 05 C5). Under the people, a small table reconciles the totals with the card's own balance (previous balance, payments, purchases and charges, closing balance; `summary` returns `spentCents`, `openingBalanceCents` and `closingBalanceCents`), because the totals add up the purchases only: the payment settles the last statement's balance and a small difference from the closing balance is normal. It is left out when the statement doesn't state its balances. Each person opens `PersonStatementView` (`/statements/:id/people/:memberId`): their total and the transactions they hold a share of, each with their part of the amount. Both stay readable while rows are still unassigned, saying the totals are not final. The journey ends here: the summary has no stepper, **Back** returns to the Statements list, and a pencil at the top right ("Edit assignments") opens the edit view: `/statements/:id/edit` (route `assignment-edit`), the same `AssignView` but apart from the create journey. It has no stepper and no Complete banner, opens as the list (`?view=cards` for the cards), and Back returns to the totals. A **Discard** key in its bar deletes the statement and its assignments after a confirmation (the backend refuses a finalised one), then returns to the Statements list; this is how a statement that is being split is discarded, since the list opens it on the totals. The journey's own `/statements/:id/assign` is unchanged. On the Statements list, a statement that is being split or final opens this summary directly (there is no separate "By person" button); the others open the statement and its journey. The list's `assignmentComplete` flag (every row assigned, the summary's rule; computed in the list query) tells the two apart. Finalising, export and category breakdowns remain phase 05.

### Shortcuts

Off while typing in a field. `1`-`9` the nth participant, `G` Combined, `S` skip, `C` category, `A` accept the suggestion, `U` undo, `Shift+U` redo, arrows previous or next, `?` the help overlay. Every action also has a button. On touch, swiping a card left skips it; right accepts the suggestion or opens the owner choice.

### Design rules

A suggestion is a dashed amber outline with the word "Suggested" (never colour alone). Targets are 44px; pickers are bottom sheets; errors are inline `role="alert"`; loading is skeletons.

## Known limits

- The list is windowed by "show more" paging, not virtualisation.
- Cards "preload" is trivial: all rows are in memory.
- Offline: changes are refused with a notice, not queued.

## Verified in the browser

A synthetic verified statement of 200 rows (three participants, one card defaulting to a member and one to Combined) was assigned end to end in a real browser against the real backend, on a throwaway database:

- **Keyboard only:** `a`, `1`-`3`, `G`, `S`, `U` and the arrow-free deck advance all worked; 200 of 200 ended assigned with every row holding share lines.
- **Swipe:** left skipped a card, right accepted its suggestion (a 375px viewport); a skipped card came back through the Skipped deck.
- **Time:** opening the statement suggested 196 of 200 rows from the card defaults; "Accept all suggestions" took about 0.3 s from click to saved; the 4 unsuggested rows and 1 skipped one took five key presses. Loading all 200 rows takes about 35 ms and each write returns in tens of milliseconds, so the 5-minute target (including suggestions) is met with a wide margin on this data. This measures the system, not a study of people: a statement whose cards all say "ask" means 200 decisions by hand, at one key each.
