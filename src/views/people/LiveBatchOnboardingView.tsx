import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  FileSpreadsheet,
  Play,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  AlertCircle,
  Briefcase,
} from "lucide-react";
import { AppLayout } from "../../components/layout/AppLayout";
import { useAuth } from "../../context/AuthContext";
import {
  commitImportBatch,
  createImportPreview,
  fetchImportBatch,
  fetchImportBatches,
  type ImportBatchResponse,
  type ImportRowInputDTO,
} from "../../api/people";
import { fetchApplications } from "../../api/hiringReviews";
import { CandidateImporterModal } from "../../components/onboarding/CandidateImporterModal";
import { generateInitialsAvatarDataUri, type Candidate } from "../../lib/db";
import { queryKeys } from "../../api/queryKeys";
import { queryClient } from "../../api/queryClient";
import { ApiError } from "../../api/client";

const SAMPLE_CSV = `employee_number,full_name,work_email,job_title,department_name,work_model,hire_date
EMP-9101,Maya Lin,maya.lin@example.com,Product Designer,Engineering,hybrid,2026-07-01
EMP-9102,=CMD|'/C calc'!A0,invalid-email,Analyst,UnknownDept,remote,bad-date`;

function parseCsvRows(text: string): ImportRowInputDTO[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line, idx) => {
    const cols = line.split(",").map((c) => c.trim());
    const rec: Record<string, string> = {};
    headers.forEach((h, i) => {
      rec[h] = cols[i] ?? "";
    });
    return {
      row_key: rec.row_key || `csv-row-${idx + 1}`,
      employee_number: rec.employee_number ?? "",
      full_name: rec.full_name ?? "",
      work_email: rec.work_email ?? "",
      job_title: rec.job_title ?? "",
      department_name: rec.department_name ?? "",
      team_name: rec.team_name ?? "",
      work_model: rec.work_model || "hybrid",
      employment_type: rec.employment_type || "full_time",
      hire_date: rec.hire_date ?? "",
      location: rec.location ?? "",
    };
  });
}

