import * as React from "react";
import { Plus, Eye, Lock, Search, Info } from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { Card, StatSummaryGrid } from "../components/ui/LayoutAddons";
import { MobileEmployeeCard } from "../components/ui/MobileEmployeeCard";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../lib/utils";
import { cn } from "@/src/lib/utils";
import type { Employee } from "../lib/db";
import { getCurrentBaseSalary, getEmployees, getOwnEmployeeId } from "../lib/finance";
import { LoanRequestsSection } from "../components/finance/LoanRequestsSection";
import {
  type EmployeeLoan,
  type LoanType,
  createLoan,
  getLoans,
  isActive,
  outstanding,
  periodLabel,
  remainingInstallments,
  repaidTotal,
} from "../lib/loans";
import { isLocked } from "../lib/payrollRun";
import { currentPeriodKey, currentYear } from "../lib/cycle";
import { periodEndOf } from "../lib/payrollResolver";
import {
  EmployeeCell,
  FilterTabs,
  FinanceModal,
  FinanceStatCard,
  StatusPill,
  fieldInput,
  fieldLabel,
  primaryBtn,
  secondaryBtn,
  tableHead,
  thCell,
  useDbRefresh,
  useToast,
} from "../components/finance/FinanceUI";

type Tab = "Active" | "Closed" | "All";
const TABS: Tab[] = ["Active", "Closed", "All"];

/** Policy limits — keep in one place so Finance can change them */
const MAX_INSTALLMENT_SHARE = 0.3; // of monthly base salary
const MAX_LOAN_MULTIPLE = 6; // × monthly base
const MAX_ADVANCE_MULTIPLE = 1; // × monthly base

