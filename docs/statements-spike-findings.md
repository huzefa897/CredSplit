# Statement extraction spike: findings

The record of the spike that produced the `statements` app ([statements.md](statements.md) says how the app works now).
The spike ran as a standalone package and has since been moved into `backend/statements/`; commands below are the
current ones, run from `backend/`.

Spike: turn a credit card statement PDF into validated, structured transactions.

**Status: Phases 0-5 complete. Phase 6 skipped (no CSV provided). See "Results" and "Recommendations" at the end.**

This file contains no real data: no names, addresses, account or card digits, merchants or amounts.
Positions are in PDF points (A4 page, 595 × 842, origin top-left as pdfplumber reports `top`).

## Inputs probed

| File (in `private/statements/`, gitignored) | Pages | Statement period (dd/mm) | Transaction rows |
| ------------------------------------------- | ----- | ------------------------ | ---------------- |
| `2026-06-03.pdf`                             | 4     | 04/05 – 03/06            | 77               |
| `2026-07-05.pdf`                             | 4     | 04/06 – 05/07            | 87               |
| `2026-08-03.pdf`                             | 10    | 06/07 – 03/08            | 51               |
| `2026-09-03.pdf`                             | 4     | 04/08 – 03/09            | 66               |

- Issuer: **ANZ**, product "ANZ Rewards Platinum". One account, currency AUD. No CSV export (Phase 6 is skipped).
- Command: `pipenv run python manage.py probe_statement ../private/statements/`. It prints counts only. The detailed dump with real text goes to
  `private/probe-output/<file>/`, which is gitignored: `summary.json`, `page1_words.tsv`, `lines.txt`, `extract_text.txt`,
  `tables.txt` and `flagged.txt`.
- Producers: three files come from iText 7.1.4 (Fuji Xerox document management). `2026-08-03.pdf` comes from iText 5.5.13.3
  and has a 6-page notice inserted after the statement. The statement pages are laid out the same in all four.

A throwaway check (scratchpad, not committed) parsed the dated rows with the column positions below. For all four
statements it found **0 balance-chain breaks**, **opening balance + sum of rows = closing balance**, and both declared
totals matched to the cent. So the reconciliation strategy below is feasible before any parser is written.

## 1. Page count and encryption

4, 4, 10 and 4 pages. None are encrypted.

## 2. Text layer per page

Every page that has content has a full text layer: 166–3,998 chars per page, one font (MyriadPro-Regular, 8.5 pt for
the rows).

The last page of three files has **0 chars, 0 images and no vector drawing at all**. It is a blank filler page; the
footers say "Page n of 3" even though the PDF has 4 pages. It is not a scanned page, so it doesn't trigger the no-OCR
stop. The probe now reports `blank=True` for these pages and stops only on a page that has content but no text.

## 3. Words and bounding boxes (first page)

Page 1 is the summary page. It has no transactions and is split into two columns: account summary on the left, payment
summary and marketing on the right. Full word list: `private/probe-output/<file>/page1_words.tsv`.

The transaction header (pages 2+) is two lines. Its columns come from these words, identical in every file:

| Column            | Header words                  | Header x0–x1      | Data alignment                                                |
| ----------------- | ----------------------------- | ----------------- | ------------------------------------------------------------- |
| Date processed    | `Date` / `Processed`          | 45.4 – 87.5       | left, x0 = 45                                                 |
| Date of txn       | `Date of` / `Transaction`     | 102.0 – 150.6     | left, x0 = 102                                                |
| Card used         | `Card` / `Used`               | 158.7 – 179.8     | left, x0 = 159 (4 digits)                                     |
| Transaction details | `Transaction Details`       | 192.8 – 271.9     | left, x0 = 193; longest description ends at x1 ≈ 362          |
| Amount ($A)       | `Amount ($A)`                 | 417.2 – 470.6     | **right-aligned at x1 = 470.6**; `CR` follows at x1 ≈ 480     |
| Balance           | `Balance`                     | 520.3 – 552.8     | **right-aligned at x1 = 552.8**                               |

A document reference code sits in the right margin at x0 = 568, outside every column. It can share a row
with a transaction.

## 4. Reading order: `extract_text()` vs `extract_words()`

- On transaction pages, `extract_text()` lines and word clusters (3 pt tolerance on `top`) agree row for row
  (similarity 0.97–1.0).
- The only differences are (a) the right-margin reference code, which `extract_text()` puts on its own line while
  clustering attaches it to the nearest transaction row (its `top` is 1.4 pt off), and (b) page 1, where the two columns
  interleave.
- Both are harmless if columns are assigned by x-range. Anything right of the balance column is ignored, and page 1 is
  read by label, not by row.

## 5. `extract_tables()`

- The default (ruled-lines) strategy finds **no** transaction table: the table has no ruling lines. It only finds the
  small cheque-slip box.
