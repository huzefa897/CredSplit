# Design system: "Clinical utilitarian"

The look of the app, taken from the PMS design system (Figma file `Yg5zoNhJms1UTo4k2f2xew`, node
`9:273`). It is phone first: every screen is designed at 375px and adapts upward. The tokens live
in `src/style.css`; this page is the rules and how to use them.

## Tokens

`style.css` defines the design system's colours as CSS variables and maps them onto the names
shadcn-vue's components already use, so `bg-card`, `text-muted-foreground`, `border-border` and
the rest of the Tailwind theme just work. **Use these names, never raw colours.**

| Design token (light / dark)         | Variable and Tailwind name                            |
| ----------------------------------- | ----------------------------------------------------- |
| bg `#F6F7F9` / `#0E1116`            | `--background` (`bg-background`)                      |
| surface `#FFFFFF` / `#151A21`       | `--card`, `--popover` (`bg-card`)                     |
| surface-2 `#EEF1F4` / `#1C232C`     | `--muted`, `--secondary` (`bg-muted`)                 |
| border `#DCE1E7` / `#2A333E`        | `--border` (`border-border`)                          |
| border-strong `#C3CAD3` / `#3A4552` | `--border-strong` (`border-border-strong`)            |
| border-input `#7D8797` / `#6B7685`  | `--input` (`border-input`; 3:1 against the surface)   |
| text `#131820` / `#E8ECF1`          | `--foreground` (`text-foreground`)                    |
| text-2 `#4A5563` / `#A9B3BF`        | `--muted-foreground` (`text-muted-foreground`)        |
| text-3 `#5F6977` / `#8692A0`        | `--text-subtle` (`text-subtle`)                       |
| primary `#2350C8` / `#6E93F5`       | `--primary`, `--ring`; `-hover`, `-subtle`, `-border` |
| success `#1E7A46` / `#86D7A6`       | `--success` (`text-success`), `--success-subtle`      |
| warning `#B25E09` / `#F5C470`       | `--warning` (`text-warning`), `--warning-subtle`      |
| danger `#B42318` / `#FF8A80`        | `--destructive`; `-hover`, `-subtle`, `-foreground`   |

The design system gives subtle fills for primary and danger only; the success and warning ones
(and the dark `-subtle` fills) are derived. Text on a fill uses `foreground`, never the status
colour (warning text on its own subtle fill is under 4.5:1).

- **Fonts:** IBM Plex Sans for the interface and IBM Plex Mono (`font-mono`) for amounts, card
  digits, codes and percentages. Self-hosted from `@fontsource/*` (no font service is contacted).
  Sizes 13, 14 and 16; headings at weight 600 (`text-2xl` 24/32, `text-xl` 20/28, `text-lg`).
