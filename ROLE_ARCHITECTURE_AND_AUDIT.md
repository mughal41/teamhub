# TeamHub HRMS — Hybrid Role Architecture, Permissions Spec & Codebase Audit

> **Source Branch Audited**: `mughal41/teamhub` → `feature/admin-workspace`  
> **Reference Spec**: `public/assets/aistudio/hr-portal-permissions_d0e6af48.md`  
> **Design System**: TeamHub Mint/Forest Theme (`#28C2A9` / `#35BFA3` primary, `#0E4D41` deep forest, `#E4F2D3` soft sage, `#F9FAFB` canvas, `#FFFFFF` `16px` cards, `Inter` / `DM Sans`)

---

## 1. Architecture Decision: Hybrid Role-Aware Workspace

Rather than forcing every role onto a single filtered Admin Dashboard (which leaves `Employee` and `System Admin` with broken or empty widgets) or duplicating 6 separate apps, TeamHub should use a **Hybrid Architecture**:

1. **Dedicated Home Dashboard (`/`) per Role**: `DashboardPage.tsx` routes based on `user.roleId` to one of 6 purpose-built home views (`EmployeeHome`, `SeniorHome`, `TeamLeadHome`, `HrHome`, `FinanceHome`, `SystemAdminHome`) using existing `AppLayout`, `Card`, `RoleScopeBanner`, and `Recharts` components.
2. **Role-Filtered Navigation (`Sidebar` + `Header`)**: Each role sees only the modules permitted by `src/lib/rbac.ts`, with strict route guards in `ProtectedRoute.tsx`.
3. **Shared Module Pages with Explicit Action Modes**: Shared pages (`/attendance`, `/leave`, `/timesheets`, `/employees`, `/payroll`, `/reports`) switch cleanly between four UI/action modes:
   - **`own`**: Self-only records, employee selectors locked to `user`, no approve/manage buttons, payslip-only modal.
   - **`view`**: Read-only lists/drawers; all create, edit, approve, and finalize actions hidden.
   - **`approve`**: Scoped approval queues (`Senior` = 1st-level timesheets for assigned juniors; `Team Lead` = punch/leave/timesheet approvals for own team).
   - **`full`**: Full company/system management controls, with every mutation logged to `db_audit_logs`.

---

## 2. Permission Matrix Overview

| Module | Employee (`Self`) | Senior (`Self + Juniors`) | Team Lead (`Own Team`) | HR Manager (`Company`) | Finance Manager (`Company`) | System Admin (`System`) |
|---|---|---|---|---|---|---|
| **Profile** | Own | Own | Own | Full | View | View |
| **Punch / Attendance** | Own | View | Approve | Full | View | None |
| **Leave** | Own | View | Approve | Full | View | None |
| **Timesheet** | Own | Approve (1st level) | Approve | View | View | None |
| **Payroll / Salary** | Own payslip | None | None | View | Full | None |
| **Employee Records** | None | View | View | Full | View | View |
| **Reports** | None | View (juniors) | View (team) | Full | Full | View |
| **Roles & Settings** | None | None | None | None | None | Full |
| **Delete / Archive** | None | None | None | None | None | Full |

### Core Security & Governance Principles
1. **Action + Scope**: Every check evaluates both *capability* (`own` / `view` / `approve` / `full`) and *data scope* (`self` / `juniors` / `team` / `company`).
2. **Least Privilege**: Roles only see UI controls and data strictly required for their job.
3. **Payroll Is Finance-Only**: `Senior`, `Team Lead`, and `System Admin` never see salary figures; `HR Manager` has read-only salary visibility; only `Finance Manager` runs payroll or edits pay structures.
4. **No Delete for Business Roles**: Business roles cannot hard-delete records; only `System Admin` archives/deactivates users.
5. **Separation of Duties**: `System Admin` manages roles, settings, archiving, and audit logs, and has zero access to sensitive HR/payroll/performance/leave/attendance data.
6. **Audit Log Everything**: Every approval, rejection, profile/record edit, payroll run/override, role change, and user archive is recorded in an immutable audit log.

