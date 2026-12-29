import * as React from "react";
import { Calculator, HeartPulse, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { cn, useCurrency } from "../../lib/utils";
import { type AttendanceRecord, type Employee } from "../../lib/db";
import { getEmployees } from "../../lib/finance";
import {
  computeLateDeductionByRule,
  deleteLateDeductionRule,
  deleteMedicalQuotaRule,
  getLateDeductionRules,
  getMedicalQuotaRules,
  saveLateDeductionRule,
  saveMedicalQuotaRule,
  type LateDeductionRule,
  type LateFormulaMode,
  type LateScopeType,
  type LateSlabTier,
  type MedicalQuotaRule,
  type PolicyScopeType,
  type QuotaPeriod,
} from "../../lib/policyRules";
import {
  FinanceModal,
  fieldInput,
  fieldLabel,
  primaryBtn,
  secondaryBtn,
  useDbRefresh,
  useToast,
} from "./FinanceUI";

type PolicyTab = "medical" | "late";

export function PolicyRulesModal({
  initialTab = "late",
  onClose,
  presentation = "modal",
  onTabChange,
}: {
  initialTab?: PolicyTab;
  onClose: () => void;
  presentation?: "modal" | "page";
  onTabChange?: (tab: PolicyTab) => void;
}) {
  const { format } = useCurrency();
  const { showToast, toastNode } = useToast();
  const [tab, setTab] = React.useState<PolicyTab>(initialTab);
  const employees = useDbRefresh(getEmployees);
  const medicalRules = useDbRefresh(getMedicalQuotaRules);
  const lateRules = useDbRefresh(getLateDeductionRules);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const selectTab = (next: PolicyTab) => {
    setTab(next);
    onTabChange?.(next);
  };

  const body = (
    <>
      {toastNode}

      <div className="flex items-center gap-1.5 bg-[#F2F4F3] p-1 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => selectTab("late")}
          className={cn(
            "h-8 px-3.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer",
            tab === "late" ? "bg-white text-[#0E4D41] shadow-xs" : "text-[#63716E] hover:text-[#203430]"
          )}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Late Deduction Formulas ({lateRules.filter((r) => r.active).length})
        </button>
        <button
          type="button"
          onClick={() => selectTab("medical")}
          className={cn(
            "h-8 px-3.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer",
            tab === "medical" ? "bg-white text-[#0E4D41] shadow-xs" : "text-[#63716E] hover:text-[#203430]"
          )}
        >
          <HeartPulse className="h-3.5 w-3.5" />
          Medical Quotas ({medicalRules.filter((r) => r.active).length})
        </button>
      </div>

      {tab === "late" ? (
        <LateRulesTab
          rules={lateRules}
          employees={employees}
          format={format}
          onToast={showToast}
        />
      ) : (
        <MedicalRulesTab
          rules={medicalRules}
          employees={employees}
          format={format}
          onToast={showToast}
        />
      )}
    </>
  );

  if (presentation === "page") {
    return (
      <div className="bg-white rounded-[16px] border border-[#EBECEB] shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EBECEB]">
          <h2 className="text-[16px] font-bold text-[#203430]">Compensation & Deduction Policies</h2>
          <p className="text-[12px] text-[#63716E] mt-1">
            Set late-arrival deductions and medical yearly limits used when checking payslips.
          </p>
        </div>
        <div className="p-5 space-y-4">{body}</div>
        <div className="px-5 py-3.5 border-t border-[#EBECEB] flex justify-end">
          <button type="button" className={secondaryBtn} onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <FinanceModal
      title="Compensation & Deduction Policies"
      subtitle="Configure universal medical quotas and late-arrival deduction formulas (fixed, per-minute, threshold, or slabs)."
      maxWidth="max-w-3xl"
      onClose={onClose}
      footer={
        <button type="button" className={secondaryBtn} onClick={onClose}>
          Done
        </button>
      }
    >
      {body}
    </FinanceModal>
  );
}

function MedicalRulesTab({
  rules,
  employees,
  format,
  onToast,
}: {
  rules: MedicalQuotaRule[];
  employees: Employee[];
  format: (n: number) => string;
  onToast: (m: string) => void;
}) {
  const [name, setName] = React.useState("");
  const [scopeType, setScopeType] = React.useState<PolicyScopeType>("designation");
  const [targetValue, setTargetValue] = React.useState("Associate Python Dev");
  const [period, setPeriod] = React.useState<QuotaPeriod>("annual");
  const [limitAmount, setLimitAmount] = React.useState("1800");
  const [notes, setNotes] = React.useState("");

  const addRule = (e: React.FormEvent) => {
    e.preventDefault();
    const limit = Number(limitAmount);
    if (!name.trim() || !Number.isFinite(limit) || limit <= 0) {
      onToast("Enter a rule name and positive limit amount.");
      return;
    }
    const target = scopeType === "org_default" ? "*" : targetValue.trim() || "*";
    const id = `MQR-${String(Date.now()).slice(-4)}`;
    saveMedicalQuotaRule({
      id,
      name: name.trim(),
      scopeType,
      targetValue: target,
      period,
      limitAmount: Math.round(limit),
      active: true,
      notes: notes.trim() || undefined,
    });
    setName("");
    setNotes("");
    onToast(`Saved medical quota rule ${id}.`);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#F8FCF3] border border-[#E4F2D3] px-3.5 py-2.5 text-[11px] text-[#203430]">
        Precedence order: <strong>Employee</strong> → <strong>Designation</strong> → <strong>Role</strong> →{" "}
        <strong>Employment Type</strong> → <strong>Org Default</strong>. Quotas reset per{" "}
        <strong>Monthly</strong>, <strong>Quarterly</strong>, or <strong>Annual</strong> window.
      </div>

      <div className="space-y-2">
        {rules.map((rule) => (
          <div
            key={rule.id}
            className={cn(
              "p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5",
              rule.active ? "border-[#EBECEB] bg-white" : "border-[#EBECEB] bg-[#F7F9F8] opacity-65"
            )}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] font-bold text-[#203430]">{rule.name}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#E4F2D3] text-[#0E4D41] capitalize">
                  {rule.scopeType.replace("_", " ")}: {rule.targetValue}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F2F4F3] text-[#203430] capitalize">
                  {rule.period}
                </span>
              </div>
              {rule.notes && <p className="text-[10.5px] text-[#63716E] mt-0.5">{rule.notes}</p>}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[13px] font-bold text-[#0E4D41] tabular-nums mr-1">
                {format(rule.limitAmount)}
              </span>
              <button
                type="button"
                onClick={() => {
                  saveMedicalQuotaRule({ ...rule, active: !rule.active });
                  onToast(`${rule.name} ${rule.active ? "paused" : "activated"}.`);
                }}
                className="h-7 px-2.5 rounded-lg border border-[#DCE2E0] bg-white text-[10.5px] font-semibold text-[#203430] hover:bg-[#F7F9F8] cursor-pointer"
              >
                {rule.active ? "Active" : "Paused"}
              </button>
              {rule.scopeType !== "org_default" && (
                <button
                  type="button"
                  onClick={() => {
                    deleteMedicalQuotaRule(rule.id);
                    onToast(`Deleted ${rule.name}.`);
                  }}
                  aria-label={`Delete ${rule.name}`}
                  className="p-1.5 rounded-lg text-[#E63D4B] hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={addRule} className="rounded-xl border border-[#EBECEB] bg-[#FAFAFA] p-3.5 space-y-3">
        <p className="text-[12px] font-bold text-[#203430]">Add New Medical Quota Rule</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          <div>
            <label className={fieldLabel} htmlFor="mq-name">Rule Name</label>
            <input
              id="mq-name"
              className={fieldInput}
              placeholder="e.g., Engineering Quarterly Allowance"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className={fieldLabel} htmlFor="mq-scope">Applies To</label>
            <select
              id="mq-scope"
              className={fieldInput}
              value={scopeType}
              onChange={(e) => {
                const next = e.target.value as PolicyScopeType;
                setScopeType(next);
                if (next === "employee" && employees[0]) setTargetValue(employees[0].id);
                else if (next === "employment_type") setTargetValue("Full-Time");
                else if (next === "role") setTargetValue("employee");
                else if (next === "org_default") setTargetValue("*");
              }}
            >
              <option value="employee">Specific Employee</option>
              <option value="designation">Designation / Title</option>
              <option value="role">RBAC Role</option>
              <option value="employment_type">Employment Type</option>
              <option value="org_default">Org Default</option>
            </select>
          </div>
          <div>
            <label className={fieldLabel} htmlFor="mq-target">Target Value</label>
            {scopeType === "employee" ? (
              <select
                id="mq-target"
                className={fieldInput}
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.id})
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="mq-target"
                className={fieldInput}
                disabled={scopeType === "org_default"}
                placeholder="UI Designer / Full-Time / EMP-0178"
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
              />
            )}
          </div>
          <div>
            <label className={fieldLabel} htmlFor="mq-period">Reset Period</label>
            <select
              id="mq-period"
              className={fieldInput}
              value={period}
              onChange={(e) => setPeriod(e.target.value as QuotaPeriod)}
            >
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual (Yearly)</option>
            </select>
          </div>
          <div>
            <label className={fieldLabel} htmlFor="mq-limit">Quota Amount ($)</label>
            <input
              id="mq-limit"
              type="number"
              min={50}
              className={fieldInput}
              value={limitAmount}
              onChange={(e) => setLimitAmount(e.target.value)}
            />
          </div>
          <div>
            <label className={fieldLabel} htmlFor="mq-notes">Notes (optional)</label>
            <input
              id="mq-notes"
              className={fieldInput}
              placeholder="Policy justification"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button type="submit" className={primaryBtn}>
            <Plus className="h-3.5 w-3.5" /> Save Medical Quota Rule
          </button>
        </div>
      </form>
    </div>
  );
}

function LateRulesTab({
  rules,
  employees,
  format,
  onToast,
}: {
  rules: LateDeductionRule[];
  employees: Employee[];
  format: (n: number) => string;
  onToast: (m: string) => void;
}) {
  const [name, setName] = React.useState("");
  const [scopeType, setScopeType] = React.useState<LateScopeType>("pay_threshold");
  const [targetValue, setTargetValue] = React.useState("base > 5000");
  const [minBaseSalary, setMinBaseSalary] = React.useState("5000");
  const [mode, setMode] = React.useState<LateFormulaMode>("per_minute_prorated");
  const [graceMinutes, setGraceMinutes] = React.useState("10");
  const [workingDays, setWorkingDays] = React.useState("22");
  const [shiftMinutes, setShiftMinutes] = React.useState("480");
  const [fixedAmount, setFixedAmount] = React.useState("25");
  const [slabs, setSlabs] = React.useState<LateSlabTier[]>([
    { id: "s1", minMinutes: 1, maxMinutes: 15, amount: 10, rateType: "fixed" },
    { id: "s2", minMinutes: 16, maxMinutes: 30, amount: 25, rateType: "fixed" },
    { id: "s3", minMinutes: 31, maxMinutes: null, amount: 50, rateType: "fixed" },
  ]);

  // Live preview sandbox
  const [simEmpId, setSimEmpId] = React.useState(employees[0]?.id || "");
  const [simBase, setSimBase] = React.useState("7200");
  const [simLateMins, setSimLateMins] = React.useState("22");
  const simEmp = employees.find((e) => e.id === simEmpId);
  const simResult = React.useMemo(() => {
    const mins = Math.max(0, Number(simLateMins) || 0);
    const fakeLate: AttendanceRecord[] =
      mins > 0
        ? [
            {
              id: simEmpId || "SIM",
              name: simEmp?.name || "Preview",
              role: simEmp?.role || "Staff",
              subRole: simEmp?.dept || "Staff",
              dept: simEmp?.dept || "General",
              date: "19 Jun 2035",
              model: "On-Site",
              in: "09:22 AM",
              out: "05:00 PM",
              duration: "7h 38m",
              overtime: "0m",
              status: "Late",
              avatar: "",
              correctionRequestsThisMonth: 0,
              comment: "",
              forwardedTo: "None",
              forwardedStatus: "None",
              hrApprovalStatus: "None",
              lateMinutes: mins,
            },
          ]
        : [];
    return computeLateDeductionByRule(simEmp, fakeLate, Number(simBase) || 0, rules);
  }, [simEmp, simEmpId, simBase, simLateMins, rules]);

  const addSlabRow = () => {
    const last = slabs[slabs.length - 1];
    const nextMin = last && last.maxMinutes ? last.maxMinutes + 1 : 31;
    setSlabs((prev) => [
      ...prev,
      { id: `s-${Date.now()}`, minMinutes: nextMin, maxMinutes: null, amount: 40, rateType: "fixed" },
    ]);
  };

  const updateSlab = (id: string, patch: Partial<LateSlabTier>) => {
    setSlabs((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const addRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onToast("Enter a name for the late deduction rule.");
      return;
    }
    const id = `LDR-${String(Date.now()).slice(-4)}`;
    const minBase = scopeType === "pay_threshold" ? Math.max(0, Number(minBaseSalary) || 0) : undefined;
    saveLateDeductionRule({
      id,
      name: name.trim(),
      scopeType,
      targetValue:
        scopeType === "org_default"
          ? "*"
          : scopeType === "pay_threshold"
            ? `base > ${minBase}`
            : targetValue.trim() || "*",
      minBaseSalary: minBase,
      mode,
      workingDaysPerMonth: Math.max(1, Number(workingDays) || 22),
      shiftMinutesPerDay: Math.max(60, Number(shiftMinutes) || 480),
      graceMinutes: Math.max(0, Number(graceMinutes) || 0),
      fixedRateOrAmount: Math.max(0, Number(fixedAmount) || 0),
      slabs: mode === "slab" ? slabs : undefined,
      active: true,
    });
    setName("");
    onToast(`Saved late deduction rule ${id}.`);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#F8FCF3] border border-[#E4F2D3] px-3.5 py-2.5 text-[11px] text-[#203430]">
        Precedence: <strong>Employee</strong> → <strong>Designation</strong> → <strong>Role</strong> →{" "}
        <strong>Salary Threshold (Base &gt; X)</strong> → <strong>Org Default</strong>. HR/Finance can still waive or
        manually override calculated deductions inside each employee&apos;s draft payslip.
      </div>

      {/* Live Formula Sandbox */}
      <div className="rounded-xl border border-[#DCE2E0] bg-[#F7F9F8] p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#0E4D41]">
          <Calculator className="h-3.5 w-3.5" />
          <span>Rule Resolution &amp; Per-Minute Preview</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            aria-label="Preview employee"
            className={fieldInput}
            value={simEmpId}
            onChange={(e) => setSimEmpId(e.target.value)}
          >
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name} · {emp.role}
              </option>
            ))}
          </select>
          <input
            aria-label="Preview base salary"
            type="number"
            className={fieldInput}
            value={simBase}
            onChange={(e) => setSimBase(e.target.value)}
            placeholder="Monthly Base ($)"
          />
          <input
            aria-label="Preview late minutes"
            type="number"
            className={fieldInput}
            value={simLateMins}
            onChange={(e) => setSimLateMins(e.target.value)}
            placeholder="Late minutes (e.g. 22)"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white border border-[#EBECEB] rounded-lg px-3 py-2">
          <div>
            <span className="text-[#63716E]">Matched Rule:</span>{" "}
            <strong className="text-[#203430]">{simResult.ruleName}</strong>
            <span className="block text-[10px] text-[#63716E]">{simResult.basis}</span>
          </div>
          <span className="text-[13px] font-bold text-[#E63D4B] tabular-nums">
            -{format(simResult.lateDeduction)}
          </span>
        </div>
      </div>

      {/* Existing rules */}
      <div className="space-y-2">
        {rules.map((rule) => (
          <div
            key={rule.id}
            className={cn(
              "p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2",
              rule.active ? "border-[#EBECEB] bg-white" : "border-[#EBECEB] bg-[#F7F9F8] opacity-65"
            )}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] font-bold text-[#203430]">{rule.name}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#E4F2D3] text-[#0E4D41] capitalize">
                  {rule.scopeType.replace("_", " ")}: {rule.targetValue}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F2F4F3] text-[#203430]">
                  {rule.mode.replace(/_/g, " ")}
                </span>
                <span className="text-[10px] text-[#63716E]">Grace {rule.graceMinutes}m</span>
              </div>
              <p className="text-[10.5px] text-[#63716E] mt-0.5">
                {rule.mode === "per_minute_prorated"
                  ? `(Base ÷ ${rule.workingDaysPerMonth} days ÷ ${rule.shiftMinutesPerDay} mins) × chargeable mins`
                  : rule.mode === "per_minute_fixed"
                    ? `${format(rule.fixedRateOrAmount)}/min after ${rule.graceMinutes}m grace`
                    : rule.mode === "fixed_per_late"
                      ? `Fixed ${format(rule.fixedRateOrAmount)} per late incident`
                      : `${(rule.slabs || []).length} slab tier(s): ${(rule.slabs || [])
                          .map((s) => `${s.minMinutes}-${s.maxMinutes ?? "∞"}m = ${format(s.amount)}${s.rateType === "per_minute" ? "/m" : ""}`)
                          .join(", ")}`}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  saveLateDeductionRule({ ...rule, active: !rule.active });
                  onToast(`${rule.name} ${rule.active ? "paused" : "activated"}.`);
                }}
                className="h-7 px-2.5 rounded-lg border border-[#DCE2E0] bg-white text-[10.5px] font-semibold text-[#203430] hover:bg-[#F7F9F8] cursor-pointer"
              >
                {rule.active ? "Active" : "Paused"}
              </button>
              {rule.scopeType !== "org_default" && (
                <button
                  type="button"
                  onClick={() => {
                    deleteLateDeductionRule(rule.id);
                    onToast(`Deleted ${rule.name}.`);
                  }}
                  aria-label={`Delete ${rule.name}`}
                  className="p-1.5 rounded-lg text-[#E63D4B] hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Rule Builder */}
      <form onSubmit={addRule} className="rounded-xl border border-[#EBECEB] bg-[#FAFAFA] p-3.5 space-y-3">
        <p className="text-[12px] font-bold text-[#203430]">Create Universal Late Deduction Rule</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          <div>
            <label className={fieldLabel} htmlFor="lr-name">Rule Name</label>
            <input
              id="lr-name"
              className={fieldInput}
              placeholder="e.g., Executive Threshold or Dev Slab"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className={fieldLabel} htmlFor="lr-scope">Rule Scope</label>
            <select
              id="lr-scope"
              className={fieldInput}
              value={scopeType}
              onChange={(e) => {
                const next = e.target.value as LateScopeType;
                setScopeType(next);
                if (next === "employee" && employees[0]) setTargetValue(employees[0].id);
                else if (next === "pay_threshold") setTargetValue(`base > ${minBaseSalary}`);
                else if (next === "org_default") setTargetValue("*");
                else setTargetValue("Designer");
              }}
            >
              <option value="pay_threshold">Salary Threshold (Base &gt; X)</option>
              <option value="employee">Specific Employee</option>
              <option value="designation">Designation / Title</option>
              <option value="role">RBAC Role</option>
              <option value="org_default">Org Default</option>
            </select>
          </div>
          <div>
            <label className={fieldLabel} htmlFor="lr-target">
              {scopeType === "pay_threshold" ? "Monthly Base Threshold ($ > X)" : "Scope Target"}
            </label>
            {scopeType === "pay_threshold" ? (
              <input
                id="lr-target"
                type="number"
                className={fieldInput}
                value={minBaseSalary}
                onChange={(e) => {
                  setMinBaseSalary(e.target.value);
                  setTargetValue(`base > ${e.target.value}`);
                }}
              />
            ) : scopeType === "employee" ? (
              <select
                id="lr-target"
                className={fieldInput}
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.id})
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="lr-target"
                className={fieldInput}
                disabled={scopeType === "org_default"}
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
              />
            )}
          </div>
          <div>
            <label className={fieldLabel} htmlFor="lr-mode">Calculation Method</label>
            <select
              id="lr-mode"
              className={fieldInput}
              value={mode}
              onChange={(e) => setMode(e.target.value as LateFormulaMode)}
            >
              <option value="per_minute_prorated">Per-Minute Salary Prorated</option>
              <option value="per_minute_fixed">Fixed Rate Per Minute ($/min)</option>
              <option value="fixed_per_late">Fixed Amount Per Late Incident ($)</option>
              <option value="slab">Tiered Minute Slabs</option>
            </select>
          </div>
          <div>
            <label className={fieldLabel} htmlFor="lr-grace">Grace Minutes</label>
            <input
              id="lr-grace"
              type="number"
              min={0}
              className={fieldInput}
              value={graceMinutes}
              onChange={(e) => setGraceMinutes(e.target.value)}
            />
          </div>
          {mode === "per_minute_prorated" ? (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={fieldLabel} htmlFor="lr-days">Days / Mo</label>
                <input
                  id="lr-days"
                  type="number"
                  min={1}
                  className={fieldInput}
                  value={workingDays}
                  onChange={(e) => setWorkingDays(e.target.value)}
                />
              </div>
              <div>
                <label className={fieldLabel} htmlFor="lr-mins">Shift Mins</label>
                <input
                  id="lr-mins"
                  type="number"
                  min={60}
                  className={fieldInput}
                  value={shiftMinutes}
                  onChange={(e) => setShiftMinutes(e.target.value)}
                />
              </div>
            </div>
          ) : mode !== "slab" ? (
            <div>
              <label className={fieldLabel} htmlFor="lr-fixed">
                {mode === "per_minute_fixed" ? "Rate Per Minute ($)" : "Fixed Penalty Per Late ($)"}
              </label>
              <input
                id="lr-fixed"
                type="number"
                step="0.25"
                min={0}
                className={fieldInput}
                value={fixedAmount}
                onChange={(e) => setFixedAmount(e.target.value)}
              />
            </div>
          ) : null}
        </div>

        {mode === "slab" && (
          <div className="rounded-xl border border-[#EBECEB] bg-white p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#203430]">Late Minute Slabs</span>
              <button type="button" onClick={addSlabRow} className="text-[11px] font-bold text-[#0E4D41] hover:underline cursor-pointer">
                + Add Slab Tier
              </button>
            </div>
            {slabs.map((slab) => (
              <div key={slab.id} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-center">
                <input
                  type="number"
                  className={fieldInput}
                  value={slab.minMinutes}
                  onChange={(e) => updateSlab(slab.id, { minMinutes: Number(e.target.value) || 0 })}
                  placeholder="Min mins"
                />
                <input
                  type="number"
                  className={fieldInput}
                  value={slab.maxMinutes ?? ""}
                  onChange={(e) =>
                    updateSlab(slab.id, { maxMinutes: e.target.value === "" ? null : Number(e.target.value) })
                  }
                  placeholder="Max (blank=∞)"
                />
                <input
                  type="number"
                  step="0.5"
                  className={fieldInput}
                  value={slab.amount}
                  onChange={(e) => updateSlab(slab.id, { amount: Number(e.target.value) || 0 })}
                  placeholder="Amount ($)"
                />
                <select
                  className={fieldInput}
                  value={slab.rateType}
                  onChange={(e) => updateSlab(slab.id, { rateType: e.target.value as "fixed" | "per_minute" })}
                >
                  <option value="fixed">Fixed ($)</option>
                  <option value="per_minute">Per Minute ($/m)</option>
                </select>
                <button
                  type="button"
                  onClick={() => setSlabs((prev) => prev.filter((x) => x.id !== slab.id))}
                  className="text-[11px] text-[#E63D4B] font-semibold hover:underline justify-self-start sm:justify-self-center cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" className={primaryBtn}>
            <Plus className="h-3.5 w-3.5" /> Save Late Deduction Formula
          </button>
        </div>
      </form>
    </div>
  );
}
