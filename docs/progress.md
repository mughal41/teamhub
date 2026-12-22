# TeamHub Implementation Progress Log

## 2026-12-18 — Phase 0 · Baseline Stabilization & Browser Parity Inventory

### Tasks Covered
- Workspace structure verification (`AGENTS.md`, `.agents/skills/execute-phase/SKILL.md`, `docs/*`, `docs/progress.md`)
- [x] Align the npm manifest and lockfile to the chosen supported versions and reproduce dependency installation (`npm ci`)
- [x] Restore baseline type-checking with the reconciled toolchain (`npm run lint`)
- [x] Restore and run the two existing unit-test files (`npm test`)
- [x] Record the bundle baseline (`npm run build`)
- [x] Inventory guest routes, recovery, sign-up and the shell controls (`/browser guest route and dialog sweep`)
- [x] Inventory role homes and shared profile/notification panels for all six fixture roles (`/browser six role homes and shell menus`)
- [x] Inventory directory, profile, quick/full onboarding and batch drawers, keyed by launch path (`/browser people and onboarding sweep`)
- [x] Inventory attendance, leave, inbox, tasks and calendar states and review dialogs (`/browser time and collaboration sweep`)
- [x] Inventory recruitment and performance tabs and dialogs (`/browser recruitment and performance sweep`)
- [x] Inventory payroll, structures, increments, benefits, loans, my pay, reports and both audits (`/browser compensation and audit sweep`)
- [x] Inventory personal docs/security/preferences, roles, organization and billing (`/browser settings and admin sweep`)
- [x] Record owner-approved role/provisioning decisions and deferred phase gates (`git diff --check`)

---

### Files Changed
- `package-lock.json` — Reconciled against `package.json` (`vite@8.4.4`, `typescript@7.1.2`, `vitest@5.1.2`, `@playwright/test`, `@testing-library/react`, `@testing-library/jest-dom`, `@types/react`, `@types/react-dom`, `jsdom`, etc.) via `npm install` + `npm ci` on Node.js `v24.24.0` (`npm v11.21.3`).
- `src/views/FinanceDashboardPage.tsx` — Fixed the remaining TypeScript error (`TS2345` at line 285): guarded `canAccessNav(user.roleId, "reports")` with `user?.roleId &&` so `undefined` is rejected fail-closed instead of passed as `RoleId`.
- `docs/design.md` — Recorded approved Phase 0 authorization baseline, `/audit` vs `/audit-logs` boundary, invitation-only registration + operator org-admin bootstrap, `/legacy-dashboard` retirement, `Launch Pulse Survey` deferral, and five Phase 0 browser acceptance cases.
- `docs/plan.md` — Recorded Phase 0 owner sign-off and blocked activations for open/deferred decisions.
- `docs/tasks.md` — Checked off all Phase 0 items (1–12).
- `docs/progress.md` — Created and recorded Phase 0 verification evidence and open sign-off gates.

---

### Commands & Verification Results (Node `v24.24.0` / npm `11.21.3`)
| Check | Command | Outcome |
| --- | --- | --- |
| Clean lockfile install | `npm ci --ignore-scripts=false` | Passed (`added 308 packages, and audited 309 packages in 6s`, exit `0`) |
| Type-checking | `npm run lint` (`tsc --noEmit`) | Passed (`0` errors, exit `0`) |
| Unit tests | `npm test` (`vitest run`, v5.1.2) | Passed (`2` test files, `21/21` tests passed in `1.55s`: `src/lib/__tests__/onboardingEngine.test.ts` 14/14, `src/hooks/__tests__/useOnboardingForm.test.tsx` 7/7) |
| Production build | `npm run build` (`vite build`, v8.4.4) | Passed (`2788` modules transformed in `1.44s`; `dist/index.html` `1.17 kB`, `dist/assets/index-CZwx5waP.css` `160.61 kB` / gzip `27.02 kB`, `dist/assets/index-HkalhpKE.js` `3,119.94 kB` / gzip `732.90 kB`, `dist/assets/login-bg-ToGoRoEp.webp` `455.32 kB`) |

*Toolchain note:* Host default nvm alias is `v20.20.2`; `Node.js v24.24.0` was installed via `nvm install 24` to satisfy `AGENTS.md` (Node.js 24 LTS) and `vitest@5.1.2` engine constraints (`^22.12.0 || ^24.0.0 || >=26.0.0`). Non-blocking warnings observed: Vite native-config `__dirname` warning in `vite.config.ts` / `vitest.config.ts`, `esbuild@^0.25.0` vs `vite@8.4.4` `peerOptional esbuild@"^0.27.0 || ^0.28.0"` override during `npm install`, and bundle chunk >500 kB warning.

---

