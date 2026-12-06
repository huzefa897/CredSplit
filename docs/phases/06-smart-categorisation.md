# Phase 06: Smart categorisation

**Status:** Drafted (product spec only; the technical design and tickets are written when the phase starts). Roadmap: [roadmap.md](../roadmap.md). Decisions from phases 02 to 05 are fixed.

## Objective and scope

Each month's statement takes less effort than the one before.

In scope: merchant normalisation; remembering categories and owners; recurring transactions; merchant rules; suggestions; accept, reject and bulk-approve; learning from corrections. Deterministic rules and history first; no AI or ML required.

## User stories

1. Messy merchant text ("SQ \*COFFEE CART 4421 SYDNEY") is shown cleaned ("Coffee Cart") and grouped with the same merchant elsewhere.
2. When I categorise a transaction, the app offers to remember it for that merchant.
3. On a new statement, transactions from known merchants arrive with a suggested category and owner, badged with why ("last 3 times: Groceries, Alex").
4. I accept or reject suggestions one by one, or approve all high-confidence ones in bulk.
5. I create, edit and delete my own rules (merchant → category and/or owner) and see which transactions each affected.
6. Recurring transactions (a subscription, rent) are recognised and flagged, with their expected amount and date.
7. If I correct a suggestion, the app uses that correction next time.
8. I can see why any suggestion was made and turn off the memory for a merchant.

## Business rules

- S1. **Suggestions never apply themselves.** They follow phase 04's rule: a suggestion counts only after confirmation. This phase adds more sources of suggestions, not new ways to skip confirmation.
- S2. **Order of precedence:** the user's explicit rules, then the card default (phase 03), then remembered history, then nothing. The reason for the winning source is always shown.
- S3. **Normalisation is deterministic**: strip known payment-processor prefixes, trailing store numbers, locations and reference codes by a maintained rule list; the original text is always kept and viewable. Two descriptions are the same merchant only if they normalise to the same text, or the user merges them.
- S4. **Memory is per owner's account** and per group where the owner (member) is concerned; categories can be remembered account-wide while owners are group-specific (a merchant means different people in different groups).
- S5. **Confidence** is simple and explainable: the number of previous times, and how consistent they were (e.g. 5 of 5 times Groceries is high; 3 of 5 is low and shown but never bulk-approved).
- S6. **Bulk approve** applies only to suggestions above a confidence threshold the user can see, with a count and a list preview first.
- S7. **Recurring detection:** same normalised merchant, similar amount (within a tolerance) at a regular interval over at least 3 statements. Flagged, never auto-assigned beyond S1.
- S8. **Learning from corrections:** rejecting or changing a suggestion lowers that rule's confidence. Repeated rejections stop it being suggested. A single correction never deletes a user's explicit rule.
- S9. **Memory is resettable:** the user can view, edit and clear everything remembered, per merchant or entirely. Deleting a statement doesn't delete what was learned unless the user asks.
- S10. Suggestions never change a finalised statement.

## Functional requirements

- FR1. A Merchants screen: normalised names, their variants, remembered category and owner, number of times seen, last seen, edit, merge and forget.
- FR2. A Rules screen: create and manage explicit rules, with a preview of affected transactions in the open statement.
- FR3. In phase 04's cards and list views, suggestions with source badges, accept, reject, and "Accept all high-confidence".
- FR4. "Remember this" prompt on categorising or assigning, with a choice of scope (this merchant; this merchant and amount).
- FR5. Recurring view: detected recurring items, next expected date and amount, missing or changed ones highlighted.
- FR6. A visible "time saved" signal on a statement: how many transactions were suggested, accepted without change, changed.

## Edge cases

- A merchant used by different people on different days (a rule would be wrong).
- The same merchant with two categories (a supermarket selling groceries and pharmacy items).
- An unreadable or very short description.
- A merchant that renames itself.
- Privacy of merchant data when members are linked accounts (phase 08).
- A rule that conflicts with the card default.
- Thousands of historical rows.

## Acceptance criteria

- On a second statement from the same merchants, a measurable share of transactions arrive with a suggestion (target set at planning), and suggestions are correct often enough to be worth it (measured against corrections).
- No suggestion ever counts as assigned without confirmation.
- Every suggestion shows its source.
- The user can undo a bulk approve.
- Forgetting a merchant removes its influence immediately.
- Cross-user access is a 404.

## Out of scope

AI or ML models; reading receipts; bank-supplied merchant or category data; sharing rules between groups or accounts; automatic assignment without confirmation.

## Open questions

Each has a proposed default so nothing blocks the roadmap.

- Is the bulk-approve confidence threshold user-adjustable? Default: fixed, and shown.
- Are rules per group or per account? Default: category rules per account, owner rules per group.

## Definition of done

- The `CLAUDE.md` checks pass on both sides.
- Every rule above (S1 to S10) has a test, written test-first, including the normalisation rule list.
- Security, financial accuracy and tests are built in, as for every phase ([roadmap.md](../roadmap.md#rules-for-every-phase)).
- Suggestion hit rate and correction rate are measured on a second real statement against the targets set at planning.
- Docs are updated in the same change, and the PR describes its migrations and their rollback.
