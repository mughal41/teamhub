# Antigravity implementation tasks

Execute top to bottom. Each checkbox identifies a reviewable unit. Split any unexpectedly large checkbox into smaller consecutive checkboxes before implementation. A test selector below names the spec to create alongside that task. Run from repo root. `npm run test:e2e -- <spec>` selects future Playwright specs. Backend selectors use `uv run --project backend pytest backend/tests -k <case>`. Keep each box open until its own check passes and verify phase-wide gates in [plan.md](plan.md).

## Phase 0 · Baseline

- [x] Align the npm manifest and lockfile to the chosen supported versions and reproduce dependency installation. `npm ci`
- [x] Restore baseline type-checking with the reconciled toolchain. `npm run lint`
- [x] Restore and run the two existing unit-test files. `npm test`
- [x] Record the bundle baseline. `npm run build`
- [x] Inventory guest routes, recovery, sign-up and the shell controls. `/browser guest route and dialog sweep`
- [x] Inventory role homes and shared profile/notification panels for all six fixture roles. `/browser six role homes and shell menus`
- [x] Inventory directory, profile, quick/full onboarding and batch drawers, keyed by launch path. `/browser people and onboarding sweep`
- [x] Inventory attendance, leave, inbox, tasks and calendar states and review dialogs. `/browser time and collaboration sweep`
- [x] Inventory recruitment and performance tabs and dialogs. `/browser recruitment and performance sweep`
- [x] Inventory payroll, structures, increments, benefits, loans, my pay, reports and both audits. `/browser compensation and audit sweep`
- [x] Inventory personal docs/security/preferences, roles, organization and billing. `/browser settings and admin sweep`
- [x] Record owner-approved role/provisioning decisions and deferred phase gates. `git diff --check`

## Phase 1 · Foundation

- [x] Scaffold the ASGI app and test liveness. `uv run --project backend pytest backend/tests -k liveness`
- [x] Add development Postgres and service configuration. `docker compose -f infra/compose.yaml config --quiet`
- [x] Add async Postgres pool and readiness. `uv run --project backend pytest backend/tests -k readiness`
- [x] Add identity, tenant and membership migrations. `uv run --project backend pytest backend/tests -k membership_constraints`
- [x] Add session issue/rotation/revocation. `uv run --project backend pytest backend/tests -k session_lifecycle`
- [x] Add same-origin CSRF and auth throttling. `uv run --project backend pytest backend/tests -k csrf_and_throttling`
- [x] Add single-use invite and password-reset tokens. `uv run --project backend pytest backend/tests -k identity_tokens`
- [x] Add step-up MFA for privileged actions. `uv run --project backend pytest backend/tests -k step_up`
- [x] Add role grants and default-deny policy evaluation. `uv run --project backend pytest backend/tests -k capability_matrix`
- [x] Add tenant RLS and prove isolation on reused connections. `uv run --project backend pytest backend/tests -k tenant_rls`
- [x] Add role delegation limits and protected grant mutation. `uv run --project backend pytest backend/tests -k delegation_ceiling`
- [x] Add immutable org configuration revisions. `uv run --project backend pytest backend/tests -k config_revision`
- [x] Add audit event persistence and a redacted administrative projection. `uv run --project backend pytest backend/tests -k admin_audit`
- [x] Add transactional idempotency reservations. `uv run --project backend pytest backend/tests -k idempotency`
- [x] Add durable job lease, retry and stale-owner fencing. `uv run --project backend pytest backend/tests -k job_lease`
- [x] Add outbox dispatch and replay deduplication. `uv run --project backend pytest backend/tests -k outbox_replay`
- [x] Add the frontend OpenAPI type generation and drift check. `npm run api:check`
- [x] Wire session login, tenant context and production demo exclusion. `npm run test:e2e -- identity.spec.ts`
- [x] Wire role assignment, organization settings and admin audit. `/browser admin role, organization and audit pages under allowed and denied roles`

## Phase 2 · People

- [x] Add scoped directory list and safe filters. `uv run --project backend pytest backend/tests -k directory_scope`
- [x] Add employee detail and field projections. `uv run --project backend pytest backend/tests -k employee_projection`
- [x] Add safe own contact updates. `uv run --project backend pytest backend/tests -k contact_update`
- [x] Add effective-dated employment and assignment changes. `uv run --project backend pytest backend/tests -k assignment_dates`
- [x] Add policy acknowledgment persistence. `uv run --project backend pytest backend/tests -k policy_acknowledgment`
- [x] Add private upload quarantine and scanner callback. `uv run --project backend pytest backend/tests -k upload_quarantine`
- [x] Add document permissions and download expiry. `uv run --project backend pytest backend/tests -k document_download`
- [x] Add validated/versioned onboarding drafts. `uv run --project backend pytest backend/tests -k onboarding_draft`
- [x] Add single employee creation from a draft. `uv run --project backend pytest backend/tests -k onboarding_submit`
- [x] Add spreadsheet dry-run diagnostics. `uv run --project backend pytest backend/tests -k import_preview`
- [x] Add resumable per-row import commit. `uv run --project backend pytest backend/tests -k import_replay`
- [x] Connect directory, employee detail and self profile. `/browser self, lead and HR profile fields`
- [x] Connect own documents and credential/session settings. `/browser settings documents and security states`
- [x] Connect Quick Add, Full Setup, draft and photo controls. `/browser onboarding form, conflict and resume`
- [x] Connect batch drawers and spreadsheet dry-run/results. `/browser batch import invalid row and replay`

