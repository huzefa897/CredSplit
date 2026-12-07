# Phase 03: Statement processing

**Status:** In progress on `feature/phase-03-statement-processing` (stacked on phase 02, PR #6). T1 extraction, T2 models and services and T3 groups cards and T4 statements API, T5 frontend data, T6 upload and review screens and T7 after-verification screens are done. Roadmap: [roadmap.md](../roadmap.md).

**Deliverable:** a complete, verified list of transactions in a group, ready for assignment.

Phase 03 turns the spike's extraction core (`backend/statements/`, [statements.md](../statements.md): pdfplumber, ANZ parser, five reconciliation checks, integer cents) into a product flow: upload a PDF into a group, verify it, fix what the parser got wrong, choose the participants, and end with a trusted list of transactions for phase 04.

Decisions (2026-12-06):

- **Failed check → correct, then re-pass.** The user corrects flagged rows, every check re-runs, and the statement is accepted only when all checks pass. Every correction is recorded. There is no override.
- **The PDF is kept**, privately, tied to the statement and deleted with it.
- **Card defaults:** each card's last four digits get a default, one of Combined, a member, or Ask each time. The user's setup is one card for combined expenses and one for solo. Whether each member has their own solo card isn't known yet, so all three defaults are supported. Defaults only **suggest**, and suggestions need confirming (phase 04). Phase 03 stores the defaults and asks about new cards.
- **Duplicates:** an identical file is refused. A different file for the same account and period can replace the existing one only while that statement isn't finalised.
- A different account: confirm and switch (S2).
- Corrections can edit, add and remove rows (C2).
- Due date and minimum payment are for reference only.

## Objective and scope

Reliably turn a credit card statement PDF into a complete, verified list of transactions in a group, ready for assignment.

In scope: upload; format identification; extraction and the five checks; statement details; reviewing and correcting; kind review; duplicate detection; choosing participants; card defaults; processing history; discarding a statement.

The roadmap's "compare extraction results" item is reinterpreted. Engine comparison stays a developer tool, because PyMuPDF is AGPL and the app must not use it. In the product, discrepancies are resolved by the review-and-correct flow against the PDF's own text.

## User stories

1. In a group, I upload this month's statement PDF and see within seconds whether it was read correctly.
2. When it's verified, I see a summary: period, opening and closing balance, totals, number of transactions, and the checks passed.
3. When a check fails, I'm shown exactly which rows and why, next to what the PDF says. I fix them and the checks run again.
4. I can confirm or change each row's kind (purchase, payment, refund, fee, interest, …) where the app wasn't sure.
5. I choose which members share this statement; active members are pre-ticked.
6. The first time a card number appears, I say what it's for: Combined, a member, or Ask each time.
7. Uploading the same statement again is refused and I'm taken to the existing one. Uploading a corrected version for the same period offers to replace it.
8. I see every statement in a group with its status, and every upload attempt, including failed ones.
9. I can discard a statement that isn't finalised, along with its PDF.

## Business rules

Upload and format

- U1. PDF only, up to 10 MB and 30 pages. Checked by content, not file name ([security.md](../security.md), uploads).
- U2. Uploads go into an active (not archived) group the user owns.
- U3. Supported formats are the registered issuers (ANZ today). Anything else is refused with "This bank's statements aren't supported yet". Password-protected or image-only (scanned) PDFs are refused with their own message. No OCR.
- U4. A refused file isn't kept; only the attempt is logged (R1).

Verification (the one rule from the spike)

- V1. A statement is **verified** only when all five checks pass. Only verified statements go on to participants, assignment or anything later.
- V2. There is no auto-correction and no override. "Import anyway" doesn't exist.
- V3. Money is integer cents. Signs are normalised: positive increases the amount owed, negative decreases it.
- V4. Rows are never deduplicated. Identical rows on the same day are both real.

Review and correction

- C1. When checks fail, the statement is **in review**. Each failing check names its rows, and the user sees the row as read beside the PDF's own text for that line.
- C2. The user can edit a row's date, description, amount, balance and kind, add a row the parser missed, or remove a row it invented. After every change all five checks run again.
- C3. Corrections must make the data agree with the PDF, never the other way round. The coverage and row-sanity checks still compare against the PDF's text, so an edit that contradicts the PDF keeps failing. A PDF that's internally inconsistent (a bank error) can't be verified. The user can discard it and report it.
- C4. Every correction is recorded: the original value, the new value, who changed it and when. A verified statement shows "verified after N corrections".
- C5. A declared total the parser couldn't read may be typed in from the PDF. It's recorded like any correction, and it must still reconcile.
- C6. Kind review: rows whose kind came from a fallback rule rather than a clear match are flagged for a quick confirm before verification completes. Kind matters for phase 05 (refund vs payment vs purchase).

Statement details

- S1. Each statement records its issuer, account (last 4), period start and end, opening and closing balance, declared totals, due date, row count, and a file fingerprint.
- S2. A group tracks one account in phase 03. The first verified statement sets it. A statement for a different account asks for confirmation ("This group uses account ••1234. Use ••5678 from now on?") and the change is recorded. Several accounts per group is phase 08.
- S3. Statuses: **in review → verified → assigning (phase 04) → finalised (phase 05)**. Processing is synchronous, so "processing" is only what the screen shows while the upload request runs; it is never stored. A failed upload is an attempt, not a statement.

Duplicates

- D1. The same file (same fingerprint) uploaded again into any of the user's groups is refused, with a link to the existing statement.
- D2. A different file for the same account and period offers **replace**, allowed only while the existing statement isn't finalised. Replacing discards the old rows, corrections and any assignments (with a warning saying how many). Carrying assignments over is a later improvement.
- D3. A period that overlaps another statement's without matching it gets a warning, not a block.

Participants and cards

- P1 to P3 from phase 02 apply. Participants are chosen once the statement is verified (active members pre-ticked, at least one). They can be changed until it's finalised.
- K1. A group keeps a list of cards (last 4), each with an optional label and a default: **Combined**, **a member**, or **Ask each time** (the default for new cards).
- K2. A card seen for the first time when verifying asks for its default. The user can skip, which means Ask each time.
- K3. Defaults only produce **suggestions**. Phase 04 shows them badged and they count as assigned only once confirmed, individually or with "Accept all". Phase 03 creates no assignments.
- K4. Payments and credits carry the account's last 4, not a card's, so they never get a card suggestion. Refunds follow their purchase (phases 04 and 05).
- K5. A default pointing at a member who isn't a participant of this statement falls back to Ask each time.

History

- R1. Every upload attempt is logged: when, who, file name, size, result (verified / in review / refused and why), and check results. File names may be personal, so they're shown only to the owner and never logged to server logs.
- R2. Discarding a statement deletes it, its rows, corrections and PDF. The history keeps a "discarded" line. Finalised statements can't be discarded.

Access and safety (not deferred to phase 07)

- A1. Statements, rows, PDFs and history are visible only to the group's owner, checked on the server. PDFs are never at a public URL.
- A2. Statement content (descriptions, amounts) never goes into logs or error reports.

## Functional requirements

- FR1. A Statements section on the group page lists statements (period, status, total, row count) and has an Upload button.
- FR2. Upload: pick or drop a PDF, then processing (skeleton), then the result. Verified leads to the summary, then participants and new cards, then done. Failed checks lead to the review screen.
- FR3. Review screen: failing checks at the top. Rows are listed with the flagged ones highlighted, and each flagged row shows its PDF line. Inline edit, add and remove, with the checks re-running live. A "Verified" state unlocks continuing.
- FR4. Kind review list for flagged rows, with a one-click confirm.
- FR5. The statement page shows the summary, checks, corrections log, participants, rows (read-only once verified) and a link to view the PDF.
- FR6. Group settings get a Cards section: list cards, set label and default.
- FR7. A processing history list for each group.
- FR8. Discard and replace actions, each with a confirmation that says what will be lost.
- FR9. Writes confirmed by the server before the screen updates. Errors show inline with Retry. A failed load is an error, never an empty list.

## Edge cases

- Non-ANZ PDF, password-protected, scanned or no text layer, not really a PDF, or over the size or page limit: each gets its own refusal message (U1, U3).
- Upload into an archived group: blocked (U2).
- Zero transactions, or only payments: verifiable if the checks pass (open balance = close balance).
- Negative (credit) closing balance, foreign-currency rows, fee and interest rows: unproven on real ANZ data (spike unknowns). If they're misread, the checks fail loudly and the review flow handles them. Each one first met gets a parser fix with tests.
- Transaction date before the period (normal on ANZ): not an error.
- A new card number appears mid-year (a replacement card): asked once (K2).
- The same file into a different group: refused (D1).
- The connection drops mid-upload, or the tab closes during review: no half-created statement. Review progress (corrections) is saved as it's made.
- A parser fix ships later: statements already verified aren't touched. Re-processing an in-review statement from its kept PDF is possible ("Re-read with latest parser").
- Two browser tabs correcting the same statement: the later save is refused with a conflict and a reload prompt.

## Acceptance criteria

- Uploading a valid ANZ statement gives a verified statement whose summary matches the PDF, with all five checks passed.
- Each mutation from the spike's sweep (digit change, ×10, dropped, duplicated or swapped row, flipped sign, edited date or description) applied to a statement puts it in review with the right rows named. Correcting it back verifies it. Correcting it to anything else doesn't.
- No path verifies a statement with a failing check.
- Duplicate and replace rules behave as D1 to D3. A finalised statement can't be replaced or discarded.
- Participants and new-card prompts appear after verification. Card defaults are stored per group, and no assignments are created.
- Every attempt appears in history. Corrections are logged with before and after values.
- Another user gets a 404 for every statement, row, PDF and history item.
- Tests ship for every rule. Real statements stay out of the repo (synthetic fixtures only).

## Out of scope

Other banks; CSV import or cross-check; OCR; several accounts per group; background job queues (processing is synchronous, a few seconds); assignment and suggestion confirmation (phase 04); calculations (phase 05); carrying assignments over on replace; merchant normalisation (phase 06); emailing or forwarding statements in; retention policies (phase 07).

## Open questions

None. The decisions are listed at the top of this file.

## Definition of done

- The `CLAUDE.md` checks pass on both sides.
- Every rule (U, V, C, S, D, P, K, R, A) has a test, written test-first.
- The mutation sweep fails when uploaded, and verifies only when corrected back.
- No float in the money path. Nothing private committed. No statement content in logs.
- A real ANZ statement has been walked end to end in the browser (T9).
- Docs are updated. The PR describes the migrations and their rollback: drop the new tables and the `account_last4` column, and delete any stored PDFs.

## Technical design

Builds on the spike core (`statements/extraction/`, `statements/services.py`) and the phase 02 `groups` app. Conventions follow [adding-a-feature.md](../adding-a-feature.md), [backend.md](../backend.md) and [security.md](../security.md) (uploads). Phase 02 must be merged first.

### How corrections stay honest (the key mechanism)

The five checks take `(Statement, raw text lines)`. At upload, the PDF's plain text lines (`read_pdf(...).text_lines`) are stored alongside the statement. After every correction, the stored rows are rebuilt into an `extraction.model.Statement` and `reconcile()` runs again against those **stored PDF lines**, without re-reading the PDF. Because coverage and row-sanity compare rows against the PDF's own text:

- **Adding a row** means picking one of the PDF lines that coverage reported as unmatched. The row is bound to that line's page, line index and source text, so it can't be invented.
- **Editing a row** keeps its source text, so a value that contradicts the PDF keeps failing row-sanity (C3).
- **Typing a declared total** (C5) is the weakest correction, because it's checked only against the row sums. It's allowed only when the parser couldn't read that total, and it's logged. The balance chain and coverage still protect the rows.

### Extraction changes (pure, `statements/extraction/`)

- `identify_issuer(text_lines) -> Issuer | None`: each `Issuer` gets an `identifies(text_lines)` marker check (ANZ: page-1 markers). If nothing matches, the upload is refused as `unsupported_format`.
- `kinds.classify` also says whether a rule matched or the fallback was used. That's the flag behind kind review (C6).
- `CheckResult` carries the **unmatched PDF lines** (page, index, text) for coverage, so the review screen can show them and offer "add a row from this line".
- `statement_from_rows(header, rows)` rebuilds a `Statement` from stored values. A round-trip test confirms that parse, store, rebuild and reconcile gives an identical report.
- A `PARSER_VERSION` constant is stored on each statement.
- The no-float and mutation tests stay. Mutations are also applied through the correction service (correcting a mutation back verifies; any other correction doesn't).

### Backend models

`statements` app:

- **`Statement`**:
  - `id` (UUID); `group` FK (PROTECT); `owner` FK (denormalised, for the per-owner fingerprint constraint); `status` (`in_review` | `verified` | `assigning` | `finalised`).
  - `issuer`, `account_last4`, `period_start`, `period_end`, `opening_balance_cents`, `closing_balance_cents` (BigInteger); `declared_totals` (JSON of int cents); `due_date`, `minimum_payment_cents` (reference only).
  - `fingerprint` (SHA-256 of the file); `pdf` (FileField, private storage, random UUID name); `text_lines` (JSON); `parser_version`; `checks` (JSON, the last report); `corrections_count`; `verified_at`.
  - `version` (int, for optimistic concurrency); `created_by`, `created_at`, `updated_at`.
  - Constraints: unique `(owner, fingerprint)` (D1) and unique `(group, account_last4, period_start, period_end)` (D2).
- **`StatementRow`**:
  - `statement` FK (CASCADE); `position`; `date`, `transaction_date`; `description`; `amount_cents`, `balance_cents` (BigInteger).
  - `kind`, `kind_needs_review`; `card_last4`; `page`, `line_index`, `source_text`; `origin` (`parsed` | `added`).
- **`Correction`**: `statement` FK (CASCADE, so discarding removes them, R2); `row` FK (SET_NULL); `action` (`edit` | `add` | `remove` | `total` | `kind`); `field`; `before`, `after` (JSON); `actor`; `at`.
- **`UploadAttempt`**: `group` FK (PROTECT; groups are never deleted); `actor`; `file_name`; `size`; `fingerprint`; `result` (`verified` | `in_review` | `refused` | `replaced` | `discarded`); `reason_code`; `checks_summary` (pass/fail per check, no content); `statement` FK (SET_NULL); `at`.
- **`StatementParticipant`**: `statement` FK (CASCADE); `member` FK (**PROTECT**, which enables phase 02's `member_in_use`). Unique `(statement, member)`.

`groups` app (a new migration):

- `ExpenseGroup.account_last4` (nullable). A switch writes a `GroupActivity` row (`account_changed`).
- **`GroupCard`**: `group` FK; `last4`; `label`; `default` (`combined` | `member` | `ask`); `default_member` FK (PROTECT, nullable). Unique `(group, last4)`. Its `clean()` requires `default_member` exactly when `default` is `member`. Phase 02's `delete_member` first resets any card defaulting to the member to `ask` (recorded as activity), so a card default never blocks deleting a member and PROTECT only fires for statement participation (`member_in_use`, H2).

### Services (`statements/services.py`; each is one transaction, scoped through `groups_for_user`)

- `ingest(group, upload, actor, replace=None, confirm_account=False)`:
  1. Validate size (≤ 10 MB) and the `%PDF-` magic bytes, open the file and check the page count (≤ 30) and encryption, then identify the issuer.
  2. Extract and reconcile, then check duplicates (D1/D2), the account (S2) and archived groups (U2).
  3. Store the PDF, header, rows and text lines, and log the attempt. A refusal logs the attempt and keeps no file.
  4. The status becomes `verified` only if every check passes and no row has `kind_needs_review`; otherwise `in_review`.
- `edit_row`, `add_row(from_line)`, `remove_row`, `set_declared_total`, `confirm_kinds`: each checks `version`, writes a `Correction`, re-runs the checks, updates the status and increments `version`. All are refused once the statement is verified.
- `reprocess(statement)`: only for statements in review. It re-reads the kept PDF with the current parser and drops earlier corrections, which are logged and warned about.
- `set_participants(statement, member_ids)`: checks `version` like the correction services; only for verified or assigning statements, and only with the group's own members (at least one).
- `discard(statement)`: refused for finalised statements. It deletes the rows and the file and logs the attempt.
- `replace` (inside `ingest`) discards the old statement and creates the new one atomically, refusing if the old one is finalised.
- Parser and PDF exceptions are mapped to codes. **Statement text never reaches logs or error bodies** (A2).

### API (under `/api/`, authenticated; another user's object returns 404)

| Method & path                                                                                 | Result                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST groups/{id}/statements/` (multipart `file`, `replaces?`, `confirmAccount?`)             | 201 `StatementDetail`. 400 with a `code` for `not_pdf`, `too_large`, `too_many_pages`, `encrypted`, `no_text_layer`, `unsupported_format`. 409 `duplicate_file` {statementId}, `same_period` {statementId, canReplace}, `account_changed` {current, new}, `group_archived` |
| `GET groups/{id}/statements/`                                                                 | Paginated `Statement` list                                                                                                                                                                                                                                                 |
| `GET groups/{id}/upload-attempts/`                                                            | Paginated history                                                                                                                                                                                                                                                          |
| `GET statements/{id}/`                                                                        | `StatementDetail`: summary, checks with the failing rows and unmatched lines, participants, corrections log, `version`                                                                                                                                                     |
| `GET statements/{id}/rows/`                                                                   | All rows (unpaginated, bounded by the 30-page limit)                                                                                                                                                                                                                       |
| `PATCH statements/{id}/rows/{rowId}/`, `POST statements/{id}/rows/`, `DELETE …/rows/{rowId}/` | Body includes `version`. Returns `StatementDetail`. 409 `stale` or `statement_locked`                                                                                                                                                                                      |
| `PATCH statements/{id}/` (`declaredTotals`, `version`)                                        | Same as the row endpoints                                                                                                                                                                                                                                                  |
| `POST statements/{id}/confirm-kinds/` (`rowIds`, `version`)                                   | Same as the row endpoints                                                                                                                                                                                                                                                  |
| `PUT statements/{id}/participants/` (`memberIds`, `version`)                                  | `StatementDetail`. 409 `stale` or `statement_finalised`                                                                                                                                                                                                                    |
| `POST statements/{id}/reprocess/`                                                             | `StatementDetail`                                                                                                                                                                                                                                                          |
| `DELETE statements/{id}/`                                                                     | 204; 409 `statement_finalised`                                                                                                                                                                                                                                             |
| `GET statements/{id}/pdf/`                                                                    | The PDF, `Content-Disposition: attachment`, auth required (the app fetches it as a blob)                                                                                                                                                                                   |
| `GET/PATCH groups/{id}/cards/`, `…/cards/{cardId}/`                                           | `GroupCard` list and edit. Cards are created by `ingest` for new suffixes                                                                                                                                                                                                  |

Settings:

- `PRIVATE_MEDIA_ROOT` (env, outside the web root, gitignored in dev). Object storage comes in phase 07.
- `DATA_UPLOAD_MAX_MEMORY_SIZE` and `FILE_UPLOAD_MAX_MEMORY_SIZE`.
- An upload throttle scope (e.g. 10/minute).
- Every new environment variable goes in `backend/.env.example`.

### Frontend

- `types/statement.ts`; `services/statement.service.ts` (multipart upload, row writes, PDF as a blob, parsers for every shape); card calls in `group.service.ts`; fakes in `test/mocks/`.
- `stores/statements.ts` holds the group's statement list and the current statement. It applies each `StatementDetail` returned by a write, and is cleared on logout.
- Routes: `/create/:id/files` (`StatementUploadView`) and `/statements/:id` (`StatementView`, which shows review mode while in review and summary mode once verified).
- `components/statements/`:
  - `UploadDropzone` (with refusal messages per code), `ReplaceDialog`, `DiscardDialog`.
  - `CheckList` (five checks, pass or fail).
  - `RowTable` (flagged rows highlighted) and `RowEditor` (inline edit and remove).
  - `UnmatchedLines` ("Add as row").
  - `KindReview`.
  - `StatementSummary`.
  - `ParticipantPicker` (active members pre-ticked).
  - `NewCardsPrompt` (Combined / member / Ask).
  - ~~`UploadHistory`~~ (dropped: the group page no longer shows the upload history; the backend still records attempts at `upload-attempts/`).
- The group page gets a Cards settings section (`components/groups/CardList`).
- Viewing the PDF fetches it with auth and opens it from an object URL. There's never a public link.
- A 409 `stale` reloads the statement and says so inline.

## Tickets

| #   | Ticket                                                                                                                                                                               | Depends on   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| T1  | Extraction: issuer identification, kind confidence, unmatched lines in checks, `statement_from_rows`, `PARSER_VERSION`, tests                                                        | —            |
| T2  | Statements models, migration, private storage, `ingest` / correction / verify / replace / discard / reprocess / participants services, tests (including mutation-through-correction) | T1, phase 02 |
| T3  | Groups: `account_last4`, `GroupCard`, cards API, `delete_member` resets card defaults, activity rows, tests                                                                          | phase 02     |
| T4  | Statements API, upload limits and throttle, PDF endpoint, API tests (every code, cross-user 404s)                                                                                    | T2           |
| T5  | Frontend data: types, services, fakes, store, specs                                                                                                                                  | API table    |
| T6  | Frontend upload and review: dropzone, checks, rows, editor, unmatched lines, kind review, dialogs                                                                                    | T5           |
| T7  | Frontend after verification: summary, participants, new-cards prompt, group Statements and Cards sections, history, PDF view                                                         | T5           |
| T8  | Docs: this file, `statements.md` (models, flow, API), `groups.md` (cards, account), `security.md` uploads section filled in, roadmap status                                          | —            |
| T9  | Integration: run locally with a real statement from `private/` (never committed), walk every story, try the mutation cases through the UI                                            | T1 to T8     |

**One branch per phase.** Phase 03 is built on `feature/phase-03-statement-processing`, branched from `origin/main` once phase 02 (PR #6) is merged, ending in one PR against `main`. Tickets are done in order inside it: T1 → T2 → T3 → T4 → T5 → T6 → T7, with T8 docs updated alongside each step and T9 integration last. Commit per ticket so the PR reads in steps.