### Browser Verification (`/browser` on `http://127.0.0.1:3002/`)
All seven Phase 0 browser sweeps were executed against the local Vite 8.4.4 dev server (`http://127.0.0.1:3002/`, chosen automatically by Vite because ports `3000` and `3001` were occupied on the host) using synthetic fixture accounts only (`employee@teamhub.corp`, `senior@teamhub.corp`, `lead@teamhub.corp`, `hr@teamhub.corp`, `finance@teamhub.corp`, `admin@teamhub.corp`).

- **Console & Network Outcome:** **0 console errors**, **0 uncaught page errors**, and **0 failed network requests (`HTTP >= 400`)** across all exercised routes, role switches, tabs, drawers, and modals.
- **Guest & Recovery Sweep:** `/` unauthenticated → `/login` redirect; `/login` password visibility toggle, Remember Me checkbox, demo role chooser, and Reset Password dialog (`Forgot Password?`); `/signup` registration form and login link; `/legacy-dashboard` fallback redirect when unauthenticated.
- **Six Role Homes & Shell Menus:** Exercised `/` and role homes for `employee`, `senior`, `team_lead`, `hr_manager`, `finance_manager`, and `system_admin`; tested header Quick Actions (`Apply Leave`, `Fix Punch`, `Add Task`), Notification Bell popover, Profile dropdown (`Switch Role (demo)`), and `390x844` mobile collapsed drawer + sticky mobile action bar. Verified `Access Denied` on `/dashboard/admin` (non-admin), `/employees` (`employee`), `/payroll` (`senior`, `team_lead`), `/recruitment` (`finance_manager`, `employee`).
- **People & Onboarding (`hr_manager`):** `/employees` (10 records, search, filter popover, Tile/Table toggle, onboarding action menu), `/employees/EMP-0178` & `/my-profile` (`Edit Personal Information`, `Upload Document`, `Add Internal Note`), `/employees/new` (Quick Add & Full Setup stages 1–4, `CandidateImporterModal`, `DraftManagerDrawer`, leave-confirmation dialog), `/employees/batch` (stages 1–4, `BatchSharedConfigDrawer`, `BatchEmployeeDetailDrawer`, `SpreadsheetImportModal`, `Clear Draft` confirmation cancelled cleanly).
- **Time & Collaboration:** `/attendance` (`hr_manager`, `employee`, `team_lead` views, chart, filters, `MarkAttendanceModal` date/time pickers, `Attendance Request Review`), `/leave` & `/leave-management` (`hr_manager`, `employee`, `team_lead`, `CustomDateRangeModal`, `AddLeaveModal`, `LeaveReviewModal`), `/inbox` (sample threads, filters, reply, forward, compose), `/calendar` (agenda/category filters, month/year switcher, event details, `New Agenda`, `Edit Details`).
- **Recruitment & Performance:** `/recruitment` (`hr_manager` + `employee` denied; vacancy/date/stage filters, candidate `Review` modal, `Schedules` detail & `Schedule Interview` modal, onboarding handoffs `/employees/new?candidateId=CAN-0044` & `/employees/batch?from=recruitment`), `/performance` (`hr_manager`, `team_lead` scoped, `employee` denied; period filters, `Performance Actions`, `View Previous Reports`, `Start New Review` multi-step draft cancelled without finalizing).
- **Compensation, My Pay, Reports & Audits:** `/compensation` & all 5 tabs (`/payroll`, `/structures`, `/increments`, `/benefits`, `/loans`) + all 5 legacy redirects (`/payroll/pay-structures`, `/payroll`, `/increments`, `/benefits`, `/loans`) with `EmployeePayrollModal`, `PayslipModal`, `AssignStructureModal`, `EmployeeOverrideModal`, `New Increment`/`Increment Review`, `Submit Medical Claim`/`Claim Review`, `New Loan`/`repayment detail`, and separation-of-duties own-request guards; `/my-pay` (`finance_manager` & `employee` payslip/salary/loans tabs); `/reports` (`finance_manager` + `employee` denied); `/audit` (`finance_manager` + `employee` denied) and `/audit-logs` (`system_admin` + `employee`/`hr_manager`/`finance_manager` denied).
- **Settings & Admin:** `/settings/personal-info`, `/settings/personal-documents`, `/settings/security` (`Change Password`, `2FA`, session revoke inline confirmation), `/settings/notifications`, `/notifications`, `/settings/roles` (`system_admin` + `employee` denied; 4 tabs, `AssignTeamModal`, `SubRoleModal`, `Clock-In Settings`), `/settings/organization` (`Update Logo`), `/settings/billing` (`Enterprise Pro`, `Change Plan`, `Plan & Usage`, `Add Payment Method`, `Restore Prototype Billing Logs`, inline remove confirmation cancelled).

---

