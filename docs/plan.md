# Delivery plan

The release sequence is reversible and starts from the existing React prototype. Each phase owns a cutover boundary. A feature consumes Django after its required API, UI parity and security gates pass. Keep demo and live environments separate. Use synthetic tenants and users throughout development.

## Phase 0 · Discovery and toolchain

Covers a complete route and interaction ledger across all six roles, visible first steps and conditional states, legacy/developer surfaces, approved role matrix, toolchain reconciliation and reproducible build/test baseline. Excludes backend code and external providers. Route guards and browser storage are evidence of the demo, not production policy.

**Phase 0 owner sign-off (2026-12-18):**
- **Approved:** Authorization baseline in [design.md](design.md) (`/audit-logs` for System Admin redacted audit; `/audit` gated by explicit finance audit capability; custom roles bound to delegated capability/scope ceilings with no self-approval); invitation-only employee registration in production; controlled operator provisioning for the first org admin; development-only fixture login and demo role switching; `/legacy-dashboard` retirement (redirect to signed-in user's role home); `Launch Pulse Survey` deferred; prototype controls excluded from production; and five browser-finding acceptance cases tracked in [design.md](design.md).
- **Deferred (open) & blocked activations:** Proceed with local Phase 1 using synthetic tenants and provider-neutral interfaces. The following open decisions block later activations until signed off:
  - Initial market, currencies, rounding and statutory rules → blocks Phase 5 live payroll activation (shadow payroll with synthetic rules remains unblocked).
  - Data residency and document/audit retention windows → blocks Phase 2/3 production storage/email rollout and Phase 6 live data migration.
  - Hosting responsibilities and external providers (production S3, email, hosted billing) → blocks Phase 2/3/6 production provider integration (local Compose S3 emulator and Mailpit remain unblocked).
  - Production throughput/SLOs → remain open during Phase 1–6; use synthetic load results from Phase 1 and Phase 6 to propose SLOs for owner review before Phase 6 pilot activation.

## Phase 1 · Identity, tenant security and platform

Covers Django ASGI, Postgres migrations and pools, single-origin dev API path, two synthetic tenants, opaque sessions, CSRF, invitations, membership, capability evaluation, admin role delegation, organization configuration, RLS, audit, outbox and job lifecycle. Excludes business records and live provider work. Exit requires passing real PostgreSQL tenant-isolation, concurrency, route/access, stale-grant, session-revocation and pool-reuse tests. Prove the hot request path and worker are async under load.

## Phase 2 · People and onboarding

Covers directory, self profile and personal settings, team/manager relationships, documents and policy acknowledgments, quick/full onboarding, reusable templates, drafts, spreadsheet/import workflow and batch job status. Candidate conversion joins when recruitment reaches phase 4. Excludes leave and authentication providers. Exit requires tested field projections, onboarding draft conflicts and idempotency, import dry-run and replay, and authorized file quarantine/download. Use S3-compatible private storage, with production scanning and retention choices gated.

## Phase 3 · Attendance, leave and collaboration

Covers effective shift policies, manual and own punches, corrections, accrual/reservation/leave workflows, dashboard queues, tasks, calendar, notifications/preferences and inbox. Excludes payroll calculations, external calendar sync, browser push delivery and timesheets. Test concurrent leave, self-approval, overnight shifts, time zones, daylight saving, punch retry, changed managers, attendee visibility, read receipts and delivery failure. Use Mailpit during development and choose production email after region and retention decisions. Notifications for sensitive events carry links and minimal metadata.

## Phase 4 · Recruitment and performance

Covers postings, applicants, candidate documents, stage actions, interview scheduling, hiring-to-onboarding and scoped review cycles, rankings and publication. Excludes public applicant portal, survey delivery, external job boards, ATS/SaaS calendar sync and AI scoring. Exit requires candidate conversion replay safety, separation of candidate/employee identity, scoped reviewer visibility, permission changes mid-cycle and permission-aware dashboards. Confirm which historical demo actions represent real workflows.

## Phase 5 · Compensation and payroll

Covers structure versions, assignments, overrides, increments, claim and loan workflows, attendance inputs, run calculation/approval/publication, own payslip/history, finance reports and finance audit. Start with shadow payroll using approved sample rules, compare line totals and ledgers against a reference, then activate only after jurisdiction, currency, statutory tax, rounding, retentions and approvers are signed off. Excludes automated tax filing, bank disbursement, external accounting and unsupported jurisdictions. Cover late changes, negative adjustments, retroactive corrections, capped benefits, defaulted loans, approval overlap, partial failure and exact historical reproducibility.

## Phase 6 · Billing, release and operations

Covers hosted checkout, portal and invoice references if a provider is approved, webhook signatures/deduplication, entitlement provisioning, feature rollout, development fixture exclusion, observability, load and recovery exercises, and tenant-by-tenant data reconciliation. Excludes unapproved provider transactions, platform-wide tenant data access, tenant-specific deployment forks and automatic import of browser fixture data. Agree on real migration sources and controlled dry runs before importing any personnel data. Test out-of-order billing events, stale entitlement cache, payment failures, rollback, restores and API/worker load. Run the approved pilot in stages with halt signals for authorization, reconciliation, queue lag and elevated errors.

## Gates shared by every phase

- Add representative allowed and denied cases for every new action, covering same-org unauthorized and cross-org records, list/detail parity, redaction, pending/revoked memberships, direct routes, grants, jobs and artifacts where applicable.
- Test schema validation, valid transitions, idempotency, stale updates and transaction rollback using PostgreSQL. Check scope after role and organization switches and relationship changes.
- Run functional tests for keyboard, responsive layout and empty/loading/error states. In Antigravity `/browser`, exercise the changed pages and dialogs with affected roles and capture zero console errors for those runs. Include pertinent failed requests and expected denies in the evidence. [Antigravity browser command](https://antigravity.google/docs/commands/browser/)
- Confirm OWASP-oriented defensive controls, encrypted transit, secrets, media access, audit/redaction, rate caps and dependencies. Record test evidence and remaining blockers. Treat any release blocker in [blunderstoavoid.md](blunderstoavoid.md) as a failed gate.
- Keep provider choices and production activation gated by owner approval. Future candidates include SSO/SCIM, external calendar and job boards, timesheets, survey/pulse and organization-specific statutory integrations.
