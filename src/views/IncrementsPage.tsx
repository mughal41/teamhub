import * as React from "react";
import {
  TrendingUp,
  Hourglass,
  Wallet,
  Percent,
  Plus,
  Search,
  Eye,
  ArrowRight,
  Lock,
  Info,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card } from "../components/ui/LayoutAddons";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../lib/utils";
import { cn } from "@/src/lib/utils";
import {
  type IncrementRequest,
  type IncrementType,
  INCREMENT_TYPES,
  MONTHLY_INCREMENT_BUDGET,
  approveIncrement,
  createAndApplyIncrement,
  findEmployee,
  getCurrentBaseSalary,
  getEmployees,
  getIncrements,
  incrementPercent,
  rejectIncrement,
} from "../lib/finance";
import {
  EmployeeCell,
  FilterTabs,
  FinanceModal,
  FinanceStatCard,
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
} from "../components/finance/FinanceUI";

type Tab = "All" | "Pending" | "Approved" | "Rejected";
const TABS: Tab[] = ["All", "Pending", "Approved", "Rejected"];

export default function IncrementsPage() {
  const { user, canManage } = useAuth();
  const canDecide = canManage("compensation");
  const { format } = useCurrency();
  const { showToast, toastNode } = useToast();

  const increments = useDbRefresh(getIncrements);
  const employees = useDbRefresh(getEmployees);

  const [tab, setTab] = React.useState<Tab>("Pending");
  const [query, setQuery] = React.useState("");
  const [reviewing, setReviewing] = React.useState<IncrementRequest | null>(null);
  const [creating, setCreating] = React.useState(false);

  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const pending = increments.filter((r) => r.status === "Pending");
  const approved = increments.filter((r) => r.status === "Approved");
  const approvedImpact = approved.reduce((s, r) => s + (r.proposedSalary - r.currentSalary), 0);
  const pendingImpact = pending.reduce((s, r) => s + (r.proposedSalary - r.currentSalary), 0);
  const avgPct = approved.length
    ? approved.reduce((s, r) => s + incrementPercent(r), 0) / approved.length
    : 0;
  const budgetLeft = MONTHLY_INCREMENT_BUDGET - approvedImpact;

  const counts = {
    All: increments.length,
    Pending: pending.length,
    Approved: approved.length,
    Rejected: increments.filter((r) => r.status === "Rejected").length,
  };

  const rows = increments.filter((r) => {
    if (tab !== "All" && r.status !== tab) return false;
    if (!query.trim()) return true;
    const emp = empById.get(r.employeeId);
    const q = query.toLowerCase();
    return (
      r.id.toLowerCase().includes(q) ||
      r.employeeId.toLowerCase().includes(q) ||
      (emp?.name || "").toLowerCase().includes(q) ||
      (emp?.dept || "").toLowerCase().includes(q)
    );
  });

  return (
    <AppLayout
      title="Increments"
      breadcrumbs={[{ label: "Dashboard", href: "/" }, { label: "Increments" }]}
    >
      <div className="space-y-5">
        {toastNode}
        <RoleScopeBanner module="compensation" />

        {!canDecide && (
          <div className="flex items-center gap-2 rounded-xl border border-[#EBECEB] bg-white px-3.5 py-2.5 text-xs text-[#63716E]">
            <Lock className="h-3.5 w-3.5 text-[#63716E] shrink-0" />
            View only — increments are approved and applied by the Finance manager.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <FinanceStatCard
            label="Pending Requests"
            value={String(pending.length)}
            chip={`+${format(pendingImpact)}`}
            chipNote="monthly if approved"
            icon={Hourglass}
            highlight
          />
          <FinanceStatCard
            label="Approved This Cycle"
            value={String(approved.length)}
            chip={`+${format(approvedImpact)}`}
            chipNote="added to monthly payroll"
            icon={TrendingUp}
          />
          <FinanceStatCard
            label="Average Increment"
            value={`${avgPct.toFixed(1)}%`}
            chip="Approved only"
            icon={Percent}
          />
          <FinanceStatCard
            label="Monthly Budget Left"
            value={format(Math.max(0, budgetLeft))}
            chip={`of ${format(MONTHLY_INCREMENT_BUDGET)}`}
            chipNote={budgetLeft < 0 ? "over budget" : "increment budget"}
            icon={Wallet}
          />
        </div>

        <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
          <div className="flex flex-col gap-3 mb-4">
            <div>
              <h3 className="text-[16px] font-bold text-[#203430]">Increment Requests</h3>
              <p className="text-[11px] text-[#63716E]">
                Raised by HR and team leads. Approval updates the employee's base salary in Payroll.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <FilterTabs<Tab> tabs={TABS} value={tab} onChange={setTab} counts={counts} />
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A4ACAB]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search employee, ID, department"
                  className="h-9 w-60 pl-8 pr-3 bg-[#F7F7F7] border border-[#EBECEB] rounded-xl text-xs text-[#203430] outline-none focus:border-[#35BFA3]"
                />
              </div>
              {canDecide && (
                <button type="button" className={cn(primaryBtn, "ml-auto")} onClick={() => setCreating(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  New Increment
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead className={tableHead}>
                <tr className="border-b border-[#EBECEB]">
                  <th className={thCell}>Employee</th>
                  <th className={thCell}>Type</th>
                  <th className={thCell}>Current</th>
                  <th className={thCell}>Proposed</th>
                  <th className={thCell}>Change</th>
                  <th className={thCell}>Requested By</th>
                  <th className={thCell}>Status</th>
                  <th className={cn(thCell, "text-center")}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E6E6] text-[11px]">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-14 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <div className="h-10 w-10 bg-[#F7F7F7] border border-[#EBECEB] rounded-full flex items-center justify-center text-[#A4ACAB]">
                          <TrendingUp className="h-5 w-5" />
                        </div>
                        <p className="text-[13px] font-bold text-[#203430]">No increment requests here</p>
                        <p className="text-[11px] text-[#63716E]">
                          {tab === "Pending" ? "All requests have been reviewed." : "Try another filter or search."}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => {
                    const emp = empById.get(r.employeeId);
                    const pct = incrementPercent(r);
                    return (
                      <tr key={r.id} className="hover:bg-[#F8FCF3] transition-colors">
                        <td className="px-4 py-3">
                          <EmployeeCell employee={emp} fallbackId={r.employeeId} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[10px] font-bold text-[#0E4D41]">
                            {r.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[#63716E] whitespace-nowrap">{format(r.currentSalary)}</td>
                        <td className="px-4 py-3 whitespace-nowrap"><p className="font-bold text-[#203430]">{format(r.proposedSalary)}</p><p className="text-[10px] text-[#A4ACAB]">from {r.effectiveDate}</p></td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-bold text-[#0E4D41]">+{pct.toFixed(1)}%</span>
                          <span className="text-[#A4ACAB]"> · +{format(r.proposedSalary - r.currentSalary)}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="text-[#203430] font-medium">{r.requestedBy}</p>
                          <p className="text-[10px] text-[#A4ACAB]">{r.requestedByRole} · {r.submittedOn}</p>
                        </td>
                        <td className="px-4 py-3">
                          <StatusPill status={r.status} />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => setReviewing(r)}
                            className={cn(
                              "h-7 px-3 rounded-[8px] text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1",
                              r.status === "Pending" && canDecide
                                ? "bg-[#35BFA3] hover:bg-[#28C2A9] text-white"
                                : "bg-[#E4F2D3] hover:bg-[#D8ECBE] text-[#0E4D41]"
                            )}
                          >
                            {r.status === "Pending" && canDecide ? "Review" : <><Eye className="h-3 w-3" /> View</>}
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

      {reviewing && (
        <IncrementReviewModal
          request={reviewing}
          canDecide={canDecide}
          budgetLeft={budgetLeft}
          onClose={() => setReviewing(null)}
          onApprove={(comment) => {
            const res = approveIncrement(reviewing.id, user?.name || "Finance", comment);
            setReviewing(null);
            if (res) {
              const name = findEmployee(res.employeeId)?.name || res.employeeId;
              showToast(`Approved — ${name}'s base salary is now ${format(res.proposedSalary)}`);
            }
          }}
          onReject={(comment) => {
            rejectIncrement(reviewing.id, user?.name || "Finance", comment);
            setReviewing(null);
            showToast(`Increment ${reviewing.id} rejected`);
          }}
        />
      )}

      {creating && (
        <NewIncrementModal
          onClose={() => setCreating(false)}
          onSave={(input) => {
            const res = createAndApplyIncrement({
              ...input,
              reviewer: user?.name || "Finance",
              reviewerRole: user?.roleLabel || "Finance manager",
            });
            setCreating(false);
            if (res) {
              const name = findEmployee(res.employeeId)?.name || res.employeeId;
              showToast(`Increment applied — ${name} now earns ${format(res.proposedSalary)}`);
            }
          }}
        />
      )}
    </AppLayout>
  );
}

function SalaryCompare({ current, proposed }: { current: number; proposed: number }) {
  const { format } = useCurrency();
  const pct = current ? ((proposed - current) / current) * 100 : 0;
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 p-3.5 bg-[#F7F7F7] rounded-xl border border-[#EBECEB]">
      <div>
        <p className="text-[10px] text-[#63716E]">Current base</p>
        <p className="text-[18px] font-bold text-[#63716E] tracking-[-0.03em]">{format(current)}</p>
      </div>
      <ArrowRight className="h-4 w-4 text-[#A4ACAB]" />
      <div>
        <p className="text-[10px] text-[#63716E]">New base</p>
        <p className="text-[18px] font-bold text-[#0E4D41] tracking-[-0.03em]">{format(proposed)}</p>
      </div>
      <div className="col-span-3 flex flex-wrap items-center gap-2 pt-2 border-t border-[#EBECEB]">
        <span className="px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[10px] font-bold text-[#0E4D41]">
          {pct >= 0 ? "+" : ""}
          {pct.toFixed(1)}%
        </span>
        <span className="text-[11px] text-[#63716E]">
          {format(proposed - current)} / month · {format((proposed - current) * 12)} / year
        </span>
      </div>
    </div>
  );
}

function IncrementReviewModal({
  request,
  canDecide,
  budgetLeft,
  onClose,
  onApprove,
  onReject,
}: {
  request: IncrementRequest;
  canDecide: boolean;
  budgetLeft: number;
  onClose: () => void;
  onApprove: (comment: string) => void;
  onReject: (comment: string) => void;
}) {
  const { format } = useCurrency();
  const [comment, setComment] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const emp = findEmployee(request.employeeId);
  const isPending = request.status === "Pending";
  const impact = request.proposedSalary - request.currentSalary;
  const overBudget = isPending && impact > budgetLeft;
  const pct = incrementPercent(request);

  return (
    <FinanceModal
      title={`Increment ${request.id}`}
      subtitle={`${request.type} revision · effective ${request.effectiveDate}`}
      onClose={onClose}
      footer={
        isPending && canDecide ? (
          <>
            <button
              type="button"
              className={dangerBtn}
              onClick={() => {
                if (!comment.trim()) {
                  setError("Add a reason so HR can tell the employee why.");
                  return;
                }
                onReject(comment.trim());
              }}
            >
              Reject
            </button>
            <button type="button" className={primaryBtn} onClick={() => onApprove(comment.trim())}>
              Approve & Apply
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
        <EmployeeCell employee={emp} fallbackId={request.employeeId} />
        <div className="text-right">
          <p className="text-[11px] text-[#203430] font-semibold">{emp?.role}</p>
          <p className="text-[10px] text-[#63716E]">{emp?.dept} · {emp?.type}</p>
        </div>
      </div>

      <SalaryCompare current={request.currentSalary} proposed={request.proposedSalary} />

      <div className="grid grid-cols-2 gap-3 text-[11px]">
        <div>
          <p className="text-[#63716E]">Requested by</p>
          <p className="font-semibold text-[#203430]">
            {request.requestedBy} <span className="text-[#A4ACAB] font-normal">({request.requestedByRole})</span>
          </p>
        </div>
        <div>
          <p className="text-[#63716E]">Submitted on</p>
          <p className="font-semibold text-[#203430]">{request.submittedOn}</p>
        </div>
        <div className="col-span-2">
          <p className="text-[#63716E]">Justification</p>
          <p className="text-[#203430] leading-relaxed">{request.reason}</p>
        </div>
      </div>

      {isPending && (
        <div
          className={cn(
            "flex items-start gap-2 rounded-xl px-3 py-2.5 text-[11px]",
            overBudget ? "bg-red-50 text-[#E63D4B]" : "bg-[#F8FCF3] text-[#0E4D41]"
          )}
        >
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>
            {overBudget
              ? `This adds ${format(impact)}/month but only ${format(Math.max(0, budgetLeft))} of this cycle's increment budget is left.`
              : `Adds ${format(impact)}/month. ${format(budgetLeft - impact)} of this cycle's increment budget remains after approval.`}
            {pct > 10 && " Above the 10% guideline — add a comment for the audit trail."}
          </span>
        </div>
      )}

      {isPending && canDecide && (
        <div>
          <label className={fieldLabel} htmlFor="inc-comment">
            Finance comment {<span className="text-[#A4ACAB] font-normal">(required to reject)</span>}
          </label>
          <textarea
            id="inc-comment"
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              setError(null);
            }}
            rows={3}
            placeholder="e.g. Approved within annual revision budget"
            className={cn(fieldInput, "h-auto py-2 resize-none", error && "border-[#E63D4B]")}
          />
          {error && <p className="mt-1 text-[11px] text-[#E63D4B]">{error}</p>}
        </div>
      )}

      {!isPending && (
        <div className="rounded-xl border border-[#EBECEB] p-3 text-[11px] space-y-1">
          <div className="flex items-center gap-2">
            <StatusPill status={request.status} />
            <span className="text-[#63716E]">
              by {request.reviewedBy} on {request.reviewedOn}
            </span>
          </div>
          {request.financeComment && <p className="text-[#203430]">{request.financeComment}</p>}
          {request.status === "Approved" && (
            <p className="text-[#63716E]">New base salary is applied in Payroll.</p>
          )}
        </div>
      )}
    </FinanceModal>
  );
}

function NewIncrementModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (input: {
    employeeId: string;
    type: IncrementType;
    proposedSalary: number;
    effectiveDate: string;
    reason: string;
  }) => void;
}) {
  const employees = React.useMemo(
    () => getEmployees().filter((e) => e.status !== "Resigned" && e.status !== "Terminated"),
    []
  );
  const [employeeId, setEmployeeId] = React.useState("");
  const [type, setType] = React.useState<IncrementType>("Annual");
  const [mode, setMode] = React.useState<"percent" | "amount">("percent");
  const [value, setValue] = React.useState("");
  const [effective, setEffective] = React.useState("2035-07-01");
  const [reason, setReason] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const emp = employees.find((e) => e.id === employeeId);
  const current = emp ? getCurrentBaseSalary(emp) : 0;
  const num = parseFloat(value);
  const proposed =
    emp && !isNaN(num)
      ? Math.round(mode === "percent" ? current * (1 + num / 100) : current + num)
      : 0;

  const submit = () => {
    const next: Record<string, string> = {};
    if (!emp) next.employee = "Select an employee.";
    if (isNaN(num) || num <= 0) next.value = mode === "percent" ? "Enter a percentage above 0." : "Enter an amount above 0.";
    else if (mode === "percent" && num > 50) next.value = "Increments above 50% need board approval.";
    if (!effective) next.effective = "Pick the effective date.";
    if (reason.trim().length < 10) next.reason = "Write a short justification (at least 10 characters).";
    setErrors(next);
    if (Object.keys(next).length || !emp) return;
    const d = new Date(effective);
    onSave({
      employeeId: emp.id,
      type,
      proposedSalary: proposed,
      effectiveDate: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      reason: reason.trim(),
    });
  };

  return (
    <FinanceModal
      title="New Increment"
      subtitle="Finance-initiated salary revision — applied to Payroll immediately"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={primaryBtn} onClick={submit}>
            Apply Increment
          </button>
        </>
      }
    >
      <div>
        <label className={fieldLabel} htmlFor="inc-emp">Employee</label>
        <select
          id="inc-emp"
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          className={cn(fieldInput, errors.employee && "border-[#E63D4B]")}
        >
          <option value="">Select employee</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} · {e.id} · {e.dept}
            </option>
          ))}
        </select>
        {errors.employee && <p className="mt-1 text-[11px] text-[#E63D4B]">{errors.employee}</p>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={fieldLabel} htmlFor="inc-type">Increment type</label>
          <select
            id="inc-type"
            value={type}
            onChange={(e) => setType(e.target.value as IncrementType)}
            className={fieldInput}
          >
            {INCREMENT_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={fieldLabel} htmlFor="inc-date">Effective from</label>
          <input
            id="inc-date"
            type="date"
            value={effective}
            onChange={(e) => setEffective(e.target.value)}
            className={cn(fieldInput, errors.effective && "border-[#E63D4B]")}
          />
          {errors.effective && <p className="mt-1 text-[11px] text-[#E63D4B]">{errors.effective}</p>}
        </div>
      </div>

      <div>
        <label className={fieldLabel} htmlFor="inc-val">Increase</label>
        <div className="flex gap-2">
          <div className="flex bg-[#F7F7F7] rounded-[8px] p-1 border border-[#EBECEB] shrink-0">
            {(["percent", "amount"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn(
                  "h-7 px-3 rounded-[6px] text-[11px] font-bold cursor-pointer transition-colors",
                  mode === m ? "bg-[#35BFA3] text-white" : "text-[#63716E]"
                )}
              >
                {m === "percent" ? "%" : "Amount"}
              </button>
            ))}
          </div>
          <input
            id="inc-val"
            type="number"
            min={0}
            step={mode === "percent" ? 0.5 : 10}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={mode === "percent" ? "e.g. 8" : "e.g. 250"}
            className={cn(fieldInput, errors.value && "border-[#E63D4B]")}
          />
        </div>
        {errors.value && <p className="mt-1 text-[11px] text-[#E63D4B]">{errors.value}</p>}
      </div>

      {emp && proposed > 0 && <SalaryCompare current={current} proposed={proposed} />}

      <div>
        <label className={fieldLabel} htmlFor="inc-reason">Justification</label>
        <textarea
          id="inc-reason"
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Why is this increment being given?"
          className={cn(fieldInput, "h-auto py-2 resize-none", errors.reason && "border-[#E63D4B]")}
        />
        {errors.reason && <p className="mt-1 text-[11px] text-[#E63D4B]">{errors.reason}</p>}
      </div>
    </FinanceModal>
  );
}