### Prototype Parity Observations Carried Forward (for Phase 1–5 Enforcement)
1. **Direct Role Dashboard Routes:** `/dashboard/employee`, `/dashboard/senior`, and `/dashboard/team-lead` currently render for other authenticated roles without hitting `Access Denied` (unlike `/dashboard/admin`). Server-side/route policy must enforce explicit capability checks (`thingstoavoid.md`).
2. **Aggregate / Table Scope Mismatches in Prototype:** On `/leave` as `employee`, the Leave Activity table is scoped to 1 own row while top summary KPI cards still display company-wide totals (`6`). Must unify under policy-scoped queries in Phase 3 (`thingstoavoid.md`).
3. **Audit Route Overlap:** `system_admin` can currently open `/audit` (Finance Activity) directly by URL even though it is omitted from the Admin sidebar. Confirm exact Admin vs Finance boundary before Phase 1/5.
4. **Immediate Delete Without Confirmation:** On `/settings/personal-documents`, clicking `Delete` removes an uploaded document immediately without a confirmation modal (noted for Phase 2 UI/API parity).
5. **Pre-population & Minor Header/Table Overflow:** `/settings/personal-info` initializes blank instead of pre-populated from the active fixture employee; narrow header title truncation and horizontal table overflow exist on selected dense views at `1440px`.

---

### Phase 0 Owner Sign-Off & Closure (2026-12-18)
- **Approved Policies (recorded in `docs/design.md` and `docs/plan.md`):**
  1. **Authorization baseline:** Approved `docs/design.md` role matrix. `System Admin` receives redacted administrative audit at `/audit-logs` and is denied `/audit` by default; `/audit` requires an explicit finance audit capability. Custom roles stay within delegated capability and scope ceilings and cannot approve their own requests.
  2. **Provisioning & Dev Exclusion:** Invitation-only employee registration for production; controlled operator provisioning for the first organization administrator; fixture login and demo role switching strictly confined to development.
  3. **Legacy & Prototype Controls:** Retire legacy dashboard UI and redirect `/legacy-dashboard` to the signed-in user's role home (`/`). Defer `Launch Pulse Survey`. Keep prototype controls out of production.
  4. **Explicit Browser-Finding Acceptance Cases:** Guard direct role-dashboard URLs (`/dashboard/employee`, `/dashboard/senior`, `/dashboard/team-lead`, `/dashboard/admin`); scope leave KPI cards and tables to the same authorized records; enforce `/audit` vs `/audit-logs` boundary; require confirmation for personal document removal; populate `/settings/personal-info` from the signed-in user's profile.
- **Open / Deferred Decisions & Blocked Activations:**
  - Initial market & currencies → blocks Phase 5 live payroll activation (synthetic shadow payroll unblocked).
  - Data residency & retention → blocks Phase 2/3 production storage/email rollout and Phase 6 live data migration.
  - Hosting & external providers → blocks Phase 2/3/6 production provider wiring (local Phase 1/dev uses synthetic tenants and provider-neutral interfaces).
  - Production SLOs → remain open; Phase 1 & Phase 6 synthetic load results will be used to propose SLOs for owner review before Phase 6 pilot activation.
- **Phase 0 Status:** Closed (`git diff --check` passed). Next phase: **Phase 1 · Foundation**.


## 2026-12-18 · Phase 1 · Foundation

- **Completed Tasks:** `docs/tasks.md` Phase 1 items 1–19 checked `[x]` (Compose stack & Postgres non-owner/non-BYPASSRLS `teamhub_app` runtime role, uv/Django 5.2 LTS/Uvicorn/psycopg 3 async foundation, liveness/readiness probes, session cookies & org switching, same-origin CSRF & DB-backed auth throttling, invitation/reset tokens, TOTP MFA & 5-minute step-up verification, forced PostgreSQL RLS across tenant tables, capability matrix & delegation ceilings + self-grant ban, effective-dated role/config revisions with optimistic concurrency, redacted admin `/audit-logs` vs capability-gated `/audit`, DB-backed idempotency + jobs/leases + outbox replay, OpenAPI 3.1 contract + deterministic TS generator + `@tanstack/react-query`, production exclusion of demo/fixture controls + direct role-route guards + `/legacy-dashboard` redirect, async concurrency verification, Playwright E2E, and live `/browser` verification).
- **Files Changed:**
  - Infra & backend tooling: `.gitignore`, `infra/compose.yaml`, `infra/postgres/init/01-roles.sql`, `backend/pyproject.toml`, `backend/uv.lock`, `backend/manage.py`
  - Django ASGI & platform primitives (`backend/config/`, `backend/apps/platform/`): async settings/ASGI/middleware (`X-Request-ID`, `SameOriginCsrfMiddleware`), loop-keyed `AsyncConnectionPool` & RLS context helpers (`db.py`), Postgres throttling (`throttle.py`), append-only audit (`audit.py`), idempotency (`idempotency.py`), durable jobs/leases & `run_worker` (`jobs.py`, `outbox.py`, `management/commands/run_worker.py`), health probes (`api.py`)
  - Identity & tenancy (`backend/apps/identity/`, `backend/apps/tenancy/`): models & migrations, SHA-256 token hashing + off-loop password hashing (`security.py`), session/token/MFA services (`sessions.py`, `tokens.py`, `mfa.py`), capability & delegation policies (`policies.py`), v1 API endpoints (`api.py`)
  - OpenAPI & frontend integration: `backend/openapi/v1.yaml`, `scripts/openapi-gen.mjs`, `src/api/generated.ts`, `src/api/client.ts`, `src/api/queryClient.ts`, `src/api/queryKeys.ts`, `package.json`, `package-lock.json`, `vite.config.ts`, `playwright.config.ts`, `src/lib/appConfig.ts`, `src/lib/rbac.ts`, `src/main.tsx`, `src/App.tsx`, `src/context/AuthContext.tsx`, `src/components/auth/StepUpMfaModal.tsx`, `src/components/layout/Header.tsx`, `src/views/LoginPage.tsx`, `src/views/SignupPage.tsx`, `src/views/RolesPermissionsPage.tsx`, `src/views/OrganizationProfilePage.tsx`, `src/views/AuditLogsPage.tsx`
  - Verification suites: `backend/tests/conftest.py`, `backend/tests/db_helpers.py`, `backend/tests/seed_e2e.py`, `backend/tests/test_*.py` (17 test modules), `tests/identity.spec.ts`
