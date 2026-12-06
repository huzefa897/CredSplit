# CredSplit roadmap

The high-level source of truth. Each phase gets its own specification in `docs/phases/`, written when the phase is planned (objective, user stories, business rules, requirements, edge cases, acceptance criteria, out of scope, technical design, tickets, definition of done). Phase boundaries are flexible, above all phase 08: advanced features wait until the core experience has shown that it saves people time.

| Phase                              | Objective                            | Status                                          |
| ---------------------------------- | ------------------------------------ | ----------------------------------------------- |
| Spike                              | Validate that extraction is feasible | Done                                            |
| 02 Groups & members                | Who shares the expenses              | Built ([spec](phases/02-groups-and-members.md)) |
| 03 Statement processing            | What transactions exist              | Planned                                         |
| 04 Transaction assignment          | Who owns each transaction            | Planned                                         |
| 05 Expense calculation & reporting | How much everyone owes (**MVP**)     | Planned                                         |
| 06 Smart categorisation            | Reduce manual effort                 | Planned                                         |
| 07 Production readiness            | Prepare for public usage             | Planned                                         |
| 08 Advanced features               | Expand product capabilities          | Not committed                                   |

Security, permissions, financial accuracy and automated tests are built into every phase; phase 07 hardens them, it doesn't introduce them.

## Phases

**03 Statement processing.** Upload statement PDFs; identify supported formats; use the spike's extraction engine ([statements.md](statements.md)); compare engines and resolve discrepancies; extract metadata and transactions; reconcile against statement totals; review uncertain extractions; detect duplicate uploads; keep processing history. _Deliverable:_ a complete, verified list of transactions ready for assignment. A statement chooses its participants from the group's members when it is set up ([groups.md](groups.md#statement-participants)).

**04 Transaction assignment.** Faster than an Excel sheet: transaction cards, swipe or one-click assignment, keyboard shortcuts, assign to a member or to the combined group, categories independent of ownership, bulk assignment, undo, skip and revisit, autosave, live progress.

**05 Expense calculation & reporting (MVP).** Individual and combined expenses; equal split of shared expenses; rounding; refunds, repayments, fees and interest; member and category breakdowns; validation of unassigned transactions; finalising statements; export; history. _Deliverable:_ upload, reconcile, assign and split, end to end.

**06 Smart categorisation.** Merchant name normalisation; remember categories and assignments; recurring transactions; merchant rules; suggestions to accept, reject or bulk-approve; learn from corrections. Historical patterns and deterministic rules first, not necessarily AI.

**07 Production readiness.** Authentication and authorisation hardening, data isolation, secure PDF storage, retention and deletion, audit trails, error recovery, background-processing reliability, performance, accessibility and responsive design, monitoring, end-to-end regression tests, deployment.

**08 Advanced features (not committed).** More statement formats and cards per group; custom, percentage and subset splits; invitations and collaboration (linked member accounts); settlement tracking; recurring expenses; comparisons, trends and budgets; multi-currency; PWA.
