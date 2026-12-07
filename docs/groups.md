# Groups & members

The `groups` app and its screens. The product rules (G1 to G5, M1 to M6, P1 to P3, D1, H1, H2) are in [phases/02-groups-and-members.md](phases/02-groups-and-members.md); this is how they are built. Read [security.md](security.md) before changing access.

## Model (`backend/groups/models.py`)

- **`ExpenseGroup`**: UUID id, `owner` (a person), `name`, `time_zone` (an IANA name), `archived_at` (null while active). Unique `(owner, lower(name))` among active groups. `account_last4` is the one account (last four digits) the group's statements are for: the first verified statement sets it (`account_set`), and a statement for another account must be uploaded with confirmation, after which its verification switches it (`account_changed`, with the old and new digits). Several accounts per group is phase 08. Named so it never clashes with Django's auth `Group`.
- **`Member`**: UUID id, `group`, `name`, `is_active`, and a nullable `user`. `user` is the extension point for linking a member to an account (phase 08): today only the owner's member has it, set to the owner, and `is_owner` is computed from it. It is never in the API. Unique `(group, lower(name))` and `(group, user)`.
- **`GroupCard`** (phase 03): UUID id, `group`, `last4`, `label` (40 characters), `default` (`combined`, `member` or `ask`, the default for a new card), `default_member` (`PROTECT`; required exactly when `default` is `member`, and a member of the same group) and `confirmed` (false until a person has answered what the card is for, even by skipping). Unique `(group, last4)`. A default only **suggests**: phase 04 shows suggestions badged and they count only once confirmed, and phase 03 creates no assignments. Cards are created by a verified statement, never by the client.
- **`GroupActivity`**: who changed what and when (`group_created`, `member_renamed`, …). Written by `services.py` only; no API yet (the audit screen is phase 07).

## Rules in code

- **Admin is view-only** for groups, members and activity: every change goes through `services.py`, so the rules hold and the activity is recorded.
- **Access:** `queries.groups_for_user(user)` is the only access rule and every view starts from it, so another person's group or member is a 404 and never in a list. Phase 08 widens it for linked members.
- **Logic:** `services.py`, one transaction per call, each writing its activity row. Every write first row-locks the group and re-reads it (`_lock`), and member writes also re-read the member (`_lock_member`), so its rules (archived, last active member, the member's own state) are checked against the stored state, never a copy loaded before a concurrent change. A member deleted meanwhile is a 404, never re-created by saving the old copy. A member `PATCH` with both `name` and `isActive` is one transaction: if either part is refused, nothing changes. Views and serializers stay thin.
- **Conflicts** are 409 with a `code`: `group_archived`, `name_taken` (restoring into a name an active group now uses), `owner_member`, `last_active_member`, `member_in_use`. Duplicate names on create or rename are 400 on `name`.
- **`member_in_use`:** phase 03's participant rows will point at `Member` with `on_delete=PROTECT`; deleting such a member raises `ProtectedError`, which the service already turns into this 409. Card defaults also point at `Member`: `delete_member` first resets those cards to "ask" (activity `card_default_reset`), in the same transaction, so only statement participation blocks a delete.
- The owner's member is named after the profile name (shortened to the 60-character member limit), else "Me", never the email.
- A member id that isn't a UUID is a 404, like an unknown one.

## API

All under `/api/v1/`, signed in, throttled like every endpoint.

| Method and path                            | Body                                     | Answer                                                                                     |
| ------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------ |
| `GET groups/?archived=true\|false`         |                                          | paginated `Group` list (default active)                                                    |
| `POST groups/`                             | `name`, `timeZone`                       | 201 `GroupDetail`, owner's member included                                                 |
| `GET groups/{id}/`                         |                                          | `GroupDetail`                                                                              |
| `PATCH groups/{id}/`                       | `name?`, `timeZone?`                     | `GroupDetail`; 409 `group_archived`                                                        |
| `POST groups/{id}/archive/` and `restore/` |                                          | `GroupDetail`; restore can be 409 `name_taken`                                             |
| `POST groups/{id}/members/`                | `name`                                   | 201 `Member`                                                                               |
| `PATCH groups/{id}/members/{memberId}/`    | `name?`, `isActive?`                     | `Member`                                                                                   |
| `DELETE groups/{id}/members/{memberId}/`   |                                          | 204                                                                                        |
| `GET groups/{id}/cards/`                   |                                          | paginated `GroupCard` list                                                                 |
| `PATCH groups/{id}/cards/{cardId}/`        | `label?`, `default?`, `defaultMemberId?` | `GroupCard`; 400 for a member default without a member of this group; 409 `group_archived` |

`Group`: `id, name, timeZone, isArchived, archivedAt, activeMemberCount, accountLast4 (null until set), createdAt`. `GroupCard`: `id, last4, label, default, defaultMemberId, confirmed`. `GroupDetail` adds `members` (active first, then by name). `Member`: `id, name, isActive, isOwner, createdAt`. There is no group `DELETE` (405).

## Frontend

- `features/groups/types/group.ts`, `features/groups/services/group.service.ts` (validates every response; `parseGroup`, `parseGroupDetail`; `list` reads every page of the paginated list, asking by page number), fake in `test/mocks/groupService.ts`.
- `features/groups/stores/groups.ts`: the active list, the archived list (loaded when asked), and the open group, each with a status and error. Writes call the service and change state only from its answer; a refused write throws an `Error` with a person-readable message (`groupErrorMessage` maps the 409 codes). Member writes refetch the group, since the backend owns ordering and counts. Cleared when the signed-in account changes, like the me store. `loadGroup` ignores an answer to an earlier call, and a write about a group only replaces the open group if it is still that group, so moving quickly between groups never shows the wrong one. A write that answers after the account changed changes nothing and is reported as failed.
- Screens: `/groups` (`GroupsView`: list, create form, archived section) and `/groups/:id` (`GroupView`: rename and time zone, archive with confirmation, restore, members). Components are in `features/groups/components/`. An archived group is read-only. A "Groups" link sits in the header. `GroupView` also lists the group's statements (with Upload and upload history) and its cards (`CardList`); see [statements.md](statements.md#frontend-phase-03).

## Statement participants

Phase 03 gives each statement its own participant list (P1 to P3); phases 04 and 05 assign and split among them (D1). Nothing in this app needs to change for that, except that `Member` gets `PROTECT` references.
