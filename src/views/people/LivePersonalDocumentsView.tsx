import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Upload,
  FileText,
  Download,
  Trash2,
  ShieldCheck,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { AppLayout } from "../../components/layout/AppLayout";
import { useAuth } from "../../context/AuthContext";
import {
  acknowledgePolicy,
  deleteDocument,
  fetchDocuments,
  fetchMyProfile,
  issueDocumentDownload,
  uploadPrivateDocument,
} from "../../api/people";
import { queryKeys } from "../../api/queryKeys";
import { queryClient } from "../../api/queryClient";
import { ApiError } from "../../api/client";

export function LivePersonalDocumentsView() {
  const { user, activeOrgId } = useAuth();
  const orgId = activeOrgId ?? "";
  const actorId = user?.id ?? "";

  const profileQuery = useQuery({
    queryKey: queryKeys.myProfile(orgId, actorId),
    queryFn: () => fetchMyProfile(orgId),
    enabled: Boolean(orgId && actorId),
  });
  const employeeId = profileQuery.data?.id ?? null;

  const docsQuery = useQuery({
    queryKey: queryKeys.documents(orgId, actorId, employeeId),
    queryFn: () => fetchDocuments(orgId, employeeId),
    enabled: Boolean(orgId && actorId && employeeId),
  });

  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [docTitle, setDocTitle] = React.useState("");
  const [category, setCategory] = React.useState<
    "contracts" | "tax_financial" | "certifications" | "identity" | "policy"
  >("identity");
  const [uploadMsg, setUploadMsg] = React.useState<string | null>(null);
  const [uploadErr, setUploadErr] = React.useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<{ id: string; title: string } | null>(
    null
  );

  React.useEffect(() => {
    if (!confirmDelete) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmDelete(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmDelete]);

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error("Choose a file first.");
      return uploadPrivateDocument(orgId, selectedFile, {
        employee_id: employeeId,
        title: docTitle.trim() || selectedFile.name,
        category,
        visibility: "private",
      });
    },
    onSuccess: async () => {
      setSelectedFile(null);
      setDocTitle("");
      setUploadErr(null);
      setUploadMsg("File uploaded to private quarantine and queued for malware scan.");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.documents(orgId, actorId, employeeId),
      });
    },
    onError: (err) => {
      setUploadMsg(null);
      setUploadErr(err instanceof ApiError ? err.message : "Upload failed.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (docId: string) => deleteDocument(orgId, docId),
    onSuccess: async () => {
      setConfirmDelete(null);
      setUploadErr(null);
      setUploadMsg("Document deleted from private storage.");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.documents(orgId, actorId, employeeId),
      });
    },
    onError: (err) => {
      setConfirmDelete(null);
      setUploadErr(err instanceof ApiError ? err.message : "Delete failed.");
    },
  });

  const ackMutation = useMutation({
    mutationFn: (item: { code: string; title: string }) =>
      acknowledgePolicy(orgId, {
        employee_id: employeeId,
        policy_code: item.code,
        policy_title: item.title,
        policy_version: "1.0",
      }),
    onSuccess: async () => {
      setUploadErr(null);
      setUploadMsg("Policy acknowledgment recorded.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.myProfile(orgId, actorId) });
    },
  });

  const handleDownload = async (docId: string) => {
    try {
      const dl = await issueDocumentDownload(orgId, docId);
      window.open(dl.download_url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setUploadErr(err instanceof ApiError ? err.message : "Unable to issue download link.");
    }
  };

  const docs = docsQuery.data?.items ?? [];
  const acks =
    (profileQuery.data?.hr_compliance?.policy_acknowledgments as Array<
      Record<string, unknown>
    >) ?? [];

  return (
    <AppLayout
      title="Personal Documents"
      breadcrumbs={[{ label: "Settings" }, { label: "Personal Documents" }]}
    >
      <div className="space-y-5 max-w-5xl">
        {uploadMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-[#CBE8DF] bg-[#E6F4F1] px-4 py-2.5 text-xs font-semibold text-[#0E4D41]">
            <CheckCircle2 className="h-4 w-4" />
            {uploadMsg}
          </div>
        )}
        {uploadErr && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-[#B42318]">
            <AlertCircle className="h-4 w-4" />
            {uploadErr}
          </div>
        )}

        {/* Private Upload Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            uploadMutation.mutate();
          }}
          className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#203430]">Upload Private Document</h2>
              <p className="text-xs text-[#475569]">
                Files enter quarantine first and unlock download once scan passes.
              </p>
            </div>
            <ShieldCheck className="h-5 w-5 text-[#0E4D41]" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block text-xs font-semibold text-[#475569] space-y-1">
              <span>Document Title</span>
              <input
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="e.g., Signed Offer Letter"
                className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
              />
            </label>
            <label className="block text-xs font-semibold text-[#475569] space-y-1">
              <span>Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
                className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430] bg-white"
              >
                <option value="identity">Identity & Visa</option>
                <option value="contracts">Contracts</option>
                <option value="tax_financial">Tax & Financial</option>
                <option value="certifications">Certifications</option>
                <option value="policy">Policy</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-[#475569] space-y-1">
              <span>File (PDF, PNG, JPG, CSV, XLSX · max 25 MiB)</span>
              <input
                type="file"
                aria-label="Choose document file"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="block w-full text-xs text-[#475569] file:mr-3 file:h-10 file:rounded-xl file:border-0 file:bg-[#F9FAFB] file:px-3 file:text-xs file:font-bold file:text-[#0E4D41]"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!selectedFile || !employeeId || uploadMutation.isPending}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0E4D41] px-5 text-xs font-bold text-white hover:bg-[#0B3C32] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploadMutation.isPending ? "Uploading to Quarantine..." : "Upload Securely"}
            </button>
          </div>
        </form>

        {/* Scoped Document Register */}
        <div className="rounded-2xl border border-[#EBECEB] bg-white overflow-hidden">
          <div className="p-4 border-b border-[#EBECEB] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#203430]">Your Stored Documents</h2>
            <span className="text-xs font-semibold text-[#475569]">{docs.length} documents</span>
          </div>

          {docsQuery.isLoading || profileQuery.isLoading ? (
            <div className="p-8 flex items-center justify-center gap-2 text-xs text-[#475569]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0E4D41]" />
              Loading your documents...
            </div>
          ) : docs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#475569]">
              No private documents uploaded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#EBECEB]">
              {docs.map((doc) => (
                <div
                  key={doc.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <FileText className="h-5 w-5 text-[#0E4D41] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#203430] truncate">{doc.title}</p>
                      <p className="text-xs text-[#475569] truncate">
                        {doc.original_filename} · {doc.category} · {(doc.size_bytes / 1024).toFixed(1)} KB
                      </p>
                      <div className="mt-1 flex flex-wrap gap-2 text-[11px] font-bold">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                            doc.can_download
                              ? "bg-[#E6F4F1] text-[#0E4D41]"
                              : doc.scan_status === "infected"
                                ? "bg-red-50 text-[#B42318]"
                                : "bg-amber-50 text-[#8A4B08]"
                          }`}
                        >
                          {doc.can_download ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : doc.scan_status === "infected" ? (
                            <AlertTriangle className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          Scan: {doc.scan_status}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!doc.can_download}
                      onClick={() => void handleDownload(doc.id)}
                      title={
                        doc.can_download
                          ? "Download with short-lived signed URL"
                          : "Blocked until scan completes clean"
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DCE2E0] px-3 text-xs font-bold text-[#203430] hover:bg-slate-50 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ id: doc.id, title: doc.title })}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-200 px-3 text-xs font-bold text-[#B42318] hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Policy Acknowledgments */}
        {employeeId && (
          <div className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#203430]">Policy Acknowledgments</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { code: "code_of_conduct", title: "Employee Code of Conduct" },
                { code: "data_privacy", title: "Data Privacy & Confidentiality" },
              ].map((pol) => {
                const matched = acks.find((a) => a.policy_code === pol.code);
                return (
                  <div
                    key={pol.code}
                    className="rounded-xl border border-[#EBECEB] bg-[#F9FAFB] p-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#203430]">{pol.title}</p>
                      <p className="text-[11px] text-[#475569]">
                        {matched
                          ? `Acknowledged ${String(matched.acknowledged_at).slice(0, 10)}`
                          : "Pending signature"}
                      </p>
                    </div>
                    {matched ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0E4D41]">
                        <CheckCircle2 className="h-4 w-4" /> Signed
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={ackMutation.isPending}
                        onClick={() => ackMutation.mutate(pol)}
                        className="h-8 rounded-lg bg-[#0E4D41] px-3 text-xs font-bold text-white"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Phase 0 Acceptance Case #4: Explicit Confirmation Dialog for Document Removal */}
        {confirmDelete && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-doc-remove-title"
            className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-xl">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-[#B42318] mt-0.5 shrink-0" />
                <div>
                  <h3 id="confirm-doc-remove-title" className="text-base font-bold text-[#203430]">
                    Confirm Document Removal
                  </h3>
                  <p className="mt-1 text-sm text-[#475569]">
                    Are you sure you want to permanently remove{" "}
                    <span className="font-semibold text-[#203430]">{confirmDelete.title}</span>?
                    Private storage bytes will be erased immediately.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="h-9 rounded-xl border border-[#DCE2E0] px-4 text-xs font-bold text-[#475569]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(confirmDelete.id)}
                  className="h-9 rounded-xl bg-[#B42318] px-4 text-xs font-bold text-white disabled:opacity-50"
                >
                  {deleteMutation.isPending ? "Removing..." : "Confirm Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