---

## 3. Dedicated Hybrid Home Pages & Exact Role Rules

### 3.1 Employee (`Self Only`)
- **UI Mock**: `src/assets/images/employee_workspace_ui_v2_1795888220261.jpg`
- **Sidebar**: `Dashboard`, `Inbox`, `Calendar`, `My Attendance`, `My Timesheets`, `My Payroll`, `Leave Management` *(Settings: Personal Info, Personal Docs, Security, Notifications)*
- **Dedicated Home (`/`)**:
  - **Scope Banner**: *"Self-service view — showing your own records only"*
  - **KPI Row (4 cards)**:
    1. `Today Punch` (current clock-in time + **Punch In / Punch Out** primary `#28C2A9` CTA)
    2. `Hours This Week` (`32.5h / 40h logged`)
    3. `Leave Balance` (`Annual` + `Sick` remaining days + quick **+ Apply Leave**)
    4. `Latest Payslip` (net pay + Paid badge + **View Payslip**)
  - **Main Grid**:
    - *My Weekly Timesheet* card (Mon–Fri daily hour inputs + **Submit Timesheet** button)
    - *My Leave & Punch Requests* status tracker (`Pending` / `Approved` / `Rejected` with supervisor/HR remarks)
    - *Monthly Calendar* + *Personal Attendance History* table (own rows only)
- **Can See**: Own profile & personal documents, own attendance logs, own leave balances/history, own timesheets, own payslips, company calendar/announcements.
- **Can Do**: Edit own basic personal info; Punch In/Out; submit punch correction requests; apply for leave; submit weekly timesheets; view/download own payslips.
- **Cannot See / Do**: Cannot view other employees, directory (`/employees`), team/company charts, recruitment, other people's salaries, pay structures, reports, roles/settings, or delete/approve anything.

---

### 3.2 Senior (`Self + Assigned Juniors`, 1–2 Devs)
- **UI Mock**: `src/assets/images/senior_workspace_ui_v2_1795888223038.jpg`
- **Sidebar**: `Dashboard`, `Inbox`, `Calendar`, `Employees` *(juniors view)*, `Attendance` *(juniors view)*, `Timesheets` *(1st-level approve)*, `Performance` *(juniors view)*, `Leave Management` *(juniors view)*, `Reports` *(juniors view)* — **No Payroll, No Recruitment**
- **Dedicated Home (`/`)**:
  - **Scope Banner**: *"Scope: Self + assigned juniors (Read-only on Attendance & Leave, 1st-level Approve on Timesheets)"*
  - **KPI Row (4 cards)**: `Assigned Juniors`, `Juniors Present`, `Timesheets to Review (1st Level)`, `My Leave Balance`
  - **Main Grid**:
    - *1st-Level Timesheet Approvals* table (assigned juniors only, with **Approve to Lead** and **Reject** actions)
    - *My Personal Punch & Requests* compact self-service bar
    - *Juniors Attendance & Leave Snapshot* (strictly read-only, `View-only` badges unless delegated by Team Lead)
    - *Junior Hours Overview* (`Recharts` bar chart)
- **Can See**: Everything an Employee sees for self + assigned juniors' attendance, leave requests, timesheets, basic employee info, and junior reports.
- **Can Do**: All Employee self-service actions for self + **1st-level approve/reject** assigned juniors' timesheets (+ leave/punch *only* when delegated by Team Lead).
- **Cannot See / Do**: **Zero access to Payroll/Salary**; cannot view employees outside assigned juniors; cannot perform final leave/punch approval (unless delegated); cannot edit employee records, access recruitment, manage roles/settings, or delete/archive.

---

