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