- The text strategy finds one table per page, but the column count changes between months (9, 11, 12 or 13 columns on
  page 2, for the same layout) because descriptions split into extra columns. The cells would need re-merging anyway.

**Word clustering with fixed column x-ranges is more reliable.** Use it and don't use `extract_tables()`.

## 6. Repeating headers, footers and "continued" lines

On every transaction page:

- **Top band** (top < 90): product title, `ACCOUNT NUMBER: …`, and the two-line "Please check this statement…" notice.
- **Column header** (2 lines, at top 219.6/230.6 on page 2 and 104.2/115.2 on page 3+).
- **Page 2 only:** an "Interest Rates" block (3 rate lines) and a "Transaction Details" title above the header.
- **Page 2 bottom:** the cheque/payment slip (top ≥ 659: `Cheque Particulars…`, `Drawer Bank Branch Amount`, `$` lines,
  `Subtotal`, `Notes`, `Coins`, `Total`). It contains the words "Subtotal" and "Total" plus `$` signs. It must be cut off
  by position or by its first line, never parsed.
- **Footer:** `Page n of m` (top 811).
- **After the last row:** `Please refer to the last four digits of your credit card to identify card used.`, then
  `IMPORTANT MESSAGES` and marketing text. This marks the end of the table.
- **No "continued", "carried forward" or "brought forward" lines.** Each page starts straight after its header.

## 7. Wrapped descriptions

**None.** All 281 dated rows across the four statements are single lines. The longest description ends at
x1 ≈ 362, well short of the amount column. The probe's "possible wrapped" flags were all false positives: footer,
cheque-slip and message lines after the last row.

Assumption: merging wrapped lines will be built and unit-tested with synthetic data, as the prompt asks, but real data
never exercises it.

## 8. Running balance column

**Yes.** Every row has a `Balance` (x1 = 552.8). On all four statements, previous balance + amount = this balance for
every row, starting from the page 1 Opening Balance. The last row's balance equals the Closing Balance. So check 1
(balance chain) is available and pinpoints a wrong row.

No row had a negative or credit balance in these four statements, so it's unknown how one would be shown.

## 9. Grouping by cardholder or card

**Not grouped.** Rows from several cards on the one account are interleaved in date order. Each row's `Card Used`
column holds the last 4 digits of the card that made it:

- Two distinct card suffixes appear on purchases (a primary and an additional cardholder).
- Payments and promotional credits carry the account number's last 4 digits.
- There are no per-card subtotals.

The cardholder must come from the card suffix, and mapping suffix → person is outside the PDF.

## 10. How totals are presented

All on page 1, left column, label at x0 = 67 and value to its right at x0 ≈ 260–290:

| Label on statement                         | Meaning                                                          |
| ------------------------------------------ | ---------------------------------------------------------------- |
| `Opening Balance`                          | balance before the first row                                     |
| `Purchases, Cash Advances & Other Debits`  | sum of all positive rows (matched exactly on all 4)              |
| `Interest Charges`                         | interest (0.00 on all 4, so no interest rows were seen)          |
| `Payments & Other Credits`                 | sum of all CR rows: payments, refunds, promotions (matched)      |
| `Closing Balance`                          | opening + debits + interest − credits                            |

The right column has `Due Date`, `Minimum Monthly Payment`, `Available Credit at Statement Date` (the value sits on its
own line, between the two lines of the label) and `Credit Limit`.

- There is **no separate fees total**. Any fee would fall under "Other Debits".
- The statement period is on page 1 as `STATEMENT PERIOD: dd/mm/yy to dd/mm/yy`.
- Rewards points and the minimum-repayment warning table also contain dollar figures. They must not be read as totals.

## 11. Date format and year

Rows use **`dd/mm/yyyy`** with a 4-digit year in both date columns. All 281 rows match this, and no other format
appears. The statement period on page 1 uses **`dd/mm/yy`**.

The year is on every row, so year inference isn't needed for these statements. It will still be implemented and tested
(Dec→Jan) as the prompt asks, for formats without a year.

**Edge case:** the *date of transaction* can be **before the statement period start**. For example, a row processed on
the first day of the period can be dated 1–3 days earlier. The *date processed* was always inside the period. So the
row-sanity "date within period" check must use the processed date. The model needs both dates (see the schema proposal
below).

## 12. Credits and refunds

There is **one sign style: a `CR` suffix** after the amount. There are no minus signs, no parentheses and no separate
debit/credit columns. Payments, merchant refunds and promotional credits all use it.

**Edge case found:** in 2 of the 8 CR rows, pdfplumber's word splitting yields `$NN.NNC` + `R` instead of `$NN.NN` +
`CR`. The amount and suffix are pulled apart differently. So the parser must join every character in the amount column
x-range (≈ 410–490) **before** parsing. It must not trust word boundaries.

