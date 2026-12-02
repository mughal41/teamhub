import * as React from "react";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Landmark,
  Lock,
  Send,
  Undo2,
  ShieldCheck,
  Banknote,
  ListChecks,
  Clock3,
  Sparkles,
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

type FlowStepId = "finalize" | "submit" | "approve" | "pay";

const FLOW_STEPS: {
  id: FlowStepId;
  n: number;
  label: string;
  who: string;
}[] = [
  { id: "finalize", n: 1, label: "Finalize payslips", who: "You · Finance" },
  { id: "submit", n: 2, label: "Submit for approval", who: "You · Finance" },
  { id: "approve", n: 3, label: "HR signs off", who: "HR manager" },
  { id: "pay", n: 4, label: "Pay & lock", who: "You · Finance" },
];

function statusToActiveStep(
  status: string,
  allProcessed: boolean
): FlowStepId {
  if (status === "Paid") return "pay";
  if (status === "Approved") return "pay";
  if (status === "Submitted") return "approve";
  if (status === "Open" && allProcessed) return "submit";
  return "finalize";
}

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
  const [showGuide, setShowGuide] = React.useState(true);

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
  const remaining = Math.max(0, headcount - processedCount);
  const progressPct =
    headcount > 0 ? Math.min(100, Math.round((processedCount / headcount) * 100)) : 0;

  const activeStep = statusToActiveStep(run.status, allProcessed);

  const stepDone: Record<FlowStepId, boolean> = {
    finalize: allProcessed || run.status !== "Open",
    submit: run.status !== "Open",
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
      ? "bg-[#35BFA3] text-white"
      : run.status === "Approved"
      ? "bg-[#35BFA3] text-white"
      : run.status === "Submitted"
      ? "bg-[#F8C947] text-[#203430]"
      : "bg-[#E5E6E6] text-[#203430]";

  /** Plain-language “what now” for the person looking at this screen */
  const nextUp = (() => {
    if (run.status === "Paid") {
      return {
        title: "This month is done",
        body: `${period} is paid and locked. Open another period above if you need history — payslips here cannot change.`,
        tip: "Use Register CSV or Bank File anytime for records.",
        tone: "done" as const,
      };
    }
    if (run.status === "Approved" && isMaker) {
      return {
        title: "Your turn — pay everyone",
        body: `HR approved ${format(run.totalNet || 0)} for ${run.headcount || headcount} people. Download the bank file, transfer money, then lock the period.`,
        tip: "Locking marks payslips Paid, reimburses medical claims on them, and records loan installments.",
        tone: "action" as const,
      };
    }
    if (run.status === "Approved" && !isMaker) {
      return {
        title: "Waiting on Finance to pay",
        body: `You approved this run. Finance will download the bank file and disburse ${format(run.totalNet || 0)}.`,
        tip: null,
        tone: "wait" as const,
      };
    }
    if (run.status === "Submitted" && isChecker) {
      return {
        title: "Your turn — approve or send back",
        body: `${run.submittedBy || "Finance"} submitted ${run.headcount || headcount} payslips · ${format(run.totalNet || 0)} net. Check the list below, then approve or send back with a note.`,
        tip: "You cannot edit amounts here — send back if something looks wrong.",
        tone: "action" as const,
      };
    }
    if (run.status === "Submitted" && isMaker) {
      return {
        title: "Waiting for HR manager",
        body: `You submitted ${period}. Payslips are locked until HR approves or sends the run back.`,
        tip: "No more edits until HR replies.",
        tone: "wait" as const,
      };
    }
    if (run.status === "Open" && isMaker && !allProcessed) {
      return {
        title: "Step 1 — finalize every payslip",
        body: `${remaining} of ${headcount} still need Process / Continue in the Payroll List below. Open each row, check amounts, then mark Processed.`,
        tip: "You can edit freely until you submit. Incomplete runs cannot be sent to HR.",
        tone: "action" as const,
      };
    }
    if (run.status === "Open" && isMaker && allProcessed) {
      return {
        title: "Step 2 — submit for HR approval",
        body: `All ${headcount} payslips are ready. Send the run to the HR manager. After submit, amounts lock until they approve or send it back.`,
        tip: "Double-check totals and the register CSV before you send.",
        tone: "action" as const,
      };
    }
    if (run.status === "Open" && !isMaker) {
      return {
        title: "Finance is still preparing",
        body: `${processedCount}/${headcount} payslips finalized for ${period}. You’ll get a queue when Finance submits for approval.`,
        tip: null,
        tone: "wait" as const,
      };
    }
    return {
      title: `${period} payroll`,
      body: "Follow the steps below.",
      tip: null,
      tone: "wait" as const,
    };
  })();

  const scrollToList = () => {
    document.getElementById("payroll-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
            {run.status === "Paid" ? <Lock className="h-5 w-5" /> : <Landmark className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[16px] font-bold text-[#203430]">{period} Payroll Run</h3>
              <span className={cn("px-2 py-0.5 rounded-[12px] text-[11px] font-medium", statusPill)}>
                {run.status}
              </span>
            </div>
            <p className="text-[11px] text-[#63716E] mt-0.5">
              Simple path: finalize → submit → HR approves → you pay &amp; lock
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="h-9 px-3 rounded-xl text-xs font-bold text-[#0E4D41] bg-[#E4F2D3] hover:bg-[#D8ECBE] shadow-2xs cursor-pointer flex items-center gap-1.5"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {showGuide ? "Hide guide" : "Show guide"}
          </button>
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
              className="h-9 px-3 rounded-xl text-xs font-bold text-[#203430] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] shadow-2xs cursor-pointer flex items-center gap-1.5"
            >
              <Banknote className="h-3.5 w-3.5 text-[#35BFA3]" /> Bank File
            </button>
          )}
        </div>
      </div>

      {/* “What do I do now?” — always visible, dumb-proof */}
      <div
        className={cn(
          "rounded-[12px] border px-3.5 py-3 sm:px-4 sm:py-3.5",
          nextUp.tone === "action" && "bg-[#F8FCF3] border-[#35BFA3]/40",
          nextUp.tone === "wait" && "bg-[#FFF8E7] border-[#F8C947]/50",
          nextUp.tone === "done" && "bg-[#F7F7F7] border-[#E5E6E6]"
        )}
      >
        <div className="flex flex-col sm:flex-row sm:items-start gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div
              className={cn(
                "w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
                nextUp.tone === "action" && "bg-[#E4F2D3] text-[#006B5F]",
                nextUp.tone === "wait" && "bg-[#FFF8E7] text-[#203430]",
                nextUp.tone === "done" && "bg-white text-[#35BFA3] border border-[#EBECEB]"
              )}
            >
              {nextUp.tone === "action" ? (
                <ListChecks className="h-4 w-4" />
              ) : nextUp.tone === "wait" ? (
                <Clock3 className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.07em] text-[#63716E]">
                What do I do now?
              </p>
              <p className="text-[14px] font-bold text-[#203430] leading-snug mt-0.5">{nextUp.title}</p>
              <p className="text-[12px] text-[#63716E] mt-1 leading-relaxed">{nextUp.body}</p>
              {nextUp.tip && (
                <p className="text-[11px] text-[#63716E] mt-1.5 leading-snug">
                  <span className="font-bold text-[#0E4D41]">Tip:</span> {nextUp.tip}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 sm:pt-1">
            {isMaker && run.status === "Open" && !allProcessed && (
              <button
                type="button"
                onClick={scrollToList}
                className="h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] shadow-2xs cursor-pointer flex items-center gap-1.5"
              >
                Go to Payroll List <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            {isMaker && run.status === "Open" && allProcessed && (
              <button
                type="button"
                onClick={() =>
                  act(submitRun(period, actor, headcount), `${period} payroll sent to HR for approval`)
                }
                className="h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] shadow-2xs cursor-pointer flex items-center gap-1.5"
              >
                <Send className="h-3.5 w-3.5" /> Submit for Approval
              </button>
            )}
            {isChecker && run.status === "Submitted" && !returning && (
              <>
                <button
                  type="button"
                  onClick={() => setReturning(true)}
                  className="h-9 px-3 rounded-xl text-xs font-bold text-[#203430] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] shadow-2xs cursor-pointer flex items-center gap-1.5"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Send Back
                </button>
                <button
                  type="button"
                  onClick={() => act(approveRun(period, actor), `${period} payroll approved`)}
                  className="h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] shadow-2xs cursor-pointer flex items-center gap-1.5"
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> Approve Payroll
                </button>
              </>
            )}
            {isMaker && run.status === "Approved" && !confirmPay && (
              <>
                <button
                  type="button"
                  onClick={() => exportFile("bank")}
                  className="h-9 px-3 rounded-xl text-xs font-bold text-[#203430] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] shadow-2xs cursor-pointer flex items-center gap-1.5"
                >
                  <Banknote className="h-3.5 w-3.5 text-[#35BFA3]" /> Bank File
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPay(true)}
                  className="h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] shadow-2xs cursor-pointer flex items-center gap-1.5"
                >
                  <Lock className="h-3.5 w-3.5" /> Disburse &amp; Lock
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Progress while preparing */}
      {run.status === "Open" && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-[#203430]">
              Payslip progress · {processedCount}/{headcount} ready
            </p>
            <p className="text-[11px] font-bold text-[#35BFA3] tabular-nums">{progressPct}%</p>
          </div>
          <div className="h-2 rounded-full bg-[#E5E6E6] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#35BFA3] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Numbered flow strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {FLOW_STEPS.map((s) => {
          const done = stepDone[s.id];
          const current = activeStep === s.id && run.status !== "Paid";
          return (
            <div
              key={s.id}
              className={cn(
                "relative flex items-start gap-2 p-2.5 rounded-xl border transition-colors",
                current && "border-[#35BFA3] bg-[#F8FCF3] shadow-2xs",
                done && !current && "border-[#E4F2D3] bg-white",
                !done && !current && "border-[#EBECEB] bg-white"
              )}
            >
              <div
                className={cn(
                  "h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0",
                  done && "bg-[#35BFA3] text-white",
                  current && !done && "bg-[#E4F2D3] text-[#0E4D41]",
                  !done && !current && "bg-[#F7F7F7] text-[#A4ACAB]"
                )}
              >
                {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : s.n}
              </div>
              <div className="min-w-0 pt-0.5">
                <p className="text-[12px] font-bold text-[#203430] leading-tight">{s.label}</p>
                <p className="text-[10px] text-[#63716E] mt-0.5 truncate">{s.who}</p>
                {current && (
                  <span className="inline-flex mt-1 px-1.5 py-0.5 rounded-[8px] bg-[#E4F2D3] text-[#0E4D41] text-[9px] font-bold uppercase tracking-wide">
                    Current
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Expandable how-to */}
      {showGuide && (
        <div className="rounded-[12px] border border-[#EBECEB] bg-[#F7F7F7] p-3 sm:p-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[#006B5F]" />
            <p className="text-[12px] font-bold text-[#203430]">How this works (60 seconds)</p>
          </div>
          <ol className="space-y-2 text-[11px] text-[#63716E] leading-relaxed list-decimal pl-4">
            <li>
              <span className="font-bold text-[#203430]">Finalize</span> — In Payroll List, open each employee → check salary /
              allowances / deductions → mark <span className="font-bold text-[#203430]">Processed</span>.
            </li>
            <li>
              <span className="font-bold text-[#203430]">Submit</span> — When the bar hits 100%, click{" "}
              <span className="font-bold text-[#203430]">Submit for Approval</span>. HR gets a notification.
            </li>
            <li>
              <span className="font-bold text-[#203430]">Approve</span> — Only the HR manager can approve (or send back with a
              note). Finance cannot approve their own run.
            </li>
            <li>
              <span className="font-bold text-[#203430]">Pay &amp; lock</span> — Download Bank File, transfer funds, then{" "}
              <span className="font-bold text-[#203430]">Disburse &amp; Lock</span>. Period freezes; employees see payslips in My
              Pay.
            </li>
          </ol>
        </div>
      )}

      {run.status === "Open" && run.returnComment && (
        <div className="rounded-xl bg-[#FFF8E7] border border-[#F8C947]/40 px-3 py-2.5 text-[11px] text-[#203430]">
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
            claims on these payslips are reimbursed, loan installments recorded, and the period is locked. This cannot be
            undone.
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
                act(
                  res,
                  `${period} paid · ${res.paid ?? 0} payslips · ${res.claims ?? 0} medical claim(s) reimbursed`
                );
                setConfirmPay(false);
              }}
              className="h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] cursor-pointer"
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
