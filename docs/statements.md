# Statements

Turns a credit card statement PDF into validated, structured transactions. The app is `backend/statements/`. It has no
models, endpoints or screens yet: this is the extraction and validation core that the rest of CredSplit (splitting
expenses between people) will build on. How the spike got here, what was measured and what is still unproven:
[statements-spike-findings.md](statements-spike-findings.md).

## The one rule

**A statement is only trusted if every reconciliation check passes.** One missed row, one duplicated row or one misread
amount (`$18.90` read as `$189.00`) makes every downstream calculation wrong, so the checks matter more than the
extraction. Anything that imports a statement must check `report.passed` and refuse otherwise. Never auto-correct.

## Layout

| Path                                          | Role                                                                                                                                                                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `statements/extraction/`                      | Pure Python, **no Django import**. Everything below except `services.py` and the commands.                                                                                                                                                  |
| `extraction/model.py`                         | `Transaction`, `Statement`, `Kind`. Rejects non-`int` money. `as_dict()` is the one JSON form; `comparison_key()` says when two rows are the same row                                                                                       |
| `extraction/money.py`, `dates.py`, `kinds.py` | `Decimal` string to signed cents; year inference (Dec to Jan); the kind-rule table                                                                                                                                                          |
| `extraction/extract.py`                       | `read_pdf()`: opens a PDF once, refuses a missing text layer, returns words and plain text lines. pdfplumber and PyMuPDF engines, line clustering. The only place `float` is allowed (PDF geometry)                                         |
| `extraction/anz.py`                           | The ANZ parser. Column positions come from each page's header row                                                                                                                                                                           |
| `extraction/issuers.py`                       | The `Issuer` interface (parse, what a dated line looks like, which totals must be present) and the `ISSUERS` registry; the checks read their layout facts from here (`dated_line` is its own pattern, not the parser's, and a test pins it) |
| `extraction/reconcile.py`                     | The five independent checks and `ReconciliationReport`                                                                                                                                                                                      |
| `statements/services.py`                      | `parse_pdf()` and `extract_and_reconcile()`: what views and commands call                                                                                                                                                                   |
| `statements/management/commands/`             | `extract_statement`, `compare_statement_engines`, `probe_statement`                                                                                                                                                                         |
| `statements/probe.py`                         | The layout probe behind `probe_statement`: run it first for any new statement format                                                                                                                                                        |
| `statements/tests/`                           | A synthetic statement generator (reportlab) and every test                                                                                                                                                                                  |

## Rules

- **Money is integer cents.** Parse with `Decimal` from the original string; never `float` anywhere in the money path
  (`tests/test_no_float.py` fails if one appears). Store as integer columns when persisted.
- **Sign:** positive increases the balance owed (purchase, fee, interest); negative decreases it (payment, refund,
  credit). Normalised whatever the statement shows (ANZ uses a `CR` suffix).
- **Never deduplicate.** Two identical $4.50 coffees on the same day are both real.
- **No OCR, no LLM, no network.** A page that is an image or outlined shapes with no text stops with `NoTextLayerError` (a border or rule alone
  does not).
- **Nothing is dropped silently.** Every line the parser does not turn into a row is logged in `statement.skipped` with a
  reason. Dated lines that look like rows but fail to parse are logged as `UNPARSED` and fail the coverage check.
- **Two dates per row:** `date` is the date processed (what the balance chain and the statement period use);
  `transaction_date` is the date of the transaction, which can be before the period starts.
- **Cards:** the PDF only gives each row's last four card digits (`card_last4`). Who they belong to is app data.
- **Engines:** pdfplumber (MIT) is the engine. PyMuPDF is **AGPL**, so it is a dev-only comparison tool (`Pipfile`
  `[dev-packages]`); app code must not import it. Agreement between engines is a weak signal, never proof.

## The five checks (`extraction/reconcile.py`)

They read only the `Statement` and the plain text lines of each page (`extract_text()`), never the parser's own counts.
Each returns pass/fail plus the offending row indices.

1. **`balance_chain`**: previous balance + amount = this row's balance. Names the exact wrong row.
2. **`statement_arithmetic`**: opening balance + sum of rows = closing balance.
3. **`declared_totals`**: debits, interest and credits by kind match what the statement states on page 1. **All three
   must have been read**: a total that is missing or unreadable fails the check (it is also logged in
   `statement.warnings`), because there would be nothing to compare that sum against. The parser reads each figure across
   word boundaries, so `$ 999,999.00` is the same as `$999,999.00`.
4. **`coverage`**: every line in the page text that starts with a date is a parsed row or a logged skipped line, and every
   parsed row has such a line.
5. **`row_sanity`**: date within the period, non-zero amount, non-empty description, at most 2 decimals, rows in page
   order, and the structured fields agree with the row's own source text (the amount and balance are the row's last two
   figures, as whole numbers, in that order; the description's words appear in order; the date is the row's first word).