Promotional credits look like ordinary rows. The description is the only way to classify
payment vs refund vs promotion.

## 13. Foreign currency

**None seen.** There are no foreign-currency codes, no "international transaction fee" rows and no FX or
conversion text in any statement. The amount header says `($A)`. How ANZ shows the original currency and the
foreign-transaction fee (as the same row, an extra line, or a separate fee row) is **unknown**, so it's listed below.

## Decisions proposed for Phase 1+ (for review)

- **Engine:** pdfplumber word coordinates, using `extract_words()` for row detection and `page.chars` within column
  x-ranges for the amount, CR and balance cells. Use fixed column bands derived from the header row on each page; if the
  header can't be found, fail loudly. Don't use `extract_tables()`.
- **PyMuPDF** is a comparison engine only. It is **AGPL**, so the hosted app must not depend on it.
- **Table region per page:** from just below the column header to the first of: the `Please refer to the last four
  digits…` line, the `Cheque Particulars` slip line, or the page footer.
- **Reconciliation:** the balance chain (strongest check, pinpoints the row), opening + Σ rows = closing, and
  Σ positive rows = "Purchases, Cash Advances & Other Debits" and Σ CR rows = "Payments & Other Credits" (with interest
  rows added to the debit side once seen). Then coverage and row sanity.

## Schema changes (implemented in Phase 1)

- `Transaction` needs both dates: `date` = **date processed** (what the balance chain and the statement period use) and
  `transaction_date` (date of transaction, optional), because they differ on most rows.
- Add `card_last4` per row (the "Card Used" column). The prompt's optional `cardholder` can't be filled from the PDF;
  only the card suffix can.
- `declared_totals` keys for this issuer: `debits`, `interest`, `credits` (not purchases, payments and fees separately).

## Unresolved unknowns (from Phase 0, still open)

1. How a negative or credit closing balance (overpayment) is shown in the Balance column and on page 1.
2. How foreign-currency rows and the foreign-transaction fee appear.
3. How interest, annual-fee or late-fee rows look. None were present, and interest was 0.00 on all four.
4. Whether a description can ever wrap. None did in 281 rows.
5. Whether a statement can have no transactions, or only one page of them, and what page 2 looks like then.
6. Whether the `$NN.NNC R` split happens with other amount widths. It happened on 2 of 8 CR rows; the char-level read
   makes this moot.
7. Whether the blank trailing page and the inserted notice pages (as in `2026-08-03.pdf`) vary further. The parser
   should only look at pages with a transaction header.

## Results (Phases 1-5)

Commands and output below are from real runs. Counts and results only; no statement text or amounts.

**Real statements** (`pipenv run python manage.py extract_statement <pdf> --out ../out/x.json`), all with exit code 0:

| Statement | Rows | All 5 checks | Opening = previous closing |
| --------- | ---- | ------------ | -------------------------- |
| 06-03     | 77   | PASS         | n/a (first)                |
| 07-05     | 87   | PASS         | yes                        |
| 08-03     | 51   | PASS         | yes                        |
| 09-03     | 66   | PASS         | yes                        |

Dollar figures are left out on purpose: this repository is public and the statements are real.

The statements chain: each opening balance equals the previous statement's closing balance.

**Tests:** `STATEMENT_DIR=../private/statements pipenv run pytest statements` gave **134 passed**; without `STATEMENT_DIR`, 90 pass
and the real-statement tests are skipped. (133 / 89 before the move: the move added one guard test for the new files.)

**Mutation tests** (digit change, x10 decimal shift, drop a row, duplicate a row, swap two rows, flip a sign, edit a
description, edit a date), each applied to **every row**, on the synthetic statement (44 rows) and on all four real
statements: **no mutation passes reconciliation**. Which check catches what (synthetic, count of rows where the check
failed; every mutation is caught by at least one):

| Mutation      | balance_chain | arithmetic | declared_totals | coverage | row_sanity |
| ------------- | ------------- | ---------- | --------------- | -------- | ---------- |
| digit         | 44/44         | 44/44      | 44/44           | -        | 44/44      |
| decimal shift | 44/44         | 44/44      | 44/44           | -        | 44/44      |
| drop a row    | 44/44         | 44/44      | 44/44           | 44/44    | -          |
| duplicate     | 44/44         | 44/44      | 44/44           | 44/44    | 44/44      |
| swap two rows | 43/43         | -          | -               | -        | 43/43      |
| flip a sign   | 44/44         | 44/44      | 44/44           | -        | -          |
| description   | -             | -          | -               | -        | 44/44      |
| date          | -             | -          | -               | -        | 44/44      |

Reading the table:
- **Money errors are caught by 3-4 independent checks.** The balance chain also names the exact row (tested for every
  row: a changed amount is reported at that row; a dropped row at the row after the gap).
