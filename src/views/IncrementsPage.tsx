import * as React from "react";
import { formatISODate } from "../lib/dates";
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
import { canProposeIncrement } from "../lib/rbac";
import { getVisibleNames } from "../lib/roleScope";
import { isLocked } from "../lib/payrollRun";
import { currentPeriodStartISO, currentYear } from "../lib/cycle";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../lib/utils";
import { cn } from "@/src/lib/utils";
import {
  type IncrementRequest,
  type IncrementType,
  INCREMENT_TYPES,
  ANNUAL_INCREMENT_BUDGET,
  incrementBudgetUsed,
  incrementCostInYear,
  approveIncrement,
  createAndApplyIncrement,
  findEmployee,
  canDecideFor,
  isoToDisplay,
  lockedMonthsBetween,
  resolveEffectiveDate,
  hasPendingIncrement,
  requestIncrement,
  getBaseBefore,
  getOwnEmployeeId,
  isScheduled,
  toISODate,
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
  // Finance (full access) creates increments; per-row decisions also block self-approval
  // and let HR act as second signatory on the Finance manager's own increment.
  const canDecide = canManage("compensation");
  const decide = (employeeId: string) => canDecideFor(user?.roleId, canDecide, employeeId);
  const ownId = getOwnEmployeeId(user?.roleId);
  const { format } = useCurrency();
  const { showToast, toastNode } = useToast();

  const allIncrements = useDbRefresh(getIncrements);
  const employees = useDbRefresh(getEmployees);
  const canPropose = !!user && canProposeIncrement(user.roleId);

  // Team lead sees and requests for their own team only (null = whole company)
  const visibleNames = user ? getVisibleNames(user.roleId, "compensation") : null;
  const teamIds = React.useMemo(
    () => (visibleNames ? employees.filter((e) => visibleNames.includes(e.name)).map((e) => e.id) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [employees, user?.roleId]
  );
  const increments = teamIds ? allIncrements.filter((r) => teamIds.includes(r.employeeId)) : allIncrements;

  const [tab, setTab] = React.useState<Tab>("Pending");
  const [query, setQuery] = React.useState("");
  const [reviewing, setReviewing] = React.useState<IncrementRequest | null>(null);
  const [creating, setCreating] = React.useState(false);

  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const pending = increments.filter((r) => r.status === "Pending");
  const approved = increments.filter((r) => r.status === "Approved");
  // Budget figures are for the current budget year and the whole company
  const budgetYear = currentYear();
  const approvedThisYear = allIncrements.filter(
    (r) => r.status === "Approved" && toISODate(r.effectiveDate).startsWith(budgetYear)
  );
  const approvedMonthly = approvedThisYear.reduce((s, r) => s + (r.proposedSalary - r.currentSalary), 0);
  const pendingImpact = pending.reduce((s, r) => s + (r.proposedSalary - r.currentSalary), 0);
  const avgPct = approvedThisYear.length
    ? approvedThisYear.reduce((s, r) => s + incrementPercent(r), 0) / approvedThisYear.length
    : 0;
  const budgetLeft = ANNUAL_INCREMENT_BUDGET - incrementBudgetUsed(allIncrements, budgetYear);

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
            {canPropose
              ? "You can request increments; the Finance manager approves them."
              : "View only — increments are approved by the Finance manager."}
            {user?.roleId === "hr_manager" && " You also sign off the Finance manager's own increment as second signatory."}
            {user?.roleId === "team_lead" && " Showing your team only."}
          </div>
        )}
        {canDecide && (
          <div className="flex items-center gap-2 rounded-xl border border-[#EBECEB] bg-white px-3.5 py-2.5 text-xs text-[#63716E]">
            <Info className="h-3.5 w-3.5 text-[#006B5F] shrink-0" />
            Approved increments apply from their effective date. Your own increment is approved by the HR manager.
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
            label={`Approved ${budgetYear}`}
            value={String(approvedThisYear.length)}
            chip={`+${format(approvedMonthly)}`}
            chipNote="per month on payroll"
            icon={TrendingUp}
          />
          <FinanceStatCard
            label={`Average Increment ${budgetYear}`}
            value={`${avgPct.toFixed(1)}%`}
            chip="Approved only"
            icon={Percent}
          />
          <FinanceStatCard
            label={`${budgetYear} Budget Left`}
            value={format(Math.max(0, budgetLeft))}
            chip={`of ${format(ANNUAL_INCREMENT_BUDGET)}`}
            chipNote={budgetLeft < 0 ? "over budget" : "yearly increment budget"}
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
              {(canDecide || canPropose) && (
                <button type="button" className={cn(primaryBtn, "ml-auto")} onClick={() => setCreating(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  {canDecide ? "New Increment" : "Request Increment"}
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
                          {isScheduled(r) && (
                            <p className="text-[10px] text-[#63716E] mt-0.5 whitespace-nowrap">Scheduled</p>
                          )}
                          {r.status === "Pending" && r.employeeId === ownId && (
                            <p className="text-[10px] text-[#63716E] mt-0.5 whitespace-nowrap">Awaiting HR</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => setReviewing(r)}
                            className={cn(
                              "h-7 px-3 rounded-[8px] text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1",
                              r.status === "Pending" && decide(r.employeeId)
                                ? "bg-[#35BFA3] hover:bg-[#28C2A9] text-white"
                                : "bg-[#E4F2D3] hover:bg-[#D8ECBE] text-[#0E4D41]"
                            )}
                          >
                            {r.status === "Pending" && decide(r.employeeId) ? "Review" : <><Eye className="h-3 w-3" /> View</>}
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
          canDecide={decide(reviewing.employeeId)}
          isOwn={reviewing.employeeId === ownId}
          budgetLeft={budgetLeft}
          onClose={() => setReviewing(null)}
          onApprove={(comment, payArrears) => {
            if (!decide(reviewing.employeeId)) return;
            const res = approveIncrement(reviewing.id, user?.name || "Finance", comment, { payArrears });
            setReviewing(null);
            if (res) {
              const name = findEmployee(res.employeeId)?.name || res.employeeId;
              showToast(
                isScheduled(res)
                  ? `Approved — ${name} moves to ${format(res.proposedSalary)} from ${res.effectiveDate}`
                  : `Approved — ${name}'s base salary is now ${format(res.proposedSalary)}`
              );
            }
          }}
          onReject={(comment) => {
            if (!decide(reviewing.employeeId)) return;
            rejectIncrement(reviewing.id, user?.name || "Finance", comment);
            setReviewing(null);
            showToast(`Increment ${reviewing.id} rejected`);
          }}
        />
      )}

      {creating && (
        <NewIncrementModal
          mode={canDecide ? "grant" : "request"}
          excludeEmployeeId={ownId}
          allowedIds={teamIds}
          onClose={() => setCreating(false)}
          onSave={(input) => {
            if (!canDecide) {
              const req = requestIncrement({
                ...input,
                requestedBy: user?.name || "",
                requestedByRole: user?.roleLabel || "",
              });
              setCreating(false);
              setTab("Pending");
              showToast(
                req
                  ? `${req.id} sent to Finance for approval`
                  : "Could not send — this employee already has a pending request"
              );
              return;
            }
            const res = createAndApplyIncrement({
              ...input,
              reviewer: user?.name || "Finance",
              reviewerRole: user?.roleLabel || "Finance manager",
            });
            setCreating(false);
            if (res) {
              const name = findEmployee(res.employeeId)?.name || res.employeeId;
              showToast(
                isScheduled(res)
                  ? `Increment approved — ${name} moves to ${format(res.proposedSalary)} from ${res.effectiveDate}`
                  : `Increment applied — ${name} now earns ${format(res.proposedSalary)}`
              );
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
  isOwn,
  budgetLeft,
  onClose,
  onApprove,
  onReject,
}: {
  request: IncrementRequest;
  canDecide: boolean;
  isOwn: boolean;
  budgetLeft: number;
  onClose: () => void;
  onApprove: (comment: string, payArrears: boolean) => void;
  onReject: (comment: string) => void;
}) {
  const { format } = useCurrency();
  const [comment, setComment] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const emp = findEmployee(request.employeeId);
  const isPending = request.status === "Pending";
  const impact = request.proposedSalary - request.currentSalary;
  const pct = incrementPercent(request);
  // If the requested month is already locked, approval starts it in the first open month
  const effective = isPending ? resolveEffectiveDate(request.effectiveDate) : { iso: toISODate(request.effectiveDate), moved: false };
  const effectiveLabel = effective.moved ? isoToDisplay(effective.iso) : request.effectiveDate;
  const lockedMonths = effective.moved ? lockedMonthsBetween(toISODate(request.effectiveDate), effective.iso) : [];
  const [payArrears, setPayArrears] = React.useState(false);
  // Charged to the budget year the increment starts in (monthly raise × months left in that year)
  const costYear = effective.iso.slice(0, 4);
  const yearCost = incrementCostInYear({ ...request, effectiveDate: effectiveLabel }, costYear);
  const monthsInYear = impact > 0 ? Math.round(yearCost / impact) : 0;
  const isCurrentBudgetYear = costYear === currentYear();
  // Ticking back-pay adds it to this approval's cost against the budget
  const backPayCost = payArrears ? Math.max(0, impact) * lockedMonths.length : 0;
  const totalCost = yearCost + backPayCost;
  const overBudget = isPending && isCurrentBudgetYear && totalCost > budgetLeft;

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
            <button type="button" className={primaryBtn} onClick={() => onApprove(comment.trim(), payArrears)}>
              Approve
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

      {effective.moved && (
        <div className="rounded-xl px-3 py-2.5 text-[11px] bg-[#FFF8E7] text-[#203430] space-y-2">
          <div className="flex items-start gap-2">
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>
              Requested from <strong>{request.effectiveDate}</strong>, but that payroll month is already locked. If approved it
              starts from <strong>{effectiveLabel}</strong>.
            </span>
          </div>
          {isPending && canDecide && lockedMonths.length > 0 && impact > 0 && (
            <label className="flex items-center gap-2 pl-5 cursor-pointer">
              <input
                type="checkbox"
                checked={payArrears}
                onChange={(e) => setPayArrears(e.target.checked)}
                className="h-4 w-4 accent-[#35BFA3] cursor-pointer"
              />
              <span>
                Also pay back-pay for {lockedMonths.length} locked month(s) —{" "}
                <strong>{format(impact * lockedMonths.length)}</strong> as taxable arrears on the next payslip
              </span>
            </label>
          )}
          {!(isPending && canDecide && lockedMonths.length > 0 && impact > 0) && (
            <p className="pl-5 text-[#63716E]">Back-pay for the locked month is not included.</p>
          )}
        </div>
      )}

      {isPending && isOwn && (
        <div className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-[11px] bg-[#FFF8E7] text-[#203430]">
          <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>This is your own increment. To keep duties separate it is approved by the HR manager, not by you.</span>
        </div>
      )}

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
            {!isCurrentBudgetYear
              ? `Adds ${format(impact)}/month from ${effectiveLabel} — charged to the ${costYear} budget (${format(yearCost)}).`
              : overBudget
              ? `Costs ${format(totalCost)} in ${costYear}${backPayCost ? ` (incl. ${format(backPayCost)} back-pay)` : ""} but only ${format(Math.max(0, budgetLeft))} of the ${costYear} increment budget is left.`
              : `Costs ${format(totalCost)} in ${costYear} (${format(impact)}/month × ${monthsInYear} months${backPayCost ? ` + ${format(backPayCost)} back-pay` : ""}). ${format(budgetLeft - totalCost)} of the ${costYear} budget remains after approval.`}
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
            <p className="text-[#63716E]">
              {isScheduled(request)
                ? `Scheduled — Payroll uses the new base from ${request.effectiveDate}.`
                : `Applied in Payroll from ${request.effectiveDate}.`}
            </p>
          )}
        </div>
      )}
    </FinanceModal>
  );
}

function NewIncrementModal({
  mode: formMode = "grant",
  excludeEmployeeId,
  allowedIds,
  onClose,
  onSave,
}: {
  /** grant = Finance approves on creation; request = HR / team lead ask Finance */
  mode?: "grant" | "request";
  /** The signed-in user — nobody grants or requests their own increment */
  excludeEmployeeId?: string;
  /** Limit choices (team lead → own team) */
  allowedIds?: string[] | null;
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
    () =>
      getEmployees().filter(
        (e) =>
          e.status !== "Resigned" &&
          e.status !== "Terminated" &&
          e.id !== excludeEmployeeId &&
          (!allowedIds || allowedIds.includes(e.id))
      ),
    [excludeEmployeeId, allowedIds]
  );
  const isRequest = formMode === "request";
  const [employeeId, setEmployeeId] = React.useState("");
  const [type, setType] = React.useState<IncrementType>("Annual");
  const [mode, setMode] = React.useState<"percent" | "amount">("percent");
  const [value, setValue] = React.useState("");
  const [effective, setEffective] = React.useState(() => currentPeriodStartISO());
  const [reason, setReason] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const emp = employees.find((e) => e.id === employeeId);
  // Baseline is the salary in force the day before the increment starts
  const current = emp && effective ? getBaseBefore(emp, toISODate(effective)) : 0;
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
    if (emp && hasPendingIncrement(emp.id)) next.employee = "This employee already has a pending increment request.";
    if (!effective) next.effective = "Pick the effective date.";
    // A paid/locked month cannot be changed retroactively — that would need a back-pay adjustment
    else if (isLocked(effective.slice(0, 7))) next.effective = "That payroll month is already locked. Choose a later date.";
    if (reason.trim().length < 10) next.reason = "Write a short justification (at least 10 characters).";
    setErrors(next);
    if (Object.keys(next).length || !emp) return;
    const d = new Date(effective);
    onSave({
      employeeId: emp.id,
      type,
      proposedSalary: proposed,
      effectiveDate: formatISODate(effective),
      reason: reason.trim(),
    });
  };

  return (
    <FinanceModal
      title={isRequest ? "Request Increment" : "New Increment"}
      subtitle={
        isRequest
          ? "Sent to Finance for approval — nothing changes until Finance approves"
          : "Finance-initiated salary revision — Payroll uses it from the effective date"
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={primaryBtn} onClick={submit}>
            {isRequest ? "Send Request" : "Approve Increment"}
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