### 3.3 Team Lead (`Own Team`)
- **UI Mock**: `src/assets/images/team_lead_workspace_ui_v2_1795888228344.jpg`
- **Sidebar**: `Dashboard`, `Inbox`, `Calendar`, `Employees` *(team view)*, `Attendance` *(team approve)*, `Timesheets` *(team approve)*, `Performance` *(team view)*, `Leave Management` *(team approve)*, `Team Reports` — **No Payroll, No Recruitment**
- **Dedicated Home (`/`)**:
  - **Scope Banner**: *"Scope: Own team — Approve Punch Corrections, Leave & Timesheets"*
  - **KPI Row (4 cards)**: `Team Members`, `Pending Punch Fixes`, `Pending Leaves`, `Pending Timesheets`
  - **Main Grid**:
    - *Unified Team Approval Queue* with tabs (`All`, `Punch Fixes`, `Leave`, `Timesheets`) + **Approve / Reject** actions + **"Delegate 1st-level to Senior"** toggle
    - *Team Attendance & Leave Today* status list
    - *Team Performance & Hours* area chart
- **Can See**: Own team's attendance, leave requests, timesheets, basic employee records, and team reports (+ own profile/requests).
- **Can Do**: Approve/reject own team's punch correction requests, leave requests (forwards to HR for final sign-off if 2-stage, or team approval per workflow), and timesheets (final team approval after Senior 1st-level); delegate 1st-level review to Senior; view team reports.
- **Cannot See / Do**: **Zero access to Payroll/Salary**; cannot see other teams; cannot create/edit/onboard/offboard employee records; cannot access recruitment, roles/settings, or delete/archive.

---

### 3.4 HR Manager (`Whole Company`)
- **UI Basis**: Existing `DashboardPage` Admin Workspace + HR Policy/Holiday & Offboarding additions
- **Sidebar**: `Dashboard`, `Inbox`, `Calendar`, `Employees`, `Attendance`, `Timesheets` *(View)*, `Performance`, `Payroll` *(View only)*, `Leave Management` *(+ Policy & Holidays)*, `Recruitment`, `Reports`
- **Dedicated Home (`/`)**:
  - Existing company-wide HR Dashboard (`Total Employees`, `Attendance %`, `Leave Requests`, `Job Applicants`, Schedule Calendar, Attendance Heatmap, Satisfaction, Team Performance, Tasks, Activities, Attendance Snapshot)
  - Enhanced with quick actions for **Onboarding / Offboarding**, **Leave Policy & Holidays**, and **Final HR Leave & Attendance Correction Approvals**.
- **Can See**: All company employee records & profiles, company-wide attendance, leave, timesheets (`View`), salary/payroll (`View` only for offer letters & increments), performance, recruitment, and company reports.
- **Can Do**: Onboard new employees & run offboarding checklists; create and edit employee records; manage leave policies & company holidays; handle attendance corrections & **final leave approvals**; manage recruitment pipeline.
- **Cannot See / Do**: **Cannot run/edit payroll**, modify pay structures, or adjust deductions/bonuses (`View` only); cannot access `Roles & Settings` or `Delete / Archive` users.

---

### 3.5 Finance Manager (`Whole Company`)
- **UI Mock**: `src/assets/images/finance_workspace_ui_v2_1795888231607.jpg`
- **Sidebar**: `Dashboard`, `Inbox`, `Calendar`, `Employees` *(View)*, `Attendance` *(View)*, `Timesheets` *(View)*, `Leave Management` *(View)*, `Payroll` *(Full)*, `Financial Reports` — **No Recruitment**
- **Dedicated Home (`/`)**:
  - **Scope Banner**: *"Scope: Whole company — Full Payroll & Financial Reports (View-only on Attendance & Leave)"*
  - **KPI Row (4 cards)**: `Gross Payroll`, `Allowances & Bonus`, `Total Deductions`, `Payroll Status (Paid / Pending)`
  - **Main Grid**:
    - *Monthly Payroll Run & Adjustments* (segmented cost bar, multi-series payroll trend chart, **Run Payroll** & **Pay Structures** CTAs)
    - *Payroll Inputs from Attendance & Leave (Read-Only)* (unpaid leave deductions, overtime hours, **Export Financial Register** button)
    - *Payroll Register* table with `Process` / `Review` / `Download` actions