- **Verification Results:**
  - `docker compose -f infra/compose.yaml config --quiet` -> exit 0 (`teamhub-postgres` healthy on `127.0.0.1:5433`).
  - `uv sync --project backend --locked` -> exit 0; `npm ci` -> exit 0.
  - `uv run --project backend python backend/manage.py migrate` -> exit 0; `uv run --project backend python backend/manage.py makemigrations --check --dry-run` -> `No changes detected`.
  - `uv run --project backend ruff check backend` -> `All checks passed!`.
  - `uv run --project backend pytest backend/tests` -> `23 passed in 16.39s` (covering liveness, readiness, membership/last-admin/supervision-cycle constraints, sessions/org-switching, CSRF/429 throttling, identity tokens, MFA step-up, capability matrix, forced RLS tenant isolation, delegation ceilings/self-grant/If-Match, org config revisions, redacted admin audit, idempotency replay/conflict, job leases, outbox replay, OpenAPI contract, and `test_async_load.py` with 40 concurrent ASGI requests alongside `pg_sleep(0.25)` + 2 concurrent worker batches under `< 3.0s`).
  - `npm run api:check` -> `OpenAPI types are in sync with backend/openapi/v1.yaml.`.
  - `VITE_DEMO_MODE=false npm run lint` -> exit 0 (`tsc --noEmit`).
  - `VITE_DEMO_MODE=false npm test` -> `2 passed (2)`, `21 passed (21)` (Vitest).
  - `VITE_DEMO_MODE=false npm run build` -> exit 0 (`dist/` built with demo login/role switcher excluded).
  - `npm run test:e2e -- identity.spec.ts` -> `2 passed (6.8s)` (verified non-demo bundle exclusion + live E2E cookie auth, org context switch, logout, role guards, 0 console/page errors).
  - `/browser` verification on `http://127.0.0.1:3003/` (backed by live Uvicorn + Postgres, synthetic E2E tenants, host-verified `blocked_origins: none`): verified non-demo `/login`, `Employee` (6/6 denied), `Finance Manager` (`/audit` allowed; `/audit-logs`, `/settings/roles`, `/settings/organization`, `/dashboard/admin` denied), `System Admin` (`/audit` denied; `/settings/roles` live templates + Step-Up MFA + `Ops Support Subrole` 201 Created; `/settings/organization` `Draft Rev #1` -> `Published Rev #1`; `/audit-logs` showing all 3 live events; mobile `390x844` layout; 0 console errors, 0 page errors, 0 unexpected HTTP >= 400).
- **Phase 1 Exit Gate & Open Deferred Decisions:**
  - All Phase 1 exit criteria in `docs/plan.md` are verified against PostgreSQL 17 with forced RLS, async ASGI handlers/worker loops, and cookie session/CSRF/MFA enforcement; `teamhub-postgres` remains running locally on `127.0.0.1:5433` with synthetic E2E seed data (`e2e-org-alpha`, `e2e-org-beta`).
  - **Proposed SLO baseline for owner review (from Phase 1 synthetic load test `test_async_load.py`, keeping production SLOs open):** local synthetic test validates 40 concurrent hot-path/health requests (`/context`, `/health/ready`, `/health/live`) alongside `SELECT pg_sleep(0.25)` completing under `3.0s` total elapsed wall time and 2 concurrent worker batches draining queued jobs/outbox events cleanly. Production availability, p95/p99 latency, and RPO/RTO SLOs remain open until owner sign-off ahead of Phase 6/8.
  - **Other Phase 0 open decisions unchanged:** initial market/currencies (blocks Phase 5 Payroll), data residency/retention schedules (blocks Phase 4/6 Document storage & retention enforcement), hosting/storage/email provider vendor choices (blocks Phase 4/8 S3/Mailpit production adapter activation).