## Phase 3 · Time and collaboration

- [x] Add versioned shifts, holidays and zone mapping. `uv run --project backend pytest backend/tests -k shift_calendar`
- [x] Add punch ledger and attendance day projections. `uv run --project backend pytest backend/tests -k punch_ledger`
- [x] Add corrections with team and HR review. `uv run --project backend pytest backend/tests -k correction_workflow`
- [x] Add leave balance reservations and accrual. `uv run --project backend pytest backend/tests -k leave_reservation`
- [x] Add leave request and review decisions. `uv run --project backend pytest backend/tests -k leave_review`
- [x] Add scoped task commands. `uv run --project backend pytest backend/tests -k task_scope`
- [x] Add event and participant reads/commands. `uv run --project backend pytest backend/tests -k calendar_scope`
- [x] Add inbox threads and read state. `uv run --project backend pytest backend/tests -k inbox_receipts`
- [x] Add notification preferences, event projection and email retry. `uv run --project backend pytest backend/tests -k notification_delivery`
- [x] Connect attendance and shared punch/correction dialogs. `/browser attendance employee and reviewer states`
- [x] Connect leave balances and apply/review dialogs. `/browser leave employee and reviewer states`
- [x] Connect scoped role-home time summaries and approval queues. `/browser compound role home and scoped drill-downs`
- [x] Connect tasks, inbox, calendar and notification controls. `/browser collaboration pages, notification settings and quick actions`

## Phase 4 · Hiring and reviews

- [x] Add job-opening lifecycle. `uv run --project backend pytest backend/tests -k job_opening`
- [x] Add application stage history and candidate data scope. `uv run --project backend pytest backend/tests -k candidate_scope`
- [x] Add scoped interview scheduling. `uv run --project backend pytest backend/tests -k interview_schedule`
- [x] Add idempotent candidate conversion to an onboarding draft. `uv run --project backend pytest backend/tests -k candidate_conversion`
- [x] Add review cycles and reviewer assignment scope. `uv run --project backend pytest backend/tests -k reviewer_assignment`
- [x] Add performance score submission and publication. `uv run --project backend pytest backend/tests -k review_publication`
- [x] Connect recruitment, interview dialogs and candidate importer. `/browser recruitment to onboarding with fixture data`
- [x] Connect review workflow and scoped profile/ranking panels. `/browser employee, supervisor and HR performance views`

## Phase 5 · Finance

- [ ] Add effective-dated pay structures and assignments. `uv run --project backend pytest backend/tests -k structure_effectivity`
- [ ] Add employee overrides with deterministic precedence. `uv run --project backend pytest backend/tests -k override_precedence`
- [ ] Add increment proposal, decision and revision commands. `uv run --project backend pytest backend/tests -k increment_approval`
- [ ] Add benefit claim evidence and decisions. `uv run --project backend pytest backend/tests -k claim_scope`
- [ ] Add reimbursement ledger and cap enforcement. `uv run --project backend pytest backend/tests -k reimbursement_cap`
- [ ] Add loan installments and repayment ledger. `uv run --project backend pytest backend/tests -k loan_repayment`
- [ ] Freeze one payroll run's inputs and policy versions. `uv run --project backend pytest backend/tests -k payroll_snapshot`
- [ ] Add async payroll calculation and reference comparison. `uv run --project backend pytest backend/tests -k payroll_golden`
- [ ] Add four-eyes payroll approval and immutable publish. `uv run --project backend pytest backend/tests -k payroll_publish`
- [ ] Add explicit correction/supersession of a published run. `uv run --project backend pytest backend/tests -k payroll_correction`
- [ ] Generate and check private own payslip artifacts. `uv run --project backend pytest backend/tests -k payslip_download`
- [ ] Add scoped finance reports, exports and audit projections. `uv run --project backend pytest backend/tests -k finance_report_scope`
- [ ] Connect pay structures and override dialogs. `/browser finance structure, assignment and conflict screens`
- [ ] Connect increment, claim and loan workflows. `/browser compensation hub and each workflow dialog`
- [ ] Connect payroll run, payroll dialogs and own pay. `/browser finance run and employee published payslip`
- [ ] Connect finance home, reports and audit. `/browser finance projections and denied admin/employee visits`

## Phase 6 · Release

- [ ] Add approved hosted billing sandbox checkout and portal links. `uv run --project backend pytest backend/tests -k hosted_billing`
- [ ] Add verified webhook intake and ordering-safe entitlements. `uv run --project backend pytest backend/tests -k billing_entitlements`
- [ ] Connect billing settings and invoice links. `/browser billing sandbox and unauthorized role`
- [ ] Add API/worker metrics and sanitized correlation fields. `uv run --project backend pytest backend/tests -k telemetry_redaction`
- [ ] Test real-data-shaped import and reconciliation on synthetic fixtures. `uv run --project backend pytest backend/tests -k migration_reconciliation`
- [ ] Add and run production deployment checks. `uv run --project backend python backend/manage.py check --deploy --fail-level WARNING`
- [ ] Run backup restore and rollback drill and record timings. `uv run --project backend pytest backend/tests -k restored_data_smoke`
- [ ] Verify pool, queue and tenant fairness under the approved load envelope. `uv run --project backend pytest backend/tests -m load`
- [ ] Run full six-role end-to-end parity suite and console checks. `npm run test:e2e`
- [ ] Review deployment evidence and close only approved pilot gates. `git diff --check`