- **Can See**: Company-wide payroll, pay structures, compensation overrides, financial reports, and read-only views of employee records, attendance, leave, and timesheets needed for payroll.
- **Can Do**: Process and run monthly payroll; configure pay structures, deductions, bonuses, and overrides; generate/export financial reports and payslips.
- **Cannot See / Do**: Cannot create/edit/onboard/offboard employee records; cannot approve/edit attendance, leave, or timesheets; cannot access recruitment, roles/settings, or delete/archive.

---

### 3.6 System Admin (`Whole System — Settings, Not Sensitive Data`)
- **UI Mock**: `src/assets/images/system_admin_workspace_ui_v2_1795888232934.jpg`
- **Sidebar**: `Dashboard (Admin Console)`, `Employees` *(Account Directory — View)*, `Roles & Permissions`, `Audit Logs`, `User Archive`, `Organization`, `Security & Billing`, `System Reports` — **No Attendance, Leave, Timesheets, Payroll, Performance, or Recruitment**
- **Dedicated Home (`/`)**:
  - **Scope Banner**: *"Separation of duties active — System settings, role assignment, archiving & audit logs only"*
  - **KPI Row (4 cards)**: `Active Users`, `Archived Users`, `Audit Events (24h)`, `2FA Adoption`
  - **Main Grid**:
    - *User Role Assignment & Archive* table (Name, Email, Role selector dropdown, Active/Archived badge, **Archive / Restore** button)
    - *Live Audit Log Stream* (filterable activity feed of payroll runs, leave/punch/timesheet approvals, record edits, role changes)
- **Can See**: Basic user directory (`View` only: name, email, department, role, account status), roles & permission matrix, system settings, organization/billing, system usage reports, and full audit logs.
- **Can Do**: Assign/update user roles & permissions; configure system settings (org profile, security/2FA, punch mode `2-punch`/`4-punch`, billing); **archive / deactivate** (and restore) user accounts; inspect/export audit logs.
- **Cannot See / Do**: **Zero access** to Payroll/Salary, Leave requests, Attendance logs, Timesheets, Performance reviews/scores, or Recruitment data.

---

## 4. Current Codebase Status: Done vs. Missing (Per Role & Per Module)

### 4.1 Module Status Summary

