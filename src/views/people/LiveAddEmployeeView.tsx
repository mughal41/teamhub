import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  UserPlus,
  Save,
  Send,
  FolderOpen,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Briefcase,
} from "lucide-react";
import { AppLayout } from "../../components/layout/AppLayout";
import { useAuth } from "../../context/AuthContext";
import {
  abandonOnboardingDraft,
  createOnboardingDraft,
  fetchOnboardingDrafts,
  fetchOnboardingTemplates,
  fetchOrgUnits,
  submitOnboardingDraft,
  updateOnboardingDraft,
  type OnboardingDraftDTO,
} from "../../api/people";
import {
  convertCandidateToOnboarding,
  fetchApplications,
} from "../../api/hiringReviews";
import { CandidateImporterModal } from "../../components/onboarding/CandidateImporterModal";
import { generateInitialsAvatarDataUri, type Candidate } from "../../lib/db";
import { queryKeys } from "../../api/queryKeys";
import { queryClient } from "../../api/queryClient";
import { ApiError } from "../../api/client";
import { EmployeePhotoUploader } from "../../components/onboarding/EmployeePhotoUploader";
import { uploadPrivateDocument } from "../../api/people";

function newIdempotencyKey(): string {
  return `onb-${crypto.randomUUID()}`;
}

