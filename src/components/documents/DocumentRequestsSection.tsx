import * as React from "react";
import { ArrowRight, CheckCircle2, Download, Eye, FileCheck2, Lock, Plus, XCircle } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { getEmployees, getOwnEmployeeId } from "../../lib/finance";
import { type Employee } from "../../lib/db";
import {
  DOCUMENT_REQUEST_TYPES,
  forwardDocumentRequestToFinance,
  getDocumentRequests,
  issueDocumentRequest,
  rejectDocumentRequest,
  submitDocumentRequest,
  type DocumentRequest,
  type DocumentRequestStatus,
  type RequestedDocumentType,
} from "../../lib/documentRequests";
import {
  EmployeeCell,
  FilterTabs,
  FinanceModal,
  StatusPill,
  dangerBtn,
  fieldInput,
  fieldLabel,
  primaryBtn,
  secondaryBtn,
  tableHead,
  thCell,
  useDbRefresh,
  useToast,
} from "../finance/FinanceUI";
import { cn } from "@/src/lib/utils";

type DocReqTab = "All" | DocumentRequestStatus;
const DOC_TABS: DocReqTab[] = ["All", "Pending HR", "Pending Finance", "Issued", "Rejected"];

export function DocumentRequestsSection({
  onDocumentDownloaded,
  openRequestModalSignal = 0,
}: {
  onDocumentDownloaded?: (fileName: string) => void;
  openRequestModalSignal?: number;
}) {
  const { user, canManage } = useAuth();
  const isHR = user?.roleId === "hr_manager";
  const isFinance = canManage("payroll");
  const isReviewer = isHR || isFinance;
  const ownId = getOwnEmployeeId(user?.roleId);
  const { showToast, toastNode } = useToast();

  const requests = useDbRefresh(getDocumentRequests);
  const employees = useDbRefresh(getEmployees);
  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const me = ownId ? empById.get(ownId) : undefined;

  const [tab, setTab] = React.useState<DocReqTab>(isHR ? "Pending HR" : isFinance ? "Pending Finance" : "All");
  const [applying, setApplying] = React.useState(false);
  const [reviewing, setReviewing] = React.useState<DocumentRequest | null>(null);

  React.useEffect(() => {
    if (openRequestModalSignal > 0 && (ownId || user)) {
      setApplying(true);
    }
  }, [openRequestModalSignal, ownId, user]);

  const scoped = React.useMemo(() => {
    if (isReviewer) return requests;
    return ownId ? requests.filter((r) => r.employeeId === ownId) : requests;
  }, [requests, isReviewer, ownId]);

  const counts = React.useMemo(() => {
    const c: Partial<Record<DocReqTab, number>> = { All: scoped.length };
    for (const r of scoped) c[r.status] = (c[r.status] || 0) + 1;
    return c;
  }, [scoped]);

  const rows = React.useMemo(() => {
    if (tab === "All") return scoped;
    return scoped.filter((r) => r.status === tab);
  }, [scoped, tab]);

  return (
    <>
      {toastNode}
      <div className="bg-white border border-[#EBECEB] rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4.5 w-4.5 text-[#0E4D41]" />
              <h2 className="font-display text-[17px] font-bold text-[#203430] tracking-[-0.02em]">
                {isReviewer ? "Official Document Requests" : "Request Official HR / Finance Documents"}
              </h2>
            </div>
            <p className="text-[11px] sm:text-xs text-[#63716E] mt-0.5">
              {isHR
                ? "Review employee requests, issue HR letters directly, or forward salary/tax letters to Finance Officer."
                : isFinance
                  ? "Final sign-off & issuance for HR-forwarded salary, bank, and tax statements."
                  : "Apply for salary certificates, verification letters, tax statements, or experience letters."}
            </p>
          </div>
          {me && (
            <button type="button" className={primaryBtn} onClick={() => setApplying(true)}>
              <Plus className="h-3.5 w-3.5" /> Request Document
            </button>
          )}
        </div>

        <FilterTabs<DocReqTab> tabs={DOC_TABS} value={tab} onChange={setTab} counts={counts} />

        {rows.length === 0 ? (
          <div className="px-4 py-8 text-center rounded-xl border border-dashed border-[#DCE2E0] bg-[#F8FAF9]">
            <p className="text-[12px] font-bold text-[#203430]">No document requests in {tab}</p>
            <p className="text-[11px] text-[#63716E] mt-0.5">
              Use Request Document to apply for an official letter or switch tabs above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead className={tableHead}>
                <tr className="border-b border-[#EBECEB]">
                  <th className={thCell}>Request</th>
                  <th className={thCell}>Employee</th>
                  <th className={thCell}>Document Type</th>
                  <th className={thCell}>Urgency</th>
                  <th className={thCell}>Status</th>
                  <th className={cn(thCell, "text-center")}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E6E6] text-[11px]">
                {rows.map((req) => {
                  const emp = empById.get(req.employeeId);
                  const isOwn = ownId === req.employeeId;
                  const canHR = isHR && req.status === "Pending HR" && !isOwn;
                  const canFin = isFinance && req.status === "Pending Finance" && !isOwn;
                  return (
                    <tr key={req.id} className="hover:bg-[#F8FAF9] transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-bold text-[#203430]">{req.id}</p>
                        <p className="text-[10px] text-[#63716E]">{req.submittedOn}</p>
                      </td>
                      <td className="px-4 py-3">
                        <EmployeeCell employee={emp} fallbackId={req.employeeId} />
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#203430]">{req.documentType}</p>
                        <p className="text-[10px] text-[#63716E] truncate max-w-[260px]">{req.purpose}</p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-full text-[10px] font-bold",
                            req.urgency === "Urgent"
                              ? "bg-amber-50 text-amber-800 border border-amber-200"
                              : "bg-[#F2F4F3] text-[#63716E]"
                          )}
                        >
                          {req.urgency}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill status={req.status} />
                        {req.requiresFinanceSignOff && req.status === "Pending HR" && (
                          <p className="text-[9.5px] text-[#63716E] mt-0.5">Needs Finance sign-off</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex items-center gap-1.5">
                          {req.status === "Issued" && req.issuedDocumentName && onDocumentDownloaded && (
                            <button
                              type="button"
                              onClick={() => onDocumentDownloaded(req.issuedDocumentName!)}
                              className="h-7 px-2.5 rounded-[8px] text-[11px] font-bold bg-[#E4F2D3] text-[#0E4D41] hover:bg-[#d8ecbe] cursor-pointer inline-flex items-center gap-1"
                            >
                              <Download className="h-3 w-3" /> Download
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setReviewing(req)}
                            className={
                              canHR || canFin
                                ? "h-7 px-3 rounded-[8px] text-[11px] font-bold bg-[#0E4D41] text-white hover:bg-[#0B3C32] cursor-pointer inline-flex items-center gap-1"
                                : "h-7 px-3 rounded-[8px] text-[11px] font-bold bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] cursor-pointer inline-flex items-center gap-1"
                            }
                          >
                            {canHR || canFin ? (
                              <>
                                <ArrowRight className="h-3 w-3" /> Review
                              </>
                            ) : (
                              <>
                                <Eye className="h-3 w-3 text-[#0E4D41]" /> Details
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {applying && me && (
        <ApplyDocumentModal
          employee={me}
          onClose={() => setApplying(false)}
          onSubmit={(req) => {
            setApplying(false);
            setTab("All");
            showToast(`Requested ${req.documentType} (${req.id}).`);
          }}
        />
      )}

      {reviewing && (
        <ReviewDocumentRequestModal
          request={reviewing}
          employee={empById.get(reviewing.employeeId)}
          isHR={isHR}
          isFinance={isFinance}
          isOwn={ownId === reviewing.employeeId}
          onClose={() => setReviewing(null)}
          onForward={(comment) => {
            forwardDocumentRequestToFinance(reviewing.id, user?.name || "HR Manager", comment);
            setReviewing(null);
            showToast(`Forwarded ${reviewing.id} to Finance Officer.`);
          }}
          onIssue={(comment) => {
            const res = issueDocumentRequest(reviewing.id, user?.name || "Authority", comment);
            window.dispatchEvent(new Event("db_updated"));
            setReviewing(null);
            if (res) showToast(`Issued ${res.issuedDocumentName} to employee vault.`);
          }}
          onReject={(comment) => {
            rejectDocumentRequest(reviewing.id, user?.name || "Reviewer", comment);
            setReviewing(null);
            showToast(`Rejected document request ${reviewing.id}.`);
          }}
        />
      )}
    </>
  );
}

function ApplyDocumentModal({
  employee,
  onClose,
  onSubmit,
}: {
  employee: Employee;
  onClose: () => void;
  onSubmit: (req: DocumentRequest) => void;
}) {
  const [documentType, setDocumentType] = React.useState<RequestedDocumentType>("Salary Certificate");
  const [urgency, setUrgency] = React.useState<"Standard" | "Urgent">("Standard");
  const [purpose, setPurpose] = React.useState("");
  const [error, setError] = React.useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (purpose.trim().length < 5) {
      setError("Please describe what you need the document for.");
      return;
    }
    const req = submitDocumentRequest({
      employeeId: employee.id,
      employeeName: employee.name,
      employeeRole: employee.role,
      documentType,
      purpose: purpose.trim(),
      urgency,
    });
    onSubmit(req);
  };

  return (
    <FinanceModal
      title="Apply for Official Document"
      subtitle="Verified letters are signed digitally and delivered straight to your Personal Documents vault"
      footerNote={
        <span>
          Routes to <strong className="text-[#203430]">HR Manager (→ Finance if salary/tax)</strong>
        </span>
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="apply-doc-form" className={primaryBtn}>
            Submit Request
          </button>
        </>
      }
    >
      <form id="apply-doc-form" onSubmit={handleSubmit} className="space-y-3.5">
        <div className="p-3 bg-[#F8FAF9] border border-[#EBECEB] rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {employee.avatar ? (
              <img
                src={employee.avatar}
                alt={employee.name}
                className="h-9 w-9 rounded-full object-cover shrink-0 border border-[#DCE2E0]"
              />
            ) : (
              <div className="h-9 w-9 rounded-full bg-[#D4E7D8] shrink-0" />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[13px] font-bold text-[#203430] truncate">{employee.name}</span>
                <span className="px-1.5 py-0.5 rounded bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold">{employee.id}</span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-[#DCE2E0] text-[#63716E] text-[10px] font-semibold">Own Profile</span>
              </div>
              <p className="text-[11px] text-[#63716E] truncate mt-0.5">
                {employee.role} • {employee.dept}
              </p>
            </div>
          </div>
          <StatusPill status="Pending HR" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={fieldLabel} htmlFor="doc-type">Document Type</label>
            <select
              id="doc-type"
              className={fieldInput}
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value as RequestedDocumentType)}
            >
              {DOCUMENT_REQUEST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={fieldLabel} htmlFor="doc-urg">Urgency</label>
            <select
              id="doc-urg"
              className={fieldInput}
              value={urgency}
              onChange={(e) => setUrgency(e.target.value as "Standard" | "Urgent")}
            >
              <option value="Standard">Standard (2-3 business days)</option>
              <option value="Urgent">Urgent (Same / Next day)</option>
            </select>
          </div>
        </div>

        <div>
          <label className={fieldLabel} htmlFor="doc-purpose">Purpose / Recipient Addressed To</label>
          <textarea
            id="doc-purpose"
            rows={3}
            className="w-full px-3 py-2 rounded-xl border border-[#DCE2E0] bg-white text-[12px] text-[#203430] outline-none focus:border-[#0E4D41] focus:ring-1 focus:ring-[#0E4D41]"
            placeholder="e.g., Addressed to Embassy Visa Section or Metro Bank Mortgage Desk..."
            value={purpose}
            onChange={(e) => {
              setPurpose(e.target.value);
              setError("");
            }}
          />
          {error && <p className="text-[11px] font-semibold text-[#E63D4B] mt-1">{error}</p>}
        </div>
      </form>
    </FinanceModal>
  );
}

function ReviewDocumentRequestModal({
  request,
  employee,
  isHR,
  isFinance,
  isOwn,
  onClose,
  onForward,
  onIssue,
  onReject,
}: {
  request: DocumentRequest;
  employee?: Employee;
  isHR: boolean;
  isFinance: boolean;
  isOwn: boolean;
  onClose: () => void;
  onForward: (comment: string) => void;
  onIssue: (comment: string) => void;
  onReject: (comment: string) => void;
}) {
  const [comment, setComment] = React.useState("");
  const [error, setError] = React.useState("");

  const canHR = isHR && request.status === "Pending HR" && !isOwn;
  const canFin = isFinance && request.status === "Pending Finance" && !isOwn;
  const canAct = canHR || canFin;

  return (
    <FinanceModal
      title={`Document Request ${request.id}`}
      subtitle={`${request.documentType} · Submitted ${request.submittedOn}`}
      onClose={onClose}
      footer={
        canAct ? (
          <>
            <button
              type="button"
              className={dangerBtn}
              onClick={() => (comment.trim() ? onReject(comment.trim()) : setError("Provide a reason to reject."))}
            >
              <XCircle className="h-3.5 w-3.5" /> Reject
            </button>
            {canHR && (
              <button type="button" className={secondaryBtn} onClick={() => onForward(comment)}>
                <ArrowRight className="h-3.5 w-3.5" /> Forward to Finance
              </button>
            )}
            <button type="button" className={primaryBtn} onClick={() => onIssue(comment)}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Issue
            </button>
          </>
        ) : (
          <button type="button" className={secondaryBtn} onClick={onClose}>
            Close
          </button>
        )
      }
    >
      <div className="p-3.5 bg-[#F7F7F7] rounded-xl border border-[#EBECEB] flex items-center justify-between gap-3">
        <EmployeeCell employee={employee} fallbackId={request.employeeId} />
        <StatusPill status={request.status} />
      </div>

      {isOwn && (request.status === "Pending HR" || request.status === "Pending Finance") && (
        <div className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-[11px] bg-[#FFF8E7] text-[#203430]">
          <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>Your own document request is handled by HR / Finance reviewers.</span>
        </div>
      )}

      <div className="rounded-xl border border-[#EBECEB] p-3 space-y-2 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="font-bold text-[#203430]">{request.documentType}</span>
          <span className="text-[10px] font-semibold text-[#63716E]">{request.urgency} Priority</span>
        </div>
        <p className="text-[#63716E] leading-relaxed">{request.purpose}</p>
        {request.issuedDocumentName && (
          <p className="text-[#0E4D41] font-semibold pt-1 border-t border-[#EBECEB]">
            Issued File: {request.issuedDocumentName}
          </p>
        )}
      </div>

      {(request.hrReviewedBy || request.finalReviewedBy) && (
        <div className="rounded-xl bg-[#F8FAF9] border border-[#EBECEB] p-3 space-y-1.5 text-[11px]">
          <p className="font-bold text-[#0E4D41]">Processing History</p>
          {request.hrReviewedBy && (
            <p className="text-[#203430]">
              <strong>HR ({request.hrReviewedBy}, {request.hrReviewedOn}):</strong> {request.hrComment}
            </p>
          )}
          {request.finalReviewedBy && (
            <p className="text-[#203430]">
              <strong>Final ({request.finalReviewedBy}, {request.finalReviewedOn}):</strong> {request.finalComment}
            </p>
          )}
        </div>
      )}

      {canAct && (
        <div>
          <label className={fieldLabel} htmlFor="doc-rev-note">
            Reviewer / Issuance Note
          </label>
          <input
            id="doc-rev-note"
            className={fieldInput}
            placeholder="Attestation reference, forwarding note, or rejection reason..."
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              setError("");
            }}
          />
          {error && <p className="text-[11px] font-semibold text-[#E63D4B] mt-1">{error}</p>}
        </div>
      )}
    </FinanceModal>
  );
}