- **Next Unchecked Task:** `docs/tasks.md` Phase 2 · People — `Add scoped directory list and safe filters.` (`uv run --project backend pytest backend/tests -k directory_scope`). Stopping at Phase 1 -> Phase 2 boundary for owner review.


## 2026-12-18 · Phase 2 · People

- **Completed Tasks:** `docs/tasks.md` Phase 2 items 1–15 checked `[x]` (scoped directory search/filters/counts, role-specific field projections, allowlisted own contact updates with `If-Match`, effective-dated employment & assignment changes synced to team/supervision scope, policy acknowledgment persistence, private upload quarantine & EICAR/scanner verdict callback, document permissions & short-lived signed download URLs with expiry & revocation enforcement, onboarding drafts with sensitive-key sanitization & `If-Match`, idempotent single-employee creation from drafts, spreadsheet dry-run diagnostics with formula-injection/duplicate/department checks, resumable per-row import commit with savepoint isolation, and live TanStack Query UI wiring across directory, employee detail/my-profile, personal info/documents/security, onboarding drafts/photo/submit, and batch CSV import).
- **Files Changed:**
  - Platform caching, storage, CSRF & worker (`backend/apps/platform/`, `backend/config/`): `models.py`, `migrations/0004_tenantcacheepoch.py`, `migrations/0005_tenant_epoch_rls.py`, `cache.py` (PostgreSQL-backed `auth_epoch`/`people_epoch` bounded LRU+TTL read cache), `storage.py` (async S3 HTTP + local private sandbox), `csrf.py` (`X-Scanner-Secret` webhook handling), `management/commands/run_worker.py` (`people.file_scan` EICAR quarantine scanner), `config/settings.py`, `config/urls.py`, `apps/tenancy/api.py`, `.gitignore`
  - People domain (`backend/apps/people/`): `__init__.py`, `apps.py`, `models.py`, `migrations/0001_initial.py`, `migrations/0002_people_constraints_rls.py` (composite tenant FKs, uniqueness, employment overlap trigger, forced RLS on all 12 tables), `schemas.py`, `projections.py`, `services.py`, `api.py`
  - OpenAPI & frontend integration (`backend/openapi/v1.yaml`, `src/`): updated `v1.yaml`, regenerated `src/api/generated.ts`, expanded `src/api/queryKeys.ts`, created `src/api/people.ts`, updated `src/context/AuthContext.tsx` (`/employees/new` and `/employees/batch` guard), added live views under `src/views/people/` (`LiveEmployeeListView.tsx`, `LiveEmployeeDetailsView.tsx`, `LivePersonalInfoView.tsx`, `LivePersonalDocumentsView.tsx`, `LiveSecuritySettingsView.tsx`, `LiveAddEmployeeView.tsx`, `LiveBatchOnboardingView.tsx`) and routed them in `EmployeeListPage.tsx`, `EmployeeDetailsPage.tsx`, `PersonalInformationPage.tsx`, `PersonalDocumentsPage.tsx`, `SecurityPrivacyPage.tsx`, `AddEmployeePage.tsx`, `BatchOnboardingPage.tsx`
  - Verification suites: `backend/tests/db_helpers.py`, `backend/tests/test_job_lease.py`, `backend/tests/seed_e2e.py`, `backend/tests/test_people_directory_and_projections.py`, `backend/tests/test_people_profiles_and_documents.py`, `backend/tests/test_people_onboarding_and_imports.py`, `tests/people.spec.ts`
- **Verification Results:**
  - `uv run --project backend python backend/manage.py migrate` & `makemigrations --check --dry-run` -> `No changes detected`.
  - `uv run --project backend ruff check backend` -> `All checks passed!`.
  - `uv run --project backend pytest backend/tests` -> `30 passed in 28.10s` (covering all Phase 1 + Phase 2 suites: `directory_scope`, `employee_projection`, `contact_update`, `assignment_dates`, `policy_acknowledgment`, `upload_quarantine`, `document_download`, `onboarding_draft`, `onboarding_submit`, `import_preview`, `import_replay`, `test_openapi_contract.py`, `test_job_lease.py`).
  - `npm run api:check` -> `OpenAPI types are in sync with backend/openapi/v1.yaml.`.
  - `VITE_DEMO_MODE=false npm run lint` -> exit `0` (`tsc --noEmit`).
  - `VITE_DEMO_MODE=false npm test` -> `2 passed (2)` files, `21 passed (21)` tests (Vitest).
  - `VITE_DEMO_MODE=false npm run build` -> exit `0` (`dist/` built with non-demo production bundle).
  - `npm run test:e2e` -> `3 passed (16.4s)` (`identity.spec.ts` + `people.spec.ts`, 0 console errors, 0 page errors).
  - `/browser` verification on `http://127.0.0.1:3003/` (host-verified `visited_origins: http://127.0.0.1:3003`, `blocked_origins: none`, desktop `1265x925` & mobile `390x844`): verified Employee (`/settings/personal-info` live population & persistence, `/my-profile`, `/settings/security` session rotation, `/settings/personal-documents` policy acknowledgment, quarantined upload, and explicit `Confirm Document Removal` dialog, `/employees` denied), Team Lead (team-scoped directory, `team_safe` detail, `404` out-of-scope deny, `/employees/new` denied), Finance (`finance` projection showing payroll identity and hiding personal contact), System Admin (`admin_identity` showing role slugs and hiding personal/payroll/HR compliance), and HR (`hr` projection, onboarding draft save/resume/409 duplicate conflict/creation, CSV dry-run formula/department/date diagnostics, valid commit & replay without duplication). Recorded `0` console errors, `0` page errors, `0` unexpected HTTP `>= 400` responses (expected `404` out-of-scope lead lookup and `409` duplicate email conflict observed as designed).
