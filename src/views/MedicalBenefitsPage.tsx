import * as React from "react";
import { formatDate, formatISODate } from "../lib/dates";
import {
  HeartPulse,
  Hourglass,
  Wallet,
  BadgeCheck,
  Search,
  Plus,
  Eye,
  Lock,
  Paperclip,
  Info,
  ShieldPlus,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { Card } from "../components/ui/LayoutAddons";
import { MobileCardon } from "../components/ui/MobileCardon";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { useAuth } from "../context/AuthContext";
import { ROLE_IDENTITY } from "../lib/roleScope";
import { useCurrency } from "../lib/utils";
import { cn } from "@/src/lib/utils";
import type { Employee } from "../lib/db";
import {
  type ClaimCategory,
  type MedicalClaim,
  CLAIM_CATEGORIES,
  CLAIM_YEAR,
  approveClaim,
  canDecideFor,
  findEmployee,
  getEmployees,
  getMedicalClaims,
  getMedicalLimit,
  getMedicalRemaining,
  getMedicalUsed,
  rejectClaim,
  submitClaim,
} from "../lib/finance";
import { currentPeriodEnd } from "../lib/cycle";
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

type Tab = "All" | "Pending" | "Approved" | "Reimbursed" | "Rejected";
const TABS: Tab[] = ["All", "Pending", "Approved", "Reimbursed", "Rejected"];

export default function MedicalBenefitsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, canManage, isOwnOnly } = useAuth();
  const canDecide = canManage("benefits");
  const ownOnly = isOwnOnly("benefits");
  const myEmployeeId = user ? ROLE_IDENTITY[user.roleId].employeeId : undefined;
  // Nobody approves their own claim; HR is second signatory for the Finance manager's claims
  const decide = (employeeId: string) => canDecideFor(user?.roleId, canDecide, employeeId);
  // Everyone with an employee record can claim for themself — including Finance
  const canSubmitOwn = ownOnly || canDecide;
  const { format } = useCurrency();
  const { showToast, toastNode } = useToast();

  const allClaims = useDbRefresh(getMedicalClaims);
  const employees = useDbRefresh(getEmployees);
  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const me = myEmployeeId ? empById.get(myEmployeeId) : undefined;

  const claims = ownOnly ? allClaims.filter((c) => c.employeeId === myEmployeeId) : allClaims;

  const [tab, setTab] = React.useState<Tab>(ownOnly ? "All" : "Pending");
  const [query, setQuery] = React.useState("");
  const [reviewing, setReviewing] = React.useState<MedicalClaim | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const sum = (list: MedicalClaim[], approved = false) =>
    list.reduce((s, c) => s + (approved ? c.approvedAmount ?? c.amount : c.amount), 0);

  const pending = claims.filter((c) => c.status === "Pending");
  const awaitingPayout = claims.filter((c) => c.status === "Approved");
  const reimbursed = claims.filter((c) => c.status === "Reimbursed" && c.claimDate.endsWith(CLAIM_YEAR()));
  const totalLimit = employees.reduce((s, e) => s + getMedicalLimit(e.type), 0);
  const totalUsed = employees.reduce((s, e) => s + getMedicalUsed(e.id, allClaims), 0);
  const utilisation = totalLimit ? (totalUsed / totalLimit) * 100 : 0;

  const counts = TABS.reduce(
    (acc, t) => ({ ...acc, [t]: t === "All" ? claims.length : claims.filter((c) => c.status === t).length }),
    {} as Record<Tab, number>
  );

  const rows = claims.filter((c) => {
    if (tab !== "All" && c.status !== tab) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    const emp = empById.get(c.employeeId);
    return (
      c.id.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.provider.toLowerCase().includes(q) ||
      (emp?.name || "").toLowerCase().includes(q)
    );
  });

  const limitRows = React.useMemo(
    () =>
      employees
        .map((e) => ({ emp: e, used: getMedicalUsed(e.id, allClaims), limit: getMedicalLimit(e.type) }))
        .sort((a, b) => b.used / b.limit - a.used / a.limit),
    [employees, allClaims]
  );

  const body = (
    <>
      <div className="space-y-5">
        {toastNode}
        <RoleScopeBanner module="benefits" />

        {!canDecide && !ownOnly && (
          <div className="flex items-center gap-2 rounded-xl border border-[#EBECEB] bg-white px-3.5 py-2 text-[11px] sm:text-xs text-[#63716E]">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              View only — claims are approved by the Finance manager.
              {user?.roleId === "hr_manager" && " You sign off on Finance's own claims."}
            </span>
          </div>
        )}

        {ownOnly && me ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
            <FinanceStatCard
              label={`Yearly Limit (${CLAIM_YEAR()})`}
              value={format(getMedicalLimit(me.type))}
              chip={me.type}
              icon={ShieldPlus}
              highlight
            />
            <FinanceStatCard
              label="Used So Far"
              value={format(getMedicalUsed(me.id, allClaims))}
              chip="Approved + paid"
              icon={BadgeCheck}
            />
            <FinanceStatCard
              label="Remaining"
              value={format(getMedicalRemaining(me, allClaims))}
              chip="available to claim"
              icon={Wallet}
            />
            <FinanceStatCard
              label="Pending Claims"
              value={String(pending.length)}
              chip={format(sum(pending))}
              chipNote="under review"
              icon={Hourglass}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
            <FinanceStatCard
              label="Pending Claims"
              value={String(pending.length)}
              chip={format(sum(pending))}
              chipNote="claimed"
              icon={Hourglass}
              highlight
            />
            <FinanceStatCard
              label="Awaiting Payout"
              value={format(sum(awaitingPayout, true))}
              chip={`${awaitingPayout.length} approved`}
              chipNote="paid via payroll"
              icon={Wallet}
            />
            <FinanceStatCard
              label={`Reimbursed ${CLAIM_YEAR()}`}
              value={format(sum(reimbursed, true))}
              chip={`${reimbursed.length} claims`}
              icon={BadgeCheck}
            />
            <FinanceStatCard
              label="Budget Utilisation"
              value={`${utilisation.toFixed(1)}%`}
              chip={`${format(totalUsed)} of ${format(totalLimit)}`}
              icon={HeartPulse}
            />
          </div>
        )}

        <div className={cn("grid grid-cols-1 gap-5", !ownOnly && "2xl:grid-cols-[minmax(0,1fr)_320px]")}>
          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs min-w-0">
            <div className="flex flex-col gap-3 mb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-[16px] font-bold text-[#203430]">
                    {ownOnly ? "My Medical Claims" : "Medical Claims"}
                  </h3>
                  <p className="text-[11px] text-[#63716E]">
                    {ownOnly
                      ? "Submit receipts for treatment; Finance reviews and pays approved claims with payroll."
                      : "Check receipts against the yearly limit, then approve and pay out with payroll."}
                  </p>
                </div>
                {canSubmitOwn && me && (
                  <button type="button" className={cn(primaryBtn, "hidden sm:inline-flex")} onClick={() => setSubmitting(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    Submit Claim
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <FilterTabs<Tab> tabs={TABS} value={tab} onChange={setTab} counts={counts} />
                <div className="relative w-full sm:w-auto">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A4ACAB]" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search claim, category, provider"
                    className="h-9 w-full sm:w-56 pl-8 pr-3 bg-[#F7F9F8] border border-[#EBECEB] rounded-xl text-xs text-[#203430] outline-none focus:border-[#0E4D41]"
                  />
                </div>
              </div>
            </div>

            {/* Mobile Claim Cardons (< sm) */}
            <div className="sm:hidden space-y-2.5">
              {rows.length === 0 ? (
                <div className="px-4 py-10 text-center rounded-2xl border border-[#EBECEB] bg-[#F8FAF9]">
                  <div className="h-10 w-10 bg-white border border-[#EBECEB] rounded-full flex items-center justify-center text-[#A4ACAB] mx-auto mb-2">
                    <HeartPulse className="h-5 w-5" />
                  </div>
                  <p className="text-[13px] font-bold text-[#203430]">No claims here</p>
                  <p className="text-[11px] text-[#63716E] mt-0.5">
                    {ownOnly ? "Submitted claims will show up here." : "Try another filter or search."}
                  </p>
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
                rows.map((c) => {
                  const emp = empById.get(c.employeeId);
                  const actionable = c.status === "Pending" && decide(c.employeeId);
                  return (
                    <MobileCardon
                      key={`mob-${c.id}`}
                      avatar={
                        !ownOnly ? (
                          emp?.avatar ? (
                            <img src={emp.avatar} alt={emp.name} className="h-9 w-9 rounded-full object-cover" />
                          ) : (
                            <div className="h-9 w-9 rounded-full bg-[#D4E7D8]" />
                          )
                        ) : undefined
                      }
                      title={ownOnly ? `${c.category} Claim · ${c.id}` : emp?.name || c.employeeId}
                      subtitle={ownOnly ? `${c.provider} · ${c.claimDate}` : `${c.category} · ${c.id}`}
                      badge={<StatusPill status={c.status} />}
                      summarySlot={
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F7F9F8] px-2.5 py-2 text-[11px]">
                          <span className="text-[#63716E] truncate">{c.provider}</span>
                          <span className="font-bold text-[#0E4D41] shrink-0">
                            {format(c.approvedAmount !== undefined ? c.approvedAmount : c.amount)}
                          </span>
                        </div>
                      }
                      specs={[
                        { label: "Claimed Amount", value: format(c.amount) },
                        { label: "Approved Amount", value: c.approvedAmount !== undefined ? format(c.approvedAmount) : "Pending" },
                        { label: "Treatment Date", value: c.claimDate },
                        { label: "Submitted On", value: c.submittedOn },
                      ]}
                      note={c.description}
                      actionsSlot={
                        <div className="w-full flex items-center justify-between gap-2">
                          <span className="text-[10.5px] text-[#63716E] truncate">
                            {c.status === "Approved"
                              ? c.includedInPayroll
                                ? `On ${c.includedInPayroll} payslip`
                                : "Next payroll"
                              : c.status === "Pending" && c.employeeId === myEmployeeId && !ownOnly
                              ? "Awaiting HR"
                              : c.claimDate}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReviewing(c)}
                            className={cn(
                              "h-8 px-3 rounded-xl text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 bg-white border hover:bg-[#F7F9F8]",
                              actionable
                                ? "border-[#0E4D41]/30 text-[#0E4D41]"
                                : "border-[#DCE2E0] text-[#203430]"
                            )}
                          >
                            {actionable ? "Review Claim" : <><Eye className="h-3 w-3" /> View Receipt</>}
                          </button>
                        </div>
                      }
                    />
                  );
                })
              )}
            </div>

            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead className={tableHead}>
                  <tr className="border-b border-[#EBECEB]">
                    <th className={thCell}>Claim</th>
                    {!ownOnly && <th className={thCell}>Employee</th>}
                    <th className={thCell}>Category</th>
                    <th className={thCell}>Provider</th>
                    <th className={thCell}>Claimed</th>
                    <th className={thCell}>Approved</th>
                    <th className={thCell}>Status</th>
                    <th className={cn(thCell, "text-center")}>Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E6E6] text-[11px]">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={ownOnly ? 7 : 8} className="px-6 py-14 text-center">
                        <div className="flex flex-col items-center gap-2">
                          <div className="h-10 w-10 bg-[#F7F9F8] border border-[#EBECEB] rounded-full flex items-center justify-center text-[#A4ACAB]">
                            <HeartPulse className="h-5 w-5" />
                          </div>
                          <p className="text-[13px] font-bold text-[#203430]">No claims here</p>
                          <p className="text-[11px] text-[#63716E]">
                            {ownOnly ? "Submitted claims will show up here." : "Try another filter or search."}
                          </p>
                          {(query.trim() || tab !== "All") && (
                            <button
                              type="button"
                              onClick={() => {
                                setQuery("");
                                setTab("All");
                              }}
                              className="mt-1 h-8 px-3.5 rounded-lg bg-white border border-[#DCE2E0] text-xs font-bold text-[#203430] hover:bg-[#F7F9F8] cursor-pointer"
                            >
                              Reset Filters
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    rows.map((c) => {
                      const emp = empById.get(c.employeeId);
                      // Payout happens through Payroll, so only pending claims need action here
                      const actionable = c.status === "Pending" && decide(c.employeeId);
                      return (
                        <tr key={c.id} className="hover:bg-[#F8FAF9] transition-colors">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-bold text-[#203430]">{c.id}</p>
                            <p className="text-[10px] text-[#A4ACAB]">{c.claimDate}</p>
                          </td>
                          {!ownOnly && (
                            <td className="px-4 py-3">
                              <EmployeeCell employee={emp} fallbackId={c.employeeId} />
                            </td>
                          )}
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[10px] font-bold text-[#0E4D41]">
                              {c.category}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#203430] max-w-[180px] truncate">{c.provider}</td>
                          <td className="px-4 py-3 text-[#203430] whitespace-nowrap tabular-nums">{format(c.amount)}</td>
                          <td className="px-4 py-3 font-bold text-[#0E4D41] whitespace-nowrap tabular-nums">
                            {c.approvedAmount !== undefined ? format(c.approvedAmount) : "—"}
                          </td>
                          <td className="px-4 py-3">
                            <StatusPill status={c.status} />
                            {c.status === "Approved" && (
                              <p className="text-[10px] text-[#63716E] mt-0.5 whitespace-nowrap">
                                {c.includedInPayroll ? `On ${c.includedInPayroll} payslip` : "Next payroll"}
                              </p>
                            )}
                            {c.status === "Pending" && c.employeeId === myEmployeeId && !ownOnly && (
                              <p className="text-[10px] text-[#63716E] mt-0.5 whitespace-nowrap">Awaiting HR</p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => setReviewing(c)}
                              className={cn(
                                "h-7 px-3 rounded-[8px] text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap bg-white border hover:bg-[#F7F9F8]",
                                actionable
                                  ? "border-[#0E4D41]/30 text-[#0E4D41]"
                                  : "border-[#DCE2E0] text-[#203430]"
                              )}
                            >
                              {actionable ? (
                                "Review"
                              ) : (
                                <>
                                  <Eye className="h-3 w-3" /> View
                                </>
                              )}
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

          {!ownOnly && (
            <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
              <h3 className="font-display text-[16px] font-bold text-[#203430]">Employee Limits</h3>
              <p className="text-[11px] text-[#63716E] mb-3">
                {CLAIM_YEAR()} yearly cover: Full-Time {format(2000)}, Part-Time {format(1000)}, Intern {format(500)}, Freelance {format(300)}.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-1 gap-x-6 gap-y-3">
                {limitRows.map(({ emp, used, limit }) => {
                  const pct = Math.min(100, (used / limit) * 100);
                  return (
                    <div key={emp.id}>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-semibold text-[#203430] truncate">{emp.name}</span>
                        <span className="text-[#63716E] whitespace-nowrap">
                          {format(used)} / {format(limit)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F7F7F7] overflow-hidden">
                        <div
                          className={cn("h-full rounded-full", pct >= 90 ? "bg-[#F8C947]" : "bg-[#35BFA3]")}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      </div>

      {reviewing && (
        <ClaimReviewModal
          claim={reviewing}
          employee={empById.get(reviewing.employeeId)}
          claims={allClaims}
          canDecide={decide(reviewing.employeeId)}
          isOwn={reviewing.employeeId === myEmployeeId}
          onClose={() => setReviewing(null)}
          onApprove={(amount, comment) => {
            if (!decide(reviewing.employeeId)) return;
            approveClaim(reviewing.id, amount, user?.name || "Finance", comment);
            setReviewing(null);
            showToast(`${reviewing.id} approved for ${format(amount)} — added to the next payroll`);
          }}
          onReject={(comment) => {
            if (!decide(reviewing.employeeId)) return;
            rejectClaim(reviewing.id, user?.name || "Finance", comment);
            setReviewing(null);
            showToast(`${reviewing.id} rejected`);
          }}
        />
      )}

      {submitting && me && (
        <SubmitClaimModal
          employee={me}
          claims={allClaims}
          onClose={() => setSubmitting(false)}
          onSubmit={(input) => {
            const claim = submitClaim({ ...input, employeeId: me.id });
            setSubmitting(false);
            setTab("Pending");
            showToast(`${claim.id} submitted for Finance review`);
          }}
        />
      )}
      <MobileQuickActionBar
        actions={[
          ...(canSubmitOwn && me
            ? [
                {
                  id: "med-submit",
                  label: "Submit Claim",
                  icon: <Plus className="h-3.5 w-3.5" />,
                  variant: "forest" as const,
                  onClick: () => setSubmitting(true),
                },
              ]
            : []),
          {
            id: "med-pending",
            label: tab === "Pending" ? "All Claims" : "Pending",
            badge: tab === "Pending" ? undefined : pending.length,
            variant: "neutral",
            onClick: () => setTab(tab === "Pending" ? "All" : "Pending"),
          },
        ]}
      />
    </>
  );

  if (embedded) return body;

  return (
    <AppLayout
      title="Medical & Benefits"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Compensation", href: "/compensation/benefits" },
        { label: "Medical & Benefits" },
      ]}
    >
      {body}
    </AppLayout>
  );
}

function ClaimReviewModal({
  claim,
  employee,
  claims,
  canDecide,
  isOwn,
  onClose,
  onApprove,
  onReject,
}: {
  claim: MedicalClaim;
  employee?: Employee;
  claims: MedicalClaim[];
  canDecide: boolean;
  isOwn: boolean;
  onClose: () => void;
  onApprove: (amount: number, comment: string) => void;
  onReject: (comment: string) => void;
}) {
  const { format } = useCurrency();
  const limit = getMedicalLimit(employee?.type);
  const isPending = claim.status === "Pending";
  // For a pending claim, show what is left before this claim; otherwise show the current position
  const remaining = employee ? getMedicalRemaining(employee, claims, isPending ? claim.id : undefined) : 0;
  const [amount, setAmount] = React.useState(String(Math.min(claim.amount, remaining)));
  const [comment, setComment] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const exceeds = claim.amount > remaining;

  const approve = () => {
    const n = parseFloat(amount);
    if (isNaN(n) || n <= 0) return setError("Enter the amount to approve.");
    if (n > claim.amount) return setError(`Cannot approve more than the claimed ${format(claim.amount)}.`);
    if (n > remaining) return setError(`Only ${format(remaining)} of this employee's yearly limit is left.`);
    if (n < claim.amount && !comment.trim()) return setError("Explain the partial approval in the comment.");
    onApprove(n, comment.trim());
  };

  return (
    <FinanceModal
      title={`Medical Claim ${claim.id}`}
      subtitle={`${claim.category} · treatment on ${claim.claimDate} · submitted ${claim.submittedOn}`}
      onClose={onClose}
      footer={
        isPending && canDecide ? (
          <>
            <button
              type="button"
              className={dangerBtn}
              onClick={() => (comment.trim() ? onReject(comment.trim()) : setError("Add the reason for rejection."))}
            >
              Reject
            </button>
            <button type="button" className={primaryBtn} onClick={approve}>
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
        <EmployeeCell employee={employee} fallbackId={claim.employeeId} />
        <StatusPill status={claim.status} />
      </div>

      {isPending && isOwn && (
        <div className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-[11px] bg-[#FFF8E7] text-[#203430]">
          <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>This is your own claim. To keep duties separate it is approved by the HR manager, not by you.</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 text-[11px]">
        <div>
          <p className="text-[#63716E]">Provider</p>
          <p className="font-semibold text-[#203430]">{claim.provider}</p>
        </div>
        <div>
          <p className="text-[#63716E]">Claimed amount</p>
          <p className="font-bold text-[#203430] text-[14px]">{format(claim.amount)}</p>
        </div>
        <div className="col-span-2">
          <p className="text-[#63716E]">Description</p>
          <p className="text-[#203430] leading-relaxed">{claim.description}</p>
        </div>
        {claim.receiptName && (
          <div className="col-span-2 rounded-lg border border-[#EBECEB] overflow-hidden">
            <div className="flex items-center gap-2 p-2.5">
              <Paperclip className="h-3.5 w-3.5 text-[#006B5F]" />
              <span className="text-[#203430] font-medium truncate flex-1">{claim.receiptName}</span>
              {claim.receiptDataUrl ? (
                <a
                  href={claim.receiptDataUrl}
                  target="_blank"
                  rel="noreferrer"
                  download={claim.receiptName}
                  className="text-[11px] font-bold text-[#006B5F] hover:underline whitespace-nowrap"
                >
                  Open receipt
                </a>
              ) : (
                <span className="text-[10px] text-[#A4ACAB] whitespace-nowrap">file not stored (older claim)</span>
              )}
            </div>
            {claim.receiptDataUrl?.startsWith("data:image/") && (
              <img
                src={claim.receiptDataUrl}
                alt={`Receipt for ${claim.id}`}
                className="w-full max-h-64 object-contain bg-[#F7F7F7] border-t border-[#EBECEB]"
              />
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: "Yearly limit", val: format(limit) },
          { label: "Already used", val: format(limit - remaining) },
          { label: "Remaining", val: format(remaining) },
        ].map((b) => (
          <div key={b.label} className="rounded-xl bg-[#F8FCF3] border border-[#EBECEB] py-2">
            <p className="text-[10px] text-[#63716E]">{b.label}</p>
            <p className="text-[14px] font-bold text-[#0E4D41]">{b.val}</p>
          </div>
        ))}
      </div>

      {isPending && canDecide && (
        <>
          {exceeds && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 text-[#E63D4B] px-3 py-2.5 text-[11px]">
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              Claim is above the remaining limit — at most {format(remaining)} can be approved.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-3">
            <div>
              <label className={fieldLabel} htmlFor="claim-amt">Approve amount</label>
              <input
                id="claim-amt"
                type="number"
                min={0}
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError(null);
                }}
                className={fieldInput}
              />
            </div>
            <div>
              <label className={fieldLabel} htmlFor="claim-comment">
                Comment <span className="text-[#A4ACAB] font-normal">(needed for reject / partial)</span>
              </label>
              <input
                id="claim-comment"
                value={comment}
                onChange={(e) => {
                  setComment(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Receipt verified"
                className={fieldInput}
              />
            </div>
          </div>
          {error && <p className="text-[11px] text-[#E63D4B]">{error}</p>}
        </>
      )}

      {!isPending && (
        <div className="rounded-xl border border-[#EBECEB] p-3 text-[11px] space-y-1">
          <p className="text-[#63716E]">
            Reviewed by <span className="font-semibold text-[#203430]">{claim.reviewedBy}</span> on {claim.reviewedOn}
            {claim.approvedAmount !== undefined && <> · approved {format(claim.approvedAmount)}</>}
          </p>
          {claim.financeComment && <p className="text-[#203430]">{claim.financeComment}</p>}
          {claim.status === "Reimbursed" && (
            <p className="text-[#0E4D41] font-semibold">
              Paid on {claim.reimbursedOn} with {claim.payoutCycle} payroll.
            </p>
          )}
          {claim.status === "Approved" && (
            <p className="text-[#63716E]">Approved — waiting to be paid with the next payroll run.</p>
          )}
        </div>
      )}
    </FinanceModal>
  );
}

function SubmitClaimModal({
  employee,
  claims,
  onClose,
  onSubmit,
}: {
  employee: Employee;
  claims: MedicalClaim[];
  onClose: () => void;
  onSubmit: (input: {
    category: ClaimCategory;
    claimDate: string;
    provider: string;
    description: string;
    amount: number;
    receiptName?: string;
    receiptDataUrl?: string;
  }) => void;
}) {
  const { format } = useCurrency();
  const remaining = getMedicalRemaining(employee, claims);
  const [category, setCategory] = React.useState<ClaimCategory>("OPD");
  const [date, setDate] = React.useState("");
  const [provider, setProvider] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [receipt, setReceipt] = React.useState<string>("");
  const [receiptData, setReceiptData] = React.useState<string>("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const submit = () => {
    const n = parseFloat(amount);
    const next: Record<string, string> = {};
    // Dates are checked against the payroll calendar (current cycle / benefit year), not the PC clock
    const cycleEnd = currentPeriodEnd();
    if (!date) next.date = "Pick the treatment date.";
    else if (new Date(`${date}T00:00:00`) > cycleEnd)
      next.date = `Treatment date cannot be after ${formatDate(cycleEnd)}.`;
    else if (!date.startsWith(CLAIM_YEAR())) next.date = `Only ${CLAIM_YEAR()} treatments can be claimed against this year's limit.`;
    if (!provider.trim()) next.provider = "Enter the hospital, clinic or pharmacy.";
    if (isNaN(n) || n <= 0) next.amount = "Enter the amount on the receipt.";
    else if (n > remaining) next.amount = `Only ${format(remaining)} of your yearly limit is left.`;
    if (!receipt) next.receipt = "Attach the receipt.";
    if (description.trim().length < 5) next.description = "Describe the treatment briefly.";
    setErrors(next);
    if (Object.keys(next).length) return;
    onSubmit({
      category,
      claimDate: formatISODate(date),
      provider: provider.trim(),
      description: description.trim(),
      amount: n,
      receiptName: receipt,
      receiptDataUrl: receiptData || undefined,
    });
  };

  // Keep the actual receipt (≤ 1 MB) so Finance can open it while reviewing
  const MAX_RECEIPT_BYTES = 1024 * 1024;
  const onReceipt = (file?: File) => {
    setReceiptData("");
    if (!file) return setReceipt("");
    if (file.size > MAX_RECEIPT_BYTES) {
      setReceipt("");
      setErrors((e) => ({ ...e, receipt: "Receipt must be 1 MB or smaller (photo or PDF)." }));
      return;
    }
    setErrors((e) => {
      const { receipt: _r, ...rest } = e;
      return rest;
    });
    setReceipt(file.name);
    const reader = new FileReader();
    reader.onload = () => setReceiptData(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const err = (k: string) => errors[k] && <p className="mt-1 text-[11px] text-[#E63D4B]">{errors[k]}</p>;

  return (
    <FinanceModal
      title="Submit Medical Claim"
      subtitle={`You can claim up to ${format(remaining)} more this year`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={primaryBtn} onClick={submit}>
            Submit Claim
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={fieldLabel} htmlFor="sc-cat">Category</label>
          <select
            id="sc-cat"
            value={category}
            onChange={(e) => setCategory(e.target.value as ClaimCategory)}
            className={fieldInput}
          >
            {CLAIM_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={fieldLabel} htmlFor="sc-date">Treatment date</label>
          <input
            id="sc-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={cn(fieldInput, errors.date && "border-[#E63D4B]")}
          />
          {err("date")}
        </div>
        <div>
          <label className={fieldLabel} htmlFor="sc-prov">Provider</label>
          <input
            id="sc-prov"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            placeholder="e.g. CityCare Clinic"
            className={cn(fieldInput, errors.provider && "border-[#E63D4B]")}
          />
          {err("provider")}
        </div>
        <div>
          <label className={fieldLabel} htmlFor="sc-amt">Amount</label>
          <input
            id="sc-amt"
            type="number"
            min={0}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            className={cn(fieldInput, errors.amount && "border-[#E63D4B]")}
          />
          {err("amount")}
        </div>
      </div>
      <div>
        <label className={fieldLabel} htmlFor="sc-desc">Description</label>
        <textarea
          id="sc-desc"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What was the treatment for?"
          className={cn(fieldInput, "h-auto py-2 resize-none", errors.description && "border-[#E63D4B]")}
        />
        {err("description")}
      </div>
      <div>
        <span className={fieldLabel}>Receipt</span>
        <label
          className={cn(
            "flex items-center gap-2 p-3 rounded-xl border border-dashed cursor-pointer hover:bg-[#F8FAF9] transition-colors",
            errors.receipt ? "border-[#E63D4B]" : "border-[#DCE2E0] hover:border-[#0E4D41]"
          )}
        >
          <Paperclip className="h-4 w-4 text-[#0E4D41]" />
          <span className="text-[12px] text-[#203430] truncate">
            {receipt || "Click to attach PDF or image"}
          </span>
          <input
            type="file"
            accept=".pdf,image/*"
            className="hidden"
            onChange={(e) => onReceipt(e.target.files?.[0])}
          />
        </label>
        {err("receipt")}
      </div>
    </FinanceModal>
  );
}