| Module | Current Status | What Is Already Built (`feature/admin-workspace`) | What Is Still Missing / Broken |
|---|---|---|---|
| **RBAC Core & Auth** | **Achieved (Foundation)** | `src/lib/rbac.ts` (exact 6×9 matrix), `src/lib/roleScope.ts` (`own`/`team`/`company`), `AuthContext.tsx` (6 demo logins + Header role switcher), `ProtectedRoute.tsx`, `Sidebar.tsx` nav filtering. | `SignupPage.tsx` is non-functional UI; `roleScope.ts` uses hardcoded `teamNames` instead of dynamic manager/team assignment; no Delegation state. |
| **Dedicated Role Homes** | **Missing (0 / 6 tailored)** | `DashboardPage.tsx` filters KPI cards and rows via `filterByRoleScope` and hides `Seed/Clear DB` unless `canManage("roles")`. | All 6 roles share the HR Admin Dashboard layout; Employee/Senior/Team Lead/Finance/System Admin dedicated homes from Section 3 do not exist yet. |
| **Profile & Personal Docs** | **Partial** | `EmployeeDetailsPage.tsx` blocks edit unless `canManage("employees")` (`hr_manager`) and hides salary unless `canView("payroll")`. | `/settings/personal-info` & `/settings/personal-documents` use single global `localStorage` keys (not per-user); not read-only for `Finance`/`System Admin`; `Employee` cannot edit own basic info on their employee profile. |
| **Punch / Attendance** | **Partial** | `System Admin` blocked; list scoped via `filterByRoleScope`; 2-stage `AttendanceCorrectionModal` (`team_lead` → `hr_manager`); `MarkAttendanceModal` supports 2-punch/4-punch. | **Write leak**: `MarkAttendanceModal` is open to `View`-only roles (`Senior`, `Finance`) and `Employee` can pick other employees.<br>**Data bug**: `AttendancePage` saves filtered `records` back to `db_attendance`, wiping other users' rows.<br>No live Punch In/Out clock; no Senior delegation. |
| **Leave Management** | **Partial** | `System Admin` blocked; list scoped via `filterByRoleScope`; `Approve`/`Reject` & `LeaveReviewModal` gated by `canApprove("leave")`. | **Write leak**: `View`-only roles (`Senior`, `Finance`) still see `Add Leave`, and `AddLeaveModal` lets `Employee` apply for others.<br>No HR **Leave Policy & Holidays** editor; `Team Lead` directly finalizes leave instead of optional HR final stage; no Senior delegation. |
| **Timesheets** | **Missing (0%)** | Listed as a key in `src/lib/rbac.ts` and displayed in `/settings/roles`. | Entire module missing: no `/timesheets` page, no submission UI, no `db_timesheets` store, no 2-level (`Senior` → `Team Lead`) approval flow. |
| **Payroll / Salary** | **Partial (Critical Leak)** | `Senior`, `Team Lead`, `System Admin` blocked from `/payroll` and salary hidden on `/employees/:id`; `Employee` rows filtered to own; `Pay Structures` button hidden unless `canManage("payroll")`. | **Critical leak**: `HR Manager` (`View`) and `Employee` (`Own payslip`) can click payroll rows (`handleRowClick`) to open `EmployeePayrollModal` and save/finalize payroll.<br>`/payroll/pay-structures` has no `canManage("payroll")` route guard.<br>No HR Offer Letters / Increments view. |
| **Employee Records** | **Achieved** *(minor gap)* | `Employee` blocked; `Senior`/`Team Lead`/`Finance`/`System Admin` read-only (`team` or `company`); `HR Manager` can create (`/employees/new`) and edit (`/employees/:id`). | No structured **Offboarding** workflow for `HR Manager`. |
| **Performance** | **Partial (Scope Leak)** | Scoped by `filterByRoleScope` on `employees`; `EmployeePerformanceProfile` and `ReviewWorkflow` implemented. | **Separation-of-duties leak**: `System Admin` can access `/performance` (because `ROUTE_ACCESS` checks `employees` view) and see appraisal scores; `ReviewWorkflow` isn't restricted to managers/HR. |
| **Recruitment** | **Achieved** | Restricted to `hr_manager` in `Sidebar` and `ProtectedRoute`; full ATS pipeline (`db_candidates`, `db_jobs`, `db_schedules`). | None for role permissions (HR-only as intended). |
| **Reports** | **Missing (Module)** | Inline charts exist inside Dashboard, Attendance, Leave, Payroll, and Performance pages. | No dedicated `/reports` page, no role-specific report templates (Junior / Team / HR / Finance / System), and no permission-gated CSV/PDF export. |
| **Roles & Settings** | **Partial** | `/settings/roles`, `/settings/organization`, `/settings/billing` gated to `system_admin` (`canManage("roles")`). | `/settings/roles` (`RolesPermissionsPage.tsx`) is static/read-only — Admin cannot assign roles to users or edit permissions; no UI toggle for `hrms_punch_system` (`2-punch` vs `4-punch`). |
| **Delete / Archive** | **Missing (0%)** | Business roles cannot hard-delete employee records. | No **Archive / Deactivate Users** flow for `System Admin` anywhere; `PersonalDocumentsPage` allows hard-deleting documents without role checks. |
| **Audit Logs** | **Missing (0%)** | Mentioned in `RolesPermissionsPage` notes. | No `db_audit_logs` store, no event logging on approvals/edits/payroll/role changes, and no `/audit-logs` viewer for `System Admin`. |
| **Inbox & Calendar** | **Unscoped** | Full Inbox client and Calendar event CRUD work via `localStorage`. | Not scoped per user/role (`InboxPage` and `CalendarPage` show the same global mock data to everyone). |