- **Phase 2 Exit Gate & Open Blockers:**
  - All Phase 2 backend/API/UI acceptance criteria pass using local PostgreSQL 17 with forced RLS, pooled async connections (`AsyncConnectionPool`), epoch-keyed read caching, and private local sandbox storage (`TEAMHUB_STORAGE_BACKEND=local`).
  - **Open Phase 0 deferred blockers relevant to Phase 2 production rollout:** Data residency & document/audit retention windows and external production S3 / antivirus / email provider choices remain open for owner sign-off (production Compose/Docker S3 service in `infra/compose.yaml` currently still references `minio/minio:latest` which returned pull access denied on Docker Hub; local dev and verification run with `TEAMHUB_STORAGE_BACKEND=local`, while switching Compose `s3` to `chrislusf/seaweedfs` or an approved S3 provider awaits infrastructure decision).
- **Next Unchecked Task:** `docs/tasks.md` Phase 3 · Time and collaboration — `Add versioned shifts, holidays and zone mapping.` (`uv run --project backend pytest backend/tests -k shift_calendar`). Stopping at Phase 2 -> Phase 3 boundary for owner review.


## 2026-12-18 · Phase 3 · Time and collaboration

- **Completed Tasks:** `docs/tasks.md` Phase 3 items 1–13 checked `[x]` (versioned shifts/holidays & timezone mapping, idempotent punch ledger & attendance day projections, two-stage attendance correction lead/HR workflow, leave balance accruals & pending/approved ledger reservations, self-service & reviewer leave workflows with self-approval prohibition and senior redaction, team/personal tasks, scoped calendar events & RSVP, inbox threads/messages/read receipts, notification center/preferences & email retry delivery in worker, and live TanStack Query wiring across all original React UI components and modals without altering visual layout).
- **Files Changed:**
  - Backend & Worker (`backend/apps/timekeeping/`, `backend/apps/collaboration/`, `backend/config/urls.py`, `backend/apps/platform/management/commands/run_worker.py`, `backend/openapi/v1.yaml`): wired all 25 Phase 3 REST endpoints under `/api/v1/orgs/<uuid:org_id>/`, required `Idempotency-Key` in OpenAPI schema for `/attendance/punches` and `/leave/requests`, enriched inbox thread detail receipts/unread state, fixed `dashboard_summary_view` capability check so `team`-scoped leads receive pending approval queues, and wired per-org `process_pending_email_deliveries` execution in `run_worker_iteration`.
  - Backend tests & E2E seed (`backend/tests/test_timekeeping.py`, `backend/tests/test_collaboration.py`, `backend/tests/seed_e2e.py`): covered all 9 backend Phase 3 markers (`shift_calendar`, `punch_ledger`, `correction_workflow`, `leave_reservation`, `leave_review`, `task_scope`, `calendar_scope`, `inbox_receipts`, `notification_delivery`) and seeded idempotent Phase 3 fixtures in `e2e-org-alpha`.
  - Frontend live API wiring preserving original UI (`src/api/generated.ts`, `src/api/queryKeys.ts`, `src/api/timeCollab.ts`, `src/lib/timeCollabMappers.ts`, `src/hooks/useLiveTimeCollabData.ts`, `src/context/AuthContext.tsx`, `src/context/GlobalModalsContext.tsx`, `src/components/auth/RoleScopeBanner.tsx`, `src/components/layout/Header.tsx`, `src/components/tasks/AddTaskModal.tsx`, `src/components/leave/AddLeaveModal.tsx`, `src/components/leave/LeaveReviewModal.tsx`, `src/components/attendance/EmployeeAttendanceRequestModal.tsx`, `src/components/attendance/AttendanceCorrectionModal.tsx`, `src/views/AttendancePage.tsx`, `src/views/LeaveManagementPage.tsx`, `src/views/InboxPage.tsx`, `src/views/CalendarPage.tsx`, `src/views/NotificationsPage.tsx`, `src/views/NotificationSettingPage.tsx`, `src/views/EmployeeDashboardPage.tsx`, `src/views/SeniorDashboardPage.tsx`, `src/views/TeamLeadDashboardPage.tsx`, `src/views/DashboardPage.tsx`). Replaced empty avatar URLs with a valid inline SVG data URL, fixed open-modal state reset on TanStack Query refetches, fixed `"On-Time"` and `"Cancelled"` (`Withdrawn`) status mappings, displayed authenticated user names in `RoleScopeBanner`, and hid prototype seed/clear/pulse-survey controls when `isApiMode` is active.
  - E2E tests (`tests/phase3_time_collab.spec.ts`, `tests/people.spec.ts`): updated assertions to match the original TeamHub UI and modals across Employee, Senior Specialist, and Team Lead flows.