- **Swapping two rows is not an arithmetic error** (the sums don't change). It is caught by the balance chain and by the
  row-order check. A statement without a running balance would rely on the row-order check alone.
- **Description and date edits are caught by one check only** (fields must agree with the row's own source text). That
  check was added after I found, by reading my own checks, that these mutations would otherwise pass. It only protects
  against edits made *after* parsing, not against a parser that reads a description wrongly in the first place; the
  money checks don't cover descriptions at all. See "Unresolved".

**Twin test:** two identical $4.50 same-day rows both survive on both engines and pass every check; dropping one of them
is caught.

**Engine comparison:** pdfplumber and PyMuPDF produced identical rows (date, amount, balance, card, description, kind) on
all four real statements and on the synthetic one. This is a weak signal only. It tells us nothing about errors both engines
share, which is why reconciliation, not agreement, is the proof.

**Other behaviour checked:** a statement with a wrong declared total exits 1; an image-only PDF stops with exit 3 and
"OCR is out of scope"; default output contains no descriptions (grep of a real run for merchant words found none).

**Found in PR review after the move:** a partial set of declared totals passed reconciliation, and a summary figure whose
`$` was a separate word from its digits (`$ 999,999.00`) was silently skipped, so printed totals that contradicted the
rows passed all five checks and the command exited 0. Fixed: every expected total is now required, figures are read across
word boundaries, and an unreadable figure fails the check instead of crashing the parser. Covered by
`tests/test_summary_totals.py`.

**Bugs the tests caught in my own code during the spike:** the fee rule missed "OVERSEAS TRANSACTION FEE"; `anz.py` used
`float` for column positions (the no-float test flagged it; geometry types now live in `extract.py`).

## Recommendations for the app

- **Extraction engine: pdfplumber.** It is MIT licensed, and word coordinates with fixed column bands read all 281 real
  rows exactly. PyMuPDF gave identical output, but it is AGPL, so the app must not depend on it if it is ever hosted for
  others. Keep it, if at all, as a dev-time comparison tool (it is an optional extra here).
- **Reconciliation method: the five checks as built, in this order of strength:** (1) balance chain, (2) opening + rows =
  closing, (3) declared totals, (4) coverage against raw page text, (5) row sanity. The app should **refuse to import a
  statement unless all pass**, and show the user the failing row indices. Never auto-correct.
- **Coverage uses `extract_text()` lines, not the parser's output.** This is what catches a row the parser silently lost.
  Keep it independent of the parser.
- **Treat each issuer as its own parser** behind the small `Parser` protocol. Column bands are read from each page's
  header row, so small layout shifts are tolerated; a changed header makes the page "ignored" and coverage fails loudly.
- **Porting into the template (done):** the Django-free core lives in `backend/statements/extraction/`; `services.py` and
  the management commands wrap it. When `Transaction` rows get persisted, use integer-cent columns
  (`BigIntegerField`), never `DecimalField` or `FloatField`.

## Edge cases seen

- Date of transaction before the statement period start (handled: `date` is the processed date).
- `$NN.NNC` + `R` word split on credit rows (handled: amount column is joined without separators; unit-tested).
- Right-margin document reference codes that can share a row with a transaction (ignored by column band).
- Payment slip at the bottom of page 2 containing "Subtotal", "Total" and `$` lines (cut off by its first line).
- Blank trailing pages, and an inserted multi-page notice (ignored: no transaction header, logged).
- Several cards interleaved in one table (kept as `card_last4`).
- The balance column starts at different x positions as balances grow wider (columns split on the right edge, not the left).

## Unresolved unknowns

(Phase 0 items 1-7 above are all still open; none of the four statements exercised them.) In addition:

1. **Phase 6 not done:** no CSV export was provided, so there is no independent cross-check of the PDF values against
   the bank's own data. The balance chain is internal to the PDF. It is strong (it ties every row to the printed running
   balance), but a *PDF* that disagrees with the bank's data would pass.
2. **Wrapped descriptions, page-spanning rows, foreign-currency rows, fee/interest rows and negative balances are tested
   only with synthetic or hand-built data.** The real statements never contained them, so the parser's handling of them
   is unproven against real ANZ output.
3. **Descriptions are not independently validated.** Money is. A wrongly-read description (for example a character
   dropped from a merchant name) is not caught by any reconciliation check. If descriptions matter for splitting, the CSV
   cross-check in Phase 6 is the way to cover them.
4. **Four statements from one account and one period run** (2026-05 to 2026-09). Another card product or ANZ layout
   change could break the layout assumptions; the failure mode is a loud reconciliation failure, not wrong data.
5. **Core size:** `extraction/` (the parsing and the checks) is about 600 non-blank, non-comment lines, at the target.
   With `services.py` and the three management commands it is about 750. (The standalone spike was about 540 without its
   CLI, before the template's 100-column Ruff wrapping.)