---

### 4.2 Per-Role Readiness Snapshot

- **HR Manager**: **~75% done** — Core workspace, employee onboarding/editing, attendance/leave review, performance, and recruitment exist. *Missing*: Leave Policy & Holidays manager, Offboarding workflow, read-only enforcement on Payroll (`View` only), Timesheets (`View` only), and Reports module.
- **Finance Manager**: **~55% done** — Full Payroll workbench, Pay Structures, and read-only Employee/Attendance/Leave access exist. *Missing*: Dedicated `FinanceHome`, blocking Employee/Attendance/Leave write modals (`Add Leave`, `Mark Attendance`), Timesheets (`View`), Financial Reports exports, and audit logging.
- **Team Lead**: **~45% done** — Team-scoped views and Punch/Leave approval modals work. *Missing*: `TeamLeadHome` unified approval queue, Timesheets approval, `Delegate to Senior` toggle, Team Reports, and fixing the `AttendancePage` filtered-save bug.
- **Senior**: **~30% done** — Can view assigned juniors' Employees/Attendance/Leave. *Missing*: `SeniorHome`, entire **Timesheets** 1st-level approval flow, locking out `Mark Attendance` / `Add Leave` for juniors (read-only), and Junior Reports.
- **Employee**: **~25% done** — Login, own-row filtering on Attendance/Leave/Payroll, and `PayslipModal` exist. *Missing*: `EmployeeHome`, live Punch In/Out, Timesheet submission, locking `AddLeaveModal` / `MarkAttendanceModal` / `PayrollPage` / `PayStructuresPage` so they cannot edit others' records or payroll, and per-user Profile/Docs.
- **System Admin**: **~25% done** — Blocked from Attendance/Leave/Payroll and has access to Org Profile, Billing, Security, and static Roles matrix. *Missing*: `SystemAdminHome`, interactive **User Role Assignment**, **User Archive / Deactivate**, **Audit Logs** engine & viewer, system settings (`2-punch`/`4-punch`), and blocking access to `Performance` scores.

---

## 5. Recommended Implementation Order

1. **Phase 1 — Security, Scope & Bug Hardening**
   - Lock `PayrollPage` (`EmployeePayrollModal` read-only or disabled for `HR` & `Employee`) and guard `/payroll/pay-structures` with `canManage("payroll")`.
   - Fix `AttendancePage` save handlers to merge into `recordsRaw` instead of overwriting with filtered `records`.
   - Enforce `own` / `view` / `full` rules inside `AddLeaveModal`, `MarkAttendanceModal`, `PersonalInformationPage`, and `PersonalDocumentsPage`.
   - Remove `System Admin` access from `/performance` (separation of duties).
2. **Phase 2 — Missing Core Modules (`Timesheets`, `Audit Logs`, `User Archive & Role Assignment`, `Reports`)**
   - Create `src/lib/auditLog.ts` (`db_audit_logs`) and log every approval, payroll run, record edit, role change, and archive action.
   - Build `/timesheets` with Employee submission → Senior 1st-level approval → Team Lead final approval (plus HR/Finance read-only view).
   - Upgrade `/settings/roles` + add User Archive/Deactivate for `System Admin` and `/audit-logs`.
   - Build `/reports` with role-scoped views & exports.
3. **Phase 3 — Hybrid Dedicated Home Dashboards & HR Policy/Offboarding**
   - Implement `EmployeeHome`, `SeniorHome`, `TeamLeadHome`, `FinanceHome`, and `SystemAdminHome` inside `DashboardPage.tsx` matching the 5 UI mocks.
   - Add Leave Policy & Holidays config and Employee Offboarding workflow for `HR Manager`.