- **Spacing:** 4px base (Tailwind's default scale). **Radius:** rounded on purpose, softer than the Figma 6px: 14px for cards, buttons and fields (`rounded-lg`), 20px for the floating nav (`rounded-xl`), 10px inside controls (`rounded-md`); pills are
  `rounded-full`. Strokes are 1px; the focus ring is 2px.
- **Controls:** 44px tall (`h-11`). Compact buttons (`size="sm"`) are 44px on phones and 36px from
  the `md` breakpoint. Text fields use the `field` class (44px, 16px text on phones so iOS doesn't
  zoom, 14px from `md`).
- **Focus:** one ring everywhere: 2px in `--ring` with a 2px offset (`:focus-visible` in
  `style.css`; components use `focus-visible:ring-2 ring-ring ring-offset-2`).
- **Glass:** surfaces (`glass` utility, used for cards and the floating nav) are translucent with a blur over a soft colour wash on the page; solid under `prefers-contrast: more` or without `backdrop-filter`.
- **Dark theme:** the `dark` class on `<html>`. `shared/composables/useTheme.ts` sets it from the saved
  choice (Account screen: System, Light, Dark) and follows the system while the choice is System.

## Rules

1. **Never colour alone.** Every status carries a glyph and a word (`StatementStatusTag`,
   `CheckList`, the unconfirmed card). The current nav item is marked with a bar and a filled icon.
2. **Contrast.** Text pairs reach 4.5:1 and a control's border 3:1, in both themes.
   `src/__tests__/tokens.spec.ts` checks the token pairs from `style.css`; add a pair there when
   you use a new combination.
3. **Red is for destructive actions and a failed reconciliation check** (and a read that failed).
   **Amber is for warnings and for suggested or unconfirmed things**, drawn with a dashed outline
   and a glyph (`border-dashed border-warning bg-warning-subtle`). Purple (`#8c56d4`, a lighter `#c9a0f5` in dark) is the one primary colour; the page wash uses pale periwinkle `#c7d4ff` and yellow `#fff4bf`, and the Create button alone is a lavender-to-violet gradient with a periwinkle halo. The nav floats 1.5rem above the bottom edge. Status colours: the light ones are fills with dark text on them (`--destructive-solid` #ff6082 for the destructive button, `--info-solid` #8fa8ff, a blue-violet, for Assigning (the teal #76d2db was too close to the green)), because none of them reaches 4.5:1 as text on white; text and icons that are red or green on a plain surface use the darker `--destructive` (#c8234a) and `--success`. The search box's running line is `--run-line` #b26cff. A screen can put its own actions in the nav's place through `AppLayout`'s `bar` slot (the statement page pins View PDF, Re-read and Discard there, after a curved Back arrow (`BackBar`, shared with the Create steps: the files step goes back to the group step, the group step to where it started) that returns to the Statements list, so they need no scroll to the bottom). The Create menu is centred with `inset-x-0 mx-auto`, not a translate, because the rise-in animation sets `translate` and would otherwise make it fly in from the left.
4. **Numbers** are right-aligned, tabular and in Plex Mono (`font-mono tabular-nums`).
5. **Loading** is a skeleton in the content's place. The one exception is the statement read
   (below), which has its own card.
6. **Motion** is off under `prefers-reduced-motion` (see `style.css`); the reading ring and the
   spinner stop.

## Phone first

- Single column, centred in `max-w-2xl` on every screen size. `AppLayout` pads the page so
  nothing sits behind the floating nav (`pb-[calc(6.5rem+env(safe-area-inset-bottom))]`).
- **The floating bottom nav** (`shared/components/layout/BottomNav.vue`, placed by `AppLayout`): Home,
- **The create button** sits raised in the middle of the nav, in the one purple of the app (`--brand`, `brand-shine`: a slow shine that stops under reduced motion). It opens a row of banks (`shared/utils/banks.ts`: ANZ now, the rest greyed out as "coming soon"). Choosing one starts the **new-statement journey**: Bank (the menu), Group (`NewStatementView`, `/create?bank=anz`: choosing a group opens it in place as a list of members to tick, each a row that takes the primary purple (a purple border and check on a faint purple tint) with the word "Sharing"; no extra colour; the chosen people are saved on the statement once it is read, so the statement page no longer asks), Files (`StatementUploadView`, `/create/:groupId/files`: a PDF box and a CSV box side by side; CSV is "coming soon" because only PDFs are read) and Members (next phase; for now the journey ends on the statement page). `JourneySteps` shows the four steps with a glyph and a word each. The statement read shows its reading card in a modal over the page. The journey is its own workflow: routes `create-group` and `create-files` under `/create`, its own store (`features/statements/stores/createStatement.ts`, which loads the groups it offers and sends the file) and path helpers in `features/statements/utils/createFlow.ts`; it never uses the Groups or Statements screens' routes or stores. The group page's "Upload a statement" button enters it at the Files step. Refusal handling is shared through `features/statements/utils/statementErrors.ts`.
  Groups, Statements, Account. A rounded bar inset from the edges, centred and floating on desktop
  too, above the device's safe area. Each item is an icon plus a word, at least 44px tall.
- Tables become stacked cards on a phone (`RowTable`: the cells keep their `data-label`, the
  header row stays for screen readers).
- Hard-to-undo changes (archive a group, deactivate or delete a member, discard or replace a statement, switch the account) ask first in `ConfirmDialog` (reka-ui alert dialog): show it
  a bottom sheet on phones and a centred dialog from `md` up. Row actions are icon buttons (pencil, trash) with an `aria-label` and `title`, never icon alone for the screen reader.

## The transactions list

On a phone each transaction is a small card under a day heading (`Tue, 11 Aug`), so the date is not repeated; the description and amount lead, a tag (a word in a pill) marks anything that is not a plain purchase (payment, refund, fee, interest), credits are green, and the running balance is left out unless the statement is in review or the row is flagged. A search box filters by description, kind or amount and says how many match. The search box has a thin line of the Create gradient running around it (`border-run`; still under reduced motion). Only the first 15 rows show: the rest sit behind a blurred fade with a small down arrow and "Show more · N left", and each tap opens 15 more (a search pages the same way). While a statement is in review every row stays shown, so a failed row is never hidden. From the `md` width up it is the full table with its date, kind and balance columns.

## The group page

The group's page only shows it: the title, time zone, members and cards. Its statements are not listed (they grow without end): a line "Want to see the statements for this group? Click here" opens the Statements page with `?group=<id>`, which shows a chip with the group's name and an x to clear it. Its actions sit in the pinned bar where the nav is: the curved Back arrow (to Groups), Edit group and Archive (Restore group for an archived group). **Edit group opens its own page**, `/groups/:id/edit` (`GroupEditView`), with only the name, the time zone (a search field: type to filter the zones, a page of 20 at a time with a small "Show more" arrow; also used when creating a group), the members (rename, deactivate, delete, with confirmations) and an Add button in the Members row that opens the add-member field, and a bar of Back and Save changes; saving returns to the group. Uploading a statement is not here: it starts from Create.

## The Statements page

Two tabs with a count each: **Statements** (split: assigning or final) and **Drafts** (not split yet: in review or verified, the ones in review first under "Needs attention"). It opens on Drafts while nothing has been split. Splitting arrives with phase 04, so until then every statement is a draft.

## The sign-in page

`AuthLayout` puts one centred glass card (`max-w-md`) on the same coloured wash as the app, under the app mark (`CredSplitMark`, a credit card cracked in two along a zigzag, white on a purple rounded square; also the favicon) and the app name. `LoginView` has a 24px heading, one line under it, the Google button (a `bg-card` outline button, 48px tall) and a note with a lock glyph. The local dev sign-in stays a dashed secondary block under it.

## The statement reading card

`StatementReadingCard` replaces the plain wait while a PDF is read (title "Reading your
statement", the ring, and the stages Uploading, Reading pages, Checking totals, Verifying rows).
Reading is one request, so progress is **stage-based**: 25% per finished stage, stepped on a
timer by `useReadingStages` and held on the last stage until the answer arrives. Once it
arrives, `finish()` completes the remaining stages (about 0.2s each) so every step shows done at
100% before the page moves on, even for an instant answer. The ring and the current step use the
brand purple. The page shows the card in a modal teleported to `body`, so the dimmed, blurred
backdrop covers the whole screen (a fixed overlay inside the animated page would not). It is `role="status"` with `aria-live="polite"`; a failed read replaces it with a
`role="alert"` message and Retry (no Retry when the backend refused the file itself).

## Adding a component

1. Use the theme names above; check `shared/ui/` for a shadcn-vue component first
   (`pnpm dlx shadcn-vue@latest add <name>`) and edit it only where it differs from this page.
2. Make every touch target 44px on a phone, give every status a glyph and a word, and give it the
   focus ring.
3. Test the rendered words, roles and emitted events; add colour pairs to `tokens.spec.ts`.
4. Look at it at 375px and at desktop width, light and dark.

## Scrollbars

Native scrollbars are hidden everywhere (`style.css`) so they never take room beside a sheet or the page. `shared/lib/overlayScroll.ts` (installed in `main.ts`) floats one thin thumb over whatever is scrolling and fades it out when it stops. It is an indicator only, not draggable.
