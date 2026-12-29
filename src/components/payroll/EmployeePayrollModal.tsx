import * as React from "react";
import {
  X,
  Plus,
  Trash2,
  Calendar,
  CheckCircle,
  Clock,
  FileText,
  AlertCircle,
  DollarSign,
  ShieldCheck,
  Layers,
  Sliders,
  HandCoins,
  Receipt,
  Sparkles,
  RotateCcw,
  ChevronDown,
} from "lucide-react";
import { cn } from "../../lib/utils";
import {
  getEmployeePayStructure,
  getEmployeeOverride,
  calculateEmployeePayrollBreakdown,
  ResolvedComponentItem,
  periodEndOf,
} from "../../lib/payrollResolver";
import { PayslipModal } from "./PayslipModal";
import { useAuth } from "../../context/AuthContext";
import {
  MEDICAL_LINE_PREFIX,
  type ArrearsItem,
  getPayableArrears,
  getPayableClaims,
  markArrearsIncluded,
  markClaimsIncluded,
} from "../../lib/finance";
import { TAX_COMPONENT_ID, effectiveRate, monthlyWithholding } from "../../lib/tax";
import { logAudit } from "../../lib/audit";
import { payslipStatusLabel } from "../../lib/payrollRun";

export interface CustomAdjustmentItem {
  id: string;
  name: string;
  amount: number;
  reason: string;
  category: "reimbursement" | "deduction";
}

export interface EmployeePayrollModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: any;
  period: string; // e.g. "June 2035"
  onSaveDraft?: (updatedPayroll: any) => void;
  onFinalize?: (updatedPayroll: any) => void;
  /** The period's payroll run is submitted/approved/paid — no edits allowed */
  locked?: boolean;
  onDownloadPayslip?: (employee: any) => void;
  presentation?: "modal" | "page";
  onPreviewPayslip?: () => void;
  nextPerson?: { id: string; name: string } | null;
  onNext?: () => void;
}

type SectionKey = "earnings" | "attendance" | "deductions";

export function EmployeePayrollModal(props: EmployeePayrollModalProps) {
  if (!props.isOpen || !props.employee) return null;
  return (
    <EmployeePayrollModalInner
      key={`${props.employee.id}-${props.period}-${props.employee.status}`}
      {...props}
    />
  );
}

