import * as React from "react";
import { CircleDollarSign, Receipt, Landmark, Users, Download, ChevronDown } from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card } from "../components/ui/LayoutAddons";
import { useCurrency } from "../lib/utils";
import { cn } from "@/src/lib/utils";
import { CLAIM_CATEGORIES, getEmployees, getMedicalClaims } from "../lib/finance";
import { getLoans, isActive, outstanding } from "../lib/loans";
import { downloadCSV, getRun, money, periodKey, recordsForPeriod } from "../lib/payrollRun";
import { TAX_COMPONENT_ID, monthlyWithholding } from "../lib/tax";
import { logAudit } from "../lib/audit";
import { currentCycleParts, lastPaidPeriodKey } from "../lib/cycle";
import { periodLabel } from "../lib/loans";
import { FinanceStatCard, tableHead, thCell, useDbRefresh } from "../components/finance/FinanceUI";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

interface Line {
  id: string;
  name: string;
  dept: string;
  gross: number;
  reimbursed: number;
  taxable: number;
  tax: number;
  taxEstimated: boolean;
  deductions: number;
  net: number;
  status: string;
}

/** Normalise one payslip record; older seed payslips have no line-item breakdown */
function toLine(p: any): Line {
  const earnings: any[] = Array.isArray(p.earningsBreakdown) ? p.earningsBreakdown : [];
  const gross = earnings.length
    ? earnings.reduce((s, e) => s + money(e.amount), 0)
    : money(p.salary) + money(p.allowance) + money(p.overtime) + money(p.incen);
  const reimbursed = earnings.filter((e) => e.category === "reimbursement").reduce((s, e) => s + money(e.amount), 0);
  const taxable = gross - reimbursed;
  const taxLine = (Array.isArray(p.deductionsBreakdown) ? p.deductionsBreakdown : []).find((d: any) => d.id === TAX_COMPONENT_ID);
  return {
    id: p.id,
    name: p.name,
    dept: p.subRole || p.dept || "Other",
    gross,
    reimbursed,
    taxable,
    tax: taxLine ? money(taxLine.amount) : monthlyWithholding(taxable),
    taxEstimated: !taxLine,
    deductions: money(p.deduct),
    net: money(p.total),
    status: p.status,
  };
}

