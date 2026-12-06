# Phase 07: Production readiness

**Status:** Drafted (product spec only; the technical design and tickets are written when the phase starts). Roadmap: [roadmap.md](../roadmap.md). Decisions from phases 02 to 06 are fixed.

## Objective and scope

A secure, reliable app that is safe to put real financial data in and open to the public.

Earlier phases already carry basic security, financial accuracy and tests (that is a rule of the roadmap). This phase **hardens, proves and operates**; it doesn't introduce them.

In scope: authorisation hardening; data isolation; secure PDF storage; retention and deletion; audit trails; error handling and recovery; background processing; performance; accessibility and responsive design; monitoring and logging; end-to-end regression tests; deployment.

## User stories

1. As a user, I know only I can see my data, and I can prove it to myself (what's stored, who accessed it).
2. I can export everything about me and delete my account and all my data.
3. I can delete a single statement and its PDF permanently.
4. When something goes wrong, I get a clear message and my work is not lost.
5. Large statements process without freezing the page.
6. The app works well on a phone and with a screen reader.
7. As the operator, I see errors, slow requests and failures before users report them.
8. As the operator, I can restore from backup and deploy without downtime or data loss.

## Business rules

- R1. **Isolation is tested, not assumed:** automated tests prove that every endpoint and file for every model refuses another user's data.
- R2. **Files:** PDFs live in private object storage, encrypted at rest, with random names; access only through authenticated, short-lived requests; never public URLs. Uploads are scanned by content type and size (phase 03 rules), with malware scanning considered.
- R3. **Retention:** the user chooses how long source PDFs are kept (default: kept until the statement is deleted or after finalising plus a period they pick); extracted data can outlive the PDF. Deleting is permanent and cascades (PDF, rows, corrections, assignments, history of that statement); backups age out within a stated window.
- R4. **Account deletion** removes all owned groups, members, statements, files, rules and memory, and is irreversible after a confirmation and a short grace period.
- R5. **Audit trail:** security-relevant and data-changing events (sign-in, sharing, upload, correction, finalise, reopen, delete, export) are recorded with who/when/what, without statement content, and are visible to the owner.
- R6. **No statement content in logs, errors, analytics or error reports**, enforced by tests that scan log output of a full flow.
- R7. **Background work** (PDF processing, exports) runs on a queue with retries, time limits, idempotency (a retry never creates a second statement) and a visible status for the user.
- R8. **Performance budgets** (set at planning): upload to verified, page load times, assignment screen responsiveness at 500+ rows; load-tested.
- R9. **Accessibility:** WCAG 2.2 AA for core flows; keyboard-only operation; screen-reader labels; reduced motion; colour contrast; touch targets.
- R10. **Responsive:** every core flow works at phone width.
- R11. **Backups and recovery:** automated, encrypted, restore tested on a schedule; documented recovery targets.
- R12. **Rate limits and abuse protection** extended to uploads, exports and account actions.
- R13. **Dependency and secret hygiene:** audits in CI, secrets managed outside the repo, rotation documented.
- R14. **Privacy:** a privacy policy and data-use statement; no third-party tracking on authenticated pages; data location stated.

## Functional requirements

- FR1. Settings pages: retention, data export, delete a statement, delete account.
- FR2. Activity log screen for the owner.
- FR3. Status of background jobs on the statement page, with retry.
- FR4. Friendly error and offline states throughout; no raw error text.
- FR5. Operator dashboards and alerts (errors, latency, queue depth, storage, failed jobs).
- FR6. A regression suite that runs a real-shaped statement through upload, correction, assignment, finalise and export, in CI on every PR.
- FR7. Deployment pipeline with staging, migration safety checks, rollback steps and health checks.

## Edge cases

- Deleting while a job is processing.
- Restoring a backup that contains deleted data.
- A user deleting their account with shared access (phase 08).
- A slow or failing storage provider.
- Expired sessions mid-upload.
- A user's time zone differing from the group's.
- Accessibility of charts and swipe gestures.

## Acceptance criteria

- The isolation test matrix passes with no exceptions.
- A full flow's logs contain no statement text or amounts.
- Deleting a statement or account removes every trace within the stated window, verified by a test against the database and storage.
- The core flows pass an accessibility audit and work at 375px width.
- A restore from backup is performed successfully at least once before launch.
- The regression suite is green on `main`.
- Deployed to production with monitoring and alerts live.

## Out of scope

New product features; native mobile apps; multi-region; compliance certifications (SOC 2 and similar), unless the plan later requires them.

## Open questions

- Hosting and storage provider (decided at planning).
- Data region.
- Whether to require two-factor authentication. Default: rely on the sign-in provider's, and document it.
- Retention default for source PDFs.

## Definition of done

- The `CLAUDE.md` checks pass on both sides.
- Every rule above (R1 to R14) is met and, where it can be, covered by an automated test.
- The acceptance criteria above all hold, including a restore from backup and production deployment with alerts live.
- Docs are updated in the same change, including the security rules in [security.md](../security.md) and an operations runbook.
- The PRs describe their migrations and their rollback.
