# Phase 05: Expense calculation & reporting (MVP)

**Status:** Drafted (product spec only; the technical design and tickets are written when the phase starts). Roadmap: [roadmap.md](../roadmap.md). Decisions from phases 02 to 04 are fixed.

**Deliverable:** upload, reconcile, assign and split, end to end.

## Objective and scope

An accurate statement of how much each member owes, and a closed record of it.

In scope: individual and combined totals; equal split; rounding; refunds, payments, fees and interest; per-member and per-category breakdowns; validation of unassigned work; finalising; export; history.

## User stories

1. I see, for a statement, each participant's total: their own transactions plus an equal share of Combined.
2. I see the split of each Combined transaction, and the cents that were rounded.
3. I see refunds reduce what the right person owes.
4. I see that card payments were left out of what's owed, and who fees and interest were assigned to; I can reassign fees and interest before finalising.
5. I see spending by category, overall and per person.
6. I'm told exactly what's blocking finalising (unassigned, skipped or suggested rows).
7. I finalise the statement after a confirmation, and it can no longer change.
8. I export a summary (to share with the people I split with).
9. I open any past statement and see the same numbers.

## Business rules

- C1. **Integer cents everywhere.** No floating point. Every share is a whole number of cents.
- C2. A transaction's amount is divided by its stored **shares** (phase 04): a single owner holds all shares, **Combined** is one share each among the statement's participants. Phase 05 reads the `ShareLine`s and calls `split_cents`; it never recomputes shares.
- C3. **Rounding:** a Combined amount that doesn't divide exactly leaves remainder cents. They're distributed one cent each, in a fixed participant order (stable per group, e.g. member creation order), so results are deterministic and repeatable. The shares always sum to the exact amount. The same rule applies per transaction, not per statement total, and the per-transaction split is shown.
- C4. **Refunds** are negative amounts with the owner and category of the purchase they reverse (phase 04, A7). A refund reduces the owner's total. A refund assigned to Combined is split like any Combined row.
- C5. **Payments to the card** (the person paying the bill) are not expenses. They're excluded from "owed" totals and shown separately as "payments received on the account". They never change anyone's share. Other credits that aren't refunds (e.g. cashback or a reversed fee) are not payments: they're assigned like any row and reduce their owner's share.
- C6. **Fees and interest** are rows like any other (kind fee/interest). They're assigned to an owner or Combined like any row. They get no suggestion of their own: suggestions come only from card defaults (phase 04, A5). They're reported in their own category, "Fees & interest", so they're visible.
- C7. **Validation before finalising:** no unassigned, skipped or suggested transactions; all rows have an owner who is a participant; all five phase 03 checks still hold; totals recomputed from the stored rows match the statement's declared totals. If anything fails, finalising is blocked and the reasons are listed.
- C8. **Finalising** freezes: the rows, owners, categories, participants, treatment choices and the computed totals. It records who and when. Participant names still follow renames (phase 02, M2). A finalised statement can't be edited, re-assigned, replaced (phase 03, D2) or discarded (phase 03, R2).
- C9. **Finalising is permanent** in this phase, as phase 02 (H1) and phase 03 (D2, R2) assume. Reopening is an open question below; adopting it would need its own rules and would relax those.
- C10. **The totals are calculated on the server.** The client never sends a total.
- C11. Total checks: the sum of all members' shares plus the excluded payments (signed, so negative) equals the statement's net movement (closing minus opening balance). A mismatch is an internal error and blocks finalising, never shown as a result.

## Functional requirements

- FR1. Statement summary page: each participant's total, Combined total, grand total, with drill-down to the transactions behind each number.
- FR2. Combined split view: per-transaction shares and the cents distribution.
- FR3. Category breakdown (table and chart): overall, per person, with Combined shown separately and as shares.
- FR4. Treatment panel: payments shown as excluded from "owed" (C5), fees and interest shown with their owners, reassignable until finalising (C6).
- FR5. Finalise flow: a checklist of blockers, a confirmation that says what will be frozen, then done.
- FR6. Export: a printable summary (PDF) and a spreadsheet file (CSV) with per-person totals and every transaction. Exports contain private financial data and are generated on demand and not stored.
- FR7. History: a list of the group's statements with period, status, per-person totals, and the previous numbers unchanged.
- FR8. Everything calculated from the same stored data, so the screen and the export always agree.

## Edge cases

- A Combined transaction with one participant.
- A negative total for a member (more refunded than spent).
- Odd cents with 3 participants.
- A statement of only credits.
- A participant added after assignments started.
- A refund larger than its purchase.
- A refund in a different category than its purchase.
- A statement with a very large number of transactions.
- Export of names with special characters.
- Comparing a statement finalised under old rounding rules to a later one (rules are versioned, so old statements never recompute).

## Acceptance criteria

- For every finalised statement, the sum of member totals plus excluded items reconciles to the statement's net movement, to the cent.
- Odd-cent Combined splits are deterministic and tested with 2, 3, 4 and 7 participants.
- Finalising is impossible while any blocker exists, and impossible to bypass.
- A finalised statement's numbers never change, even if rows, members or rules change later.
- The export's numbers equal the screen's.
- Cross-user access is a 404.

## Out of scope

Unequal and percentage splits; settling up and recording who has paid whom; budgets; analytics across months; multi-currency; sending exports by email.

## Open questions

Each has a proposed default so nothing blocks the roadmap.

- Should "reopen" exist at all? Default: no, finalise is permanent (C9). If it's added later, it's recorded with a reason, and the rules it relaxes (phase 02 H1, phase 03 D2 and R2) are rewritten with it.
- Export formats: PDF and CSV both (default), or one?
- Should the rounding extra cent rotate between statements to be fair? Default: no; fixed order, keep it simple.

## Definition of done

- The `CLAUDE.md` checks pass on both sides.
- Every rule above (C1 to C11) has a test, written test-first, including the odd-cent splits for 2, 3, 4 and 7 participants.
- Security, financial accuracy and tests are built in, as for every phase ([roadmap.md](../roadmap.md#rules-for-every-phase)).
- The reconciliation to net movement holds on a real finalised statement, and the export matches the screen.
- A real statement has been taken from upload to export in the browser against the real backend.
- Docs are updated in the same change, and the PR describes its migrations and their rollback.
