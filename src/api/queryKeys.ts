/**
 * Tenant- and identity-scoped TanStack Query keys.
 * Clearing or cancelling keys under `identity(userId)` or `orgScope(orgId, userId)`
 * prevents cross-tenant or post-logout stale state leakage.
 */
export const queryKeys = {
  me: () => ["identity", "me"] as const,
  sessions: (userId: string) => ["identity", userId, "sessions"] as const,
  orgScope: (orgId: string, userId: string) => ["org", orgId, "actor", userId] as const,
  orgContext: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "context"] as const,
  roles: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "settings", "roles"] as const,
  configRevisions: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "settings", "config-revisions"] as const,
  adminAudit: (orgId: string, userId: string, cursor?: string) =>
    ["org", orgId, "actor", userId, "audit", "events", cursor ?? null] as const,
  orgUnits: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "org-units"] as const,
  employees: (
    orgId: string,
    userId: string,
    filters: {
      search?: string;
      status?: string;
      departmentId?: string;
      workModel?: string;
      cursor?: string | null;
    } = {}
  ) => ["org", orgId, "actor", userId, "employees", filters] as const,
  employeeDetail: (orgId: string, userId: string, employeeId: string) =>
    ["org", orgId, "actor", userId, "employee", employeeId] as const,
  myProfile: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "me", "profile"] as const,
  documents: (orgId: string, userId: string, employeeId?: string | null) =>
    ["org", orgId, "actor", userId, "documents", employeeId ?? null] as const,
  onboardingTemplates: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "onboarding", "templates"] as const,
  onboardingDrafts: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "onboarding", "drafts"] as const,
  importBatches: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "onboarding", "imports"] as const,
  importBatch: (orgId: string, userId: string, batchId: string) =>
    ["org", orgId, "actor", userId, "onboarding", "import", batchId] as const,
  shifts: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "time", "shifts"] as const,
  holidays: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "time", "holidays"] as const,
  attendanceDays: (
    orgId: string,
    userId: string,
    filters: { from?: string; to?: string; status?: string; q?: string } = {}
  ) => ["org", orgId, "actor", userId, "attendance", "days", filters] as const,
  attendanceCorrections: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "attendance", "corrections"] as const,
  leavePolicies: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "leave", "policies"] as const,
  leaveBalances: (orgId: string, userId: string, employeeId?: string | null) =>
    ["org", orgId, "actor", userId, "leave", "balances", employeeId ?? null] as const,
  leaveRequests: (
    orgId: string,
    userId: string,
    filters: { status?: string; q?: string } = {}
  ) => ["org", orgId, "actor", userId, "leave", "requests", filters] as const,
  tasks: (orgId: string, userId: string, status?: string) =>
    ["org", orgId, "actor", userId, "tasks", status ?? ""] as const,
  calendarEvents: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "calendar", "events"] as const,
  inboxThreads: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "inbox", "threads"] as const,
  inboxThreadDetail: (orgId: string, userId: string, threadId: string) =>
    ["org", orgId, "actor", userId, "inbox", "thread", threadId] as const,
  notificationPreferences: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "notification-preferences"] as const,
  notifications: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "notifications"] as const,
  recipients: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "recipients"] as const,
  dashboard: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "dashboard"] as const,
  recruitmentJobs: (orgId: string, userId: string, filters: { status?: string; search?: string } = {}) =>
    ["org", orgId, "actor", userId, "recruitment", "jobs", filters] as const,
  recruitmentApplications: (
    orgId: string,
    userId: string,
    filters: { jobOpeningId?: string; stage?: string; search?: string } = {}
  ) => ["org", orgId, "actor", userId, "recruitment", "applications", filters] as const,
  recruitmentApplicationDetail: (orgId: string, userId: string, applicationId: string) =>
    ["org", orgId, "actor", userId, "recruitment", "application", applicationId] as const,
  recruitmentInterviews: (
    orgId: string,
    userId: string,
    filters: { applicationId?: string } = {}
  ) => ["org", orgId, "actor", userId, "recruitment", "interviews", filters] as const,
  performanceCycles: (orgId: string, userId: string) =>
    ["org", orgId, "actor", userId, "performance", "cycles"] as const,
  performanceAssignments: (
    orgId: string,
    userId: string,
    filters: { cycleId?: string } = {}
  ) => ["org", orgId, "actor", userId, "performance", "assignments", filters] as const,
  performanceReviews: (
    orgId: string,
    userId: string,
    filters: { cycleId?: string; status?: string; search?: string } = {}
  ) => ["org", orgId, "actor", userId, "performance", "reviews", filters] as const,
  performanceReviewDetail: (orgId: string, userId: string, reviewId: string) =>
    ["org", orgId, "actor", userId, "performance", "review", reviewId] as const,
};