export function LiveAddEmployeeView() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, activeOrgId } = useAuth();
  const orgId = activeOrgId ?? "";
  const actorId = user?.id ?? "";
  const initialDraftId = searchParams.get("draftId");
  const initialCandidateId = searchParams.get("candidateId");

  const [mode, setMode] = React.useState<"quick_add" | "full_setup">("full_setup");
  const [step, setStep] = React.useState(1);
  const [draftId, setDraftId] = React.useState<string | null>(null);
  const [draftVersion, setDraftVersion] = React.useState<number>(1);
  const [submitKey, setSubmitKey] = React.useState<string>(newIdempotencyKey);
  const [showDraftsDrawer, setShowDraftsDrawer] = React.useState(false);
  const [showCandidateImporter, setShowCandidateImporter] = React.useState(false);
  const handledUrlCandidateRef = React.useRef<string | null>(null);
  const handledUrlDraftRef = React.useRef<string | null>(null);

  const [fullName, setFullName] = React.useState("");
  const [workEmail, setWorkEmail] = React.useState("");
  const [employeeNumber, setEmployeeNumber] = React.useState("");
  const [jobTitle, setJobTitle] = React.useState("");
  const [departmentId, setDepartmentId] = React.useState("");
  const [teamId, setTeamId] = React.useState("");
  const [workModel, setWorkModel] = React.useState<"hybrid" | "remote" | "onsite">("hybrid");
  const [hireDate, setHireDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [location, setLocation] = React.useState("");
  const [baseSalary, setBaseSalary] = React.useState("");
  const [photoDataUrl, setPhotoDataUrl] = React.useState("");
  const [sendInvite, setSendInvite] = React.useState(true);

  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [errMsg, setErrMsg] = React.useState<string | null>(null);
  const [createdResult, setCreatedResult] = React.useState<{
    employee_id: string;
    employee_number: string;
    work_email: string;
  } | null>(null);

  const unitsQuery = useQuery({
    queryKey: queryKeys.orgUnits(orgId, actorId),
    queryFn: () => fetchOrgUnits(orgId),
    enabled: Boolean(orgId && actorId),
  });

  const templatesQuery = useQuery({
    queryKey: queryKeys.onboardingTemplates(orgId, actorId),
    queryFn: () => fetchOnboardingTemplates(orgId),
    enabled: Boolean(orgId && actorId),
  });

  const draftsQuery = useQuery({
    queryKey: queryKeys.onboardingDrafts(orgId, actorId),
    queryFn: () => fetchOnboardingDrafts(orgId),
    enabled: Boolean(orgId && actorId),
  });

  const hiredAppsQuery = useQuery({
    queryKey: queryKeys.recruitmentApplications(orgId, actorId, { stage: "hired" }),
    queryFn: () => fetchApplications(orgId, { stage: "hired" }),
    enabled: Boolean(orgId && actorId),
  });

  const hiredCandidates = React.useMemo<Candidate[]>(
    () =>
      (hiredAppsQuery.data?.items ?? []).map((app) => ({
        id: app.id,
        name: app.full_name,
        email: app.email,
        phone: app.phone || "",
        job: app.job_title,
        subJob: app.offer_job_title || app.job_title,
        dept: app.department_name || "",
        date: (app.applied_at || "").slice(0, 10),
        type: app.offer_employment_type === "contract" ? "Contract" : "Full-Time",
        model:
          app.offer_work_model === "remote"
            ? "Remote"
            : app.offer_work_model === "onsite"
              ? "On-Site"
              : "Hybrid",
        stage: 5,
        avatar: generateInitialsAvatarDataUri(app.full_name),
        source: app.source || "Direct",
        acceptedSalary: app.offered_salary ? Number(app.offered_salary) : undefined,
        currency: app.offered_currency || "USD",
        location: app.location || "",
        onboardedEmployeeId: app.onboarded_employee_id ?? undefined,
      })),
    [hiredAppsQuery.data]
  );

  const convertMutation = useMutation({
    mutationFn: async (applicationId: string) => {
      const converted = await convertCandidateToOnboarding(
        orgId,
        applicationId,
        `conv-${applicationId}`,
        { mode: "full_setup" }
      );
      const latestDrafts = await fetchOnboardingDrafts(orgId);
      const match = latestDrafts.items.find((d) => d.id === converted.draft_id);
      return { converted, match };
    },
    onSuccess: async ({ converted, match }) => {
      setErrMsg(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.onboardingDrafts(orgId, actorId) });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.recruitmentApplications(orgId, actorId, { stage: "hired" }),
      });
      if (match) {
        resumeDraft(match);
        setStatusMsg(
          `Imported hired candidate draft (${String(match.payload?.full_name || "Candidate")}).`
        );
      } else {
        const p = converted.payload ?? {};
        setDraftId(converted.draft_id);
        setDraftVersion(1);
        setFullName(String(p.full_name ?? ""));
        setWorkEmail(String(p.work_email ?? ""));
        setJobTitle(String(p.job_title ?? ""));
        setDepartmentId(String(p.department_id ?? ""));
        setTeamId(String(p.team_id ?? ""));
        setBaseSalary(String(p.base_salary_amount ?? ""));
        setStatusMsg(`Imported hired candidate draft.`);
      }
    },
    onError: (err) => {
      setErrMsg(err instanceof ApiError ? err.message : "Failed to convert candidate.");
    },
  });

  React.useEffect(() => {
    if (!initialDraftId || handledUrlDraftRef.current === initialDraftId) return;
    const items = draftsQuery.data?.items ?? [];
    const match = items.find((d) => d.id === initialDraftId && d.status === "draft");
    if (match) {
      handledUrlDraftRef.current = initialDraftId;
      resumeDraft(match);
    }
  }, [initialDraftId, draftsQuery.data]);

  React.useEffect(() => {
    if (!initialCandidateId || !orgId) return;
    if (handledUrlCandidateRef.current === initialCandidateId) return;
    handledUrlCandidateRef.current = initialCandidateId;
    convertMutation.mutate(initialCandidateId);
  }, [initialCandidateId, orgId]);

  const currentPayload = React.useCallback(
    () => ({
      full_name: fullName,
      work_email: workEmail,
      employee_number: employeeNumber,
      job_title: jobTitle,
      department_id: departmentId || null,
      team_id: teamId || null,
      work_model: workModel,
      hire_date: hireDate,
      location,
      base_salary_amount: baseSalary || null,
    }),
    [
      fullName,
      workEmail,
      employeeNumber,
      jobTitle,
      departmentId,
      teamId,
      workModel,
      hireDate,
      location,
      baseSalary,
    ]
  );

  const saveDraftMutation = useMutation({
    mutationFn: async () => {
      if (!draftId) {
        return createOnboardingDraft(orgId, {
          mode,
          template_version_id: (templatesQuery.data?.items?.[0]?.id as string | undefined) ?? null,
          current_step: step,
          payload: currentPayload(),
        });
      }
      return updateOnboardingDraft(orgId, draftId, draftVersion, {
        mode,
        current_step: step,
        payload: currentPayload(),
      });
    },
    onSuccess: async (saved) => {
      setDraftId(saved.id);
      setDraftVersion(saved.version);
      setErrMsg(null);
      setStatusMsg(`Draft saved (version ${saved.version}).`);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.onboardingDrafts(orgId, actorId),
      });
    },
    onError: (err) => {
      setStatusMsg(null);
      setErrMsg(err instanceof ApiError ? err.message : "Failed to save draft.");
    },
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      let targetDraftId = draftId;
      if (!targetDraftId) {
        const created = await createOnboardingDraft(orgId, {
          mode,
          template_version_id: (templatesQuery.data?.items?.[0]?.id as string | undefined) ?? null,
          current_step: step,
          payload: currentPayload(),
        });
        targetDraftId = created.id;
        setDraftId(created.id);
        setDraftVersion(created.version);
      } else {
        const patched = await updateOnboardingDraft(orgId, targetDraftId, draftVersion, {
          mode,
          current_step: step,
          payload: currentPayload(),
        });
        setDraftVersion(patched.version);
      }
      const created = await submitOnboardingDraft(
        orgId,
        targetDraftId,
        submitKey,
        sendInvite
      );
      if (photoDataUrl.startsWith("data:image/")) {
        const blob = await fetch(photoDataUrl).then((r) => r.blob());
        const file = new File([blob], "avatar.jpg", { type: blob.type || "image/jpeg" });
        await uploadPrivateDocument(orgId, file, {
          employee_id: created.employee_id,
          title: `${fullName || "Employee"} Photo`,
          category: "avatar",
          visibility: "shared",
        });
      }
      return created;
    },
    onSuccess: async (res) => {
      setErrMsg(null);
      setCreatedResult(res);
      setSubmitKey(newIdempotencyKey());
      await queryClient.invalidateQueries({ queryKey: queryKeys.orgScope(orgId, actorId) });
    },
    onError: (err) => {
      setStatusMsg(null);
      setSubmitKey(newIdempotencyKey());
      setErrMsg(err instanceof ApiError ? err.message : "Failed to onboard employee.");
    },
  });

  const abandonMutation = useMutation({
    mutationFn: (d: OnboardingDraftDTO) => abandonOnboardingDraft(orgId, d.id, d.version),
    onSuccess: async (_, d) => {
      if (draftId === d.id) {
        setDraftId(null);
        setDraftVersion(1);
      }
      await queryClient.invalidateQueries({
        queryKey: queryKeys.onboardingDrafts(orgId, actorId),
      });
    },
  });

  const resumeDraft = (d: OnboardingDraftDTO) => {
    const p = d.payload ?? {};
    setDraftId(d.id);
    setDraftVersion(d.version);
    setMode(d.mode === "quick_add" ? "quick_add" : "full_setup");
    setStep(d.current_step || 1);
    setFullName(String(p.full_name ?? ""));
    setWorkEmail(String(p.work_email ?? ""));
    setEmployeeNumber(String(p.employee_number ?? ""));
    setJobTitle(String(p.job_title ?? ""));
    setDepartmentId(String(p.department_id ?? ""));
    setTeamId(String(p.team_id ?? ""));
    setWorkModel((String(p.work_model ?? "hybrid") as typeof workModel) || "hybrid");
    setHireDate(String(p.hire_date ?? new Date().toISOString().slice(0, 10)));
    setLocation(String(p.location ?? ""));
    setBaseSalary(String(p.base_salary_amount ?? ""));
    setShowDraftsDrawer(false);
    setErrMsg(null);
    setStatusMsg(`Resumed draft v${d.version}.`);
  };

  if (createdResult) {
    return (
      <AppLayout
        title="Employee Onboarded"
        breadcrumbs={[{ label: "Employees", href: "/employees" }, { label: "Onboarded" }]}
      >
        <div className="mx-auto max-w-lg rounded-2xl border border-[#CBE8DF] bg-white p-8 text-center space-y-4">
          <CheckCircle2 className="h-10 w-10 text-[#0E4D41] mx-auto" />
          <h2 className="text-xl font-bold text-[#203430]">Employee Created</h2>
          <p className="text-sm text-[#475569]">
            Record <span className="font-mono font-bold">{createdResult.employee_number}</span> (
            {createdResult.work_email}) is now active in the scoped directory.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate(`/employees/${createdResult.employee_id}`)}
              className="h-10 rounded-xl bg-[#0E4D41] px-5 text-xs font-bold text-white"
            >
              Open Profile
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatedResult(null);
                setDraftId(null);
                setDraftVersion(1);
                setFullName("");
                setWorkEmail("");
                setEmployeeNumber("");
              }}
              className="h-10 rounded-xl border border-[#DCE2E0] px-5 text-xs font-bold text-[#203430]"
            >
              Add Another
            </button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const activeDrafts = (draftsQuery.data?.items ?? []).filter((d) => d.status === "draft");

  return (
    <AppLayout
      title="Add Employee"
      breadcrumbs={[{ label: "Employees", href: "/employees" }, { label: "Add Employee" }]}
    >
      <div className="space-y-5 max-w-4xl">
        {/* Mode, Drafts & Stepper Bar */}
        <div className="rounded-2xl border border-[#EBECEB] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-[#F9FAFB] p-1 border border-[#EBECEB]">
            <button
              type="button"
              onClick={() => {
                setMode("quick_add");
                setStep(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                mode === "quick_add" ? "bg-[#0E4D41] text-white" : "text-[#475569]"
              }`}
            >
              Quick Add
            </button>
            <button
              type="button"
              onClick={() => setMode("full_setup")}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                mode === "full_setup" ? "bg-[#0E4D41] text-white" : "text-[#475569]"
              }`}
            >
              Full Setup
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === "full_setup" && (
              <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                {[
                  [1, "1. Profile & Placement"],
                  [2, "2. Compensation"],
                  [3, "3. Review & Submit"],
                ].map(([idx, label]) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setStep(Number(idx))}
                    className={`rounded-xl px-3 py-1.5 ${
                      step === idx
                        ? "bg-[#E6F4F1] text-[#0E4D41]"
                        : "text-[#475569] hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowCandidateImporter(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DCE2E0] bg-white px-3 text-xs font-bold text-[#203430]"
            >
              <Briefcase className="h-3.5 w-3.5 text-[#0E4D41]" />
              Import Candidate ({hiredCandidates.filter((c) => !c.onboardedEmployeeId).length})
            </button>
            <button
              type="button"
              onClick={() => setShowDraftsDrawer(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DCE2E0] bg-white px-3 text-xs font-bold text-[#203430]"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#0E4D41]" />
              Saved Drafts ({activeDrafts.length})
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-[#CBE8DF] bg-[#E6F4F1] px-4 py-2.5 text-xs font-semibold text-[#0E4D41]">
            <CheckCircle2 className="h-4 w-4" />
            {statusMsg}
          </div>
        )}
        {errMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-[#B42318]">
            <AlertCircle className="h-4 w-4" />
            {errMsg}
          </div>
        )}

        <div className="rounded-2xl border border-[#EBECEB] bg-white p-6 space-y-4">
          {(mode === "quick_add" || step === 1) && (
            <div className="space-y-4">
              <EmployeePhotoUploader
                value={photoDataUrl}
                employeeName={fullName || "New Employee"}
                onChange={setPhotoDataUrl}
                variant="compact"
                helperText="Optional · JPG, PNG, or WebP up to 2 MB (uploaded privately on create)"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Full Name *</span>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jordan Lee"
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Work Email *</span>
                <input
                  type="email"
                  value={workEmail}
                  onChange={(e) => setWorkEmail(e.target.value)}
                  placeholder="jordan.lee@example.com"
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Employee Number</span>
                <input
                  value={employeeNumber}
                  onChange={(e) => setEmployeeNumber(e.target.value)}
                  placeholder="EMP-2001"
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Job Title *</span>
                <input
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="Product Engineer"
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Department</span>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430] bg-white"
                >
                  <option value="">Unassigned</option>
                  {(unitsQuery.data?.departments ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Primary Team</span>
                <select
                  value={teamId}
                  onChange={(e) => setTeamId(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430] bg-white"
                >
                  <option value="">No team</option>
                  {(unitsQuery.data?.teams ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Work Model</span>
                <select
                  value={workModel}
                  onChange={(e) => setWorkModel(e.target.value as typeof workModel)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430] bg-white"
                >
                  <option value="hybrid">Hybrid</option>
                  <option value="remote">Remote</option>
                  <option value="onsite">Onsite</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Hire Date *</span>
                <input
                  type="date"
                  value={hireDate}
                  onChange={(e) => setHireDate(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1 sm:col-span-2">
                <span>Location</span>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Austin, TX"
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
            </div>
            </div>
          )}

          {mode === "full_setup" && step === 2 && (
            <div className="space-y-4">
              <label className="block text-xs font-semibold text-[#475569] space-y-1 max-w-sm">
                <span>Starting Annual Base Salary (USD)</span>
                <input
                  value={baseSalary}
                  onChange={(e) => setBaseSalary(e.target.value)}
                  placeholder="95000.00"
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <p className="text-xs text-[#475569]">
                Note: Sensitive bank/tax identifiers are never persisted in draft auto-saves.
              </p>
            </div>
          )}

          {(mode === "quick_add" || step === 3) && (
            <div className="space-y-3 pt-2 border-t border-[#EBECEB]">
              {mode === "full_setup" && (
                <div className="rounded-xl bg-[#F9FAFB] p-4 text-xs space-y-1">
                  <p className="font-bold text-[#203430]">Ready to Onboard</p>
                  <p className="text-[#475569]">
                    {fullName || "Unnamed"} ({workEmail || "No email"}) · {jobTitle || "Role"} ·{" "}
                    {hireDate}
                  </p>
                </div>
              )}
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#203430]">
                <input
                  type="checkbox"
                  checked={sendInvite}
                  onChange={(e) => setSendInvite(e.target.checked)}
                />
                Send invitation token on creation (invitation-only employee signup)
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#EBECEB]">
            <button
              type="button"
              disabled={saveDraftMutation.isPending}
              onClick={() => saveDraftMutation.mutate()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#DCE2E0] px-4 text-xs font-bold text-[#203430]"
            >
              {saveDraftMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save Draft
            </button>

            <div className="flex flex-wrap gap-2">
              {mode === "full_setup" && step < 3 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(3, s + 1))}
                  className="h-10 rounded-xl border border-[#0E4D41] px-4 text-xs font-bold text-[#0E4D41]"
                >
                  Next Step
                </button>
              )}
              {(mode === "quick_add" || step === 3) && (
                <button
                  type="button"
                  disabled={submitMutation.isPending}
                  onClick={() => submitMutation.mutate()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0E4D41] px-5 text-xs font-bold text-white hover:bg-[#0B3C32] disabled:opacity-50"
                >
                  {sendInvite ? <Send className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
                  {submitMutation.isPending ? "Creating..." : "Submit & Create Employee"}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Server Drafts Drawer */}
        {showDraftsDrawer && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="drafts-drawer-title"
            className="fixed inset-0 z-50 bg-black/40 flex justify-end"
          >
            <div className="w-full max-w-md bg-white h-full p-6 flex flex-col justify-between shadow-2xl overflow-y-auto">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 id="drafts-drawer-title" className="text-base font-bold text-[#203430]">
                    Server Onboarding Drafts
                  </h3>
                  <button
                    type="button"
                    aria-label="Close drafts drawer"
                    onClick={() => setShowDraftsDrawer(false)}
                    className="rounded-lg p-1 text-[#475569] hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {activeDrafts.length === 0 ? (
                  <p className="text-xs text-[#475569]">No saved drafts in this organization.</p>
                ) : (
                  <div className="space-y-2.5">
                    {activeDrafts.map((d) => (
                      <div
                        key={d.id}
                        className="rounded-xl border border-[#EBECEB] p-3 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#203430]">
                            {String(d.payload?.full_name || "Untitled Draft")}
                          </span>
                          <span className="font-mono text-[11px] text-[#475569]">
                            v{d.version} · step {d.current_step}
                          </span>
                        </div>
                        <p className="text-[#475569]">
                          {String(d.payload?.work_email || "No work email yet")}
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => resumeDraft(d)}
                            className="h-8 rounded-lg bg-[#0E4D41] px-3 font-bold text-white"
                          >
                            Resume
                          </button>
                          <button
                            type="button"
                            onClick={() => abandonMutation.mutate(d)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 px-2.5 font-bold text-[#B42318]"
                          >
                            <Trash2 className="h-3 w-3" /> Discard
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <CandidateImporterModal
          isOpen={showCandidateImporter}
          candidates={hiredCandidates}
          onClose={() => setShowCandidateImporter(false)}
          onApplyCandidate={(cand) => {
            convertMutation.mutate(cand.id);
          }}
        />
      </div>
    </AppLayout>
  );
}
