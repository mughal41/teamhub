import * as React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Shield,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Briefcase,
  CheckCircle2,
  Clock,
  FileText,
  Download,
  Trash2,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { AppLayout } from "../../components/layout/AppLayout";
import { useAuth } from "../../context/AuthContext";
import {
  acknowledgePolicy,
  createEmploymentAssignment,
  deleteDocument,
  fetchDocuments,
  fetchEmployeeDetail,
  fetchMyProfile,
  fetchOrgUnits,
  issueDocumentDownload,
  updateOwnContact,
} from "../../api/people";
import { queryKeys } from "../../api/queryKeys";
import { queryClient } from "../../api/queryClient";
import { ApiError } from "../../api/client";

export function LiveEmployeeDetailsView({ selfProfileMode = false }: { selfProfileMode?: boolean }) {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { user, activeOrgId } = useAuth();
  const orgId = activeOrgId ?? "";
  const actorId = user?.id ?? "";

  const detailQuery = useQuery({
    queryKey: selfProfileMode
      ? queryKeys.myProfile(orgId, actorId)
      : queryKeys.employeeDetail(orgId, actorId, id ?? ""),
    queryFn: () =>
      selfProfileMode ? fetchMyProfile(orgId) : fetchEmployeeDetail(orgId, id ?? ""),
    enabled: Boolean(orgId && actorId && (selfProfileMode || id)),
  });

  const detail = detailQuery.data;
  const employeeId = detail?.id ?? id ?? "";

  const docsQuery = useQuery({
    queryKey: queryKeys.documents(orgId, actorId, employeeId),
    queryFn: () => fetchDocuments(orgId, employeeId),
    enabled: Boolean(orgId && actorId && detail?.allowed_actions?.view_documents && employeeId),
  });

  const orgUnitsQuery = useQuery({
    queryKey: queryKeys.orgUnits(orgId, actorId),
    queryFn: () => fetchOrgUnits(orgId),
    enabled: Boolean(orgId && actorId && detail?.allowed_actions?.edit_assignment),
  });

  const [isEditingContact, setIsEditingContact] = React.useState(false);
  const [phoneInput, setPhoneInput] = React.useState("");
  const [addressInput, setAddressInput] = React.useState("");
  const [preferredInput, setPreferredInput] = React.useState("");
  const [contactMsg, setContactMsg] = React.useState<string | null>(null);

  const [isAssignOpen, setIsAssignOpen] = React.useState(false);
  const [assignJobTitle, setAssignJobTitle] = React.useState("");
  const [assignDeptId, setAssignDeptId] = React.useState("");
  const [assignTeamId, setAssignTeamId] = React.useState("");
  const [assignEffDate, setAssignEffDate] = React.useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [assignReason, setAssignReason] = React.useState("");
  const [assignErr, setAssignErr] = React.useState<string | null>(null);

  const [confirmDeleteDoc, setConfirmDeleteDoc] = React.useState<{
    id: string;
    title: string;
  } | null>(null);
  const [feedbackMsg, setFeedbackMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!detail) return;
    setPhoneInput(detail.contact?.phone ?? "");
    setAddressInput(detail.contact?.residential_address ?? "");
    setPreferredInput(detail.preferred_name ?? "");
    setAssignJobTitle(detail.job_title ?? "");
    setAssignDeptId(detail.department_id ?? "");
    setAssignTeamId(detail.primary_team_id ?? "");
  }, [detail]);

  const contactMutation = useMutation({
    mutationFn: async () => {
      if (!detail?.contact) throw new Error("Contact record unavailable.");
      return updateOwnContact(orgId, detail.contact.version, {
        preferred_name: preferredInput,
        phone: phoneInput,
        residential_address: addressInput,
      });
    },
    onSuccess: async () => {
      setIsEditingContact(false);
      setContactMsg("Contact details saved.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.orgScope(orgId, actorId) });
    },
    onError: (err) => {
      setContactMsg(err instanceof ApiError ? err.message : "Failed to update contact.");
    },
  });

  const assignMutation = useMutation({
    mutationFn: async () =>
      createEmploymentAssignment(orgId, employeeId, {
        employment_type: detail?.employment_type || "full_time",
        job_title: assignJobTitle,
        department_id: assignDeptId || null,
        team_id: assignTeamId || null,
        effective_from: assignEffDate,
        change_reason: assignReason,
      }),
    onSuccess: async () => {
      setIsAssignOpen(false);
      setAssignErr(null);
      setFeedbackMsg("Effective-dated assignment updated.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.orgScope(orgId, actorId) });
    },
    onError: (err) => {
      setAssignErr(err instanceof ApiError ? err.message : "Assignment update failed.");
    },
  });

  const ackMutation = useMutation({
    mutationFn: (item: { item_key: string; title: string }) =>
      acknowledgePolicy(orgId, {
        employee_id: employeeId,
        policy_code: item.item_key.replace(/^policy:/, ""),
        policy_title: item.title,
        policy_version: "1.0",
      }),
    onSuccess: async () => {
      setFeedbackMsg("Policy acknowledged.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.orgScope(orgId, actorId) });
    },
  });

  const deleteDocMutation = useMutation({
    mutationFn: (docId: string) => deleteDocument(orgId, docId),
    onSuccess: async () => {
      setConfirmDeleteDoc(null);
      setFeedbackMsg("Document permanently removed.");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.documents(orgId, actorId, employeeId),
      });
    },
  });

  const handleDownload = async (docId: string) => {
    try {
      const dl = await issueDocumentDownload(orgId, docId);
      window.open(dl.download_url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setFeedbackMsg(err instanceof ApiError ? err.message : "Unable to download file.");
    }
  };

  if (detailQuery.isLoading) {
    return (
      <AppLayout
        title={selfProfileMode ? "My Profile" : "Employee Profile"}
        breadcrumbs={[{ label: selfProfileMode ? "My Profile" : "Employees" }]}
      >
        <div className="p-10 flex items-center justify-center gap-2 text-sm text-[#475569]">
          <Loader2 className="h-4 w-4 animate-spin text-[#0E4D41]" />
          Loading employee projection...
        </div>
      </AppLayout>
    );
  }

  if (detailQuery.isError || !detail) {
    const status = detailQuery.error instanceof ApiError ? detailQuery.error.status : 404;
    return (
      <AppLayout
        title="Profile Unavailable"
        breadcrumbs={[{ label: "Employees", href: "/employees" }, { label: "Unavailable" }]}
      >
        <div className="mx-auto max-w-lg mt-12 rounded-2xl border border-[#EBECEB] bg-white p-8 text-center space-y-4">
          <AlertCircle className="h-8 w-8 text-[#B42318] mx-auto" />
          <h2 className="text-lg font-bold text-[#203430]">
            {status === 404 ? "Employee record not found in your scope" : "Profile unavailable"}
          </h2>
          <p className="text-sm text-[#475569]">
            You may not hold permission for this employee record in the active organization.
          </p>
          <button
            type="button"
            onClick={() => navigate("/")}
            className="inline-flex h-10 items-center rounded-xl bg-[#0E4D41] px-5 text-xs font-bold text-white"
          >
            Return to Dashboard
          </button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout
      title={selfProfileMode ? "My Profile" : detail.full_name}
      breadcrumbs={[
        { label: selfProfileMode ? "My Profile" : "Employees", href: selfProfileMode ? undefined : "/employees" },
        { label: detail.full_name },
      ]}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!selfProfileMode ? (
            <button
              type="button"
              onClick={() => navigate("/employees")}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0E4D41] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Directory
            </button>
          ) : (
            <span />
          )}

          <div className="inline-flex items-center gap-2 rounded-xl border border-[#EBECEB] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569]">
            <Shield className="h-3.5 w-3.5 text-[#0E4D41]" />
            Projection tier:
            <span className="font-bold text-[#0E4D41]" data-testid="projection-tier">
              {detail.projection_tier}
            </span>
          </div>
        </div>

        {(feedbackMsg || contactMsg) && (
          <div className="rounded-xl border border-[#CBE8DF] bg-[#E6F4F1] px-4 py-2.5 text-xs font-semibold text-[#0E4D41]">
            {feedbackMsg || contactMsg}
          </div>
        )}

        {/* Work Identity Header */}
        <div className="rounded-2xl border border-[#EBECEB] bg-white p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-[#203430]">{detail.full_name}</h2>
              {detail.preferred_name && (
                <span className="text-xs font-medium text-[#475569]">
                  ({detail.preferred_name})
                </span>
              )}
              <span className="rounded-lg bg-[#E6F4F1] px-2 py-0.5 text-xs font-bold capitalize text-[#0E4D41]">
                {detail.status}
              </span>
            </div>
            <p className="text-sm font-medium text-[#475569]">
              {detail.job_title} · {detail.department_name || "Unassigned"} ·{" "}
              {detail.primary_team_name || "No Team"}
            </p>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569] pt-1">
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5" /> {detail.work_email}
              </span>
              <span className="inline-flex items-center gap-1 font-mono">
                <Briefcase className="h-3.5 w-3.5" /> {detail.employee_number}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" /> Hired {detail.hire_date}
              </span>
              {detail.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" /> {detail.location}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {detail.allowed_actions?.edit_contact && (
              <button
                type="button"
                onClick={() => setIsEditingContact((v) => !v)}
                className="h-9 rounded-xl border border-[#DCE2E0] bg-white px-3.5 text-xs font-bold text-[#203430] hover:bg-slate-50"
              >
                {isEditingContact ? "Cancel Edit" : "Edit Contact Info"}
              </button>
            )}
            {detail.allowed_actions?.edit_assignment && (
              <button
                type="button"
                onClick={() => setIsAssignOpen((v) => !v)}
                className="h-9 rounded-xl bg-[#0E4D41] px-3.5 text-xs font-bold text-white hover:bg-[#0B3C32]"
              >
                Change Assignment
              </button>
            )}
          </div>
        </div>

        {/* Inline Self Contact Edit */}
        {isEditingContact && detail.allowed_actions?.edit_contact && (
          <div className="rounded-2xl border border-[#CBE8DF] bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#203430]">Update Own Contact Info</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="text-xs font-semibold text-[#475569] space-y-1">
                <span>Preferred Name</span>
                <input
                  value={preferredInput}
                  onChange={(e) => setPreferredInput(e.target.value)}
                  className="w-full h-9 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="text-xs font-semibold text-[#475569] space-y-1">
                <span>Phone</span>
                <input
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  className="w-full h-9 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="text-xs font-semibold text-[#475569] space-y-1">
                <span>Residential Address</span>
                <input
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  className="w-full h-9 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={contactMutation.isPending}
                onClick={() => contactMutation.mutate()}
                className="h-9 rounded-xl bg-[#0E4D41] px-4 text-xs font-bold text-white disabled:opacity-50"
              >
                {contactMutation.isPending ? "Saving..." : "Save Contact"}
              </button>
            </div>
          </div>
        )}

        {/* Inline HR Assignment Change */}
        {isAssignOpen && detail.allowed_actions?.edit_assignment && (
          <div className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#203430]">Effective-Dated Assignment Change</h3>
            {assignErr && (
              <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-[#B42318]">
                {assignErr}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="text-xs font-semibold text-[#475569] space-y-1">
                <span>Job Title</span>
                <input
                  value={assignJobTitle}
                  onChange={(e) => setAssignJobTitle(e.target.value)}
                  className="w-full h-9 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="text-xs font-semibold text-[#475569] space-y-1">
                <span>Department</span>
                <select
                  value={assignDeptId}
                  onChange={(e) => setAssignDeptId(e.target.value)}
                  className="w-full h-9 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                >
                  <option value="">Unassigned</option>
                  {(orgUnitsQuery.data?.departments ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-[#475569] space-y-1">
                <span>Primary Team</span>
                <select
                  value={assignTeamId}
                  onChange={(e) => setAssignTeamId(e.target.value)}
                  className="w-full h-9 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                >
                  <option value="">No Team</option>
                  {(orgUnitsQuery.data?.teams ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-[#475569] space-y-1">
                <span>Effective From</span>
                <input
                  type="date"
                  value={assignEffDate}
                  onChange={(e) => setAssignEffDate(e.target.value)}
                  className="w-full h-9 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
            </div>
            <label className="block text-xs font-semibold text-[#475569] space-y-1">
              <span>Change Reason</span>
              <input
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder="Role transfer, promotion, or team reassignment"
                className="w-full h-9 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAssignOpen(false)}
                className="h-9 rounded-xl border border-[#DCE2E0] px-3.5 text-xs font-bold text-[#475569]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={assignMutation.isPending}
                onClick={() => assignMutation.mutate()}
                className="h-9 rounded-xl bg-[#0E4D41] px-4 text-xs font-bold text-white"
              >
                {assignMutation.isPending ? "Saving..." : "Apply Assignment"}
              </button>
            </div>
          </div>
        )}

        {/* Role-Projected Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {detail.contact && (
            <section
              data-testid="section-contact"
              className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-[#203430]">Personal & Contact Info</h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[#475569]">Personal Email</dt>
                  <dd className="font-semibold text-[#203430]">
                    {detail.contact.personal_email || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569]">Phone</dt>
                  <dd className="font-semibold text-[#203430] inline-flex items-center gap-1">
                    <Phone className="h-3 w-3" /> {detail.contact.phone || "—"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[#475569]">Residential Address</dt>
                  <dd className="font-semibold text-[#203430]">
                    {detail.contact.residential_address || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569]">Date of Birth</dt>
                  <dd className="font-semibold text-[#203430]">{detail.contact.dob || "—"}</dd>
                </div>
                <div>
                  <dt className="text-[#475569]">Emergency Contact</dt>
                  <dd className="font-semibold text-[#203430]">
                    {detail.contact.emergency_contact_name || "—"}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {detail.payroll_identity && (
            <section
              data-testid="section-payroll-identity"
              className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-[#203430]">Payroll Identity (Finance)</h3>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[#475569]">Tax ID</dt>
                  <dd className="font-mono font-semibold text-[#203430]">
                    {detail.payroll_identity.tax_identifier_masked || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569]">Bank Account</dt>
                  <dd className="font-semibold text-[#203430]">
                    {detail.payroll_identity.bank_name
                      ? `${detail.payroll_identity.bank_name} ••${detail.payroll_identity.bank_account_last4}`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569]">Base Salary</dt>
                  <dd className="font-semibold text-[#203430]">
                    {detail.payroll_identity.base_salary_amount
                      ? `${detail.payroll_identity.payroll_currency} ${detail.payroll_identity.base_salary_amount}`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569]">Pay Frequency</dt>
                  <dd className="font-semibold capitalize text-[#203430]">
                    {detail.payroll_identity.pay_frequency}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {detail.admin_identity && (
            <section
              data-testid="section-admin-identity"
              className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-[#203430]">Identity & Roles (Admin)</h3>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[#475569]">Membership Status</dt>
                  <dd className="font-semibold capitalize text-[#203430]">
                    {String(detail.admin_identity.membership_status ?? "active")}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569]">MFA Enabled</dt>
                  <dd className="font-semibold text-[#203430]">
                    {detail.admin_identity.mfa_enabled ? "Enabled" : "Not enrolled"}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[#475569]">Active Role Templates</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {Array.isArray(detail.admin_identity.role_slugs) &&
                      detail.admin_identity.role_slugs.map((slug) => (
                        <span
                          key={String(slug)}
                          className="rounded-lg bg-[#E6F4F1] px-2 py-0.5 font-semibold text-[#0E4D41]"
                        >
                          {String(slug)}
                        </span>
                      ))}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {detail.assignments && (
            <section
              data-testid="section-assignments"
              className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-[#203430]">Employment & Assignment History</h3>
              {Array.isArray(detail.assignments.history) &&
              detail.assignments.history.length > 0 ? (
                <div className="space-y-2">
                  {(detail.assignments.history as Array<Record<string, unknown>>).map((row) => (
                    <div
                      key={String(row.id)}
                      className="rounded-xl border border-[#EBECEB] bg-[#F9FAFB] p-3 text-xs flex justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-[#203430]">{String(row.job_title)}</p>
                        <p className="text-[#475569]">
                          {String(row.department_name || "Unassigned")} ·{" "}
                          {String(row.team_name || "No team")}
                          {row.manager_name ? ` · Reports to ${String(row.manager_name)}` : ""}
                        </p>
                      </div>
                      <div className="text-right font-mono text-[11px] text-[#475569] shrink-0">
                        {String(row.effective_from)} → {row.effective_to ? String(row.effective_to) : "Present"}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#475569]">No effective-dated changes recorded.</p>
              )}
            </section>
          )}

          {detail.hr_compliance && (
            <section
              data-testid="section-hr-compliance"
              className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-[#203430]">Compliance & Policy Checklist</h3>
              {detail.hr_compliance.compliance_notes ? (
                <div className="rounded-xl bg-[#F9FAFB] border border-[#EBECEB] p-3 text-xs text-[#203430]">
                  <span className="font-bold text-[#475569]">HR Notes: </span>
                  {String(detail.hr_compliance.compliance_notes)}
                </div>
              ) : null}
              <div className="space-y-2">
                {Array.isArray(detail.hr_compliance.checklist) &&
                detail.hr_compliance.checklist.length > 0 ? (
                  (detail.hr_compliance.checklist as Array<Record<string, unknown>>).map((item) => {
                    const done = item.status === "completed";
                    const isPolicy = String(item.item_key).startsWith("policy:");
                    return (
                      <div
                        key={String(item.item_key)}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#EBECEB] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          {done ? (
                            <CheckCircle2 className="h-4 w-4 text-[#0E4D41]" />
                          ) : (
                            <Clock className="h-4 w-4 text-[#8A4B08]" />
                          )}
                          <div>
                            <p className="font-semibold text-[#203430]">{String(item.title)}</p>
                            <p className="capitalize text-[11px] text-[#475569]">
                              {String(item.status)}
                            </p>
                          </div>
                        </div>
                        {!done && isPolicy && detail.allowed_actions?.acknowledge_policy && (
                          <button
                            type="button"
                            disabled={ackMutation.isPending}
                            onClick={() =>
                              ackMutation.mutate({
                                item_key: String(item.item_key),
                                title: String(item.title),
                              })
                            }
                            className="h-7 rounded-lg bg-[#0E4D41] px-2.5 text-[11px] font-bold text-white"
                          >
                            Acknowledge
                          </button>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-[#475569]">No pending compliance items.</p>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Scoped Documents Panel */}
        {detail.allowed_actions?.view_documents && (
          <section
            data-testid="section-documents"
            className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#203430]">Employee Documents</h3>
              {detail.is_self && (
                <button
                  type="button"
                  onClick={() => navigate("/settings/personal-documents")}
                  className="text-xs font-bold text-[#0E4D41] hover:underline"
                >
                  Manage in Personal Documents
                </button>
              )}
            </div>
            {docsQuery.isLoading ? (
              <p className="text-xs text-[#475569]">Loading documents...</p>
            ) : (docsQuery.data?.items?.length ?? 0) === 0 ? (
              <p className="text-xs text-[#475569]">No documents uploaded.</p>
            ) : (
              <div className="divide-y divide-[#EBECEB]">
                {docsQuery.data?.items.map((doc) => (
                  <div
                    key={doc.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="h-4 w-4 text-[#0E4D41] shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-[#203430] truncate">{doc.title}</p>
                        <p className="text-[11px] text-[#475569]">
                          {doc.original_filename} · Scan: {doc.scan_status} · Status: {doc.status}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!doc.can_download}
                        onClick={() => void handleDownload(doc.id)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DCE2E0] px-2.5 font-semibold text-[#203430] disabled:opacity-40"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </button>
                      {detail.allowed_actions?.delete_document && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDoc({ id: doc.id, title: doc.title })}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 px-2.5 font-semibold text-[#B42318] hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {confirmDeleteDoc && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-emp-doc-delete"
            className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-xl">
              <h3 id="confirm-emp-doc-delete" className="text-base font-bold text-[#203430]">
                Confirm Document Deletion
              </h3>
              <p className="text-sm text-[#475569]">
                Remove <span className="font-semibold text-[#203430]">{confirmDeleteDoc.title}</span>{" "}
                permanently from private storage? This cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteDoc(null)}
                  className="h-9 rounded-xl border border-[#DCE2E0] px-4 text-xs font-bold text-[#475569]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleteDocMutation.isPending}
                  onClick={() => deleteDocMutation.mutate(confirmDeleteDoc.id)}
                  className="h-9 rounded-xl bg-[#B42318] px-4 text-xs font-bold text-white"
                >
                  {deleteDocMutation.isPending ? "Deleting..." : "Confirm Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