## What the product flow needs from extraction (phase 03)

All pure code in `statements/extraction/`, so the checks and the parser still have no Django import.

- **`identify_issuer(text_lines)`** (`issuers.py`) returns the registered issuer whose page-1 markers are all present, or `None`
  (the upload is refused as `unsupported_format`). Each `Issuer` has an `identifies()` method; ANZ's markers are the period line and the five summary labels.
- **Kind confidence** (`kinds.classify_with_confidence`): a debit that matches no rule is a purchase and is _not_ a guess; a
  credit that matches no rule (refund? payment? bank credit?) is. The parser sets `Transaction.kind_needs_review` on those, which is what kind review (C6) asks a person to confirm.
- **Unmatched lines**: the `coverage` check returns `unmatched_lines` (page, index into that page's plain text lines, text): the
  PDF lines that look like rows and that no row accounts for. A person adds a row by picking one.
- **`StatementHeader` and `statement_from_rows(header, rows)`** (`reconcile.py`) rebuild a `Statement` from stored values so
  the five checks run again without the PDF. The header keeps only deliberately skipped dated lines; a dated line the parser
  could not read is _not_ kept, so after a rebuild it is an unmatched line (still failing coverage until a row is added from it).
- **`align_to_text_lines`** gives every row the index of its line in the PDF's plain text (the parser's own index is in its clustering of words). Rows a person adds are positioned by the same index, so the page-order check treats both alike.
- **`PARSER_VERSION`** (`extraction/__init__.py`) is stored on each statement. Bump it when a parser or check change could read a statement differently.

## Commands

From `backend/` (needs `backend/.env`; no database is touched):

```bash
pipenv run python manage.py extract_statement ../private/statements/x.pdf --out ../out/x.json [--engine pdfplumber|pymupdf] [--verbose]
pipenv run python manage.py compare_statement_engines ../private/statements/x.pdf
pipenv run python manage.py probe_statement ../private/statements/
```

`extract_statement` exits 0 only if every check passes, 1 if a check fails, 2 if the engine is not installed (PyMuPDF is
dev-only, so `--engine pymupdf` and `compare_statement_engines` say so in the production image) and 3 if a page has no text
layer. These are `CommandError` return codes, so code calling `call_command` can catch them. Default output
is counts, totals in cents and check results; `--verbose` adds descriptions. The JSON file always contains descriptions.

## Private data

Real statements and anything produced from them never get committed: keep them in `private/statements/` and write output
to `out/` (both, and every `*.pdf` and `*.csv`, are in `.gitignore`). Fixtures are generated from invented data
(`tests/synthetic.py`).

## Tests

`pipenv run pytest statements` (no database needed). Real-statement tests are marked `real` and skipped unless
`STATEMENT_DIR` points at a folder of PDFs:

```bash
STATEMENT_DIR=../private/statements pipenv run pytest statements
```

- **Golden:** the synthetic statement extracts to exactly the expected rows and passes every check, on both engines.
- **Mutation:** digit change, ×10 decimal shift, dropped row, duplicated row, swapped rows, flipped sign, edited
  description and edited date, applied to every row, must each fail reconciliation. A mutation that passes is a
  validation gap. The same sweep runs on real statements.
- **Twins:** two identical same-day rows both survive.
- **Edges** built from hand-made words: `CR` split across two words, an amount or balance split mid-number
  (`$45.` + `90`, also as a PDF), wrapped descriptions (also across a page break),
  an unparseable row, a reference code in the right margin.

## Adding another bank

Run `probe_statement` on two or three of its statements first and write the answers down (layout, wrapping, credit
style, totals, date format). Then add a parser next to `anz.py` that returns a `Statement` and register it in `ISSUERS`
(`extraction/issuers.py`). The checks and the services don't change; add a synthetic generator and the same golden and mutation tests for it.

## The product flow (phase 03)

