import * as React from "react";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Landmark,
  Lock,
  Send,
  Undo2,
  ShieldCheck,
  Banknote,
  Users,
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
  payrollNextStep,
  periodKey,
  registerRows,
  returnRun,
  runStatusLabel,
  submitRun,
} from "../../lib/payrollRun";
import { logAudit } from "../../lib/audit";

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

const FLOW_STEPS: { id: FlowStepId; n: number; label: string; detail: string; owner: string }[] = [
  { id: "finalize", n: 1, label: "Check each payslip", detail: "Open every person and mark them ready", owner: "Finance" },
  { id: "submit", n: 2, label: "Send to HR", detail: "Ask HR to check the total", owner: "Finance" },
  { id: "approve", n: 3, label: "HR reviews", detail: "Approve, or send back to fix", owner: "HR" },
  { id: "pay", n: 4, label: "Pay salaries", detail: "Bank file, then mark as paid", owner: "Finance" },
];

function statusToActiveStep(status: string, allProcessed: boolean): FlowStepId {
  if (status === "Paid" || status === "Approved") return "pay";
  if (status === "Submitted") return "approve";
  if (status === "Open" && allProcessed) return "submit";
  return "finalize";
}

export function PayrollRunBar({
  period,
  headcount,
  processedCount,
  onToast,
  onFocusUnprocessed,
}: {
  period: string;
  headcount: number;
  processedCount: number;
  onToast: (msg: string) => void;
  onFocusUnprocessed?: () => void;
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
  const remaining = Math.max(0, headcount - processedCount);
  const progressPct =
    headcount > 0 ? Math.min(100, Math.round((processedCount / headcount) * 100)) : 0;
  const next = payrollNextStep({
    status: run.status,
    roleId: user.roleId,
    remaining,
    headcount,
    period,
  });

  const activeStep = statusToActiveStep(run.status, allProcessed);
  const stepDone: Record<FlowStepId, boolean> = {
    finalize: allProcessed || run.status !== "Open",
    submit: run.status !== "Open",
    approve: run.status === "Approved" || run.status === "Paid",
    pay: run.status === "Paid",
  };

  const act = (res: { ok: boolean; reason?: string }, okMsg: string) => {
    if (!res.ok) setError(res.reason || "This action is not allowed right now.");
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
    run.status === "Paid" || run.status === "Approved"
      ? "bg-[#35BFA3] text-white"
      : run.status === "Submitted"
      ? "bg-[#F8C947] text-[#203430]"
      : "bg-[#E4F2D3] text-[#0E4D41]";

  return (
    <Card className="p-0 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs overflow-hidden">
      <div className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
              {run.status === "Paid" ? <Lock className="h-5 w-5" /> : <Landmark className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.08em] text-[#A4ACAB]">
                Monthly payroll
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <h3 className="text-[20px] sm:text-[22px] font-bold text-[#203430] tracking-[-0.02em] leading-none">
                  {period}
                </h3>
                <span className={cn("px-2.5 py-0.5 rounded-full text-[11px] font-bold", statusPill)}>
                  {runStatusLabel(run.status)}
                </span>
              </div>
              <p className="text-[12px] text-[#63716E] mt-2 leading-snug max-w-xl">
                Follow the four steps in order. Finance prepares and pays. HR checks the total before money goes out.
              </p>
            </div>
          </div>

          {(isMaker || isChecker) && (
            <button
              type="button"
              onClick={() => exportFile("register")}
              className="h-9 px-3 rounded-xl text-xs font-bold text-[#203430] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] cursor-pointer flex items-center gap-1.5"
            >
              <Download className="h-3.5 w-3.5 text-[#35BFA3]" /> Download list
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {FLOW_STEPS.map((s) => {
            const done = stepDone[s.id];
            const current = activeStep === s.id && run.status !== "Paid";
            const yourTurn =
              current &&
              ((s.id === "approve" && isChecker) || (s.id !== "approve" && isMaker));
            return (
              <div
                key={s.id}
                className={cn(
                  "flex items-start gap-2.5 p-3 rounded-xl border",
                  current && "border-[#35BFA3] bg-[#F8FCF3]",
                  done && !current && "border-[#E4F2D3] bg-white",
                  !done && !current && "border-[#EBECEB] bg-[#F7F7F7]/60"
                )}
              >
                <div
                  className={cn(
                    "h-7 w-7 rounded-full flex items-center justify-center text-[12px] font-bold shrink-0",
                    done && "bg-[#35BFA3] text-white",
                    current && !done && "bg-[#35BFA3] text-white",
                    !done && !current && "bg-white border border-[#E5E6E6] text-[#A4ACAB]"
                  )}
                >
                  {done && !current ? <CheckCircle2 className="h-4 w-4" /> : s.n}
                </div>
                <div className="min-w-0 pt-0.5">
                  <p className="text-[12px] font-bold text-[#203430] leading-tight">{s.label}</p>
                  <p className="text-[10px] text-[#63716E] mt-0.5">{s.detail}</p>
                  <p className="text-[10px] font-semibold text-[#0E4D41] mt-1">{s.owner}</p>
                  {yourTurn && (
                    <span className="inline-flex mt-1.5 px-1.5 py-0.5 rounded-[6px] bg-[#E4F2D3] text-[#0E4D41] text-[9px] font-bold uppercase tracking-wide">
                      Do this now
                    </span>
                  )}
                  {current && !yourTurn && (
                    <span className="inline-flex mt-1.5 px-1.5 py-0.5 rounded-[6px] bg-[#E5E6E6] text-[#203430] text-[9px] font-bold uppercase tracking-wide">
                      {s.owner} is doing this
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border border-[#E4F2D3] bg-[#F8FCF3] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <p className="text-[10px] font-black uppercase tracking-[0.08em] text-[#006B5F]">
              Your next step
            </p>
            <p className="text-[16px] font-bold text-[#203430] leading-tight">{next.title}</p>
            <p className="text-[12px] text-[#63716E] leading-relaxed max-w-2xl">{next.detail}</p>
            {run.status === "Open" && (
              <p className="text-[12px] font-semibold text-[#0E4D41] flex items-center gap-1.5 pt-1">
                <Users className="h-3.5 w-3.5" />
                {processedCount} of {headcount} payslips ready
              </p>
            )}
            {(run.status === "Submitted" || run.status === "Approved") && run.totalNet != null && (
              <p className="text-[12px] font-semibold text-[#0E4D41] pt-1">
                Total to pay: {format(run.totalNet)} · {run.headcount || headcount} people
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isMaker && run.status === "Open" && !allProcessed && (
              <button
                type="button"
                onClick={() => onFocusUnprocessed?.()}
                className="h-9 px-5 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] shadow-2xs cursor-pointer flex items-center gap-1.5"
              >
                Show people still to check <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            {isMaker && run.status === "Open" && allProcessed && (
              <button
                type="button"
                onClick={() =>
                  act(submitRun(period, actor, headcount), `${period} sent to HR for approval`)
                }
                className="h-9 px-5 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] shadow-2xs cursor-pointer flex items-center gap-1.5"
              >
                <Send className="h-3.5 w-3.5" /> Send to HR
              </button>
            )}
            {isChecker && run.status === "Submitted" && !returning && (
              <>
                <button
                  type="button"
                  onClick={() => setReturning(true)}
                  className="h-9 px-3 rounded-xl text-xs font-bold text-[#203430] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] cursor-pointer flex items-center gap-1.5"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Send back
                </button>
                <button
                  type="button"
                  onClick={() => act(approveRun(period, actor), `${period} payroll approved`)}
                  className="h-9 px-5 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] shadow-2xs cursor-pointer flex items-center gap-1.5"
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> Approve payroll
                </button>
              </>
            )}
            {isMaker && run.status === "Approved" && !confirmPay && (
              <>
                <button
                  type="button"
                  onClick={() => exportFile("bank")}
                  className="h-9 px-3 rounded-xl text-xs font-bold text-[#203430] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] cursor-pointer flex items-center gap-1.5"
                >
                  <Banknote className="h-3.5 w-3.5 text-[#35BFA3]" /> Download bank file
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPay(true)}
                  className="h-9 px-5 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] shadow-2xs cursor-pointer flex items-center gap-1.5"
                >
                  <Lock className="h-3.5 w-3.5" /> Mark as paid
                </button>
              </>
            )}
            {isMaker && run.status === "Paid" && (
              <button
                type="button"
                onClick={() => exportFile("bank")}
                className="h-9 px-3 rounded-xl text-xs font-bold text-[#203430] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] cursor-pointer flex items-center gap-1.5"
              >
                <Banknote className="h-3.5 w-3.5 text-[#35BFA3]" /> Download bank file
              </button>
            )}
          </div>
        </div>

        {run.status === "Open" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-bold text-[#203430]">
                Payslips ready · {processedCount} of {headcount}
              </p>
              <p className="text-[12px] font-bold text-[#35BFA3] tabular-nums">{progressPct}%</p>
            </div>
            <div className="h-2.5 rounded-full bg-[#E5E6E6] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#35BFA3] transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {run.status === "Open" && run.returnComment && (
        <div className="mx-5 sm:mx-6 mb-4 rounded-xl bg-[#FFF8E7] border border-[#F8C947]/40 px-3 py-2.5 text-[12px] text-[#203430]">
          <span className="font-bold">HR sent this back ({run.returnedBy}):</span> {run.returnComment}
        </div>
      )}

      {returning && (
        <div className="px-5 sm:px-6 pb-4 flex flex-col sm:flex-row gap-2">
          <input
            autoFocus
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Tell Finance what to correct"
            className="flex-1 h-10 px-3 bg-[#F7F7F7] border border-[#EBECEB] rounded-[8px] text-[12px] text-[#203430] outline-none focus:border-[#35BFA3]"
          />
          <button
            type="button"
            onClick={() => setReturning(false)}
            className="h-10 px-3 rounded-xl text-xs font-bold text-[#63716E] hover:text-[#203430] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => act(returnRun(period, actor, comment), `${period} sent back to Finance`)}
            className="h-10 px-4 rounded-xl text-xs font-bold text-white bg-[#E63D4B] hover:opacity-90 cursor-pointer"
          >
            Confirm send back
          </button>
        </div>
      )}

      {confirmPay && (
        <div className="mx-5 sm:mx-6 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#F8FCF3] border border-[#35BFA3] px-4 py-3">
          <p className="text-[12px] text-[#203430] leading-relaxed">
            Mark <strong>{run.headcount}</strong> people as paid for <strong>{format(run.totalNet || 0)}</strong> in{" "}
            {period}? This closes the month and cannot be undone. Download the bank file first if you have not already sent the transfers.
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
              Yes, mark as paid
            </button>
          </div>
        </div>
      )}

      {error && <p className="px-5 sm:px-6 pb-4 text-[11px] text-[#E63D4B]">{error}</p>}
    </Card>
  );
}
