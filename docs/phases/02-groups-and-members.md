# Phase 02: Groups & members

Who shares the credit card expenses. How it works in the code: [groups.md](../groups.md). Roadmap: [roadmap.md](../roadmap.md).

**Deliverable:** a person can create and manage an expense group that is ready to receive credit card statements.

## Decisions

- Members are **names only** for now, but stay open to being linked to a CredSplit account later (phase 08) without changing how members are used anywhere else.
- The **owner is a member by default.**
- Combined expenses split **equally**.
- **Who shares a statement is chosen per statement**, not derived from membership dates: when a statement is set up, the person ticks which group members it includes (active members pre-ticked). This handles leaving and rejoining without date ranges and fits the starting case of two members.
- Every screen shows a member's **current name**, finalised statements included.
- Each group has its **own time zone** (default: the owner's browser).
- Card details are left to phase 03. A group is just people.

## Scope

Create, edit and archive groups; add, rename, deactivate and reactivate members; any number of members; reuse a group across monthly statements; the equal-split default and the per-statement participants rule (written down here, built in phases 03 to 05); history is preserved.

Out of scope: member accounts, invitations and shared access; custom, percentage or subset splits; pro-rating; card details and several cards per group; settlements; deleting groups; an audit-trail screen; statement screens.

## User stories

1. I create a group (e.g. "Flat 12") to split my card between the people who use it.
2. I'm added as its first member automatically.
3. I add members by name, as many as needed, and rename them later.
4. I deactivate a member who no longer shares the card, so they stop being pre-selected; their past shares stay. I can reactivate them.
5. When I set up a statement, I pick which members it includes; active members are pre-ticked.
6. I rename a group, archive one I no longer use, and restore it; archived groups stay readable.
7. I see all my groups, active first, and open one to see its members.

## Business rules

Groups

- G1. A group has one owner, its creator. Only the owner can see or change it.
- G2. A name is required and unique among the owner's active groups (ignoring case).
- G3. Groups are archived, never deleted. An archived group is read-only (no new statements, no member changes) and can be restored.
- G4. A group always has at least one active member.
- G5. A group has a time zone, default the owner's, editable.

Members

- M1. A member belongs to exactly one group. A name is required and unique within the group (ignoring case), inactive members included.
- M2. A member is a stable identity: statements and allocations point at the member, not its name. A rename shows everywhere.
- M3. Members are names only now; an optional link to an account can be added later. Nothing else may depend on whether a member is linked.
- M4. The owner's member is created with the group (named after their profile, or "Me"). It can be renamed but never deactivated or deleted.
- M5. There is no limit on the number of members.
- M6. Active/inactive only decides who is pre-selected for a new statement. It never changes past statements.

Statement participants (used from phase 03)

- P1. Each statement has its own list of participants, chosen from the group's members. Active members are pre-selected; inactive ones can be ticked.
- P2. A statement needs at least one participant. Participants can change until it is finalised.
- P3. Only a statement's participants can be assigned its transactions.

Default shared behaviour

- D1. A transaction assigned to the group splits equally among that statement's participants. Rounding is phase 05's, but shares always add up to the amount to the cent.
- D2. There is no per-group split setting yet.

History

- H1. A finalised statement's participants and amounts never change, whatever happens to members later.
- H2. A member who has ever been a statement participant can't be deleted, only deactivated. One who hasn't (e.g. added by mistake) can be deleted.

## Acceptance criteria

- Creating a group adds the owner as an active member.
- Members can be added without limit, renamed, deactivated and reactivated; the owner's member and the last active member can't be deactivated.
- Duplicate names and invalid deletes are refused with an inline message.
- An archived group can't be changed and can be restored.
- Another person can't see or change the group (tested on the server).
- Every rule above has automated tests.
- P1 to P3 and D1 are written down for phases 03 to 05; this phase builds no statement screens.
