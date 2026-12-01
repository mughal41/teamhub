# HR Portal: Role-Based Permissions

## Legend

| Level | Meaning |
|---|---|
| **Full** | Create, edit, manage (company-wide) |
| **Approve** | Approve or reject requests within scope |
| **View** | Read only |
| **Own** | Only own data (apply, submit, view) |
| **None** | No access |

## Roles and scope

| Role | Scope |
|---|---|
| Employee | Self only |
| Senior (1-2 devs) | Self + assigned juniors |
| Team Lead | Own team |
| HR Manager | Whole company |
| Finance Manager | Whole company |
| System Admin | Whole system (settings, not data) |

## Permission matrix

| Module | Employee | Senior (1-2 devs) | Team Lead | HR Manager | Finance Manager | System Admin |
|---|---|---|---|---|---|---|
| Profile | Own | Own | Own | Full | View | View |
| Punch / Attendance | Own | View | Approve | Full | View | None |
| Leave | Own | View | Approve | Full | View | None |
| Timesheet | Own | Approve (1st level) | Approve | View | View | None |
| Payroll / Salary | Own payslip | None | None | View | Full | None |
| Employee Records | None | View | View | Full | View | View |
| Reports | None | View (juniors) | View (team) | Full | Full | View |
| Roles & Settings | None | None | None | None | None | Full |
| Delete / Archive | None | None | None | None | None | Full |

## Role details

### Employee
- Edit own basic info
- Punch in/out, request punch correction
- Apply for leave
- Submit timesheet
- View own payslip only

### Senior (1-2 devs)
- Everything an Employee has, for self
- View juniors' attendance, leave, timesheets
- First-level timesheet approval
- Final leave/punch approval stays with Team Lead (can be delegated)
- No payroll access

### Team Lead
- Approve punch correction requests (team)
- Approve leave (team)
- Approve timesheets (team)
- Team reports
- No payroll, no delete

### HR Manager
- Onboarding / offboarding
- Employee records create and edit
- Leave policy, holidays
- Attendance corrections, final leave approval
- Salary: view only (offer letters, increments)
- No delete

### Finance Manager
- Payroll process and run
- Deductions, bonuses, adjustments
- View attendance and leave (needed for payroll)
- Financial reports
- No delete, no employee record editing

### System Admin
- Assign roles and permissions
- System settings, audit logs
- Archive / deactivate users
- No access to salary, leave, or attendance data

## Key principles

1. **Action + scope** - permission = what you can do + whose data. Example: `leave.approve` with scope `team`.
2. **Least privilege** - give only what the role needs.
3. **Payroll is Finance-only** - leads and seniors never see salary.
4. **No delete for business roles** - records are needed for audit; Admin archives instead of hard delete.
5. **Separation of duties** - Admin grants access but doesn't use sensitive data.
6. **Audit log everything** - every approval, edit, and payroll change is recorded.