function EmployeePayrollModalInner({
  onClose,
  employee,
  period = "June 2035",
  onSaveDraft,
  onFinalize,
  locked = false,
  presentation = "modal",
  onPreviewPayslip,
  nextPerson,
  onNext,
}: EmployeePayrollModalProps) {
  const isPage = presentation === "page";
  const { canManage } = useAuth();
  const hasPayrollAccess = canManage("payroll");
  const canEdit = hasPayrollAccess && !locked;

  const isPaid = employee.status === "Paid";
  const isProcessed = employee.status === "Processed";
  const isDraft = employee.status === "Draft";
  const isNotProcessed = employee.status === "Not Processed";
  const isFinalizedOrPaid = isPaid || isProcessed;

  const [isEditing] = React.useState(!isFinalizedOrPaid && canEdit);
  const [openSections, setOpenSections] = React.useState<Record<SectionKey, boolean>>({
    earnings: true,
    attendance: true,
    deductions: true,
  });
  const [isPayslipOpen, setIsPayslipOpen] = React.useState(false);

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const parseNum = (val: any) => {
    if (!val || val === "—") return 0;
    if (typeof val === "number") return val;
    return parseFloat(String(val).replace(/[$,]/g, "")) || 0;
  };

  const struc = React.useMemo(
    () => getEmployeePayStructure(employee.id, employee.subRole || employee.dept),
    [employee.id, employee.subRole, employee.dept]
  );

  const override = React.useMemo(
    () => getEmployeeOverride(employee.id, struc?.id),
    [employee.id, struc?.id]
  );

  const initialSalaryVal = parseNum(employee.salary);
  const initialOtVal = parseNum(employee.overtime);
  const initialIncVal = parseNum(employee.incen);

  const savedDeduction = (id: "late" | "absence"): number | undefined => {
    const line = (Array.isArray(employee.deductionsBreakdown) ? employee.deductionsBreakdown : []).find(
      (d: any) => d.id === id
    );
    return line ? parseNum(line.amount) + parseNum(line.waived) : undefined;
  };
  const savedWaived = (id: "late" | "absence"): number | undefined => {
    const line = (Array.isArray(employee.deductionsBreakdown) ? employee.deductionsBreakdown : []).find(
      (d: any) => d.id === id
    );
    return line ? parseNum(line.waived) : undefined;
  };

  const baselineBreakdown = React.useMemo(() => {
    return calculateEmployeePayrollBreakdown({
      employee,
      structure: struc,
      override,
      manualBaseSalary: initialSalaryVal > 0 ? initialSalaryVal : undefined,
      overtime: initialOtVal,
      incentives: initialIncVal,
      lateDeduction: savedDeduction("late"),
      absenceDeduction: savedDeduction("absence"),
      lateWaived: savedWaived("late"),
      absenceWaived: savedWaived("absence"),
      periodEnd: periodEndOf(String(period).split(" ")[0], String(period).split(" ")[1]),
    });
  }, [employee, struc, override, initialSalaryVal, initialOtVal, initialIncVal, period]);

  // 1. Earnings State
  const [baseSalary, setBaseSalary] = React.useState<number>(baselineBreakdown.baseSalary);
  const [allowanceItems, setAllowanceItems] = React.useState<ResolvedComponentItem[]>(
    baselineBreakdown.earningsComponents
  );
  const [overtimeAmount, setOvertimeAmount] = React.useState<number>(baselineBreakdown.overtimeAmount);
  const [incentiveAmount, setIncentiveAmount] = React.useState<number>(baselineBreakdown.incentiveAmount);

  const savedEarnings: any[] = Array.isArray(employee.earningsBreakdown) ? employee.earningsBreakdown : [];
  const [arrearsItems] = React.useState<ArrearsItem[]>(() =>
    isFinalizedOrPaid
      ? savedEarnings
          .filter((e) => String(e.id).startsWith("arr-"))
          .map((e) => ({
            id: e.id,
            employeeId: employee.id,
            ref: String(e.name || "").replace(/^Arrears\s*/, "") || e.id,
            months: [],
            amount: Number(e.amount) || 0,
            reason: e.reason || "",
            createdOn: "",
          }))
      : getPayableArrears(employee.id)
  );

  const [customReimbursements, setCustomReimbursements] = React.useState<CustomAdjustmentItem[]>(() =>
    isFinalizedOrPaid
      ? savedEarnings
          .filter((e) => e.category === "reimbursement" || String(e.id).startsWith(MEDICAL_LINE_PREFIX))
          .map((e) => ({
            id: String(e.id),
            name: e.name,
            amount: Number(e.amount) || 0,
            reason: e.reason || "",
            category: "reimbursement" as const,
          }))
      : getPayableClaims(employee.id).map((c) => ({
          id: `${MEDICAL_LINE_PREFIX}${c.id}`,
          name: `Medical claim ${c.id}`,
          amount: c.approvedAmount ?? c.amount,
          reason: `${c.category} · ${c.provider}`,
          category: "reimbursement" as const,
        }))
  );
  const [showAddReimbursement, setShowAddReimbursement] = React.useState(false);
  const [newReimbType, setNewReimbType] = React.useState("Travel");
  const [newReimbName, setNewReimbName] = React.useState("");
  const [newReimbAmount, setNewReimbAmount] = React.useState("");
  const [newReimbReason, setNewReimbReason] = React.useState("");

  // 2. Deductions & Attendance State
  const [deductionItems] = React.useState<ResolvedComponentItem[]>(
    baselineBreakdown.deductionsComponents
  );

  const loanOutstanding = baselineBreakdown.loanOutstanding ?? 0;
  const hasLoanRecord = loanOutstanding > 0 || baselineBreakdown.loanInstallment > 0;
  const [loanInstallment, setLoanInstallment] = React.useState<number>(
    baselineBreakdown.loanInstallment
  );
  const [loanAdjustmentReason, setLoanAdjustmentReason] = React.useState("");
  const [showLoanAdjust, setShowLoanAdjust] = React.useState(false);

  const computedLate = baselineBreakdown.effectiveLateDeduction + baselineBreakdown.lateWaived;
  const [lateDeduction, setLateDeduction] = React.useState<number>(computedLate);
  const [lateWaived, setLateWaived] = React.useState<number>(baselineBreakdown.lateWaived);
  const [lateWaiverReason, setLateWaiverReason] = React.useState("");
  const [showLateAdjust, setShowLateAdjust] = React.useState(false);

  const computedAbsence = baselineBreakdown.effectiveAbsenceDeduction + baselineBreakdown.absenceWaived;
  const [absenceDeduction] = React.useState<number>(computedAbsence);
  const [absenceWaived, setAbsenceWaived] = React.useState<number>(baselineBreakdown.absenceWaived);
  const [absenceWaiverReason, setAbsenceWaiverReason] = React.useState("");
  const [showAbsenceAdjust, setShowAbsenceAdjust] = React.useState(false);

  const [customDeductions, setCustomDeductions] = React.useState<CustomAdjustmentItem[]>([]);
  const [showAddDeduction, setShowAddDeduction] = React.useState(false);
  const [newDeductType, setNewDeductType] = React.useState("Equipment Recovery");
  const [newDeductName, setNewDeductName] = React.useState("");
  const [newDeductAmount, setNewDeductAmount] = React.useState("");
  const [newDeductReason, setNewDeductReason] = React.useState("");

  const [showConfirmFinalize, setShowConfirmFinalize] = React.useState(false);
  const [validationError, setValidationError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleBaseSalaryChange = (newBase: number) => {
    const validBase = Math.max(0, newBase);
    setBaseSalary(validBase);
    setAllowanceItems((prev) =>
      prev.map((item) => {
        if (item.type === "percentage" && item.percentage && !item.isOverridden) {
          return { ...item, amount: Math.round((validBase * item.percentage) / 100) };
        }
        return item;
      })
    );
  };

  const handleAllowanceAmountChange = (id: string, newAmt: number) => {
    setAllowanceItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, amount: Math.max(0, newAmt) } : item))
    );
  };

  // Calculations
  const totalStandardAllowances = allowanceItems.reduce((sum, item) => sum + item.amount, 0);
  const totalCustomReimbursements = customReimbursements.reduce((sum, r) => sum + r.amount, 0);
  const totalArrears = arrearsItems.reduce((sum, a) => sum + a.amount, 0);

  const grossEarnings =
    baseSalary +
    totalStandardAllowances +
    overtimeAmount +
    incentiveAmount +
    totalArrears +
    totalCustomReimbursements;

  const dynamicDeductions = React.useMemo(() => {
    return deductionItems.map((item) => {
      if (item.id === TAX_COMPONENT_ID && !item.isOverridden) {
        return {
          ...item,
          amount: monthlyWithholding(grossEarnings - totalCustomReimbursements),
          description: "Progressive withholding per company tax slabs",
        };
      }
      if (item.type === "percentage" && item.percentage && !item.isOverridden) {
        const basisVal = item.basis === "gross" ? grossEarnings : baseSalary;
        return { ...item, amount: Math.round((basisVal * item.percentage) / 100) };
      }
      return item;
    });
  }, [deductionItems, grossEarnings, baseSalary, totalCustomReimbursements]);

  const totalStatutoryDeductions = dynamicDeductions.reduce((sum, d) => sum + d.amount, 0);
  const effectiveLateDeduction = Math.max(0, lateDeduction - lateWaived);
  const effectiveAbsenceDeduction = Math.max(0, absenceDeduction - absenceWaived);
  const totalAttendanceDeductions = effectiveLateDeduction + effectiveAbsenceDeduction;
  const totalCustomDeductions = customDeductions.reduce((sum, d) => sum + d.amount, 0);

  const totalAllDeductions =
    totalStatutoryDeductions +
    loanInstallment +
    totalAttendanceDeductions +
    totalCustomDeductions;

  const netPayable = Math.max(0, grossEarnings - totalAllDeductions);

  const netSharePct = grossEarnings > 0 ? Math.max(0, Math.min(100, (netPayable / grossEarnings) * 100)) : 100;
  const statSharePct =
    grossEarnings > 0 ? Math.min(100 - netSharePct, (totalStatutoryDeductions / grossEarnings) * 100) : 0;
  const otherDeductPct = Math.max(0, 100 - netSharePct - statSharePct);
  const taxRatePct = effectiveRate(grossEarnings - totalCustomReimbursements);

  const estHourlyRate = Math.max(10, Math.round((baseSalary / 176) * 1.5));

  const handleAddReimbursement = () => {
    const amt = parseFloat(newReimbAmount);
    const title = newReimbName.trim() || `${newReimbType} Reimbursement`;
    if (isNaN(amt) || amt <= 0) {
      setValidationError("Please enter a valid positive reimbursement amount.");
      return;
    }
    setCustomReimbursements((prev) => [
      ...prev,
      {
        id: "reimb_" + Date.now(),
        name: title,
        amount: amt,
        reason: newReimbReason.trim() || "Approved corporate expense claim",
        category: "reimbursement",
      },
    ]);
    setNewReimbName("");
    setNewReimbAmount("");
    setNewReimbReason("");
    setShowAddReimbursement(false);
    setValidationError(null);
  };

  const handleAddDeduction = () => {
    const amt = parseFloat(newDeductAmount);
    const title = newDeductName.trim() || newDeductType;
    if (isNaN(amt) || amt <= 0) {
      setValidationError("Please enter a valid positive deduction amount.");
      return;
    }
    if (!newDeductReason.trim()) {
      setValidationError("A written authorization reason is required for custom deductions.");
      return;
    }
    setCustomDeductions((prev) => [
      ...prev,
      {
        id: "ded_" + Date.now(),
        name: title,
        amount: amt,
        reason: newDeductReason.trim(),
        category: "deduction",
      },
    ]);
    setNewDeductName("");
    setNewDeductAmount("");
    setNewDeductReason("");
    setShowAddDeduction(false);
    setValidationError(null);
  };

  const currentModalRecord = React.useMemo(() => {
    const dateFormatted =
      employee.date && employee.date !== "—"
        ? employee.date
        : `28 ${(period || "Jun").slice(0, 3)} ${(period || "35").slice(-2)}`;

    return {
      ...employee,
      salary: `$${baseSalary.toLocaleString()}`,
      allowance: `$${totalStandardAllowances.toLocaleString()}`,
      overtime: overtimeAmount > 0 ? `$${overtimeAmount.toLocaleString()}` : "—",
      incen: incentiveAmount > 0 ? `$${incentiveAmount.toLocaleString()}` : "—",
      deduct: `$${totalAllDeductions.toLocaleString()}`,
      total: `$${netPayable.toLocaleString()}`,
      date: dateFormatted,
      structureId: struc?.id,
      structureName: struc?.name,
      hasOverride: !!override,
      earningsBreakdown: [
        { id: "comp-base", name: "Basic Salary", amount: baseSalary },
        ...allowanceItems,
        ...(overtimeAmount > 0 ? [{ id: "overtime", name: "Approved Overtime", amount: overtimeAmount }] : []),
        ...(incentiveAmount > 0 ? [{ id: "incentives", name: "Performance Incentive", amount: incentiveAmount }] : []),
        ...arrearsItems.map((a) => ({
          id: a.id,
          name: `Arrears ${a.ref}`,
          amount: a.amount,
          reason: a.reason,
          category: "arrears",
        })),
        ...customReimbursements,
      ],
      deductionsBreakdown: [
        ...dynamicDeductions,
        ...(loanInstallment > 0
          ? [
              {
                id: "loan",
                name: "Employee Loan Repayment",
                amount: loanInstallment,
                reason: loanAdjustmentReason,
              },
            ]
          : []),
        ...(effectiveLateDeduction > 0
          ? [
              {
                id: "late",
                name: "Late Arrival Penalty",
                amount: effectiveLateDeduction,
                waived: lateWaived,
                reason: lateWaiverReason || baselineBreakdown.attendanceBasis,
              },
            ]
          : []),
        ...(effectiveAbsenceDeduction > 0
          ? [
              {
                id: "absence",
                name: "Unpaid Absence Deduction",
                amount: effectiveAbsenceDeduction,
                waived: absenceWaived,
                reason: absenceWaiverReason,
              },
            ]
          : []),
        ...customDeductions,
      ],
      netPay: netPayable,
      grossPay: grossEarnings,
    };
  }, [
    employee,
    baseSalary,
    totalStandardAllowances,
    overtimeAmount,
    incentiveAmount,
    totalAllDeductions,
    netPayable,
    period,
    struc,
    override,
    allowanceItems,
    arrearsItems,
    customReimbursements,
    dynamicDeductions,
    loanInstallment,
    loanAdjustmentReason,
    effectiveLateDeduction,
    lateWaived,
    lateWaiverReason,
    baselineBreakdown.attendanceBasis,
    effectiveAbsenceDeduction,
    absenceWaived,
    absenceWaiverReason,
    customDeductions,
    grossEarnings,
  ]);

  const handleSaveDraftClick = () => {
    onSaveDraft?.({ ...currentModalRecord, status: "Draft" });
    if (!isPage) onClose();
  };

  const openPreview = () => {
    if (onPreviewPayslip) onPreviewPayslip();
    else setIsPayslipOpen(true);
  };

  const handleConfirmFinalizeClick = () => {
    const claimIds = customReimbursements
      .filter((r) => r.id.startsWith(MEDICAL_LINE_PREFIX))
      .map((r) => r.id.slice(MEDICAL_LINE_PREFIX.length));
    markClaimsIncluded(claimIds, period);
    markArrearsIncluded(arrearsItems.map((a) => a.id), period);

    const changes: string[] = [];
    const base = baselineBreakdown;
    if (baseSalary !== base.baseSalary) changes.push(`Base ${base.baseSalary} → ${baseSalary}`);
    allowanceItems.forEach((a) => {
      const orig = base.earningsComponents.find((c) => c.id === a.id);
      if (orig && orig.amount !== a.amount) changes.push(`${a.name} ${orig.amount} → ${a.amount}`);
    });
    if (overtimeAmount !== base.overtimeAmount) changes.push(`Overtime ${base.overtimeAmount} → ${overtimeAmount}`);
    if (incentiveAmount !== base.incentiveAmount) changes.push(`Incentive ${base.incentiveAmount} → ${incentiveAmount}`);
    if (loanInstallment !== base.loanInstallment)
      changes.push(`Loan installment ${base.loanInstallment} → ${loanInstallment}${loanAdjustmentReason ? ` (${loanAdjustmentReason})` : ""}`);
    if (lateDeduction !== computedLate)
      changes.push(`Late penalty manual edit ${computedLate} → ${lateDeduction}`);
    if (lateWaived > 0) changes.push(`Late penalty waived ${lateWaived}${lateWaiverReason ? ` (${lateWaiverReason})` : ""}`);
    if (absenceWaived > 0) changes.push(`Absence deduction waived ${absenceWaived}${absenceWaiverReason ? ` (${absenceWaiverReason})` : ""}`);
    customReimbursements
      .filter((r) => !r.id.startsWith(MEDICAL_LINE_PREFIX))
      .forEach((r) => changes.push(`Added reimbursement "${r.name}" ${r.amount}${r.reason ? ` (${r.reason})` : ""}`));
    customDeductions.forEach((d) => changes.push(`Added deduction "${d.name}" ${d.amount}${d.reason ? ` (${d.reason})` : ""}`));

    if (changes.length) {
      logAudit({
        module: "Payroll",
        action: "Manual payslip adjustments",
        target: `${employee.id} · ${employee.name} · ${period}`,
        amount: netPayable,
        note: changes.join(" · "),
      });
    }

    onFinalize?.({ ...currentModalRecord, status: "Processed" });
    setShowConfirmFinalize(false);
    onClose();
  };

  return (
    <>
      <div
        className={
          isPage
            ? "relative"
            : "fixed inset-0 bg-[#203430]/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
        }
        onClick={isPage ? undefined : onClose}
      >
        <div
          role={isPage ? undefined : "dialog"}
          aria-modal={isPage ? undefined : true}
          aria-label="Check payslip"
          className={
            isPage
              ? "bg-white w-full rounded-[16px] shadow-sm flex flex-col overflow-hidden border border-[#EBECEB] relative"
              : "bg-white w-full max-w-5xl max-h-[93dvh] sm:max-h-[92vh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-[#EBECEB] animate-in zoom-in-95 duration-200 relative"
          }
          onClick={(e) => e.stopPropagation()}
        >
          {/* 1. CLEAN HEADER */}
          <div className="px-4 sm:px-6 py-4 border-b border-[#EBECEB] flex items-start sm:items-center justify-between gap-3 shrink-0 bg-white">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <h3 className="text-[16px] sm:text-[18px] font-bold text-[#203430] tracking-[-0.02em] leading-tight">
                {isFinalizedOrPaid && !isEditing
                  ? "Payslip details"
                  : isNotProcessed
                    ? "Check payslip"
                    : isDraft
                      ? "Finish payslip"
                      : "Check payslip"}
              </h3>
              <span
                className={cn(
                  "text-[11px] font-bold px-2.5 py-1 rounded-[12px] shrink-0 whitespace-nowrap",
                  employee.status === "Paid"
                    ? "bg-[#35BFA3] text-white"
                    : employee.status === "Processed"
                      ? "bg-[#0E4D41] text-white"
                      : employee.status === "Pending"
                        ? "bg-[#F8C947] text-[#203430]"
                        : employee.status === "Draft"
                          ? "bg-[#E4F2D3] text-[#0E4D41]"
                          : "bg-[#E5E6E6] text-[#203430]"
                )}
              >
                {payslipStatusLabel(employee.status)}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline-flex items-center gap-1.5 h-[34px] px-3 bg-[#E4F2D3] text-[#0E4D41] rounded-[8px] text-[12px] font-bold">
                <Calendar className="h-3.5 w-3.5" />
                <span>{period}</span>
              </span>
              <button
                type="button"
                onClick={openPreview}
                aria-label={isFinalizedOrPaid ? "View payslip" : "Preview payslip"}
                className="h-9 px-2.5 sm:px-3.5 rounded-xl bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] text-[#203430] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
              >
                <FileText className="h-3.5 w-3.5 text-[#0E4D41]" />
                <span className="hidden sm:inline">{isFinalizedOrPaid ? "View payslip" : "Preview payslip"}</span>
              </button>
              {!isPage && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="h-9 w-9 flex items-center justify-center rounded-[8px] border border-[#E5E6E6] text-[#63716E] hover:text-[#203430] hover:bg-[#F7F7F7] transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* 2. EMPLOYEE IDENTITY BANNER */}
          <div className="px-5 sm:px-6 py-4 bg-[#F7F7F7] border-b border-[#EBECEB] flex items-center justify-between flex-wrap gap-3 shrink-0">
            <div className="flex items-center gap-3.5 min-w-0">
              <img
                src={employee.avatar}
                alt={employee.name}
                className="h-12 w-12 rounded-full object-cover bg-[#D4E7D8] shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[16px] font-bold text-[#203430] truncate">{employee.name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold">
                    {employee.id}
                  </span>
                  {struc?.name && (
                    <span className="inline-flex items-center gap-1 max-w-[220px] px-2 py-0.5 rounded-full bg-white border border-[#E5E6E6] text-[#203430] text-[10px] font-bold" title={struc.name}>
                      <Layers className="h-3 w-3 text-[#006B5F] shrink-0" />
                      <span className="truncate">{struc.name}</span>
                    </span>
                  )}
                  {override && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF8E7] text-[#203430] text-[10px] font-bold">
                      <Sliders className="h-3 w-3" />
                      Custom pay
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-[#63716E] truncate mt-0.5">
                  {employee.role || "Staff"} · {employee.subRole || employee.dept || "Corporate"}
                </p>
              </div>
            </div>

            {isEditing ? (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#0E4D41] bg-[#E4F2D3] px-3 py-1.5 rounded-full">
                <Sparkles className="h-3.5 w-3.5" /> You can edit this payslip
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#63716E] bg-white border border-[#E5E6E6] px-3 py-1.5 rounded-full">
                <ShieldCheck className="h-3.5 w-3.5 text-[#0E4D41]" />
                {isFinalizedOrPaid ? "Ready — view only" : "View only"}
              </span>
            )}
          </div>

          {/* 3. COLLAPSIBLE ACCORDION FIELDS (LEFT) + LARGE SUMMARY PANEL (RIGHT) */}
          <div className={isPage ? "p-5 sm:p-6 bg-[#F9FAFB]" : "p-5 sm:p-6 overflow-y-auto flex-1 min-h-0 bg-[#F9FAFB]"}>
            {validationError && (
              <div className="mb-4 bg-red-50 border border-red-200 text-[#E63D4B] text-xs px-4 py-3 rounded-xl flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT: CLEAN COLLAPSIBLE DROPDOWNS (Col 1–7) */}
              <div className="lg:col-span-7 space-y-3.5 min-w-0">
                {/* DROPDOWN 1: EARNINGS & REIMBURSEMENTS */}
                <div className="bg-white rounded-2xl border border-[#EBECEB] shadow-2xs overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={openSections.earnings}
                    onClick={() => toggleSection("earnings")}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F8FCF3] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                        <DollarSign className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] font-bold text-[#203430] leading-snug">
                          Earnings and reimbursements
                        </p>
                        <p className="text-[12px] text-[#63716E] truncate mt-0.5">
                          Salary, {allowanceItems.length === 1 ? "1 allowance" : `${allowanceItems.length} allowances`}, overtime, and claims
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[15px] font-bold text-[#0E4D41] tabular-nums">
                        +${grossEarnings.toLocaleString()}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4.5 w-4.5 text-[#63716E] transition-transform duration-200",
                          openSections.earnings && "rotate-180"
                        )}
                      />
                    </div>
                  </button>

                  {openSections.earnings && (
                    <div className="px-5 pb-5 pt-2 border-t border-[#F0F2F1] space-y-4">
                      <div className="divide-y divide-[#F4F5F4]">
                        {/* Basic Salary */}
                        <div className="py-3 flex items-center justify-between gap-4">
                          <div>
                            <p className="text-[13.5px] font-semibold text-[#203430]">Basic Salary</p>
                            <p className="text-xs text-[#63716E] mt-0.5">
                              Monthly base pay{override?.baseSalaryOverride ? " · contract override" : ""}
                            </p>
                          </div>
                          {isEditing ? (
                            <div className="flex items-center gap-2">
                              {baseSalary !== baselineBreakdown.baseSalary && (
                                <button
                                  type="button"
                                  onClick={() => handleBaseSalaryChange(baselineBreakdown.baseSalary)}
                                  className="text-xs font-semibold text-[#63716E] hover:text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                                </button>
                              )}
                              <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#63716E]">$</span>
                                <input
                                  type="number"
                                  min="0"
                                  aria-label="Basic Salary"
                                  value={baseSalary}
                                  onChange={(e) => handleBaseSalaryChange(parseFloat(e.target.value) || 0)}
                                  className="h-9.5 w-32 pl-7 pr-3 text-[13px] font-bold text-right bg-white border border-[#E5E6E6] focus:border-[#0E4D41] focus:ring-1 focus:ring-[#0E4D41] rounded-xl outline-none tabular-nums"
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-[14px] font-bold text-[#203430] tabular-nums">
                              ${baseSalary.toLocaleString()}
                            </span>
                          )}
                        </div>

                        {/* Allowances */}
                        {allowanceItems.map((comp) => (
                          <div key={comp.id} className="py-3 flex items-center justify-between gap-4">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-[13.5px] font-medium text-[#203430]">{comp.name}</span>
                                {comp.isOverridden && (
                                  <span className="text-[10.5px] bg-[#FFF8E7] text-[#203430] px-2 py-0.5 rounded-full font-bold">
                                    Override
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#63716E] mt-0.5">
                                {comp.type === "percentage"
                                  ? `${comp.percentage}% of Basic Salary`
                                  : comp.description || "Recurring allowance"}
                              </p>
                            </div>
                            {isEditing ? (
                              <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#63716E]">$</span>
                                <input
                                  type="number"
                                  min="0"
                                  aria-label={comp.name}
                                  value={comp.amount}
                                  onChange={(e) =>
                                    handleAllowanceAmountChange(comp.id, parseFloat(e.target.value) || 0)
                                  }
                                  className="h-9.5 w-28 pl-7 pr-3 text-[13px] font-semibold text-right bg-white border border-[#E5E6E6] focus:border-[#0E4D41] rounded-xl outline-none tabular-nums"
                                />
                              </div>
                            ) : (
                              <span className="text-[13.5px] font-semibold text-[#203430] tabular-nums">
                                ${comp.amount.toLocaleString()}
                              </span>
                            )}
                          </div>
                        ))}

                        {/* Overtime */}
                        <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <p className="text-[13.5px] font-medium text-[#203430]">Approved Overtime</p>
                            <p className="text-xs text-[#63716E] mt-0.5">
                              Biometric clocking logs · ~${estHourlyRate}/hr rate
                            </p>
                          </div>
                          {isEditing ? (
                            <div className="flex items-center gap-2 flex-wrap">
                              {[1, 2, 5].map((hrs) => (
                                <button
                                  key={hrs}
                                  type="button"
                                  onClick={() => setOvertimeAmount((prev) => prev + hrs * estHourlyRate)}
                                  className="h-8 px-2.5 rounded-lg bg-[#F7F7F7] border border-[#E5E6E6] hover:border-[#0E4D41] text-xs font-semibold text-[#0E4D41] cursor-pointer"
                                >
                                  +{hrs}h
                                </button>
                              ))}
                              <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#63716E]">$</span>
                                <input
                                  type="number"
                                  min="0"
                                  aria-label="Overtime Amount"
                                  value={overtimeAmount}
                                  onChange={(e) => setOvertimeAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                                  className="h-9.5 w-28 pl-7 pr-3 text-[13px] font-semibold text-right bg-white border border-[#E5E6E6] focus:border-[#0E4D41] rounded-xl outline-none tabular-nums"
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-[13.5px] font-semibold text-[#203430] tabular-nums">
                              {overtimeAmount > 0 ? `$${overtimeAmount.toLocaleString()}` : "—"}
                            </span>
                          )}
                        </div>

                        {/* Incentives */}
                        <div className="py-3 flex items-center justify-between gap-4">
                          <div>
                            <p className="text-[13.5px] font-medium text-[#203430]">Performance Incentive / Bonus</p>
                            <p className="text-xs text-[#63716E] mt-0.5">Management bonus or KPI award</p>
                          </div>
                          {isEditing ? (
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#63716E]">$</span>
                              <input
                                type="number"
                                min="0"
                                aria-label="Incentive Amount"
                                value={incentiveAmount}
                                onChange={(e) => setIncentiveAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                                className="h-9.5 w-28 pl-7 pr-3 text-[13px] font-semibold text-right bg-white border border-[#E5E6E6] focus:border-[#0E4D41] rounded-xl outline-none tabular-nums"
                              />
                            </div>
                          ) : (
                            <span className="text-[13.5px] font-semibold text-[#0E4D41] tabular-nums">
                              {incentiveAmount > 0 ? `+$${incentiveAmount.toLocaleString()}` : "—"}
                            </span>
                          )}
                        </div>
                      </div>

                      {(arrearsItems.length > 0 || customReimbursements.length > 0) && (
                        <div className="space-y-2 pt-1">
                          {arrearsItems.map((a) => (
                            <div
                              key={a.id}
                              className="flex items-center justify-between py-2.5 px-3.5 rounded-xl bg-[#F8FCF3] border border-[#E4F2D3] text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-[#0E4D41]">Arrears {a.ref}</span>
                                <span className="text-[#63716E] ml-2">({a.months.length}m back-pay · taxable)</span>
                              </div>
                              <span className="text-[13px] font-bold text-[#0E4D41] tabular-nums">
                                +${a.amount.toLocaleString()}
                              </span>
                            </div>
                          ))}
                          {customReimbursements.map((r) => (
                            <div
                              key={r.id}
                              className="flex items-center justify-between py-2.5 px-3.5 rounded-xl bg-[#F7F7F7] border border-[#EBECEB] text-xs"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span className="font-semibold text-[#203430] truncate">{r.name}</span>
                                {r.reason && <span className="text-[#63716E] truncate">({r.reason})</span>}
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="text-[13px] font-bold text-[#0E4D41] tabular-nums">
                                  +${r.amount.toLocaleString()}
                                </span>
                                {isEditing && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCustomReimbursements((prev) => prev.filter((item) => item.id !== r.id))
                                    }
                                    className="text-[#A4ACAB] hover:text-[#E63D4B] cursor-pointer"
                                    title="Remove"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {isEditing && !showAddReimbursement && (
                        <button
                          type="button"
                          onClick={() => setShowAddReimbursement(true)}
                          className="text-xs font-bold text-[#0E4D41] hover:underline flex items-center gap-1.5 cursor-pointer pt-1"
                        >
                          <Plus className="h-4 w-4" /> Add Expense Reimbursement
                        </button>
                      )}

                      {isEditing && showAddReimbursement && (
                        <div className="p-4 bg-[#F7F7F7] rounded-xl border border-[#E5E6E6] space-y-3 animate-in fade-in">
                          <p className="text-xs font-bold text-[#203430] uppercase tracking-wider">
                            New Expense Reimbursement
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <select
                              value={newReimbType}
                              onChange={(e) => setNewReimbType(e.target.value)}
                              className="h-9 px-3 text-xs bg-white rounded-xl border border-[#E5E6E6] focus:border-[#0E4D41] outline-none"
                            >
                              <option value="Travel">Business Travel</option>
                              <option value="Medical">Medical Claim</option>
                              <option value="Fuel">Fuel Expense</option>
                              <option value="Client Meal">Client Meal</option>
                              <option value="Other">Other Expense</option>
                            </select>
                            <input
                              type="text"
                              placeholder="Title (optional)"
                              value={newReimbName}
                              onChange={(e) => setNewReimbName(e.target.value)}
                              className="h-9 px-3 text-xs bg-white rounded-xl border border-[#E5E6E6] focus:border-[#0E4D41] outline-none"
                            />
                            <input
                              type="number"
                              placeholder="Amount ($)"
                              value={newReimbAmount}
                              onChange={(e) => setNewReimbAmount(e.target.value)}
                              className="h-9 px-3 text-xs bg-white rounded-xl border border-[#E5E6E6] focus:border-[#0E4D41] outline-none"
                            />
                          </div>
                          <input
                            type="text"
                            placeholder="Approval note / Claim reference"
                            value={newReimbReason}
                            onChange={(e) => setNewReimbReason(e.target.value)}
                            className="w-full h-9 px-3 text-xs bg-white rounded-xl border border-[#E5E6E6] focus:border-[#0E4D41] outline-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setShowAddReimbursement(false)}
                              className="h-8 px-3.5 rounded-xl bg-white border border-[#E5E6E6] text-xs font-semibold text-[#203430] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={handleAddReimbursement}
                              className="h-8 px-4 rounded-xl bg-[#35BFA3] hover:bg-[#28C2A9] text-white text-xs font-bold cursor-pointer"
                            >
                              Add Reimbursement
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* DROPDOWN 2: ATTENDANCE FORMULAS & LOAN RECOVERY */}
                <div className="bg-white rounded-2xl border border-[#EBECEB] shadow-2xs overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={openSections.attendance}
                    onClick={() => toggleSection("attendance")}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F8FCF3] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-[#FFF8E7] text-[#203430] flex items-center justify-center shrink-0">
                        <Clock className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] font-bold text-[#203430] leading-snug">
                          Attendance and loans
                        </p>
                        <p className="text-[12px] text-[#63716E] truncate mt-0.5">
                          {hasLoanRecord
                            ? `Late arrivals, absences, and loan payment $${loanInstallment}`
                            : "Late arrivals, absences, no loan this month"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[15px] font-bold text-[#203430] tabular-nums">
                        -${(totalAttendanceDeductions + loanInstallment).toLocaleString()}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4.5 w-4.5 text-[#63716E] transition-transform duration-200",
                          openSections.attendance && "rotate-180"
                        )}
                      />
                    </div>
                  </button>

                  {openSections.attendance && (
                    <div className="px-5 pb-5 pt-3 border-t border-[#F0F2F1] space-y-3.5">
                      {/* Late Arrival Penalty */}
                      <div className="rounded-xl border border-[#EBECEB] bg-[#F7F7F7] p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-[13.5px] font-bold text-[#203430]">Late Arrival Penalty</p>
                            <p className="text-xs text-[#63716E] mt-0.5 leading-relaxed">
                              {baselineBreakdown.attendanceBasis || "From monthly attendance records"}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-[14px] font-bold text-[#203430] tabular-nums">
                              -${effectiveLateDeduction.toLocaleString()}
                            </span>
                            {isEditing && (
                              <button
                                type="button"
                                onClick={() => setShowLateAdjust(!showLateAdjust)}
                                className="h-8 px-3 rounded-xl text-xs font-bold text-[#0E4D41] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] cursor-pointer"
                              >
                                {showLateAdjust ? "Hide" : "Waive / Edit"}
                              </button>
                            )}
                          </div>
                        </div>

                        {(lateWaived > 0 || lateDeduction !== computedLate) && (
                          <div className="flex items-center justify-between text-xs text-[#0E4D41] bg-[#E4F2D3]/70 rounded-xl px-3 py-2">
                            <span>
                              Auto: ${computedLate} · Edited: ${lateDeduction} · Waived: <strong>${lateWaived}</strong>
                            </span>
                            {lateWaiverReason && <span className="truncate ml-2">{lateWaiverReason}</span>}
                          </div>
                        )}

                        {showLateAdjust && isEditing && (
                          <div className="pt-3 border-t border-[#EBECEB] space-y-3 animate-in fade-in">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setLateDeduction(computedLate);
                                  setLateWaived(0);
                                }}
                                className="h-8 px-3 rounded-xl text-xs font-semibold bg-white border border-[#E5E6E6] hover:border-[#0E4D41] text-[#203430] cursor-pointer"
                              >
                                Full Auto (${computedLate})
                              </button>
                              <button
                                type="button"
                                onClick={() => setLateWaived(Math.round(lateDeduction * 0.5))}
                                className="h-8 px-3 rounded-xl text-xs font-semibold bg-white border border-[#E5E6E6] hover:border-[#0E4D41] text-[#203430] cursor-pointer"
                              >
                                Waive 50%
                              </button>
                              <button
                                type="button"
                                onClick={() => setLateWaived(lateDeduction)}
                                className="h-8 px-3 rounded-xl text-xs font-bold bg-[#E4F2D3] text-[#0E4D41] cursor-pointer"
                              >
                                Waive All ($0)
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="text-[11px] font-bold uppercase text-[#63716E] block mb-1.5">
                                  Manual Penalty ($)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  value={lateDeduction}
                                  onChange={(e) => {
                                    const v = Math.max(0, parseFloat(e.target.value) || 0);
                                    setLateDeduction(v);
                                    if (lateWaived > v) setLateWaived(v);
                                  }}
                                  className="h-9 w-full px-3 text-[13px] bg-white border border-[#E5E6E6] focus:border-[#0E4D41] rounded-xl outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-bold uppercase text-[#63716E] block mb-1.5">
                                  Waive Amount ($)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  max={lateDeduction}
                                  value={lateWaived}
                                  onChange={(e) =>
                                    setLateWaived(Math.min(lateDeduction, Math.max(0, parseFloat(e.target.value) || 0)))
                                  }
                                  className="h-9 w-full px-3 text-[13px] bg-white border border-[#E5E6E6] focus:border-[#0E4D41] rounded-xl outline-none"
                                />
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                placeholder="Reason for manual edit or waiver"
                                value={lateWaiverReason}
                                onChange={(e) => setLateWaiverReason(e.target.value)}
                                className="flex-1 h-9 px-3 text-xs bg-white border border-[#E5E6E6] focus:border-[#0E4D41] rounded-xl outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setShowLateAdjust(false)}
                                className="h-9 px-4 rounded-xl bg-[#0E4D41] text-white text-xs font-bold cursor-pointer"
                              >
                                Done
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Unpaid Absence */}
                      <div className="rounded-xl border border-[#EBECEB] bg-[#F7F7F7] p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-[13.5px] font-bold text-[#203430]">Unpaid Absence Deduction</p>
                            <p className="text-xs text-[#63716E] mt-0.5">One day&apos;s pay per unapproved absent day</p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="text-[14px] font-bold text-[#203430] tabular-nums">
                              -${effectiveAbsenceDeduction.toLocaleString()}
                            </span>
                            {isEditing && (
                              <button
                                type="button"
                                onClick={() => setShowAbsenceAdjust(!showAbsenceAdjust)}
                                className="h-8 px-3 rounded-xl text-xs font-bold text-[#0E4D41] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] cursor-pointer"
                              >
                                {showAbsenceAdjust ? "Hide" : "Waive / Edit"}
                              </button>
                            )}
                          </div>
                        </div>

                        {showAbsenceAdjust && isEditing && (
                          <div className="pt-2.5 border-t border-[#EBECEB] flex flex-wrap items-center gap-2 animate-in fade-in">
                            <input
                              type="number"
                              min="0"
                              max={absenceDeduction}
                              value={absenceWaived}
                              onChange={(e) =>
                                setAbsenceWaived(Math.min(absenceDeduction, Math.max(0, parseFloat(e.target.value) || 0)))
                              }
                              placeholder="Waive ($)"
                              className="h-9 w-28 px-3 text-xs bg-white border border-[#E5E6E6] rounded-xl outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setAbsenceWaived(absenceDeduction)}
                              className="h-9 px-3 rounded-xl bg-[#E4F2D3] text-[#0E4D41] text-xs font-bold cursor-pointer"
                            >
                              Waive All
                            </button>
                            <input
                              type="text"
                              placeholder="Absence waiver note"
                              value={absenceWaiverReason}
                              onChange={(e) => setAbsenceWaiverReason(e.target.value)}
                              className="flex-1 min-w-[140px] h-9 px-3 text-xs bg-white border border-[#E5E6E6] rounded-xl outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowAbsenceAdjust(false)}
                              className="h-9 px-4 rounded-xl bg-[#0E4D41] text-white text-xs font-bold cursor-pointer"
                            >
                              Done
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Loan Recovery */}
                      {hasLoanRecord && (
                        <div className="rounded-xl border border-[#EBECEB] bg-[#F7F7F7] p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <HandCoins className="h-4.5 w-4.5 text-[#0E4D41] shrink-0" />
                              <div>
                                <p className="text-[13.5px] font-bold text-[#203430]">Employee Loan Repayment</p>
                                <p className="text-xs text-[#63716E] mt-0.5">
                                  Balance ${loanOutstanding.toLocaleString()} ·{" "}
                                  {baselineBreakdown.remainingInstallments ?? 0} installment(s) left
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className="text-[14px] font-bold text-[#203430] tabular-nums">
                                -${loanInstallment.toLocaleString()}
                              </span>
                              {isEditing && (
                                <button
                                  type="button"
                                  onClick={() => setShowLoanAdjust(!showLoanAdjust)}
                                  className="h-8 px-3 rounded-xl text-xs font-bold text-[#0E4D41] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] cursor-pointer"
                                >
                                  {showLoanAdjust ? "Hide" : "Adjust"}
                                </button>
                              )}
                            </div>
                          </div>

                          {showLoanAdjust && isEditing && (
                            <div className="pt-2.5 border-t border-[#EBECEB] flex flex-wrap items-center gap-2 animate-in fade-in">
                              <input
                                type="number"
                                min="0"
                                value={loanInstallment}
                                onChange={(e) => setLoanInstallment(Math.max(0, parseFloat(e.target.value) || 0))}
                                className="h-9 w-28 px-3 text-xs bg-white border border-[#E5E6E6] rounded-xl outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setLoanInstallment(0)}
                                className="h-9 px-3 rounded-xl bg-[#E4F2D3] text-[#0E4D41] text-xs font-bold cursor-pointer"
                              >
                                Defer This Month
                              </button>
                              <input
                                type="text"
                                placeholder="Adjustment reason"
                                value={loanAdjustmentReason}
                                onChange={(e) => setLoanAdjustmentReason(e.target.value)}
                                className="flex-1 min-w-[140px] h-9 px-3 text-xs bg-white border border-[#E5E6E6] rounded-xl outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setShowLoanAdjust(false)}
                                className="h-9 px-4 rounded-xl bg-[#0E4D41] text-white text-xs font-bold cursor-pointer"
                              >
                                Done
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* DROPDOWN 3: STATUTORY TAXES & CUSTOM DEDUCTIONS */}
                <div className="bg-white rounded-2xl border border-[#EBECEB] shadow-2xs overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={openSections.deductions}
                    onClick={() => toggleSection("deductions")}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F8FCF3] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
                        <Receipt className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] font-bold text-[#203430] leading-snug">
                          Tax and other deductions
                        </p>
                        <p className="text-[12px] text-[#63716E] truncate mt-0.5">
                          Tax rate {taxRatePct.toFixed(1)}% · {dynamicDeductions.length + customDeductions.length === 1 ? "1 item" : `${dynamicDeductions.length + customDeductions.length} items`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[15px] font-bold text-[#203430] tabular-nums">
                        -${(totalStatutoryDeductions + totalCustomDeductions).toLocaleString()}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4.5 w-4.5 text-[#63716E] transition-transform duration-200",
                          openSections.deductions && "rotate-180"
                        )}
                      />
                    </div>
                  </button>

                  {openSections.deductions && (
                    <div className="px-5 pb-5 pt-2 border-t border-[#F0F2F1] space-y-4">
                      <div className="divide-y divide-[#F4F5F4]">
                        {dynamicDeductions.map((comp) => (
                          <div key={comp.id} className="py-3 flex items-center justify-between gap-3">
                            <div>
                              <p className="text-[13.5px] font-medium text-[#203430]">{comp.name}</p>
                              <p className="text-xs text-[#63716E] mt-0.5">
                                {comp.id === TAX_COMPONENT_ID && !comp.isOverridden
                                  ? `${taxRatePct.toFixed(1)}% progressive slab withholding`
                                  : comp.percentage
                                    ? `${comp.percentage}% of ${comp.basis || "basic"}`
                                    : comp.description || "Statutory contribution"}
                              </p>
                            </div>
                            <span className="text-[13.5px] font-semibold text-[#203430] tabular-nums">
                              -${comp.amount.toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>

                      {customDeductions.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between py-2.5 px-3.5 rounded-xl bg-[#F7F7F7] border border-[#EBECEB] text-xs"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="font-semibold text-[#203430] truncate">{d.name}</span>
                            {d.reason && <span className="text-[#63716E] truncate">({d.reason})</span>}
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-[13px] font-bold text-[#203430] tabular-nums">
                              -${d.amount.toLocaleString()}
                            </span>
                            {isEditing && (
                              <button
                                type="button"
                                onClick={() => setCustomDeductions((prev) => prev.filter((item) => item.id !== d.id))}
                                className="text-[#A4ACAB] hover:text-[#E63D4B] cursor-pointer"
                                title="Remove"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}

                      {isEditing && !showAddDeduction && (
                        <button
                          type="button"
                          onClick={() => setShowAddDeduction(true)}
                          className="text-xs font-bold text-[#0E4D41] hover:underline flex items-center gap-1.5 cursor-pointer pt-1"
                        >
                          <Plus className="h-4 w-4" /> Add Authorized Deduction
                        </button>
                      )}

                      {isEditing && showAddDeduction && (
                        <div className="p-4 bg-[#F7F7F7] rounded-xl border border-[#E5E6E6] space-y-3 animate-in fade-in">
                          <p className="text-xs font-bold text-[#203430] uppercase tracking-wider">
                            New Authorized Deduction
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <select
                              value={newDeductType}
                              onChange={(e) => setNewDeductType(e.target.value)}
                              className="h-9 px-3 text-xs bg-white rounded-xl border border-[#E5E6E6] focus:border-[#0E4D41] outline-none"
                            >
                              <option value="Equipment Recovery">Equipment Recovery</option>
                              <option value="Damage Recovery">Asset Damage Recovery</option>
                              <option value="Salary Advance">Salary Advance</option>
                              <option value="Other Repayment">Other Authorized Repayment</option>
                            </select>
                            <input
                              type="text"
                              placeholder="Custom Name (optional)"
                              value={newDeductName}
                              onChange={(e) => setNewDeductName(e.target.value)}
                              className="h-9 px-3 text-xs bg-white rounded-xl border border-[#E5E6E6] focus:border-[#0E4D41] outline-none"
                            />
                            <input
                              type="number"
                              placeholder="Amount ($)"
                              value={newDeductAmount}
                              onChange={(e) => setNewDeductAmount(e.target.value)}
                              className="h-9 px-3 text-xs bg-white rounded-xl border border-[#E5E6E6] focus:border-[#0E4D41] outline-none"
                            />
                          </div>
                          <input
                            type="text"
                            placeholder="Mandatory authorization / justification note"
                            value={newDeductReason}
                            onChange={(e) => setNewDeductReason(e.target.value)}
                            className="w-full h-9 px-3 text-xs bg-white rounded-xl border border-[#E5E6E6] focus:border-[#0E4D41] outline-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setShowAddDeduction(false)}
                              className="h-8 px-3.5 rounded-xl bg-white border border-[#E5E6E6] text-xs font-semibold text-[#203430] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={handleAddDeduction}
                              className="h-8 px-4 rounded-xl bg-[#35BFA3] hover:bg-[#28C2A9] text-white text-xs font-bold cursor-pointer"
                            >
                              Add Deduction
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT: LARGE GENEROUS SUMMARY PANEL (Col 8–12) */}
              <div className="lg:col-span-5 lg:sticky lg:top-0">
                <div className="rounded-[16px] bg-[#F8FCF3] border border-[#E4F2D3] p-5 sm:p-6 space-y-5 shadow-2xs">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#006B5F]">
                      {isFinalizedOrPaid ? "Take-home pay" : "Estimated take-home"}
                    </span>
                    <div className="text-[40px] font-bold text-[#0E4D41] tracking-[-0.04em] leading-none mt-2 tabular-nums">
                      ${netPayable.toLocaleString()}
                    </div>
                    <p className="text-[12px] text-[#63716E] mt-2">
                      {period} · {struc?.name || "Corporate Staff"}
                    </p>
                  </div>

                  {/* Visual Payout Distribution Bar */}
                  <div className="space-y-2">
                    <div className="h-2.5 w-full rounded-full bg-[#E5E6E6] overflow-hidden flex">
                      <div className="h-full bg-[#0E4D41] transition-all" style={{ width: `${netSharePct}%` }} />
                      <div className="h-full bg-[#35BFA3] transition-all" style={{ width: `${statSharePct}%` }} />
                      <div className="h-full bg-[#F8C947] transition-all" style={{ width: `${otherDeductPct}%` }} />
                    </div>
                    <div className="flex items-center justify-between text-xs font-medium text-[#63716E]">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#0E4D41]" />
                        Take-home {netSharePct.toFixed(0)}%
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#35BFA3]" />
                        Tax {statSharePct.toFixed(0)}%
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#F8C947]" />
                        Other {otherDeductPct.toFixed(0)}%
                      </span>
                    </div>
                  </div>

                  {/* Spacious Breakdown Summary */}
                  <div className="space-y-2.5 pt-3 border-t border-[#E4F2D3] text-[13px]">
                    <div className="flex items-center justify-between">
                      <span className="text-[#63716E]">Base Salary &amp; Allowances</span>
                      <span className="font-semibold text-[#203430] tabular-nums">
                        ${(baseSalary + totalStandardAllowances).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#63716E]">Overtime &amp; Incentives</span>
                      <span className={cn("font-semibold tabular-nums", overtimeAmount + incentiveAmount > 0 ? "text-[#0E4D41]" : "text-[#63716E]")}>
                        {overtimeAmount + incentiveAmount > 0
                          ? `+$${(overtimeAmount + incentiveAmount).toLocaleString()}`
                          : "$0"}
                      </span>
                    </div>
                    {(totalArrears > 0 || totalCustomReimbursements > 0) && (
                      <div className="flex items-center justify-between">
                        <span className="text-[#63716E]">Medical Claims &amp; Arrears</span>
                        <span className="font-semibold text-[#0E4D41] tabular-nums">
                          +${(totalArrears + totalCustomReimbursements).toLocaleString()}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-2.5 border-t border-[#E4F2D3] text-[14px] font-bold">
                      <span className="text-[#203430]">Total Gross Earnings</span>
                      <span className="text-[#0E4D41] tabular-nums">${grossEarnings.toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-[#E4F2D3] text-[13px]">
                    <div className="flex items-center justify-between">
                      <span className="text-[#63716E]">Taxes &amp; Statutory</span>
                      <span className="font-semibold text-[#203430] tabular-nums">
                        -${totalStatutoryDeductions.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#63716E]">Late &amp; Attendance</span>
                      <span className="font-semibold text-[#203430] tabular-nums">
                        -${totalAttendanceDeductions.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#63716E]">Loans &amp; Other</span>
                      <span className="font-semibold text-[#203430] tabular-nums">
                        -${(loanInstallment + totalCustomDeductions).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-2.5 border-t border-[#E4F2D3] text-[14px] font-bold">
                      <span className="text-[#203430]">Total Deductions</span>
                      <span className="text-[#203430] tabular-nums">-${totalAllDeductions.toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-white/85 border border-[#E4F2D3] px-4 py-3 text-xs text-[#63716E] flex items-center justify-between">
                        <span>Tax withheld</span>
                    <strong className="text-[#0E4D41] tabular-nums">{taxRatePct.toFixed(1)}%</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4. FOOTER ACTIONS */}
          <div className="px-5 sm:px-6 py-4 border-t border-[#EBECEB] bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="text-[12px] text-[#63716E]">
              {!canEdit ? (
                <span>
                  {hasPayrollAccess
                    ? `${period} is locked while HR reviews it or after it is paid`
                    : "View only. Finance prepares each payslip."}
                </span>
              ) : (
                <span>Check earnings, attendance, and deductions, then mark this payslip ready</span>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-xl text-xs font-bold text-[#203430] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] transition-colors cursor-pointer shadow-2xs"
              >
                {isPage ? "Back to people" : "Close"}
              </button>
              {isPage && nextPerson && onNext && (
                <button
                  type="button"
                  onClick={onNext}
                  className="h-9 px-4 rounded-xl text-xs font-bold text-[#0E4D41] bg-[#E4F2D3] hover:bg-[#D8ECBE] transition-colors cursor-pointer"
                >
                  Next: {nextPerson.name}
                </button>
              )}

              {isEditing && canEdit && (
                <>
                  <button
                    type="button"
                    onClick={handleSaveDraftClick}
                    className="h-9 px-4 rounded-xl text-xs font-bold text-[#203430] bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] transition-colors cursor-pointer shadow-2xs"
                  >
                    Save for later
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowConfirmFinalize(true)}
                    className="h-9 px-5 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] transition-colors shadow-2xs cursor-pointer flex items-center gap-1.5"
                  >
                    <CheckCircle className="h-4 w-4" />
                    <span>Mark as ready</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* CONFIRM FINALIZATION OVERLAY */}
          {showConfirmFinalize && (
            <div className={`${isPage ? "fixed" : "absolute"} inset-0 bg-[#203430]/35 backdrop-blur-xs flex items-center justify-center p-4 z-40 animate-in fade-in`}>
              <div className="bg-white rounded-2xl border border-[#EBECEB] shadow-2xl p-6 max-w-md w-full text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center mx-auto">
                  <CheckCircle className="h-6 w-6" />
                </div>
                <div>
                  <h4 className="text-[18px] font-bold text-[#203430]">Mark this payslip as ready?</h4>
                  <p className="text-xs text-[#63716E] mt-1">
                    Confirm the numbers for <strong>{employee.name}</strong> ({period}). Payment happens later, after HR approves the month.
                  </p>
                </div>

                <div className="bg-[#F7F7F7] rounded-xl p-4 text-xs space-y-2 text-left border border-[#EBECEB]">
                  <div className="flex justify-between">
                    <span className="text-[#63716E]">Employee ID</span>
                    <span className="font-semibold text-[#203430]">{employee.id}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#63716E]">Gross Compensation</span>
                    <span className="font-semibold text-[#203430] tabular-nums">${grossEarnings.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#63716E]">Total Deductions</span>
                    <span className="font-semibold text-[#203430] tabular-nums">-${totalAllDeductions.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#EBECEB] pt-2">
                    <span className="font-bold text-[#203430]">Net Payable</span>
                    <span className="font-bold text-[#0E4D41] text-[15px] tabular-nums">${netPayable.toLocaleString()}</span>
                  </div>
                </div>

                <div className="flex items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowConfirmFinalize(false)}
                    className="h-9 px-4 text-xs font-bold text-[#203430] bg-white hover:bg-[#F7F7F7] border border-[#E5E6E6] rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmFinalizeClick}
                    className="h-9 px-5 text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] rounded-xl cursor-pointer shadow-2xs"
                  >
                    Yes, mark as ready
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {!onPreviewPayslip && (
        <PayslipModal
          isOpen={isPayslipOpen}
          onClose={() => setIsPayslipOpen(false)}
          employee={isFinalizedOrPaid ? employee : currentModalRecord}
          period={period}
        />
      )}
    </>
  );
}