The extraction core above is wrapped by the models and services in `statements/models.py` and `statements/services.py`. Every service is one transaction, scoped through `groups_for_user` (another person's statement is a 404), and no error or log carries statement text.

### Models

- **`Statement`** (UUID id): `group`, `owner` (denormalised, for the per-owner file constraint), `status` (`in_review` → `verified` → `assigning` (phase 04) → `finalised` (phase 05)), the header (issuer, `account_last4`, period, opening and closing balance, `declared_totals`, deliberately `skipped_lines`; due date and minimum payment are reference only and not read yet), `fingerprint` (SHA-256 of the file), the private `pdf`, `text_lines` (the PDF's plain text, which the checks compare rows with), `parser_version`, `checks` (the last report, each check also naming its row ids), `corrections_count`, `verified_at` and `version` (optimistic concurrency). Unique `(owner, fingerprint)` (D1) and `(group, account_last4, period_start, period_end)` (D2).
- **`StatementRow`**: position, both dates, description, `amount_cents`, `balance_cents`, `kind`, `kind_needs_review`, `card_last4`, and where it came from (`page`, `line_index`, `source_text`, `origin` parsed or added).
- **`Correction`**: action (`edit`, `add`, `remove`, `total`, `kind` = a confirmed guess), field, before, after, actor, time. Deleted with the statement.
- **`UploadAttempt`**: every upload (also refused ones) and every discard or replace, with file name, size, fingerprint, result, reason code and pass/fail per check. No statement content.
- **`StatementParticipant`**: `member` is `PROTECT`, which is what makes phase 02's `member_in_use` fire.

PDFs are stored by `statements/storage.py` under `PRIVATE_MEDIA_ROOT` with a random name; they have no URL.

### Services

- **`ingest(group, upload, actor, replace=None, confirm_account=False)`**: size and `%PDF-` bytes, page count and encryption (`pdfinfo.check_pdf`), text layer, issuer, parse, the five checks, then duplicates (D1), same period (D2) and the account (S2: 409 `account_changed` {current, new} unless `confirm_account`). It stores the rows and the PDF and is `verified` only if every check passes and no row has a guessed kind; otherwise `in_review`. A refused file is not kept; its attempt is logged. Refusals: 400 `not_pdf`, `too_large`, `too_many_pages`, `encrypted`, `no_text_layer`, `unsupported_format`; 409 `duplicate_file`, `same_period` (with `canReplace`), `group_archived`. `create_from_extraction` is the part after reading, which tests use to store a deliberately damaged statement.
- **Corrections** (`edit_row`, `add_row`, `remove_row`, `set_declared_total`, `confirm_kinds`): each takes the `version` the person saw (409 `stale` otherwise), is refused once the statement is verified (409 `statement_locked`; `statement_finalised` after that), writes `Correction` rows, rebuilds the statement from the stored rows and runs all five checks again against the **stored PDF text**. An edit keeps the row's source text, so a value that disagrees with the PDF keeps failing row sanity; `add_row` can only bind a new row to one of the PDF lines coverage reported as unmatched; `set_declared_total` only fills a total the parser could not read.
- **Archived groups are read-only:** every statement write (corrections, participants, reprocess) is refused with 409 `group_archived`; only discarding, to clean up, is still allowed.
- **`reprocess(statement, actor, version)`**: re-reads the kept PDF with the current parser; only while in review, with the `version` the person loaded (409 `stale` otherwise), and the corrections so far are dropped (the history line says how many).
- **`set_participants`**: verified statements only, any of the group's members (inactive too), at least one, `version` checked.
- **`discard`**: deletes the rows, corrections, participants and the file (after commit) and keeps a history line; finalised statements can't be discarded. Replacing a statement is `ingest(…, replace=old)`: the old one is discarded in the same transaction.

When a statement becomes verified it calls `groups.services.record_verified_statement`: the first verified statement sets the group's account, a confirmed different account switches it, and each card seen for the first time becomes a `GroupCard` that asks each time until a person answers (K2). The account's own digits are payments and credits, never a card (K4). See [groups.md](groups.md).

### API

Under `/api/v1/`, signed in; another person's group, statement, row, PDF or history is a 404. Writes carry the `version` the person saw and answer with the new `StatementDetail`; 409 `stale` means reload.

| Method and path                                                                   | Result                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST groups/{id}/statements/` (multipart `file`, `replaces?`, `confirmAccount?`) | 201 `StatementDetail`. 400 `code`: `not_pdf`, `too_large`, `too_many_pages`, `encrypted`, `no_text_layer`, `unsupported_format`. 409 `code`: `duplicate_file` {statementId}, `same_period` {statementId, canReplace}, `account_changed` {current, new}, `group_archived`. 404 if `replaces` isn't a statement of this group |
| `GET groups/{id}/statements/`                                                     | paginated `Statement` list                                                                                                                                                                                                                                                                                                  |
| `GET groups/{id}/upload-attempts/`                                                | paginated history (newest first)                                                                                                                                                                                                                                                                                            |
| `GET statements/{id}/`                                                            | `StatementDetail`                                                                                                                                                                                                                                                                                                           |
| `GET statements/{id}/rows/`                                                       | every row, not paginated (bounded by the page limit)                                                                                                                                                                                                                                                                        |
| `PATCH statements/{id}/rows/{rowId}/`                                             | `version` and any of `date`, `description`, `amountCents`, `balanceCents`, `kind`                                                                                                                                                                                                                                           |
| `POST statements/{id}/rows/`                                                      | `version`, `page`, `lineIndex` (one of `unmatchedLines`), `date`, `description`, `amountCents`, `balanceCents`, `kind`, `transactionDate?`, `cardLast4?`; 201                                                                                                                                                               |
| `DELETE statements/{id}/rows/{rowId}/`                                            | body `{version}`                                                                                                                                                                                                                                                                                                            |
| `PATCH statements/{id}/`                                                          | `version`, `declaredTotals` (only totals the parser could not read)                                                                                                                                                                                                                                                         |
| `POST statements/{id}/confirm-kinds/`                                             | `version`, `rowIds`                                                                                                                                                                                                                                                                                                         |
| `PUT statements/{id}/participants/`                                               | `version`, `memberIds`. 409 `statement_not_verified`, `statement_finalised`                                                                                                                                                                                                                                                 |
| `POST statements/{id}/reprocess/` (`version`)                                     | `StatementDetail` (in review only)                                                                                                                                                                                                                                                                                          |
| `DELETE statements/{id}/`                                                         | 204; 409 `statement_finalised`                                                                                                                                                                                                                                                                                              |
| `GET statements/{id}/pdf/`                                                        | the PDF as a download                                                                                                                                                                                                                                                                                                       |

A correction is 409 `statement_locked` once the statement is verified and `statement_finalised` after that. `Statement`: `id, groupId, status, issuer, accountLast4, periodStart, periodEnd, openingBalanceCents, closingBalanceCents, rowCount, correctionsCount, verifiedAt, createdAt`. `StatementDetail` adds `declaredTotals, version, parserVersion`, `checks` (`name, passed, detail, rowIds, unmatchedLines`), `unmatchedLines` (page, lineIndex, text: the PDF lines no row accounts for), `kindReviewRowIds`, `participantIds`, `corrections` (`id, rowId, action, field, before, after, actorName, at`) and `warnings` (an overlapping period, D3). Upload attempts: `id, fileName, size, result, reasonCode, checksSummary, statementId, at`. Uploads are limited per person to `DJANGO_THROTTLE_UPLOADS` (10/minute).

`pdfminer` and `pdfplumber` log at WARNING (`config/settings.py`): at DEBUG they print the text of the PDF.

## Frontend (phase 03)

- `features/statements/types/statement.ts`; `features/statements/services/statement.service.ts` validates every response (money must be whole cents, kinds and statuses must be known) and reads every page of the paginated lists. Uploads are multipart; the kept PDF is fetched as a blob with the person's sign-in (never a link). Card calls are in `group.service.ts`. Fakes: `test/mocks/statementService.ts`.
- `features/statements/stores/statements.ts` holds a group's statements and history and the open statement with its rows. Every write sends the `version` of the statement on screen and applies the whole `StatementDetail` the backend answers with, then reads the rows again; a 409 `stale` reloads the statement and says so. A refused upload throws `UploadRefused` carrying the code and what the next step needs (the existing statement, `canReplace`, the two accounts). `statementErrorMessage` words every code. Cleared when the signed-in account changes. The group's cards are in `features/groups/stores/groups.ts` (`loadCards`, `updateCard`).
- Upload and review screens (T6): `features/statements/views/StatementUploadView.vue` (`/create/:id/files`, the files step of the new-statement journey that starts from the bottom nav's Create button) reads the chosen file, then opens `features/statements/views/StatementView.vue` (`/statements/:id`). A refusal that asks a question keeps the file and asks it: `same_period` shows `ReplaceDialog` (replace only offered when `canReplace`), `account_changed` shows `AccountSwitchConfirm`, `duplicate_file` offers the existing statement; any other refusal is an inline message. The review screen lists the five checks (`CheckList`), each flagged row with the PDF's own line (`RowTable`, edited in `RowEditor`), the PDF lines no row covers (`UnmatchedLines`, added as rows), guessed kinds to confirm (`KindReview`), declared totals to type in when the parser couldn't read them (`DeclaredTotalsForm`), re-read and discard. Every correction applies the whole detail the backend returns, so the checks shown are always the backend's. Money is typed and shown through `shared/utils/money.ts` (whole cents, never floats).
- After verification (T7): `StatementView` also shows `StatementSummary` (totals by kind), `ParticipantPicker` (active members pre-ticked, at least one; saved through `setParticipants`, rendered only once the group's members have loaded), `NewCardsPrompt` for cards not yet confirmed (shared / one member's own / ask each time; **Skip saves "ask each time"**, so a prompt is never shown twice), the `CorrectionLog`, and **View the PDF**: the kept file is fetched with the person's sign-in and opened from a temporary object URL (revoked after a minute), never a public link. `GroupView` has a Statements section (`StatementList`, an Upload button, a collapsible `UploadHistory` that includes refused attempts) and a Cards section (`features/groups/components/CardList`, with the group's account last four digits).