export default function LoansPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, canManage } = useAuth();
  const canIssue = canManage("payroll");
  const isReviewer = canIssue || user?.roleId === "hr_manager";
  const ownId = getOwnEmployeeId(user?.roleId);
  const { format } = useCurrency();
  const { showToast, toastNode } = useToast();

  const allLoans = useDbRefresh(getLoans);
  const loans = React.useMemo(
    () => (isReviewer || !ownId ? allLoans : allLoans.filter((l) => l.employeeId === ownId)),
    [allLoans, isReviewer, ownId]
  );
  const employees = useDbRefresh(getEmployees);
  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const [tab, setTab] = React.useState<Tab>("Active");
  const [query, setQuery] = React.useState("");
  const [viewing, setViewing] = React.useState<EmployeeLoan | null>(null);
  const [creating, setCreating] = React.useState(false);

  const active = loans.filter(isActive);
  const totalOutstanding = active.reduce((s, l) => s + outstanding(l), 0);
  const year = currentYear();
  const recoveredThisYear = loans.reduce(
    (s, l) => s + l.repayments.filter((r) => r.period.startsWith(year)).reduce((a, r) => a + r.amount, 0),
    0
  );
  const monthly = active.reduce((s, l) => s + Math.min(l.installment, outstanding(l)), 0);

  const counts = { Active: active.length, Closed: loans.length - active.length, All: loans.length };
  const rows = loans.filter((l) => {
    if (tab === "Active" && !isActive(l)) return false;
    if (tab === "Closed" && isActive(l)) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return l.id.toLowerCase().includes(q) || (empById.get(l.employeeId)?.name || "").toLowerCase().includes(q);
  });

  const body = (
    <>
      <div className="space-y-5">
        {toastNode}
        <RoleScopeBanner module="payroll" />

        {!canIssue && (
          <div className="flex items-center gap-2 rounded-xl border border-[#EBECEB] bg-white px-3.5 py-2 text-[11px] sm:text-xs text-[#63716E]">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            {user?.roleId === "hr_manager"
              ? "Stage 1 reviewer — verify applications and forward to Finance Officer for issuance."
              : "Apply for a new loan or advance above; active personal repayment ledgers appear below."}
          </div>
        )}

        <StatSummaryGrid pageId="loans">
          <FinanceStatCard tone="sage" label="Active Loans" value={String(active.length)} unit="Active" chip={`${loans.length} issued`} highlight />
          <FinanceStatCard tone="teal" label="Outstanding" value={format(totalOutstanding)} unit="Remaining" chip="To recover" />
          <FinanceStatCard tone="forest" label="Monthly Recovery" value={format(monthly)} unit="Per Month" chip="Via payroll" />
          <FinanceStatCard tone="slate" label={`Recovered ${year}`} value={format(recoveredThisYear)} unit="Recovered" chip="Paid payslips" />
        </StatSummaryGrid>

        <LoanRequestsSection />

        <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
          <div className="flex flex-col gap-3 mb-4">
            <div>
              <h3 className="font-display text-[16px] font-bold text-[#203430]">Loan Register</h3>
              <p className="text-[11px] text-[#63716E]">
                Installments are deducted in payroll; a repayment is recorded only when that period is paid.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <FilterTabs<Tab> tabs={TABS} value={tab} onChange={setTab} counts={counts} />
              <div className="relative w-full sm:w-auto">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A4ACAB]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search loan or employee"
                  className="h-9 w-full sm:w-56 pl-8 pr-3 bg-[#F7F9F8] border border-[#EBECEB] rounded-xl text-xs text-[#203430] outline-none focus:border-[#35BFA3]"
                />
              </div>
              {canIssue && (
                <button type="button" className={cn(primaryBtn, "hidden sm:inline-flex sm:ml-auto")} onClick={() => setCreating(true)}>
                  <Plus className="h-3.5 w-3.5" /> New Loan / Advance
                </button>
              )}
            </div>
          </div>

          {/* Mobile Loan Cardons (< sm) */}
          <div className="sm:hidden space-y-2.5">
            {rows.length === 0 ? (
              <div className="px-4 py-10 text-center rounded-2xl border border-[#EBECEB] bg-[#F8FAF9]">
                <p className="text-[13px] font-bold text-[#203430]">No loans in this view</p>
                <p className="text-[11px] text-[#63716E] mt-0.5">Try switching tabs or clearing your search.</p>
                {(query.trim() || tab !== "All") && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setTab("All");
                    }}
                    className="mt-3 h-8 px-3.5 rounded-lg bg-white border border-[#DCE2E0] text-xs font-bold text-[#203430] hover:bg-[#F7F9F8] cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              rows.map((l) => {
                const emp = empById.get(l.employeeId);
                const pct = l.principal ? Math.min(100, (repaidTotal(l) / l.principal) * 100) : 0;
                const active = isActive(l);
                return (
                  <MobileEmployeeCard
                    key={`mob-${l.id}`}
                    eyebrow={emp?.role || l.type}
                    status={{ label: active ? "Active" : "Closed", tone: active ? "teal" : "slate" }}
                    title={emp?.name || l.employeeId}
                    subtitle={`${emp?.dept ? `${emp.dept} · ` : ""}${l.type}`}
                    metaLine={`Outstanding ${format(outstanding(l))} · ${pct.toFixed(0)}% repaid`}
                    chips={[
                      { label: l.id, tone: "neutral" },
                      { label: l.type, tone: "sage" },
                      { label: `${format(l.installment)}/mo`, tone: "neutral" },
                    ]}
                    avatarSrc={emp?.avatar}
                    avatarAlt={emp?.name || l.employeeId}
                    avatarFallback={emp?.name || l.employeeId}
                    onCardClick={() => setViewing(l)}
                    specs={[
                      { label: "Principal", value: format(l.principal) },
                      { label: "Installment", value: `${format(l.installment)} / mo` },
                      { label: "Total Repaid", value: format(repaidTotal(l)) },
                      { label: "Remaining", value: `${remainingInstallments(l)} month(s)` },
                    ]}
                    note={l.reason}
                    actionsSlot={
                      <button
                        type="button"
                        onClick={() => setViewing(l)}
                        className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View Ledger</span>
                      </button>
                    }
                  >
                    <div className="space-y-1 px-0.5">
                      <div className="flex items-center justify-between text-[10.5px] text-[#63716E]">
                        <span>Repayment Progress</span>
                        <span className="font-semibold text-[#203430]">{pct.toFixed(0)}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#F0F2F1] overflow-hidden">
                        <div className="h-full rounded-full bg-[#35BFA3]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </MobileEmployeeCard>
                );
              })
            )}
          </div>

          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead className={tableHead}>
                <tr className="border-b border-[#EBECEB]">
                  <th className={thCell}>Loan</th>
                  <th className={thCell}>Employee</th>
                  <th className={thCell}>Principal</th>
                  <th className={thCell}>Installment</th>
                  <th className={thCell}>Repaid</th>
                  <th className={thCell}>Outstanding</th>
                  <th className={thCell}>Status</th>
                  <th className={cn(thCell, "text-center")}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E6E6] text-[11px]">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-14 text-center text-[12px] text-[#63716E]">
                      <p className="font-bold text-[#203430]">No loans in this view.</p>
                      {(query.trim() || tab !== "All") && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuery("");
                            setTab("All");
                          }}
                          className="mt-2.5 h-8 px-3.5 rounded-lg bg-white border border-[#DCE2E0] text-xs font-bold text-[#203430] hover:bg-[#F7F9F8] cursor-pointer"
                        >
                          Reset Filters
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  rows.map((l) => {
                    const pct = l.principal ? Math.min(100, (repaidTotal(l) / l.principal) * 100) : 0;
                    return (
                      <tr key={l.id} className="hover:bg-[#F8FAF9] transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-bold text-[#203430]">{l.id}</p>
                          <p className="text-[10px] text-[#A4ACAB]">{l.type}</p>
                        </td>
                        <td className="px-4 py-3">
                          <EmployeeCell employee={empById.get(l.employeeId)} fallbackId={l.employeeId} />
                        </td>
                        <td className="px-4 py-3 text-[#203430] whitespace-nowrap tabular-nums">{format(l.principal)}</td>
                        <td className="px-4 py-3 text-[#203430] whitespace-nowrap tabular-nums">
                          {format(l.installment)}
                          <span className="text-[#A4ACAB]"> / mo</span>
                        </td>
                        <td className="px-4 py-3 w-40">
                          <div className="flex items-center justify-between text-[10px] text-[#63716E] mb-1 tabular-nums">
                            <span>{format(repaidTotal(l))}</span>
                            <span>{pct.toFixed(0)}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#F7F7F7] overflow-hidden">
                            <div className="h-full rounded-full bg-[#35BFA3]" style={{ width: `${pct}%` }} />
                          </div>
                        </td>
                        <td className="px-4 py-3 font-bold text-[#0E4D41] whitespace-nowrap tabular-nums">{format(outstanding(l))}</td>
                        <td className="px-4 py-3">
                          <StatusPill status={isActive(l) ? "Active" : "Closed"} />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => setViewing(l)}
                            className="h-7 px-3 rounded-[8px] text-[11px] font-bold bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] cursor-pointer inline-flex items-center gap-1"
                          >
                            <Eye className="h-3 w-3 text-[#0E4D41]" /> View
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {viewing && (
        <FinanceModal
          title={`${viewing.type} ${viewing.id}`}
          subtitle={`Issued ${viewing.issuedOn} · approved by ${viewing.approvedBy}`}
          onClose={() => setViewing(null)}
          footer={
            <button type="button" className={secondaryBtn} onClick={() => setViewing(null)}>
              Close
            </button>
          }
        >
          <div className="p-3.5 bg-[#F7F7F7] rounded-xl border border-[#EBECEB] flex items-center justify-between gap-3">
            <EmployeeCell employee={empById.get(viewing.employeeId)} fallbackId={viewing.employeeId} />
            <StatusPill status={isActive(viewing) ? "Active" : "Closed"} />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {[
              { label: "Principal", val: format(viewing.principal) },
              { label: "Repaid", val: format(repaidTotal(viewing)) },
              { label: "Outstanding", val: format(outstanding(viewing)) },
              { label: "Installments left", val: String(remainingInstallments(viewing)) },
            ].map((b) => (
              <div key={b.label} className="rounded-xl bg-[#F8FCF3] border border-[#EBECEB] py-2">
                <p className="text-[10px] text-[#63716E]">{b.label}</p>
                <p className="text-[14px] font-bold text-[#0E4D41]">{b.val}</p>
              </div>
            ))}
          </div>
          <div className="text-[11px]">
            <p className="text-[#63716E]">Reason</p>
            <p className="text-[#203430]">{viewing.reason}</p>
          </div>
          <div>
            <p className="text-[12px] font-bold text-[#203430] mb-2">Repayments (from paid payslips)</p>
            {viewing.repayments.length === 0 ? (
              <p className="text-[11px] text-[#63716E]">
                None yet — first installment is deducted in {periodLabel(viewing.startPeriod)} payroll.
              </p>
            ) : (
              <div className="divide-y divide-[#E5E6E6] border border-[#EBECEB] rounded-xl">
                {viewing.repayments.map((r) => (
                  <div key={r.period} className="flex items-center justify-between px-3 py-2 text-[11px]">
                    <span className="text-[#203430]">{periodLabel(r.period)}</span>
                    <span className="font-bold text-[#0E4D41]">{format(r.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </FinanceModal>
      )}

      {creating && (
        <NewLoanModal
          employees={employees.filter((e) => e.id !== ownId && !loans.some((l) => l.employeeId === e.id && isActive(l)))}
          onClose={() => setCreating(false)}
          onSave={(input) => {
            const loan = createLoan({ ...input, approvedBy: user?.name || "Finance" });
            setCreating(false);
            setTab("Active");
            showToast(`${loan.id} issued — ${format(loan.installment)} deducted from ${periodLabel(loan.startPeriod)} payroll`);
          }}
        />
      )}
      <MobileQuickActionBar
        actions={[
          ...(canIssue
            ? [
                {
                  id: "loan-new",
                  label: "Issue Loan",
                  icon: <Plus className="h-3.5 w-3.5" />,
                  variant: "forest" as const,
                  onClick: () => setCreating(true),
                },
              ]
            : []),
          {
            id: "loan-filter",
            label: tab === "Active" ? "Show All" : "Active Loans",
            badge: tab === "Active" ? undefined : active.length,
            variant: "neutral",
            onClick: () => setTab(tab === "Active" ? "All" : "Active"),
          },
        ]}
      />
    </>
  );

  if (embedded) return body;

  return (
    <AppLayout
      title="Loans & Advances"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Compensation", href: "/compensation/loans" },
        { label: "Loans & Advances" },
      ]}
    >
      {body}
    </AppLayout>
  );
}

function NewLoanModal({
  employees,
  onClose,
  onSave,
}: {
  employees: Employee[];
  onClose: () => void;
  onSave: (input: { employeeId: string; type: LoanType; principal: number; installment: number; startPeriod: string; reason: string }) => void;
}) {
  const { format } = useCurrency();
  const [employeeId, setEmployeeId] = React.useState("");
  const [type, setType] = React.useState<LoanType>("Loan");
  const [principal, setPrincipal] = React.useState("");
  const [installment, setInstallment] = React.useState("");
  const [start, setStart] = React.useState(() => currentPeriodKey());
  const [reason, setReason] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const emp = employees.find((e) => e.id === employeeId);
  const [y, m] = start.split("-");
  const base = emp && y && m ? getCurrentBaseSalary(emp, periodEndOf(periodLabel(start).split(" ")[0], y)) : 0;
  const maxPrincipal = base * (type === "Loan" ? MAX_LOAN_MULTIPLE : MAX_ADVANCE_MULTIPLE);
  const maxInstallment = Math.floor(base * MAX_INSTALLMENT_SHARE);
  const p = parseFloat(principal);
  const i = parseFloat(installment);
  const months = p > 0 && i > 0 ? Math.ceil(p / i) : 0;

  const submit = () => {
    const next: Record<string, string> = {};
    if (!emp) next.employee = "Select an employee.";
    if (isNaN(p) || p <= 0) next.principal = "Enter the amount.";
    else if (emp && p > maxPrincipal) next.principal = `Policy limit is ${format(maxPrincipal)} for a ${type.toLowerCase()}.`;
    if (isNaN(i) || i <= 0) next.installment = "Enter the monthly installment.";
    else if (i > p) next.installment = "Installment cannot exceed the amount.";
    else if (emp && i > maxInstallment) next.installment = `Max 30% of base salary: ${format(maxInstallment)}.`;
    if (!/^\d{4}-\d{2}$/.test(start)) next.start = "Pick the first payroll month.";
    else if (isLocked(start)) next.start = `${periodLabel(start)} payroll is already locked — pick a later month.`;
    if (reason.trim().length < 10) next.reason = "Write the reason (at least 10 characters).";
    setErrors(next);
    if (Object.keys(next).length || !emp) return;
    onSave({ employeeId: emp.id, type, principal: p, installment: i, startPeriod: start, reason: reason.trim() });
  };

  const err = (k: string) => errors[k] && <p className="mt-1 text-[11px] text-[#E63D4B]">{errors[k]}</p>;

  return (
    <FinanceModal
      title="New Loan / Advance"
      subtitle="Recovered through monthly payroll deductions"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={primaryBtn} onClick={submit}>
            Issue
          </button>
        </>
      }
    >
      <div>
        <label className={fieldLabel} htmlFor="ln-emp">Employee</label>
        <select id="ln-emp" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className={cn(fieldInput, errors.employee && "border-[#E63D4B]")}>
          <option value="">Select employee</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} · {e.id}
            </option>
          ))}
        </select>
        <p className="mt-1 text-[10px] text-[#A4ACAB]">Employees with an active loan, and you, are not listed.</p>
        {err("employee")}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={fieldLabel} htmlFor="ln-type">Type</label>
          <select id="ln-type" value={type} onChange={(e) => setType(e.target.value as LoanType)} className={fieldInput}>
            <option>Loan</option>
            <option>Salary Advance</option>
          </select>
        </div>
        <div>
          <label className={fieldLabel} htmlFor="ln-start">First deduction</label>
          <input id="ln-start" type="month" value={start} onChange={(e) => setStart(e.target.value)} className={cn(fieldInput, errors.start && "border-[#E63D4B]")} />
          {err("start")}
        </div>
        <div>
          <label className={fieldLabel} htmlFor="ln-amt">Amount</label>
          <input id="ln-amt" type="number" min={0} value={principal} onChange={(e) => setPrincipal(e.target.value)} className={cn(fieldInput, errors.principal && "border-[#E63D4B]")} />
          {err("principal")}
        </div>
        <div>
          <label className={fieldLabel} htmlFor="ln-inst">Monthly installment</label>
          <input id="ln-inst" type="number" min={0} value={installment} onChange={(e) => setInstallment(e.target.value)} className={cn(fieldInput, errors.installment && "border-[#E63D4B]")} />
          {err("installment")}
        </div>
      </div>
      {emp && (
        <div className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-[11px] bg-[#F8FCF3] text-[#0E4D41]">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>
            Base salary {format(base)} · policy max {format(maxPrincipal)} · installment up to {format(maxInstallment)}
            {months > 0 && ` · repaid in ${months} month(s)`}
          </span>
        </div>
      )}
      <div>
        <label className={fieldLabel} htmlFor="ln-reason">Reason</label>
        <textarea id="ln-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={cn(fieldInput, "h-auto py-2 resize-none", errors.reason && "border-[#E63D4B]")} />
        {err("reason")}
      </div>
    </FinanceModal>
  );
}