- **Verification Results:**
  - `uv run --project backend ruff check backend` -> `All checks passed!`.
  - `uv run --project backend python backend/manage.py makemigrations --check --dry-run` -> `No changes detected`.
  - `uv run --project backend pytest backend/tests` -> `39 passed in 45.73s` (all Phase 1, Phase 2, and Phase 3 suites).
  - `npm run api:check` -> `OpenAPI types are in sync with backend/openapi/v1.yaml.`.
  - `VITE_DEMO_MODE=false npm run lint` -> exit `0` (`tsc --noEmit`).
  - `VITE_DEMO_MODE=false npm test` -> `2 passed (2)` files, `21 passed (21)` tests (Vitest).
  - `VITE_DEMO_MODE=false npm run build` -> exit `0` (`dist/assets/index-BG3JT2ss.js`).
  - `npm run test:e2e` -> `4 passed (26.6s)` (`identity.spec.ts`, `people.spec.ts`, `phase3_time_collab.spec.ts`, 0 console errors, 0 page errors).
  - `/browser` verification on `http://127.0.0.1:3003` (host-verified `visited_origins: http://127.0.0.1:3003`, `blocked_origins: none`, `final_step_68.png`): confirmed original modals and UI layout intact across Employee (`/` Quick Action + `Add Personal Task`, `/attendance` + `Request Attendance Correction`, `/leave` + `Apply for Leave` + `Withdraw` -> `Withdrawn`, `/inbox`, `/calendar`, `/notifications`, `/settings/notifications` persisted `Daily Digest`), Senior Specialist (`/` and `/leave` showing `[Reason omitted for scope]` without `Treasury Coworker` and `0` approval buttons), and Team Lead (`/` squad queues and `/attendance` `Attendance Request Review` supervisor approval returning HTTP 200 `pending_hr`), with `0` console errors and `0` unexpected 4xx/5xx API responses.
- **Phase 3 Exit Gate & Open Blockers:**
  - All Phase 3 backend, OpenAPI, frontend, E2E, and interactive browser acceptance checks pass locally using PostgreSQL 17 with forced RLS and synthetic tenants.
  - Open Phase 0 infrastructure decisions remain unchanged (`infra/compose.yaml` references `minio/minio:latest`, which failed Docker Hub pull; local dev uses `TEAMHUB_STORAGE_BACKEND=local`, and production storage/email/residency choices remain open until owner sign-off).
- **Next Unchecked Task:** `docs/tasks.md` Phase 4 · Hiring and reviews — `Add job-opening lifecycle.` (`uv run --project backend pytest backend/tests -k job_opening`). Stopping at Phase 3 -> Phase 4 boundary for owner review.


## 2026-12-21 · Phase 4 · Hiring and reviews