export default function FinanceReportsPage() {
  const { format } = useCurrency();
  // Reports open on the last PAID month (completed payroll); fall back to the current cycle
  const defaultParts = (() => {
    const k = lastPaidPeriodKey();
    return k ? { month: periodLabel(k).split(" ")[0], year: k.slice(0, 4) } : currentCycleParts();
  })();
  const [month, setMonth] = React.useState(defaultParts.month);
  const [year, setYear] = React.useState(defaultParts.year);
  const period = `${month} ${year}`;
  const tag = periodKey(period).replace("-", "_");

  // useDbRefresh re-renders on every data change, so payslips are read fresh each render
  const claims = useDbRefresh(getMedicalClaims);
  const lines = recordsForPeriod(period).map(toLine);
  const run = getRun(period);
  const loans = useDbRefresh(getLoans);
  const employees = useDbRefresh(getEmployees);
  const empName = (id: string) => employees.find((e) => e.id === id)?.name || id;

  const totals = lines.reduce(
    (t, l) => ({ gross: t.gross + l.gross, ded: t.ded + l.deductions, net: t.net + l.net, tax: t.tax + l.tax }),
    { gross: 0, ded: 0, net: 0, tax: 0 }
  );

  const byDept = Object.values(
    lines.reduce<Record<string, { dept: string; count: number; gross: number; ded: number; net: number }>>((acc, l) => {
      const d = (acc[l.dept] ||= { dept: l.dept, count: 0, gross: 0, ded: 0, net: 0 });
      d.count++;
      d.gross += l.gross;
      d.ded += l.deductions;
      d.net += l.net;
      return acc;
    }, {})
  ).sort((a, b) => b.net - a.net);

  const medicalYTD = CLAIM_CATEGORIES.map((cat) => {
    const list = claims.filter((c) => c.category === cat && c.claimDate.endsWith(year) && c.status === "Reimbursed");
    return { cat, count: list.length, amount: list.reduce((s, c) => s + (c.approvedAmount ?? c.amount), 0) };
  }).filter((r) => r.count > 0);

  const activeLoans = loans.filter(isActive);

  const exportReport = (name: string, rows: (string | number)[][]) => {
    downloadCSV(`${name}_${tag}.csv`, rows);
    logAudit({ module: "Reports", action: `Exported ${name.replace(/_/g, " ")}`, target: period });
  };

  const ExportBtn = ({ onClick }: { onClick: () => void }) => (
    <button
      type="button"
      onClick={onClick}
      className="h-8 px-3 rounded-[8px] text-[11px] font-bold text-[#0E4D41] bg-[#E4F2D3] hover:bg-[#D8ECBE] cursor-pointer flex items-center gap-1.5 shrink-0"
    >
      <Download className="h-3.5 w-3.5" /> CSV
    </button>
  );

  return (
    <AppLayout title="Finance Reports" breadcrumbs={[{ label: "Dashboard", href: "/" }, { label: "Finance Reports" }]}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="relative">
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="appearance-none h-[34px] pl-3 pr-8 bg-[#E4F2D3] hover:bg-[#D8ECBE] text-[#0E4D41] rounded-[8px] text-[12px] font-bold outline-none cursor-pointer"
                aria-label="Payroll month"
              >
                {MONTHS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <ChevronDown className="h-3.5 w-3.5 text-[#0E4D41] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              aria-label="Payroll year"
              className="h-[34px] px-2 bg-white border border-[#E5E6E6] rounded-[8px] text-[12px] font-bold text-[#203430] outline-none cursor-pointer"
            >
              {[Number(currentCycleParts().year) - 1, Number(currentCycleParts().year)].map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
            <span
              className={cn(
                "px-2 py-0.5 rounded-[12px] text-[11px]",
                run.status === "Paid"
                  ? "bg-[#0E4D41] text-white"
                  : run.status === "Approved"
                  ? "bg-[#35BFA3] text-white"
                  : run.status === "Submitted"
                  ? "bg-[#F8C947] text-[#203430]"
                  : "bg-[#E5E6E6] text-[#203430]"
              )}
            >
              Run: {run.status}
            </span>
          </div>
          <p className="text-[11px] text-[#63716E]">All amounts from payslips of {period}. "est." = tax recalculated for payslips without a tax line.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <FinanceStatCard label="Payslips" value={String(lines.length)} chip={`${lines.filter((l) => l.status === "Paid").length} paid`} icon={Users} highlight />
          <FinanceStatCard label="Gross Pay" value={format(totals.gross)} chip="before deductions" icon={CircleDollarSign} />
          <FinanceStatCard label="Tax Withheld" value={format(totals.tax)} chip={totals.gross ? `${((totals.tax / totals.gross) * 100).toFixed(1)}% of gross` : "—"} icon={Receipt} />
          <FinanceStatCard label="Net Pay" value={format(totals.net)} chip={`${format(totals.ded)} deducted`} icon={Landmark} />
        </div>

        <div className="grid grid-cols-1 2xl:grid-cols-2 gap-5">
          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs min-w-0">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#203430]">Payroll Cost by Department</h3>
                <p className="text-[11px] text-[#63716E]">Gross, deductions and net per department</p>
              </div>
              <ExportBtn
                onClick={() =>
                  exportReport("department_cost", [
                    ["Department", "Payslips", "Gross", "Deductions", "Net", "Share of net %"],
                    ...byDept.map((d) => [d.dept, d.count, d.gross, d.ded, d.net, totals.net ? +((d.net / totals.net) * 100).toFixed(1) : 0]),
                  ])
                }
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[520px]">
                <thead className={tableHead}>
                  <tr className="border-b border-[#EBECEB]">
                    {["Department", "Payslips", "Gross", "Deductions", "Net", "Share"].map((h) => (
                      <th key={h} className={thCell}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E6E6] text-[11px]">
                  {byDept.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[#63716E]">No payslips for {period}.</td>
                    </tr>
                  ) : (
                    byDept.map((d) => (
                      <tr key={d.dept}>
                        <td className="px-4 py-2.5 font-semibold text-[#203430]">{d.dept}</td>
                        <td className="px-4 py-2.5 text-[#63716E]">{d.count}</td>
                        <td className="px-4 py-2.5 text-[#203430]">{format(d.gross)}</td>
                        <td className="px-4 py-2.5 text-[#63716E]">{format(d.ded)}</td>
                        <td className="px-4 py-2.5 font-bold text-[#0E4D41]">{format(d.net)}</td>
                        <td className="px-4 py-2.5 w-32">
                          <div className="h-1.5 rounded-full bg-[#F7F7F7] overflow-hidden">
                            <div className="h-full bg-[#35BFA3] rounded-full" style={{ width: `${totals.net ? (d.net / totals.net) * 100 : 0}%` }} />
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs min-w-0">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#203430]">Tax Withholding</h3>
                <p className="text-[11px] text-[#63716E]">Taxable pay excludes reimbursements</p>
              </div>
              <ExportBtn
                onClick={() =>
                  exportReport("tax_withholding", [
                    ["Employee ID", "Name", "Gross", "Reimbursements", "Taxable", "Tax withheld", "Effective %", "Source"],
                    ...lines.map((l) => [l.id, l.name, l.gross, l.reimbursed, l.taxable, l.tax, l.taxable ? +((l.tax / l.taxable) * 100).toFixed(2) : 0, l.taxEstimated ? "estimated" : "payslip"]),
                  ])
                }
              />
            </div>
            <div className="overflow-x-auto max-h-[360px] overflow-y-auto custom-scrollbar">
              <table className="w-full text-left border-collapse min-w-[520px]">
                <thead className={cn(tableHead, "sticky top-0")}>
                  <tr className="border-b border-[#EBECEB]">
                    {["Employee", "Taxable", "Tax", "Rate"].map((h) => (
                      <th key={h} className={thCell}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E6E6] text-[11px]">
                  {lines.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-[#203430]">{l.name}</p>
                        <p className="text-[10px] text-[#A4ACAB]">{l.id}</p>
                      </td>
                      <td className="px-4 py-2.5 text-[#203430]">{format(l.taxable)}</td>
                      <td className="px-4 py-2.5 font-bold text-[#0E4D41]">
                        {format(l.tax)}
                        {l.taxEstimated && <span className="ml-1 text-[10px] font-normal text-[#A4ACAB]">est.</span>}
                      </td>
                      <td className="px-4 py-2.5 text-[#63716E]">{l.taxable ? ((l.tax / l.taxable) * 100).toFixed(1) : "0.0"}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs min-w-0">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#203430]">Medical Reimbursed ({year})</h3>
                <p className="text-[11px] text-[#63716E]">Paid claims by category, year to date</p>
              </div>
              <ExportBtn
                onClick={() =>
                  exportReport("medical_reimbursed", [["Category", "Claims", "Amount"], ...medicalYTD.map((r) => [r.cat, r.count, r.amount])])
                }
              />
            </div>
            {medicalYTD.length === 0 ? (
              <p className="text-[12px] text-[#63716E] py-6 text-center">No reimbursed claims yet.</p>
            ) : (
              <div className="space-y-2.5">
                {medicalYTD.map((r) => {
                  const max = Math.max(...medicalYTD.map((x) => x.amount));
                  return (
                    <div key={r.cat}>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="font-semibold text-[#203430]">{r.cat} <span className="font-normal text-[#A4ACAB]">· {r.count}</span></span>
                        <span className="font-bold text-[#0E4D41]">{format(r.amount)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F7F7F7] overflow-hidden">
                        <div className="h-full bg-[#35BFA3] rounded-full" style={{ width: `${(r.amount / max) * 100}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs min-w-0">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#203430]">Outstanding Loans</h3>
                <p className="text-[11px] text-[#63716E]">Balance still to recover through payroll</p>
              </div>
              <ExportBtn
                onClick={() =>
                  exportReport("loans_outstanding", [
                    ["Loan", "Employee ID", "Name", "Type", "Principal", "Installment", "Outstanding"],
                    ...activeLoans.map((l) => [l.id, l.employeeId, empName(l.employeeId), l.type, l.principal, l.installment, outstanding(l)]),
                  ])
                }
              />
            </div>
            {activeLoans.length === 0 ? (
              <p className="text-[12px] text-[#63716E] py-6 text-center">No active loans.</p>
            ) : (
              <div className="divide-y divide-[#E5E6E6]">
                {activeLoans.map((l) => (
                  <div key={l.id} className="flex items-center justify-between py-2.5 text-[11px]">
                    <div>
                      <p className="font-semibold text-[#203430]">{empName(l.employeeId)}</p>
                      <p className="text-[10px] text-[#A4ACAB]">{l.id} · {l.type} · {format(l.installment)}/mo</p>
                    </div>
                    <span className="font-bold text-[#0E4D41]">{format(outstanding(l))}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
