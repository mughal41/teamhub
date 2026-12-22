import * as React from "react";
import { ArrowRight, CheckCircle2, Eye, HandCoins, Lock, Plus, XCircle } from "lucide-react";
import { Card } from "../ui/LayoutAddons";
import { useAuth } from "../../context/AuthContext";
import { type Employee } from "../../lib/db";
import { getEmployees, getOwnEmployeeId } from "../../lib/finance";
import { cn, useCurrency } from "../../lib/utils";
import { currentPeriodKey } from "../../lib/cycle";
import {
  approveLoanRequest,
  forwardLoanRequestToFinance,
  getLoanRequests,
  periodLabel,
  rejectLoanRequest,
  submitLoanRequest,
  type LoanRequest,
  type LoanRequestStatus,
  type LoanType,
} from "../../lib/loans";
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
} from "./FinanceUI";

type ReqTab = "All" | LoanRequestStatus;
const REQ_TABS: ReqTab[] = ["All", "Pending HR", "Pending Finance", "Approved", "Rejected"];

export function LoanRequestsSection({
  onToast,
  compact = false,
}: {
  onToast?: (msg: string) => void;
  compact?: boolean;
}) {
  const { showToast, toastNode } = useToast();
  const notifyToast = React.useCallback((msg: string) => {
    if (onToast) onToast(msg);
    else showToast(msg);
  }, [onToast, showToast]);
  const { user, canManage } = useAuth();
  const { format } = useCurrency();
  const isFinance = canManage("payroll");
  const isHR = user?.roleId === "hr_manager";
  const isReviewer = isHR || isFinance;
  const ownId = getOwnEmployeeId(user?.roleId);

  const requests = useDbRefresh(getLoanRequests);
  const employees = useDbRefresh(getEmployees);
  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const [tab, setTab] = React.useState<ReqTab>(isHR ? "Pending HR" : isFinance ? "Pending Finance" : "All");
  const [applying, setApplying] = React.useState(false);
  const [reviewing, setReviewing] = React.useState<LoanRequest | null>(null);

  const scoped = React.useMemo(() => {
    if (isReviewer) return requests;
    return ownId ? requests.filter((r) => r.employeeId === ownId) : [];
  }, [requests, isReviewer, ownId]);

  const counts = React.useMemo(() => {
    const c: Partial<Record<ReqTab, number>> = { All: scoped.length };
    for (const r of scoped) c[r.status] = (c[r.status] || 0) + 1;
    return c;
  }, [scoped]);

  const rows = React.useMemo(() => {
    if (tab === "All") return scoped;
    return scoped.filter((r) => r.status === tab);
  }, [scoped, tab]);

  if (!ownId && !isReviewer) return null;

  return (
    <>
      {!onToast && toastNode}
      <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <HandCoins className="h-4 w-4 text-[#0E4D41]" />
              <h3 className="font-display text-[16px] font-bold text-[#203430]">
                {isReviewer ? "Loan & Advance Applications" : "My Loan & Advance Applications"}
              </h3>
            </div>
            <p className="text-[11px] text-[#63716E] mt-0.5">
              {isHR
                ? "Stage 1: Verify eligibility & forward requests to Finance Officer for disbursement."
                : isFinance
                  ? "Stage 2: Final approval & active loan schedule creation after HR review."
                  : "Apply for a salary advance or personal loan — reviewed first by HR, then Finance Officer."}
            </p>
          </div>
          {ownId && (
            <button type="button" className={primaryBtn} onClick={() => setApplying(true)}>
              <Plus className="h-3.5 w-3.5" /> Apply for Loan
            </button>
          )}
        </div>

        <div className="mb-3">
          <FilterTabs<ReqTab> tabs={REQ_TABS} value={tab} onChange={setTab} counts={counts} />
        </div>

        {rows.length === 0 ? (
          <div className="px-4 py-8 text-center rounded-xl border border-dashed border-[#DCE2E0] bg-[#F8FAF9]">
            <p className="text-[12px] font-bold text-[#203430]">No loan applications in {tab}</p>
            <p className="text-[11px] text-[#63716E] mt-0.5">
              {ownId ? "Click Apply for Loan to submit a new request." : "No matching loan requests require attention."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={cn("w-full text-left border-collapse", compact ? "min-w-[640px]" : "min-w-[780px]")}>
              <thead className={tableHead}>
                <tr className="border-b border-[#EBECEB]">
                  <th className={thCell}>Request</th>
                  <th className={thCell}>Employee</th>
                  <th className={thCell}>Principal</th>
                  <th className={thCell}>Installment</th>
                  <th className={thCell}>Start Period</th>
                  <th className={thCell}>Stage / Status</th>
                  <th className={cn(thCell, "text-center")}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E6E6] text-[11px]">
                {rows.map((req) => {
                  const emp = empById.get(req.employeeId);
                  const isOwn = ownId === req.employeeId;
                  const canHRReview = isHR && req.status === "Pending HR" && !isOwn;
                  const canFinanceReview = isFinance && req.status === "Pending Finance" && !isOwn;
                  return (
                    <tr key={req.id} className="hover:bg-[#F8FAF9] transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-bold text-[#203430]">{req.id}</p>
                        <p className="text-[10px] text-[#63716E]">{req.type} · {req.submittedOn}</p>
                      </td>
                      <td className="px-4 py-3">
                        <EmployeeCell employee={emp} fallbackId={req.employeeId} />
                      </td>
                      <td className="px-4 py-3 font-bold text-[#203430] tabular-nums whitespace-nowrap">
                        {format(req.principal)}
                      </td>
                      <td className="px-4 py-3 text-[#203430] tabular-nums whitespace-nowrap">
                        {format(req.installment)}<span className="text-[#A4ACAB]"> / mo</span>
                      </td>
                      <td className="px-4 py-3 text-[#63716E] whitespace-nowrap">{periodLabel(req.startPeriod)}</td>
                      <td className="px-4 py-3">
                        <StatusPill status={req.status} />
                        {req.hrReviewedBy && req.status === "Pending Finance" && (
                          <p className="text-[9px] text-[#0E4D41] mt-1">HR forwarded · {req.hrReviewedBy}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => setReviewing(req)}
                          className={
                            canHRReview || canFinanceReview
                              ? "h-7 px-3 rounded-[8px] text-[11px] font-bold bg-[#0E4D41] text-white hover:bg-[#0B3C32] cursor-pointer inline-flex items-center gap-1"
                              : "h-7 px-3 rounded-[8px] text-[11px] font-bold bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] cursor-pointer inline-flex items-center gap-1"
                          }
                        >
                          {canHRReview ? (
                            <>
                              <ArrowRight className="h-3 w-3" /> HR Review
                            </>
                          ) : canFinanceReview ? (
                            <>
                              <CheckCircle2 className="h-3 w-3" /> Decide
                            </>
                          ) : (
                            <>
                              <Eye className="h-3 w-3 text-[#0E4D41]" /> Details
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {applying && ownId && (
        <ApplyLoanModal
          employee={empById.get(ownId)}
          employeeId={ownId}
          initialStage={isHR ? "Pending Finance" : "Pending HR"}
          onClose={() => setApplying(false)}
          onSubmit={(req) => {
            setApplying(false);
            notifyToast(`${req.id} submitted (${req.status}).`);
          }}
        />
      )}

      {reviewing && (
        <ReviewLoanRequestModal
          request={reviewing}
          employee={empById.get(reviewing.employeeId)}
          isHR={isHR}
          isFinance={isFinance}
          isOwn={ownId === reviewing.employeeId}
          reviewerName={user?.name || "Reviewer"}
          format={format}
          onClose={() => setReviewing(null)}
          onForward={(comment) => {
            forwardLoanRequestToFinance(reviewing.id, user?.name || "HR Manager", comment);
            setReviewing(null);
            notifyToast(`Forwarded ${reviewing.id} to Finance Officer.`);
          }}
          onApprove={(comment) => {
            const res = approveLoanRequest(reviewing.id, user?.name || "Finance Officer", comment);
            setReviewing(null);
            if (res) notifyToast(`Approved ${reviewing.id} and issued ${res.loan.id}.`);
          }}
          onReject={(comment, stage) => {
            rejectLoanRequest(reviewing.id, user?.name || "Reviewer", comment, stage);
            setReviewing(null);
            notifyToast(`Rejected loan application ${reviewing.id}.`);
          }}
        />
      )}
    </>
  );
}

function ApplyLoanModal({
  employee,
  employeeId,
  initialStage,
  onClose,
  onSubmit,
}: {
  employee?: Employee;
  employeeId: string;
  initialStage: "Pending HR" | "Pending Finance";
  onClose: () => void;
  onSubmit: (req: LoanRequest) => void;
}) {
  const { format } = useCurrency();
  const [type, setType] = React.useState<LoanType>("Loan");
  const [principal, setPrincipal] = React.useState("1200");
  const [installment, setInstallment] = React.useState("150");
  const [startPeriod, setStartPeriod] = React.useState(() => currentPeriodKey() || "2035-07");
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState("");

  const p = Number(principal) || 0;
  const inst = Number(installment) || 0;
  const months = p > 0 && inst > 0 ? Math.ceil(p / inst) : 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (p <= 0) return setError("Enter a valid loan amount.");
    if (inst <= 0 || inst > p) return setError("Monthly installment must be greater than 0 and not exceed principal.");
    if (!reason.trim()) return setError("Please describe the reason for this request.");
    const req = submitLoanRequest({
      employeeId,
      type,
      principal: Math.round(p),
      installment: Math.round(inst),
      startPeriod,
      reason: reason.trim(),
      initialStage,
    });
    onSubmit(req);
  };

  return (
    <FinanceModal
      title="Apply for Loan / Advance"
      subtitle="Submit a personal loan or salary advance request with your preferred monthly recovery"
      footerNote={
        <span>
          Routes to{" "}
          <strong className="text-[#203430]">
            {initialStage === "Pending HR" ? "HR Manager → Finance Officer" : "Finance Officer"}
          </strong>
        </span>
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="apply-loan-form" className={primaryBtn}>
            Submit Application
          </button>
        </>
      }
    >
      <form id="apply-loan-form" onSubmit={submit} className="space-y-3.5">
        <div className="p-3 bg-[#F8FAF9] border border-[#EBECEB] rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {employee?.avatar ? (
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
                <span className="text-[13px] font-bold text-[#203430] truncate">{employee?.name || employeeId}</span>
                <span className="px-1.5 py-0.5 rounded bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold">{employeeId}</span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-[#DCE2E0] text-[#63716E] text-[10px] font-semibold">Own Profile</span>
              </div>
              <p className="text-[11px] text-[#63716E] truncate mt-0.5">
                {employee?.role || "Employee"} • {employee?.dept || "TeamHub"}
              </p>
            </div>
          </div>
          <StatusPill status={initialStage} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={fieldLabel} htmlFor="loan-type">Request Type</label>
            <select
              id="loan-type"
              className={fieldInput}
              value={type}
              onChange={(e) => setType(e.target.value as LoanType)}
            >
              <option value="Loan">Personal / Staff Loan</option>
              <option value="Salary Advance">Salary Advance</option>
            </select>
          </div>
          <div>
            <label className={fieldLabel} htmlFor="loan-start">First Recovery Period</label>
            <input
              id="loan-start"
              type="month"
              className={fieldInput}
              value={startPeriod}
              onChange={(e) => setStartPeriod(e.target.value)}
            />
          </div>
          <div>
            <label className={fieldLabel} htmlFor="loan-principal">Requested Amount</label>
            <input
              id="loan-principal"
              type="number"
              min={50}
              className={fieldInput}
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
            />
          </div>
          <div>
            <label className={fieldLabel} htmlFor="loan-inst">Monthly Installment</label>
            <input
              id="loan-inst"
              type="number"
              min={25}
              className={fieldInput}
              value={installment}
              onChange={(e) => setInstallment(e.target.value)}
            />
          </div>
        </div>

        {months > 0 && (
          <div className="rounded-xl bg-[#F7F9F8] border border-[#EBECEB] px-3 py-2 text-[11px] text-[#203430] flex items-center justify-between">
            <span>Estimated payroll repayment term</span>
            <strong className="text-[#0E4D41] tabular-nums">
              {months} month{months === 1 ? "" : "s"} ({format(inst)}/mo)
            </strong>
          </div>
        )}

        <div>
          <label className={fieldLabel} htmlFor="loan-reason">Purpose & Notes</label>
          <textarea
            id="loan-reason"
            rows={3}
            className="w-full px-3 py-2 rounded-xl border border-[#DCE2E0] bg-white text-[12px] text-[#203430] outline-none focus:border-[#0E4D41] focus:ring-1 focus:ring-[#0E4D41]"
            placeholder="Explain the need and preferred recovery schedule..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        {error && <p className="text-[11px] font-semibold text-[#E63D4B]">{error}</p>}
      </form>
    </FinanceModal>
  );
}

function ReviewLoanRequestModal({
  request,
  employee,
  isHR,
  isFinance,
  isOwn,
  reviewerName,
  format,
  onClose,
  onForward,
  onApprove,
  onReject,
}: {
  request: LoanRequest;
  employee?: Employee;
  isHR: boolean;
  isFinance: boolean;
  isOwn: boolean;
  reviewerName: string;
  format: (n: number) => string;
  onClose: () => void;
  onForward: (comment: string) => void;
  onApprove: (comment: string) => void;
  onReject: (comment: string, stage: "HR" | "Finance") => void;
}) {
  const [comment, setComment] = React.useState("");
  const [error, setError] = React.useState("");

  const canHRDecide = isHR && request.status === "Pending HR" && !isOwn;
  const canFinanceDecide = isFinance && request.status === "Pending Finance" && !isOwn;
  const canAct = canHRDecide || canFinanceDecide;
  const stage: "HR" | "Finance" = canHRDecide ? "HR" : "Finance";

  return (
    <FinanceModal
      title={`Loan Application ${request.id}`}
      subtitle={`Submitted ${request.submittedOn} · ${request.type}`}
      onClose={onClose}
      footer={
        canAct ? (
          <>
            <button
              type="button"
              className={dangerBtn}
              onClick={() => (comment.trim() ? onReject(comment.trim(), stage) : setError("Provide a rejection reason."))}
            >
              <XCircle className="h-3.5 w-3.5" /> Reject
            </button>
            {canHRDecide ? (
              <button type="button" className={primaryBtn} onClick={() => onForward(comment)}>
                <ArrowRight className="h-3.5 w-3.5" /> Forward to Finance
              </button>
            ) : (
              <button type="button" className={primaryBtn} onClick={() => onApprove(comment)}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Issue Loan
              </button>
            )}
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
          <span>Separation of duties: your own loan request routes to another authority and cannot be approved by you ({reviewerName}).</span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2.5 text-center">
        <div className="rounded-xl bg-[#F8FCF3] border border-[#EBECEB] py-2.5 px-2">
          <p className="text-[10px] text-[#63716E]">Principal</p>
          <p className="text-[14px] font-bold text-[#0E4D41] tabular-nums">{format(request.principal)}</p>
        </div>
        <div className="rounded-xl bg-[#F7F9F8] border border-[#EBECEB] py-2.5 px-2">
          <p className="text-[10px] text-[#63716E]">Installment</p>
          <p className="text-[14px] font-bold text-[#203430] tabular-nums">{format(request.installment)}/mo</p>
        </div>
        <div className="rounded-xl bg-[#F7F9F8] border border-[#EBECEB] py-2.5 px-2">
          <p className="text-[10px] text-[#63716E]">Recovery Starts</p>
          <p className="text-[12px] font-bold text-[#203430]">{periodLabel(request.startPeriod)}</p>
        </div>
      </div>

      <div className="rounded-xl border border-[#EBECEB] p-3 space-y-2 text-[11px]">
        <p className="font-bold text-[#203430]">Employee Justification</p>
        <p className="text-[#63716E] leading-relaxed">{request.reason}</p>
      </div>

      {(request.hrReviewedBy || request.financeReviewedBy) && (
        <div className="rounded-xl bg-[#F8FAF9] border border-[#EBECEB] p-3 space-y-2 text-[11px]">
          <p className="font-bold text-[#0E4D41]">Approval Chain Trail</p>
          {request.hrReviewedBy && (
            <div className="text-[#203430]">
              <span className="font-semibold">HR Stage ({request.hrReviewedBy}, {request.hrReviewedOn}):</span>{" "}
              <span className="text-[#63716E]">{request.hrComment}</span>
            </div>
          )}
          {request.financeReviewedBy && (
            <div className="text-[#203430]">
              <span className="font-semibold">Finance Stage ({request.financeReviewedBy}, {request.financeReviewedOn}):</span>{" "}
              <span className="text-[#63716E]">{request.financeComment}</span>
            </div>
          )}
        </div>
      )}

      {canAct && (
        <div>
          <label className={fieldLabel} htmlFor="loan-review-note">
            {canHRDecide ? "HR Eligibility / Forwarding Note" : "Finance Decision Note"}
          </label>
          <input
            id="loan-review-note"
            className={fieldInput}
            placeholder={canHRDecide ? "Note for Finance Officer (or rejection reason)" : "Disbursement note or rejection reason"}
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
