# Phase 08: Advanced features

**Status:** Not committed. A menu, not a promise. Nothing here is built until the core flow (phases 02 to 05, plus 06) has been used for several real months and shown it saves time. Each item is ranked and approved separately, then specified when chosen. Roadmap: [roadmap.md](../roadmap.md).

## Objective and scope

Extend CredSplit beyond one card, one group and equal splits.

In scope: the candidate features below, each specified and approved on its own. The roadmap does not commit dates, order or scope for any of them.

## User stories

Each candidate feature has one user story and the rule that must hold.

| Feature                                                      | User story                             | Key rules                                                                                                                                                              |
| ------------------------------------------------------------ | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| More statement formats                                       | "My other bank's statements work too." | Each bank is its own parser behind the same five checks; no statement is trusted unless it reconciles; a probe and a fixture set come first                            |
| Multiple cards per group                                     | "Two cards, one group."                | Accounts per group, statement list per account, duplicate rules per account                                                                                            |
| Percentage and typed-amount splits                           | "Rent splits 60/40."                   | Shares are integer cents summing to the amount; percentages applied by one documented rounding rule; defaults per group, per merchant, per transaction                 |
| Splitting between selected members (shipped in 04 as shares) | "Only three of us shared this dinner." | A transaction chooses a subset of participants; equal split within the subset                                                                                          |
| Invitations and collaboration                                | "My flatmate can see and assign."      | Members link to accounts (the phase 02 `user` link); roles (owner, editor, viewer); all access checks through one function; owner can revoke; data isolation re-proven |
| Settlement and payment tracking                              | "Who has paid whom?"                   | Settlements are separate records, never edit statements; balances computed from statements and settlements; no money moves through CredSplit                           |
| Recurring expense management                                 | "Track rent and subscriptions."        | Builds on phase 06's recurring detection; expected vs actual                                                                                                           |
| Monthly comparisons and trends                               | "Are we spending more on groceries?"   | Computed from finalised statements only                                                                                                                                |
| Budgets                                                      | "Cap dining at $400/month."            | Budgets per category and per group; alerts are informational                                                                                                           |
| Multi-currency                                               | "Overseas trips."                      | Original currency and amount kept; a stated, stored conversion rate per row; phase 03 foreign-row handling must be proven first                                        |
| Progressive Web App                                          | "Use it from my phone's home screen."  | Installable, works offline for assignment with safe sync (conflict rules from phase 04, FR9)                                                                           |

## Business rules

- B1. **Planning rule:** before any item is built, record the evidence that it's needed (how often the user hit the limitation), and write its spec in the same format as the other phases.
- B2. The rules in the table's third column hold for the item they belong to.
- B3. The rules of every earlier phase keep holding: integer cents, no deduplication of rows, nothing applied without confirmation, server-side access checks.

## Functional requirements

Written per item when it is chosen.

## Edge cases

Written per item when it is chosen. Items that touch access (invitations) or money (splits, settlements, multi-currency) re-prove phase 07's isolation and accuracy tests.

## Acceptance criteria

Written per item when it is chosen.

## Out of scope

Committing dates, order or scope for any item above.

## Open questions

- Which items, in which order, once the core flow has been used for several real months.
- How much evidence each item needs before it is approved.

## Definition of done

Per item, once it is specified: the `CLAUDE.md` checks pass, every rule has a test, docs are updated, and the PR describes its migrations and rollback. The phase itself has no definition of done, because it is never built as a whole.
