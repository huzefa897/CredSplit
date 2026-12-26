# CredSplit roadmap

The high-level source of truth for what gets built and in what order. Each phase has its own specification in [`docs/phases/`](phases/). Phase boundaries are flexible, above all phase 08: advanced features wait until the core experience has shown that it saves people time.

| Phase                                                                                | Objective                            | Status                                                             |
| ------------------------------------------------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------ |
| Spike ([statements.md](statements.md))                                               | Validate that extraction is feasible | Done                                                               |
| [02 Groups & members](phases/02-groups-and-members.md)                               | Who shares the expenses              | In review ([PR #6](https://github.com/huzefa897/CredSplit/pull/6)) |
| [03 Statement processing](phases/03-statement-processing.md)                         | What transactions exist              | In progress                                                        |
| [04 Transaction assignment](phases/04-transaction-assignment.md)                     | Who owns each transaction            | In review                                                          |
| [05 Expense calculation & reporting](phases/05-expense-calculation-and-reporting.md) | How much everyone owes (**MVP**)     | Drafted                                                            |
| [06 Smart categorisation](phases/06-smart-categorisation.md)                         | Reduce manual effort                 | Drafted                                                            |
| [07 Production readiness](phases/07-production-readiness.md)                         | Prepare for public usage             | Drafted                                                            |
| [08 Advanced features](phases/08-advanced-features.md)                               | Expand product capabilities          | Not committed                                                      |

Statuses: **Done** (built and merged), **In review** (built, PR open), **Specified** (product spec, technical design and tickets written), **Drafted** (product spec only), **Not committed** (a menu of ideas, not a plan).

## Phases

**02 Groups & members.** Who shares a credit card's expenses: groups owned by one person, members that are names only (open to being linked to accounts later), the owner as a member by default, an equal split for combined expenses, and the participants of each statement chosen per statement. Finalised statements are never rewritten when members change. _Deliverable:_ a person can create and manage an expense group that is ready to receive statements.

**03 Statement processing.** Upload statement PDFs into a group; identify supported formats; use the spike's extraction engine ([statements.md](statements.md)); extract metadata and transactions; reconcile them with the five checks; review and correct what the parser got wrong (every correction recorded, no override); detect duplicate uploads; choose the statement's participants; set per-card defaults; keep processing history. _Deliverable:_ a complete, verified list of transactions ready for assignment.

**04 Transaction assignment.** Faster than a spreadsheet: transaction cards, swipe or one-click assignment, keyboard shortcuts, assignment to a member, to the combined group or by shares, categories independent of ownership, bulk assignment, undo, skip and revisit, autosave, live progress, and confirming card-default suggestions.

**05 Expense calculation & reporting (MVP).** Individual and combined expenses; totals from the stored share lines, using phase 04's `split_cents` (deterministic rounding to the cent); refunds, card payments, fees and interest; member and category breakdowns; validation of unassigned transactions; finalising statements; export; history. _Deliverable:_ upload, reconcile, assign and split, end to end.

**06 Smart categorisation.** Merchant name normalisation; remember categories and owners; recurring transactions; merchant rules; suggestions to accept, reject or bulk-approve; learn from corrections. Historical patterns and deterministic rules first, not AI.

**07 Production readiness.** Hardening, proving and operating what earlier phases built: authorisation and data isolation tests, secure PDF storage, retention and deletion, audit trails, error recovery, background-processing reliability, performance, accessibility and responsive design, monitoring, end-to-end regression tests, deployment and backups.

**08 Advanced features (not committed).** More statement formats and cards per group; percentage and typed-amount splits (share-based and subset splits shipped in 04); invitations and collaboration (linked member accounts); settlement tracking; recurring expenses; comparisons, trends and budgets; multi-currency; PWA. Each item is ranked and specified only when the core flow has shown it is needed.

## Rules for every phase

- **Security, financial accuracy and tests are built into every phase.** Server-side access checks, integer cents, no row deduplication, private data kept out of logs and the repository, and tests written first ship with each phase. Phase 07 hardens and proves them; it doesn't introduce them.
- **One branch and one PR per phase.** A phase is built on `feature/phase-NN-<name>`, branched from `origin/main`, and ends in one PR against `main` (never `prod`). Work is committed per ticket so the PR reads in steps.
- **Every phase spec opens with its status, then has the same nine sections:** objective and scope, user stories, business rules, functional requirements, edge cases, acceptance criteria, out of scope, open questions, and definition of done.
- **The technical design and tickets are written when a phase starts**, not in advance. Phase 03 has them already because it is next; phases 04 to 08 deliberately don't.
- **Decisions already made are fixed.** A later phase builds on the rules of the earlier ones (for example, suggestions never apply themselves, and a statement is verified only when all five checks pass).
- **Docs move with the code.** A phase updates its own doc under `docs/` and this table in the same change.
