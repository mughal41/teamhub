import * as React from "react";
import {
  X,
  Printer,
  ShieldCheck,
  Landmark,
  CalendarDays,
  CheckCircle2,
  Circle,
  TrendingUp,
  Receipt,
  HandCoins,
  UserCheck,
  Info,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import { useCurrency } from "../../lib/utils";
import { TeamHubIcon } from "../ui/TeamHubLogo";
import { amountInWords, buildPayslipView, type PayslipLine } from "../../lib/payslip";

export interface PayslipModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** A payroll record (payslip) as stored in db_payroll */
  employee: any;
  /** Kept for compatibility — the period is read from the payslip record itself */
  period?: string;
  presentation?: "modal" | "page";
}

const KIND_DOT: Record<string, string> = {
  base: "bg-[#35BFA3]",
  allowance: "bg-[#28C2A9]",
  overtime: "bg-[#006B5F]",
  incentive: "bg-[#F8C947]",
  reimbursement: "bg-[#D4E7D8]",
  arrears: "bg-[#0E4D41]",
  tax: "bg-[#203430]",
  statutory: "bg-[#63716E]",
  loan: "bg-[#A4ACAB]",
  attendance: "bg-[#E63D4B]",
  custom: "bg-[#E5E6E6]",
};

function LineList({
  title,
  lines,
  total,
  sign,
  format,
}: {
  title: string;
  lines: PayslipLine[];
  total: number;
  sign: "+" | "−";
  format: (n: number) => string;
}) {
  return (
    <div className="rounded-[16px] border border-[#EBECEB] overflow-hidden bg-white">
      <div className="px-4 py-3 bg-[#F7F7F7] border-b border-[#EBECEB] flex items-center justify-between">
        <span className="text-[12px] font-bold text-[#203430]">{title}</span>
        <span className="text-[10px] text-[#63716E]">{lines.length} item(s)</span>
      </div>
      <div className="divide-y divide-[#F7F7F7]">
        {lines.length === 0 ? (
          <p className="px-4 py-4 text-[11px] text-[#A4ACAB]">None this month</p>
        ) : (
          lines.map((l) => (
            <div key={`${l.id}-${l.name}`} className="px-4 py-2.5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 min-w-0">
                <span className={cn("mt-1.5 h-1.5 w-1.5 rounded-full shrink-0", KIND_DOT[l.kind || "custom"])} />
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-[#203430] truncate">{l.name}</p>
                  {l.note && <p className="text-[10px] text-[#63716E] leading-snug">{l.note}</p>}
                </div>
              </div>
              <span className={cn("text-[12px] font-bold whitespace-nowrap tabular-nums", sign === "+" ? "text-[#0E4D41]" : "text-[#203430]")}>
                {sign === "−" ? "−" : ""}
                {format(l.amount)}
              </span>
            </div>
          ))
        )}
      </div>
      <div className="px-4 py-3 border-t border-[#EBECEB] bg-[#FAFAFA] flex items-center justify-between">
        <span className="text-[12px] font-bold text-[#203430]">Total</span>
        <span className={cn("text-[14px] font-bold tabular-nums", sign === "+" ? "text-[#0E4D41]" : "text-[#203430]")}>
          {sign === "−" ? "−" : ""}
          {format(total)}
        </span>
      </div>
    </div>
  );
}

export function PayslipModal({ isOpen, onClose, employee: record, presentation = "modal" }: PayslipModalProps) {
  const { format } = useCurrency();
  const isPage = presentation === "page";
  const view = React.useMemo(() => (isOpen && record ? buildPayslipView(record) : null), [isOpen, record]);

  React.useEffect(() => {
    if (!isOpen || isPage) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose, isPage]);

  if (!isOpen || !record || !view) return null;

  const isPaid = view.status === "Paid";
  const deductionShare = view.gross > 0 ? Math.min(100, (view.totalDeductions / view.gross) * 100) : 0;
  const tax = view.deductions.find((d) => d.kind === "tax")?.amount || 0;
  const emp = view.employee;
  const steps = [
    { label: "Prepared", by: view.trail.preparedBy, on: view.trail.preparedOn, who: "Finance" },
    { label: "Approved", by: view.trail.approvedBy, on: view.trail.approvedOn, who: "HR manager" },
    { label: "Paid", by: view.trail.paidBy, on: view.trail.paidOn, who: "Finance" },
  ];

  const document = (
      <div
        role={isPage ? undefined : "dialog"}
        aria-modal={isPage ? undefined : true}
        aria-label={`Payslip ${view.periodLabel}`}
        className={
          isPage
            ? "payslip-print bg-white w-full max-w-[860px] rounded-[16px] shadow-sm flex flex-col overflow-hidden border border-[#EBECEB] mx-auto"
            : "payslip-print bg-white w-full max-w-[860px] max-h-[94dvh] sm:max-h-[92vh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-[#EBECEB] animate-in zoom-in-95 duration-200"
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* Toolbar */}
        <div className="print-hidden px-4 sm:px-5 py-3 border-b border-[#EBECEB] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="font-display text-[15px] font-bold text-[#203430] leading-none">Payslip · {view.periodLabel}</h3>
            <p className="text-[10px] text-[#63716E] mt-1 font-mono truncate">{view.ref}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-9 px-3.5 rounded-xl bg-[#35BFA3] hover:bg-[#28C2A9] text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
            {!isPage && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="h-9 w-9 rounded-xl flex items-center justify-center text-[#63716E] hover:text-[#203430] hover:bg-[#F7F7F7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className={cn("payslip-body p-4 sm:p-6 space-y-4 bg-[#F9FAFB]", isPage ? "" : "overflow-y-auto flex-1 min-h-0")}>
          {!isPaid && (
            <div className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-[11px] bg-[#FFF8E7] text-[#203430]">
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              Preview — this payslip is <strong>{view.status}</strong> and becomes final once the payroll run is paid.
            </div>
          )}

          {/* Company + period */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <TeamHubIcon size={28} color="#35BFA3" className="shrink-0" />
              <div>
                <p className="font-display text-[17px] font-bold text-[#0E4D41] tracking-tight leading-none">TeamHub</p>
                <p className="text-[10px] text-[#63716E] mt-1">Salary statement · confidential</p>
              </div>
            </div>
            <div className="text-right">
              <span
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-[12px] text-[11px]",
                  isPaid ? "bg-[#35BFA3] text-white" : "bg-[#F8C947] text-[#203430]"
                )}
              >
                {isPaid ? <CheckCircle2 className="h-3 w-3" /> : <Circle className="h-3 w-3" />} {view.status}
              </span>
              <p className="text-[11px] text-[#63716E] mt-1">
                Pay date <strong className="text-[#203430]">{view.payDate}</strong>
              </p>
            </div>
          </div>

          {/* Hero: net pay */}
          <div className="rounded-[16px] bg-white border border-[#EBECEB] p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[12px] text-[#63716E] font-semibold">Net pay for {view.periodLabel}</p>
                <p className="font-display text-[34px] sm:text-[40px] font-bold text-[#0E4D41] leading-none tracking-[-0.04em] mt-1 tabular-nums">{format(view.net)}</p>
                <p className="text-[11px] text-[#63716E] mt-1.5 italic">{amountInWords(view.net)} only</p>
              </div>
              <div className="flex items-center gap-2.5 bg-[#F7F9F8] border border-[#EBECEB] rounded-xl px-3 py-2.5 shrink-0">
                <div className="w-9 h-9 rounded-xl bg-white border border-[#EBECEB] text-[#0E4D41] flex items-center justify-center">
                  <Landmark className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[10px] text-[#63716E]">Paid to</p>
                  <p className="text-[12px] font-bold text-[#203430]">{view.bank.bank}</p>
                  <p className="text-[10px] font-mono text-[#63716E]">{view.bank.account}</p>
                </div>
              </div>
            </div>
            {/* Gross → deductions → net split */}
            <div className="mt-4">
              <div className="flex h-2.5 rounded-full overflow-hidden bg-[#F2F4F3]">
                <div className="bg-[#35BFA3]" style={{ width: `${100 - deductionShare}%` }} />
                <div className="bg-[#203430]" style={{ width: `${deductionShare}%` }} />
              </div>
              <div className="flex flex-wrap justify-between gap-2 mt-2 text-[11px] tabular-nums">
                <span className="text-[#203430]">
                  <span className="inline-block h-2 w-2 rounded-full bg-[#35BFA3] mr-1" />
                  Gross <strong>{format(view.gross)}</strong>
                </span>
                <span className="text-[#203430]">
                  <span className="inline-block h-2 w-2 rounded-full bg-[#203430] mr-1" />
                  Deductions <strong>{format(view.totalDeductions)}</strong> ({deductionShare.toFixed(1)}%)
                </span>
              </div>
            </div>
          </div>

          {/* Employee */}
          <div className="rounded-[16px] bg-white border border-[#EBECEB] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="col-span-2 sm:col-span-1 flex items-center gap-2.5 min-w-0">
              {emp?.avatar ? (
                <img src={emp.avatar} alt={emp.name} className="h-10 w-10 rounded-full object-cover shrink-0" />
              ) : (
                <div className="h-10 w-10 rounded-full bg-[#D4E7D8] shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-[#203430] truncate">{record.name}</p>
                <p className="text-[10px] text-[#63716E]">{record.id}</p>
              </div>
            </div>
            <div>
              <p className="text-[10px] text-[#63716E]">Position</p>
              <p className="text-[12px] font-semibold text-[#203430] truncate">{emp?.role || record.role}</p>
              <p className="text-[10px] text-[#63716E] truncate">{emp?.dept || record.subRole}</p>
            </div>
            <div>
              <p className="text-[10px] text-[#63716E]">Employment</p>
              <p className="text-[12px] font-semibold text-[#203430]">{emp?.type || "—"}</p>
              <p className="text-[10px] text-[#63716E]">{emp?.model || ""}</p>
            </div>
            <div>
              <p className="text-[10px] text-[#63716E]">Attendance</p>
              <p className="text-[12px] font-semibold text-[#203430] flex items-center gap-1">
                <UserCheck className="h-3 w-3 text-[#35BFA3]" />
                {view.attendance.late} late · {view.attendance.absent} absent
              </p>
              <p className="text-[10px] text-[#63716E]">from attendance records</p>
            </div>
          </div>

          {/* Lines */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <LineList title="Earnings" lines={view.earnings} total={view.gross} sign="+" format={format} />
            <LineList title="Deductions" lines={view.deductions} total={view.totalDeductions} sign="−" format={format} />
          </div>
          {view.reconstructed && (
            <p className="text-[10px] text-[#A4ACAB]">
              Older payslip: amounts shown as recorded at the time (no line-item detail was stored).
            </p>
          )}

          {/* YTD + loan */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { icon: TrendingUp, label: `Gross YTD ${view.periodKey.slice(0, 4)}`, val: format(view.ytd.gross) },
              { icon: Receipt, label: "Tax YTD", val: format(view.ytd.tax), sub: tax ? `${format(tax)} this month` : undefined },
              { icon: CalendarDays, label: "Net YTD", val: format(view.ytd.net), sub: `${view.ytd.months} payslip(s)` },
              { icon: HandCoins, label: "Loan balance", val: format(view.loanBalanceAfter), sub: view.loanBalanceAfter ? "after this payslip" : "no active loan" },
            ].map((t) => (
              <div key={t.label} className="rounded-[16px] bg-white border border-[#EBECEB] p-3">
                <div className="flex items-center gap-1.5 text-[10px] text-[#63716E]">
                  <t.icon className="h-3.5 w-3.5 text-[#0E4D41]" /> {t.label}
                </div>
                <p className="text-[16px] font-bold text-[#203430] mt-1 tabular-nums">{t.val}</p>
                {t.sub && <p className="text-[10px] text-[#A4ACAB]">{t.sub}</p>}
              </div>
            ))}
          </div>

          {/* Approval trail */}
          <div className="rounded-[16px] bg-white border border-[#EBECEB] p-4">
            <p className="text-[12px] font-bold text-[#203430] mb-3 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#0E4D41]" /> Approval trail
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {steps.map((s) => (
                <div
                  key={s.label}
                  className={cn(
                    "flex items-center gap-2 p-2.5 rounded-xl border",
                    s.by ? "border-[#35BFA3]/40 bg-[#F7F9F8]" : "border-[#EBECEB]"
                  )}
                >
                  {s.by ? <CheckCircle2 className="h-4 w-4 text-[#0E4D41] shrink-0" /> : <Circle className="h-4 w-4 text-[#A4ACAB] shrink-0" />}
                  <div className="min-w-0">
                    <p className="text-[12px] font-bold text-[#203430]">
                      {s.label} <span className="font-normal text-[#A4ACAB]">· {s.who}</span>
                    </p>
                    <p className="text-[10px] text-[#63716E] truncate">{s.by ? `${s.by}${s.on ? ` · ${s.on}` : ""}` : "Pending"}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[10px] text-[#A4ACAB] text-center">
            Computer-generated payslip from TeamHub payroll records · {view.ref} · No signature required
          </p>
        </div>
      </div>
  );

  if (isPage) return document;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#203430]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      {document}
    </div>
  );
}