- **Completed Tasks:** `docs/tasks.md` Phase 4 items 1–8 checked `[x]` (job-opening lifecycle with `If-Match` & tenant isolation, application stage history & candidate data scope redaction, scoped interview scheduling & participant feedback, idempotent candidate conversion to onboarding draft + post-submit employee link without merging candidate/employee identities, review cycles & reviewer assignment scope with self-review guard & mid-cycle revocation, performance score submission & selective publication keeping draft answers/private calibration notes hidden from subjects, live Recruitment/Candidate Importer/Onboarding conversion wiring, and live scoped Performance/ReviewWorkflow/EmployeePerformanceProfile wiring preserving the original TeamHub UI).
- **Files Changed:**
  - Platform & People cross-domain updates (`backend/apps/platform/`, `backend/apps/people/`, `backend/config/`): `platform/models.py`, `platform/migrations/0007_tenantcacheepoch_hiring_reviews_epochs.py`, `platform/cache.py` (`hiring_epoch` & `reviews_epoch` invalidation + epoch-keyed bounded cache), `platform/http.py` (`parse_uuid_param`), `people/services.py` (`submit_onboarding_draft` updates `hiring_application.onboarded_employee_id` & bumps `hiring_epoch`), `config/settings.py`, `config/urls.py`, `openapi/v1.yaml` (all 19 `/recruitment/*` and `/performance/*` endpoints).
  - Hiring domain (`backend/apps/hiring/`): `__init__.py`, `apps.py`, `models.py` (`JobOpening`, `Candidate`, `Application`, `StageEvent`, `Interview`, `InterviewParticipant`), `migrations/0001_initial.py`, `migrations/0002_hiring_constraints_rls.py` (composite tenant FKs, unique partial index `hiring_app_org_draft_uq`, forced PostgreSQL RLS), `schemas.py`, `services.py`, `projections.py`, `api.py`.
  - Performance Reviews domain (`backend/apps/reviews/`): `__init__.py`, `apps.py`, `models.py` (`ReviewCycle`, `ReviewAssignment`, `ReviewRecord`, `ReviewAnswer`), `migrations/0001_initial.py`, `migrations/0002_reviews_constraints_rls.py` (composite tenant FKs, `reviews_no_self_review_trg` DB trigger, forced RLS), `schemas.py`, `services.py`, `projections.py`, `api.py`.
  - Backend tests & E2E fixtures (`backend/tests/`): `db_helpers.py`, `test_hiring.py`, `test_reviews.py`, `seed_e2e.py` (idempotent Phase 4 job openings, applications, scheduled interviews, review cycles, assignments, draft/published review records).
  - Frontend live wiring preserving original UI (`src/api/generated.ts`, `src/api/queryKeys.ts`, `src/api/hiringReviews.ts`, `src/views/RecruitmentPage.tsx`, `src/views/people/LiveAddEmployeeView.tsx`, `src/views/people/LiveBatchOnboardingView.tsx`, `src/views/PerformancePage.tsx`, `src/components/performance/ReviewWorkflow.tsx`, `src/components/performance/EmployeePerformanceProfile.tsx`, `src/components/auth/RoleScopeBanner.tsx`).
  - E2E specs (`tests/phase4_hiring_reviews.spec.ts`).
- **Verification Results:**
  - `uv run --project backend ruff check backend` -> `All checks passed!`.
  - `uv run --project backend python backend/manage.py makemigrations --check --dry-run` -> `No changes detected`.
  - `uv run --project backend pytest backend/tests` -> `44 passed in 56.59s` (all Phase 1–4 suites including `test_hiring.py` and `test_reviews.py` for `job_opening`, `candidate_scope`, `interview_schedule`, `candidate_conversion`, `reviewer_assignment`, `review_publication`).
  - `npm run api:check` -> `OpenAPI types are in sync with backend/openapi/v1.yaml.`.
  - `VITE_DEMO_MODE=false npm run lint` -> exit `0` (`tsc --noEmit`).
  - `VITE_DEMO_MODE=false npm test` -> `2 passed (2)` files, `21 passed (21)` tests (Vitest).
  - `VITE_DEMO_MODE=false npm run build` -> exit `0` (`dist/assets/index-BKa1GHVB.js`).
  - `npm run test:e2e` -> `5 passed (42.1s)` (`tests/identity.spec.ts`, `tests/people.spec.ts`, `tests/phase3_time_collab.spec.ts`, `tests/phase4_hiring_reviews.spec.ts`, `0` console errors, `0` uncaught page errors).
  - `/browser` verification on `http://127.0.0.1:3003` (host-verified `visited_origins: http://127.0.0.1:3003`, `blocked_origins: none`, `final_step_51.png`): verified `/employees/batch` Candidate Importer (`Lukas Weber`), `/recruitment` openings/candidates/schedules, stage advancement & live interview scheduling (`Browser Interview Sync`), hired candidate conversion to `/employees/new?candidateId=...` -> `Employee Created` (`EMP-BRW-401`) -> `/recruitment` onboarded employee profile link, plus `/performance` across Team Lead (`Employee Synth` visible, `Treasury Coworker` hidden, `Save Draft` persisted), HR Manager (org-wide records, `Publish & Close` persisted), and Employee (self-only published profile without `Start New Review` and without `HR private calibration note`, `/recruitment` showing `Access Denied`), with `0` console errors and `0` unexpected 4xx/5xx API responses. Post-browser polish (`RoleScopeBanner` `scopeOverride` on `/performance` + compact `"Onboarded"` row label in `RecruitmentPage`) was verified via fresh `tsc --noEmit`, `vitest run`, `vite build`, and `npm run test:e2e` (`5 passed`).
- **Phase 4 Exit Gate & Open Blockers:**
  - All Phase 4 backend, OpenAPI, frontend, E2E, and interactive browser acceptance checks pass locally using PostgreSQL 17 with forced RLS and synthetic tenants.
  - Open Phase 0 infrastructure decisions remain unchanged (`infra/compose.yaml` references `minio/minio:latest`, while local dev uses `TEAMHUB_STORAGE_BACKEND=local`; initial market/currencies and residency/retention schedules remain open ahead of Phase 5 Payroll & Phase 6/8 production rollout).
- **Next Unchecked Task:** `docs/tasks.md` Phase 5 · Finance — `Add effective-dated pay structures and assignments.` (`uv run --project backend pytest backend/tests -k structure_effectivity`). Stopping at Phase 4 -> Phase 5 boundary for owner review.