export function LiveBatchOnboardingView() {
  const { user, activeOrgId } = useAuth();
  const orgId = activeOrgId ?? "";
  const actorId = user?.id ?? "";

  const [csvText, setCsvText] = React.useState(SAMPLE_CSV);
  const [fileName, setFileName] = React.useState("batch_import.csv");
  const [activeBatch, setActiveBatch] = React.useState<ImportBatchResponse | null>(null);
  const [commitResult, setCommitResult] = React.useState<string | null>(null);
  const [errMsg, setErrMsg] = React.useState<string | null>(null);
  const [showCandidateImporter, setShowCandidateImporter] = React.useState(false);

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
        dept: app.department_name || "Engineering",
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

  const batchesQuery = useQuery({
    queryKey: queryKeys.importBatches(orgId, actorId),
    queryFn: () => fetchImportBatches(orgId),
    enabled: Boolean(orgId && actorId),
  });

  const previewMutation = useMutation({
    mutationFn: async () => {
      const parsed = parseCsvRows(csvText);
      if (parsed.length === 0) {
        throw new Error("Provide a CSV header row plus at least one employee row.");
      }
      return createImportPreview(orgId, {
        file_name: fileName,
        rows: parsed,
      });
    },
    onSuccess: async (batch) => {
      setActiveBatch(batch);
      setCommitResult(null);
      setErrMsg(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.importBatches(orgId, actorId) });
    },
    onError: (err) => {
      setErrMsg(err instanceof ApiError ? err.message : (err as Error).message);
    },
  });

  const commitMutation = useMutation({
    mutationFn: async (opts: { batchId: string }) => {
      const key = `commit-${opts.batchId}-${crypto.randomUUID().slice(0, 8)}`;
      return commitImportBatch(orgId, opts.batchId, key, { skipInvalid: true });
    },
    onSuccess: async (res) => {
      setErrMsg(null);
      setCommitResult(
        `Committed: ${res.newly_committed} new, ${res.already_committed} already committed, ${res.skipped_invalid} skipped invalid, ${res.failed} failed.`
      );
      const refreshed = await fetchImportBatch(orgId, res.batch_id);
      setActiveBatch(refreshed);
      await queryClient.invalidateQueries({ queryKey: queryKeys.orgScope(orgId, actorId) });
    },
    onError: (err) => {
      setErrMsg(err instanceof ApiError ? err.message : "Batch commit failed.");
    },
  });

  const handleFileUpload = (file: File | null) => {
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const rows = (activeBatch?.rows ?? []) as Array<Record<string, unknown>>;

  return (
    <AppLayout
      title="Batch Onboarding & CSV Import"
      breadcrumbs={[{ label: "Employees", href: "/employees" }, { label: "Batch Import" }]}
    >
      <div className="space-y-5 max-w-5xl">
        {commitResult && (
          <div className="flex items-center gap-2 rounded-xl border border-[#CBE8DF] bg-[#E6F4F1] px-4 py-2.5 text-xs font-semibold text-[#0E4D41]">
            <CheckCircle2 className="h-4 w-4" />
            {commitResult}
          </div>
        )}
        {errMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-[#B42318]">
            <AlertCircle className="h-4 w-4" />
            {errMsg}
          </div>
        )}

        {/* CSV Input & Dry-Run Stage */}
        <div className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-[#0E4D41]" />
              <div>
                <h2 className="text-sm font-bold text-[#203430]">Spreadsheet / CSV Dry-Run</h2>
                <p className="text-xs text-[#475569]">
                  Validates formulas, emails, duplicates, dates, and departments before committing.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCandidateImporter(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DCE2E0] bg-white px-3 text-xs font-bold text-[#203430]"
              >
                <Briefcase className="h-3.5 w-3.5 text-[#0E4D41]" />
                Import Candidates ({hiredCandidates.filter((c) => !c.onboardedEmployeeId).length})
              </button>
              <input
                type="file"
                accept=".csv,text/csv"
                aria-label="Upload CSV spreadsheet"
                onChange={(e) => handleFileUpload(e.target.files?.[0] ?? null)}
                className="text-xs text-[#475569] file:mr-2 file:h-9 file:rounded-xl file:border-0 file:bg-[#F9FAFB] file:px-3 file:text-xs file:font-bold file:text-[#0E4D41]"
              />
            </div>
          </div>

          <textarea
            aria-label="CSV rows input"
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-xl border border-[#DCE2E0] bg-[#F9FAFB] p-3 font-mono text-xs text-[#203430]"
          />

          <div className="flex justify-end">
            <button
              type="button"
              disabled={previewMutation.isPending}
              onClick={() => previewMutation.mutate()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0E4D41] px-5 text-xs font-bold text-white"
            >
              <Play className="h-3.5 w-3.5" />
              {previewMutation.isPending ? "Running Dry-Run..." : "Run Dry-Run Preview"}
            </button>
          </div>
        </div>

        {/* Dry-Run Diagnostics & Resumable Per-Row Commit */}
        {activeBatch && (
          <div className="rounded-2xl border border-[#EBECEB] bg-white overflow-hidden">
            <div className="p-4 border-b border-[#EBECEB] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-[#203430]">
                  Batch Preview: {activeBatch.file_name}
                </h3>
                <p className="text-xs text-[#475569]">
                  Status: <span className="font-bold">{activeBatch.status}</span> · Valid:{" "}
                  {activeBatch.valid_rows} · Invalid: {activeBatch.invalid_rows} · Committed:{" "}
                  {activeBatch.committed_rows}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={commitMutation.isPending || activeBatch.valid_rows === 0}
                  onClick={() => commitMutation.mutate({ batchId: activeBatch.batch_id })}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0E4D41] px-4 text-xs font-bold text-white disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {commitMutation.isPending
                    ? "Committing..."
                    : activeBatch.committed_rows > 0
                      ? "Replay / Resume Commit"
                      : "Commit Valid Rows"}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#EBECEB] bg-[#F9FAFB] font-bold text-[#475569]">
                    <th className="py-2.5 px-4">Row</th>
                    <th className="py-2.5 px-4">Employee</th>
                    <th className="py-2.5 px-4">Work Email</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Diagnostics</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBECEB]">
                  {rows.map((r) => {
                    const norm = (r.normalized ?? {}) as Record<string, unknown>;
                    const diags = Array.isArray(r.diagnostics)
                      ? (r.diagnostics as Array<Record<string, unknown>>)
                      : [];
                    const rStatus = String(r.status);
                    return (
                      <tr key={String(r.row_key)}>
                        <td className="py-2.5 px-4 font-mono">{String(r.row_key)}</td>
                        <td className="py-2.5 px-4 font-semibold text-[#203430]">
                          {String(norm.full_name || "—")}
                        </td>
                        <td className="py-2.5 px-4 text-[#475569]">
                          {String(norm.work_email || "—")}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-bold capitalize ${
                              rStatus === "committed" || rStatus === "valid"
                                ? "bg-[#E6F4F1] text-[#0E4D41]"
                                : "bg-red-50 text-[#B42318]"
                            }`}
                          >
                            {rStatus === "invalid" && <AlertTriangle className="h-3 w-3" />}
                            {rStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-[#475569]">
                          {diags.length > 0
                            ? diags.map((d) => `${d.field}: ${d.message}`).join(" · ")
                            : r.created_employee_id
                              ? `Created employee ${String(r.created_employee_id).slice(0, 8)}`
                              : "Ready"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Recent Server Import History */}
        {(batchesQuery.data?.items?.length ?? 0) > 0 && (
          <div className="rounded-2xl border border-[#EBECEB] bg-white p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
              Recent Staged Batches
            </h3>
            <div className="divide-y divide-[#EBECEB] text-xs">
              {(batchesQuery.data?.items ?? []).map((b) => (
                <div
                  key={String(b.batch_id)}
                  className="py-2 flex items-center justify-between gap-3"
                >
                  <div>
                    <span className="font-bold text-[#203430]">{String(b.file_name)}</span>
                    <span className="ml-2 text-[#475569]">
                      {String(b.status)} · {String(b.committed_rows)}/{String(b.total_rows)} committed
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const detail = await fetchImportBatch(orgId, String(b.batch_id));
                      setActiveBatch(detail);
                    }}
                    className="font-bold text-[#0E4D41] hover:underline"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <CandidateImporterModal
          isOpen={showCandidateImporter}
          multiSelect
          candidates={hiredCandidates}
          onClose={() => setShowCandidateImporter(false)}
          onApplyMultiple={(chosen) => {
            if (chosen.length === 0) return;
            const todayIso = new Date().toISOString().slice(0, 10);
            const lines = chosen.map((c, idx) => {
              const empNum = `EMP-H${idx + 1}-${c.id.slice(0, 4).toUpperCase()}`;
              const workModel = c.model.toLowerCase().replace("-", "");
              return [
                empNum,
                c.name,
                c.email,
                c.subJob || c.job || "Specialist",
                c.dept || "Engineering",
                workModel === "onsite" || workModel === "remote" ? workModel : "hybrid",
                todayIso,
              ].join(",");
            });
            const nextCsv = [
              "employee_number,full_name,work_email,job_title,department_name,work_model,hire_date",
              ...lines,
            ].join("\n");
            setFileName("hired_candidates_import.csv");
            setCsvText(nextCsv);
            const parsed = parseCsvRows(nextCsv);
            createImportPreview(orgId, {
              file_name: "hired_candidates_import.csv",
              rows: parsed,
            })
              .then((batch) => {
                setActiveBatch(batch);
                setCommitResult(null);
                setErrMsg(null);
              })
              .catch((err) => {
                setErrMsg(err instanceof ApiError ? err.message : "Failed to preview candidate batch.");
              });
          }}
        />
      </div>
    </AppLayout>
  );
}
