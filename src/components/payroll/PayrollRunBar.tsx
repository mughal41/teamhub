import * as React from "react";
import {
  CheckCircle2,
  Circle,
  Download,
  Landmark,
  Lock,
  Send,
  Undo2,
  ShieldCheck,
  Banknote,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import { Card } from "../ui/LayoutAddons";
import { useAuth } from "../../context/AuthContext";
import { useCurrency } from "../../lib/utils";
import {
  PAYROLL_CHECKER_ROLE,
  PAYROLL_MAKER_ROLE,
  approveRun,
  bankFileRows,
  disburseRun,
  downloadCSV,
  getRun,
  periodKey,
  registerRows,
  returnRun,
  submitRun,
} from "../../lib/payrollRun";
import { logAudit } from "../../lib/audit";

/** Re-render whenever any collection changes */
function useDbTick() {
  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener("db_updated", bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener("db_updated", bump);
      window.removeEventListener("storage", bump);
    };
  }, []);
}

const STEPS = [
  { key: "prepare", label: "Prepare", who: "Finance" },
  { key: "approve", label: "Approve", who: "HR manager" },
  { key: "pay", label: "Pay & lock", who: "Finance" },
] as const;

export function PayrollRunBar({
  period,
  headcount,
  processedCount,
  onToast,
}: {
  period: string; // "June 2035"
  headcount: number;
  processedCount: number;
  onToast: (msg: string) => void;
}) {
  useDbTick();
  const { user } = useAuth();
  const { format } = useCurrency();
  const run = getRun(period);
  const [returning, setReturning] = React.useState(false);
  const [confirmPay, setConfirmPay] = React.useState(false);
  const [comment, setComment] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setReturning(false);
    setConfirmPay(false);
    setComment("");
    setError(null);
  }, [period, run.status]);

  if (!user) return null;
  const actor = { name: user.name, roleId: user.roleId };
  const isMaker = user.roleId === PAYROLL_MAKER_ROLE;
  const isChecker = user.roleId === PAYROLL_CHECKER_ROLE;
  const allProcessed = headcount > 0 && processedCount >= headcount;

  const done = {
    prepare: run.status !== "Open",
    approve: run.status === "Approved" || run.status === "Paid",
    pay: run.status === "Paid",
  };

  const act = (res: { ok: boolean; reason?: string }, okMsg: string) => {
    if (!res.ok) setError(res.reason || "Action not allowed.");
    else {
      setError(null);
      onToast(okMsg);
    }
  };

  const tag = periodKey(period).replace("-", "_");
  const exportFile = (kind: "bank" | "register") => {
    if (kind === "bank") downloadCSV(`bank_transfer_${tag}.csv`, bankFileRows(period));
    else downloadCSV(`payroll_register_${tag}.csv`, registerRows(period));
    logAudit({
      module: "Payroll",
      action: kind === "bank" ? "Downloaded bank transfer file" : "Exported payroll register",
      target: period,
    });
  };

  const statusPill =
    run.status === "Paid"
      ? "bg-[#0E4D41] text-white"
      : run.status === "Approved"
      ? "bg-[#35BFA3] text-white"
      : run.status === "Submitted"
      ? "bg-[#F8C947] text-[#203430]"
      : "bg-[#E5E6E6] text-[#203430]";

  const stepNote = (k: (typeof STEPS)[number]["key"]) =>
    k === "prepare"
      ? run.submittedBy
        ? `${run.submittedBy} · ${run.submittedOn}`
        : `${processedCount}/${headcount} payslips finalized`
      : k === "approve"
      ? run.approvedBy
        ? `${run.approvedBy}${run.approvedOn ? ` · ${run.approvedOn}` : ""}`
        : run.status === "Submitted"
        ? "Waiting for HR manager"
        : "—"
      : run.paidBy
      ? `${run.paidBy} · ${run.paidOn}`
      : "—";

  return (
    <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
            {run.status === "Paid" ? <Lock className="h-5 w-5" /> : <Landmark className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-[16px] font-bold text-[#203430]">{period} Payroll Run</h3>
              <span className={cn("px-2 py-0.5 rounded-[12px] text-[11px]", statusPill)}>{run.status}</span>
            </div>
            <p className="text-[11px] text-[#63716E]">
              {run.status === "Open" && "Finalize every payslip, then submit for approval. Payslips can be edited until then."}
              {run.status === "Submitted" &&
                `Locked for review · ${run.headcount} payslips · ${format(run.totalNet || 0)} net — the HR manager approves or sends it back.`}
              {run.status === "Approved" && `Approved for ${format(run.totalNet || 0)} — Finance can download the bank file and pay.`}
              {run.status === "Paid" && "Paid and locked. Payslips for this period can no longer change."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(isMaker || isChecker) && (
            <button
              type="button"
              onClick={() => exportFile("register")}
              className="h-9 px-3 rounded-xl text-xs font-bold text-[#203430] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] shadow-2xs cursor-pointer flex items-center gap-1.5"
            >
              <Download className="h-3.5 w-3.5 text-[#35BFA3]" /> Register CSV
            </button>
          )}
          {isMaker && (run.status === "Approved" || run.status === "Paid") && (
            <button
              type="button"
              onClick={() => exportFile("bank")}
              className="h-9 px-3 rounded-xl text-xs font-semibold text-[#203430] bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] cursor-pointer flex items-center gap-1.5"
            >
              <Banknote className="h-3.5 w-3.5 text-[#0E4D41]" /> Bank File
            </button>
          )}
          {isMaker && run.status === "Open" && (
            <button
              type="button"
              disabled={!allProcessed}
              title={allProcessed ? "" : "Finalize every payslip first"}
              onClick={() => act(submitRun(period, actor, headcount), `${period} payroll sent to HR for approval`)}
              className="h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#0E4D41] hover:bg-[#0B3C32] shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              <Send className="h-3.5 w-3.5" /> Submit for Approval
            </button>
          )}
          {isChecker && run.status === "Submitted" && !returning && (
            <>
              <button
                type="button"
                onClick={() => setReturning(true)}
                className="h-9 px-3 rounded-xl text-xs font-semibold text-[#203430] bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] cursor-pointer flex items-center gap-1.5"
              >
                <Undo2 className="h-3.5 w-3.5" /> Send Back
              </button>
              <button
                type="button"
                onClick={() => act(approveRun(period, actor), `${period} payroll approved`)}
                className="h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#0E4D41] hover:bg-[#0B3C32] shadow-2xs cursor-pointer flex items-center gap-1.5"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Approve Payroll
              </button>
            </>
          )}
          {isMaker && run.status === "Approved" && !confirmPay && (
            <button
              type="button"
              onClick={() => setConfirmPay(true)}
              className="h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#0E4D41] hover:bg-[#0B3C32] shadow-2xs cursor-pointer flex items-center gap-1.5"
            >
              <Lock className="h-3.5 w-3.5" /> Disburse & Lock
            </button>
          )}
        </div>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {STEPS.map((s) => (
          <div
            key={s.key}
            className={cn(
              "flex items-center gap-2 p-2.5 rounded-xl border",
              done[s.key] ? "border-[#35BFA3] bg-[#F8FCF3]" : "border-[#EBECEB]"
            )}
          >
            {done[s.key] ? (
              <CheckCircle2 className="h-4 w-4 text-[#35BFA3] shrink-0" />
            ) : (
              <Circle className="h-4 w-4 text-[#A4ACAB] shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-[12px] font-bold text-[#203430]">
                {s.label} <span className="font-normal text-[#A4ACAB]">· {s.who}</span>
              </p>
              <p className="text-[10px] text-[#63716E] truncate">{stepNote(s.key)}</p>
            </div>
          </div>
        ))}
      </div>

      {run.status === "Open" && run.returnComment && (
        <div className="rounded-xl bg-[#FFF8E7] px-3 py-2.5 text-[11px] text-[#203430]">
          <span className="font-bold">Sent back by {run.returnedBy}:</span> {run.returnComment}
        </div>
      )}

      {returning && (
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            autoFocus
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="What should Finance correct?"
            className="flex-1 h-9 px-3 bg-[#F7F7F7] border border-[#EBECEB] rounded-[8px] text-[12px] text-[#203430] outline-none focus:border-[#35BFA3]"
          />
          <button
            type="button"
            onClick={() => setReturning(false)}
            className="h-9 px-3 rounded-xl text-xs font-bold text-[#63716E] hover:text-[#203430] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => act(returnRun(period, actor, comment), `${period} payroll sent back to Finance`)}
            className="h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#E63D4B] hover:opacity-90 cursor-pointer"
          >
            Send Back
          </button>
        </div>
      )}

      {confirmPay && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-[#F8FCF3] border border-[#35BFA3] px-3 py-2.5">
          <p className="text-[12px] text-[#203430]">
            Pay <strong>{run.headcount}</strong> employees <strong>{format(run.totalNet || 0)}</strong> for {period}? Medical
            claims on these payslips are reimbursed, loan installments recorded, and the period is locked. This cannot be undone.
          </p>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmPay(false)}
              className="h-9 px-3 rounded-xl text-xs font-bold text-[#63716E] hover:text-[#203430] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const res = disburseRun(period, actor);
                act(res, `${period} paid · ${res.paid ?? 0} payslips · ${res.claims ?? 0} medical claim(s) reimbursed`);
                setConfirmPay(false);
              }}
              className="h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#0E4D41] hover:bg-[#0B3C32] cursor-pointer"
            >
              Confirm Payment
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-[11px] text-[#E63D4B]">{error}</p>}
    </Card>
  );
}
