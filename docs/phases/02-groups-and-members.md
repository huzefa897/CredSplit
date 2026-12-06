# Phase 02: Groups & members

**Status:** In review ([PR #6](https://github.com/huzefa897/CredSplit/pull/6)). Roadmap: [roadmap.md](../roadmap.md). Once PR #6 merges, how it works in the code is in `docs/groups.md`.

**Deliverable:** a person can create and manage an expense group that is ready to receive credit card statements.

Decisions (2026-12-06):

- Members are **names only** for now, but stay open to being linked to a CredSplit account later (phase 08) without changing how members are used elsewhere.
- The **owner is a member by default**.
- Combined expenses split **equally**.
- **Who shares a statement is chosen per statement**, not derived from dates: when a statement is set up, the user ticks which group members are included (pre-ticked: the active members). This replaces membership effective dates. It is simpler, handles leaving and rejoining for free, and fits the starting case of 2 members.
- History shows a member's **current name** everywhere, finalised statements included.
- Each group has its **own time zone** (default: the owner's browser time zone when the group is created), used for dates in later phases.
- Card details are **left to phase 03**. A group is just people.

## Objective and scope

Establish who can share a credit card's expenses, reusable month after month, without ever rewriting a finalised statement's amounts.

In scope: create, edit and archive groups; add, edit and deactivate members; any number of members; the "participants per statement" rule and the equal-split default (as rules phases 03 to 05 use); preserving history.

## User stories

1. As a card holder, I create a group (e.g. "Flat 12") to split my card between the people who use it.
2. I'm added as the group's first member automatically.
3. I add members by name (as many as needed) and rename them later.
4. I deactivate a member who no longer shares the card, so they stop being pre-selected; their past shares stay intact. I can reactivate them.
5. When I set up a statement (phase 03), I pick which members it includes; active members are pre-ticked.
6. I rename a group, archive one I no longer use, and restore it later; archived groups stay readable.
7. I see all my groups, active first, and open one to see its members and status.

## Business rules

Groups

- G1. A group has one owner, the user who created it. Only the owner can see or change it in phase 02.
- G2. A user may own any number of groups. A group name is required and unique (case-insensitive) among that owner's active groups. Restoring an archived group whose name an active group now uses is refused until one of them is renamed.
- G3. Groups are archived, never deleted, in phase 02. An archived group is read-only (no new statements, no member changes) and can be restored.
- G4. A group always has at least one active member.
- G5. A group has a time zone, defaulting to the owner's browser time zone, editable.

Members

- M1. A member is a named participant of exactly one group. A name is required, unique (case-insensitive) within the group, including inactive members.
- M2. A member is a stable identity: statements and allocations point at the member, not its name. Renaming shows the new name everywhere, finalised statements included.
- M3. Members are names only now. A member may later be linked to a CredSplit account. Nothing else may depend on whether a member is linked. (For the technical design: keep "member" separate from "user", with the link as an optional addition.)
- M4. The owner is added as a member on group creation, named after their profile (editable). The owner's member can be renamed but never deactivated or deleted.
- M5. No maximum number of members. The UI must stay usable with many (e.g. 20+), though the first real use has 2.
- M6. Active/inactive only controls pre-selection and day-to-day lists. It never changes past statements.

Statement participants (rule defined here, used from phase 03)

- P1. Every statement has its own list of participants, chosen from the group's members when the statement is set up. Active members are pre-selected. Inactive ones can be ticked too.
- P2. A statement needs at least one participant. Participants can be changed until the statement is finalised. Removing one who already has transactions assigned asks what to do with those transactions first (decided in phase 04).
- P3. Only a statement's participants can be assigned its transactions.

Default shared behaviour

- D1. A transaction assigned to "the group" (combined) splits equally among that statement's participants. Rounding is phase 05's, but the shares always add up to the amount to the cent.
- D2. There is no per-group split setting in phase 02. Custom, percentage or subset-of-participants splits are phase 08.

History

- H1. A finalised statement's participants and amounts never change, whatever happens to members later. Only display names follow renames (M2).
- H2. A member with any statement participation can't be deleted, only deactivated. A member with none (e.g. added by mistake) can be deleted.

## Functional requirements

- FR1. Groups list: name, active member count, status. Archived groups appear in a separate section.
- FR2. Create group: name (required), then the owner is added as the first member, then the group page opens.
- FR3. Group page: members with name and status; rename, time zone, archive and restore actions.
- FR4. Add and rename members; deactivate and reactivate them; delete only when the member has never been a statement participant.
- FR5. Archive asks for confirmation; restore doesn't.
- FR6. Every write is validated and confirmed by the backend before the screen updates. Errors show inline with a way to retry.
- FR7. Access: a user only ever sees and changes their own groups, checked on the server for every request (not deferred to phase 07).
- FR8. Changes to groups and members are recorded (who, what, when). The full audit-trail UI is phase 07.

## Edge cases

- Duplicate or differently-cased member name: rejected (M1).
- Deactivating the owner's member or the last active member: rejected (G4, M4).
- Deleting a member who has been a participant: blocked, deactivation is offered instead (H2).
- Group with one member: valid; combined expenses all go to that member.
- Statement set up while a member is inactive: they're unticked by default but can be ticked (P1).
- Renaming after finalisation: the finalised statement shows the new name, with unchanged amounts (M2, H1).
- Archiving a group with an unfinished statement: blocked until it's finalised or discarded (applies once phase 03 exists).
- Long, unicode or emoji names: allowed within a length limit (groups 80 characters, members 60). An owner's profile name longer than 60 is shortened for their member.
- Restoring an archived group whose name is now used by an active group: refused with a message to rename one first (G2).

## Acceptance criteria

- Creating a group adds the owner as an active member.
- Members can be added without a limit, renamed, deactivated and reactivated; the owner's member and the last active member can't be deactivated.
- Duplicate names and invalid deletes are rejected with an inline message.
- An archived group can't be changed and can be restored.
- Another user can't see or change the group, tested on the server.
- Every rule above has automated tests (backend rules and frontend views), shipped with the change.
- P1 to P3 and D1 are written down for phases 03 to 05 to implement. Phase 02 itself builds no statement screens.

## Out of scope

Member accounts, invitations and shared access; membership date ranges; custom, percentage or subset splits; pro-rated splits; card details and multiple cards per group; settlements; deleting groups; the audit-trail UI; any statement screens.

## Open questions

None. Decided:

1. The owner's member is named after the owner's profile name, falling back to "Me" (an email must never become a member name). It can be renamed.

## Definition of done

- The full checks from `CLAUDE.md` pass on both sides, with no missing migration.
- Every business rule and 409 code has a test, written test-first.
- Cross-user access returns 404, covered by tests.
- Docs are updated in the same change.
- Every user story has been walked through in the browser against the real backend.
- The PR goes against `main` and describes the migration and its rollback (drop the new tables; no data to preserve yet).
