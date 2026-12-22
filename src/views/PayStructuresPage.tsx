import * as React from "react";
import { AppLayout } from "../components/layout/AppLayout";
import { PolicyRulesModal } from "../components/finance/PolicyRulesModal";
import {
  getCollection,
  saveCollection,
  PayStructure,
  Employee,
  EmployeeCompensationOverride,
} from "../lib/db";
import {
  Search,
  Plus,
  Edit3,
  CheckCircle2,
  Users,
  SlidersHorizontal,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  Copy,
  Lock,
  Building2,
  Laptop,
  Layers,
  Briefcase,
  Sparkles,
  Check,
} from "lucide-react";
import { cn } from "../lib/utils";
import { AssignStructureModal } from "../components/payroll/AssignStructureModal";
import { EmployeeOverrideModal } from "../components/payroll/EmployeeOverrideModal";
import {
  PayStructureEditor,
  PaycheckPreviewPanel,
  computeStructurePreview,
} from "../components/payroll/PayStructureEditor";
import { useAuth } from "../context/AuthContext";
import { getOwnEmployeeId } from "../lib/finance";
import { logAudit } from "../lib/audit";
import { TAX_COMPONENT_ID } from "../lib/tax";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";

function getStructureIcon(scope: string) {
  const s = (scope || "").toLowerCase();
  if (s.includes("design") || s.includes("tech") || s.includes("r&d")) return Laptop;
  if (s.includes("operations") || s.includes("field")) return Layers;
  if (s.includes("customer") || s.includes("service") || s.includes("support")) return Briefcase;
  return Building2;
}

export default function PayStructuresPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user } = useAuth();
  const ownEmployeeId = getOwnEmployeeId(user?.roleId);

  const [structures, setStructures] = React.useState<PayStructure[]>(() =>
    getCollection<PayStructure[]>("db_pay_structures", [])
  );
  const [employees] = React.useState<Employee[]>(() =>
    getCollection<Employee[]>("db_employees", [])
  );
  const [overrides, setOverrides] = React.useState<EmployeeCompensationOverride[]>(() =>
    getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", [])
  );

  // Navigation & Filter State
  const [selectedStructureId, setSelectedStructureId] = React.useState<string | null>(null);
  const [openViewSections, setOpenViewSections] = React.useState({
    earnings: true,
    deductions: false,
    staff: false,
  });
  const [searchTerm, setSearchTerm] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"All" | "Active" | "Inactive">("All");

  // Modal Create / Duplicate & Dedicated Edit State
  const [builderModalOpen, setBuilderModalOpen] = React.useState(false);
  const [duplicateDraft, setDuplicateDraft] = React.useState<PayStructure | null>(null);
  const [isEditingStructure, setIsEditingStructure] = React.useState(false);

  const [justCreatedId, setJustCreatedId] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const [sampleBaseSalary, setSampleBaseSalary] = React.useState<number>(3500);

  const [isAssignModalOpen, setIsAssignModalOpen] = React.useState(false);
  const [isOverrideModalOpen, setIsOverrideModalOpen] = React.useState(false);
  const [showPoliciesModal, setShowPoliciesModal] = React.useState(false);
  const [selectedEmployeeForOverride, setSelectedEmployeeForOverride] = React.useState<Employee | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  React.useEffect(() => {
    const handleDbUpdate = () => {
      setStructures(getCollection<PayStructure[]>("db_pay_structures", []));
      setOverrides(getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", []));
    };
    window.addEventListener("db_updated", handleDbUpdate);
    window.addEventListener("storage", handleDbUpdate);
    return () => {
      window.removeEventListener("db_updated", handleDbUpdate);
      window.removeEventListener("storage", handleDbUpdate);
    };
  }, []);

  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const selectedStructure = React.useMemo(
    () => (selectedStructureId ? structures.find((s) => s.id === selectedStructureId) || null : null),
    [structures, selectedStructureId]
  );

  React.useEffect(() => {
    setIsEditingStructure(false);
    setOpenViewSections({ earnings: true, deductions: false, staff: false });
    if (!selectedStructure) return;
    const baseComp = selectedStructure.earnings?.find((e) => e.id === "comp-base");
    setSampleBaseSalary(baseComp?.defaultAmount && baseComp.defaultAmount > 0 ? baseComp.defaultAmount : 3500);
  }, [selectedStructure?.id]);

  const filteredStructures = React.useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return structures.filter((s) => {
      if (statusFilter !== "All" && s.status !== statusFilter) return false;
      if (!q) return true;
      const name = String(s?.name || "").toLowerCase();
      const scope = String(s?.applicableScope || "").toLowerCase();
      const desc = String(s?.description || "").toLowerCase();
      return name.includes(q) || scope.includes(q) || desc.includes(q);
    });
  }, [structures, searchTerm, statusFilter]);

  const assignedEmployees = React.useMemo(() => {
    if (!selectedStructure || !Array.isArray(selectedStructure.assignedEmployeeIds)) return [];
    return employees.filter((e) => e?.id && selectedStructure.assignedEmployeeIds.includes(e.id));
  }, [selectedStructure, employees]);

  const totalEnrolledStaff = React.useMemo(() => {
    const set = new Set<string>();
    structures.forEach((s) => (s.assignedEmployeeIds || []).forEach((id) => set.add(id)));
    return set.size;
  }, [structures]);

  const handleSaveEditedStructure = (updated: PayStructure) => {
    const next = structures.map((s) => (s.id === updated.id ? updated : s));
    setStructures(next);
    saveCollection("db_pay_structures", next);
    logAudit({
      module: "Compensation",
      action: "Updated Pay Structure",
      target: updated.name,
      note: `${updated.earnings.length} earnings, ${updated.deductions.length} deductions`,
    });
    setIsEditingStructure(false);
    showToast(`Saved updates to "${updated.name}"`);
  };

  const handleSaveCreatedStructure = (saved: PayStructure) => {
    const next = [...structures, saved];
    setStructures(next);
    saveCollection("db_pay_structures", next);
    logAudit({
      module: "Compensation",
      action: duplicateDraft ? "Duplicated Pay Structure" : "Created Pay Structure",
      target: saved.name,
      note: `Scope: ${saved.applicableScope}`,
    });
    setBuilderModalOpen(false);
    setDuplicateDraft(null);
    setSelectedStructureId(saved.id);
    setJustCreatedId(saved.id);
    showToast(`Created "${saved.name}"`);
  };

  const handleDuplicateStructure = (source: PayStructure) => {
    setDuplicateDraft({
      ...JSON.parse(JSON.stringify(source)),
      id: `STRUC-00${Date.now().toString().slice(-3)}`,
      name: `${source.name} (Copy)`,
      assignedEmployeeIds: [],
      assignedDepartments: [],
    });
    setBuilderModalOpen(true);
  };

  const handleApplyAssignment = (
    structureId: string,
    assignedEmployeeIds: string[],
    assignedDepartments: string[],
    effectiveDate: string
  ) => {
    const next = structures.map((s) =>
      s.id === structureId
        ? { ...s, assignedEmployeeIds, assignedDepartments, effectiveDate }
        : s
    );
    setStructures(next);
    saveCollection("db_pay_structures", next);
    logAudit({
      module: "Compensation",
      action: "Assigned Staff to Structure",
      target: selectedStructure?.name || structureId,
      note: `${assignedEmployeeIds.length} employee(s) enrolled`,
    });
    showToast(`Updated enrollment (${assignedEmployeeIds.length} staff enrolled)`);
  };

  const handleSaveOverride = (newOverride: EmployeeCompensationOverride) => {
    const filtered = overrides.filter(
      (o) => !(o.employeeId === newOverride.employeeId && o.structureId === newOverride.structureId)
    );
    const next = [...filtered, newOverride];
    setOverrides(next);
    saveCollection("db_comp_overrides", next);
    logAudit({
      module: "Compensation",
      action: "Saved Employee Pay Override",
      target: selectedEmployeeForOverride?.name || newOverride.employeeId,
      note: `Structure ${newOverride.structureId}`,
    });
    showToast(`Saved custom allowances for ${selectedEmployeeForOverride?.name || "employee"}`);
  };

  const availableDepts = React.useMemo(
    () => Array.from(new Set(employees.map((e) => e.dept).filter(Boolean))).sort(),
    [employees]
  );

  // ============================================================================
  // RENDER
  // ============================================================================
  const content = (
    <div className="space-y-6 pb-20 lg:pb-8 text-left">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 rounded-xl bg-[#0E4D41] text-white px-4 py-3 shadow-xl flex items-center gap-2 text-xs font-semibold animate-in fade-in slide-in-from-bottom-2">
          <CheckCircle2 className="h-4 w-4 text-[#E4F2D3] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {!selectedStructure ? (
        /* =====================================================================
           LANDING DIRECTORY: CLEAN ENTERPRISE TEMPLATES OVERVIEW
           ===================================================================== */
        <div className="space-y-5">
          {/* Toolbar */}
          <div className="rounded-xl border border-[#E5E8E7] bg-white p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="h-4 w-4 text-[#63716E] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search pay structures or departments..."
                  className="w-full h-9.5 pl-9.5 pr-3.5 bg-[#FAFBFB] focus:bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-lg text-[13px] text-[#111C19] outline-none transition-colors"
                />
              </div>

              <div className="inline-flex items-center rounded-lg bg-[#F4F6F5] p-0.5">
                {(["All", "Active", "Inactive"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={cn(
                      "h-7.5 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer",
                      statusFilter === tab
                        ? "bg-white text-[#111C19] shadow-2xs"
                        : "text-[#63716E] hover:text-[#111C19]"
                    )}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#63716E]">
                {structures.length} templates · {totalEnrolledStaff} staff enrolled
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowPoliciesModal(true)}
                className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] bg-white hover:border-[#0E4D41] text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#0E4D41]" />
                <span>Policies & Late Formulas</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDuplicateDraft(null);
                  setBuilderModalOpen(true);
                }}
                className="h-9 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>Create Structure</span>
              </button>
            </div>
          </div>

          {/* 2-Column Clean Enterprise Cards */}
          {filteredStructures.length === 0 ? (
            <div className="rounded-xl border border-[#E5E8E7] bg-white p-12 text-center space-y-3">
              <h3 className="text-sm font-semibold text-[#111C19]">No pay structures found</h3>
              <p className="text-xs text-[#63716E] max-w-md mx-auto">
                Adjust your search filter or create a new salary template.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchTerm("");
                  setStatusFilter("All");
                }}
                className="h-8.5 px-4 rounded-lg border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredStructures.map((structure) => {
                const StructureIcon = getStructureIcon(structure.applicableScope);
                const preview = computeStructurePreview(
                  structure.earnings || [],
                  structure.deductions || [],
                  3500
                );
                const extraAllowances = (structure.earnings || []).filter(
                  (e) => e.id !== "comp-base"
                );
                const enrolled = (structure.assignedEmployeeIds || [])
                  .map((id) => empById.get(id))
                  .filter(Boolean) as Employee[];

                return (
                  <div
                    key={structure.id}
                    className="rounded-2xl border border-[#E5E8E7] bg-white p-5 shadow-2xs hover:border-[#35BFA3] transition-all flex flex-col justify-between gap-4"
                  >
                    <div
                      onClick={() => setSelectedStructureId(structure.id)}
                      className="cursor-pointer space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-10 w-10 rounded-xl bg-[#F8FCF3] border border-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                            <StructureIcon className="h-4.5 w-4.5" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-[15px] font-bold text-[#203430] leading-snug truncate">
                              {structure.name}
                            </h3>
                            <p className="text-xs text-[#63716E] truncate mt-0.5">
                              {structure.applicableScope || "Organization-Wide"} · Eff.{" "}
                              {structure.effectiveDate}
                            </p>
                          </div>
                        </div>

                        <span
                          className={cn(
                            "px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0",
                            structure.status === "Active"
                              ? "bg-[#E4F2D3] text-[#0E4D41]"
                              : "bg-[#F4F6F5] text-[#63716E]"
                          )}
                        >
                          {structure.status}
                        </span>
                      </div>

                      <p className="text-xs text-[#63716E] leading-relaxed line-clamp-2 min-h-[34px]">
                        {structure.description}
                      </p>

                      {/* Highlighted High-Signal Metric Badges */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F8FCF3] border border-[#D4E9BF] text-xs font-bold text-[#0E4D41] tabular-nums">
                          {preview.allowancesTotal > 0
                            ? `+$${preview.allowancesTotal.toLocaleString()}/mo allowances`
                            : "Base Salary Only"}
                        </span>
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-50/80 border border-amber-200/70 text-xs font-semibold text-amber-900 tabular-nums">
                          {structure.deductions?.length || 0} deduction rules
                        </span>
                      </div>
                    </div>

                    {/* Footer */}
                    <div className="pt-3 border-t border-[#EEF1F0] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        {enrolled.length > 0 ? (
                          <div className="flex -space-x-1.5 shrink-0">
                            {enrolled.slice(0, 3).map((emp) => (
                              <img
                                key={emp.id}
                                src={emp.avatar}
                                alt={emp.name}
                                className="h-6.5 w-6.5 rounded-full object-cover ring-2 ring-white"
                              />
                            ))}
                            {enrolled.length > 3 && (
                              <span className="h-6.5 w-6.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold flex items-center justify-center ring-2 ring-white">
                                +{enrolled.length - 3}
                              </span>
                            )}
                          </div>
                        ) : (
                          <Users className="h-3.5 w-3.5 text-[#8A9491] shrink-0" />
                        )}
                        <span className="text-xs font-medium text-[#63716E] truncate">
                          {enrolled.length > 0 ? `${enrolled.length} enrolled` : "Unassigned"}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDuplicateStructure(structure);
                          }}
                          title="Duplicate pay structure"
                          aria-label={`Duplicate ${structure.name}`}
                          className="h-8.5 w-8.5 rounded-xl border border-[#DCE2E0] bg-white hover:border-[#0E4D41] text-[#63716E] hover:text-[#0E4D41] flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedStructureId(structure.id)}
                          className="h-8.5 px-3.5 rounded-xl border border-[#DCE2E0] bg-white hover:border-[#0E4D41] hover:bg-[#F8FCF3] text-xs font-bold text-[#203430] hover:text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <span>Inspect & Edit</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : isEditingStructure ? (
        <PayStructureEditor
          mode="edit"
          initialStructure={selectedStructure}
          assignedEmployeesCount={assignedEmployees.length}
          availableDepartments={availableDepts}
          onSave={handleSaveEditedStructure}
          onCancel={() => setIsEditingStructure(false)}
        />
      ) : (
        /* =====================================================================
           WORLD-CLASS VIEW PAY STRUCTURE WORKSPACE (ZOHO / DEEL / RIPPLING STYLE)
           ===================================================================== */
        <div className="space-y-5">
          {justCreatedId === selectedStructure.id && (
            <div className="rounded-xl border border-[#E4F2D3] bg-[#F8FCF3] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0E4D41]">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>
                  Structure created. Enroll employees now so upcoming payroll cycles apply these rules.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAssignModalOpen(true)}
                  className="h-8 px-3.5 rounded-lg bg-[#0E4D41] text-white text-xs font-semibold cursor-pointer"
                >
                  Assign Staff
                </button>
                <button
                  type="button"
                  onClick={() => setJustCreatedId(null)}
                  className="text-xs font-medium text-[#63716E] cursor-pointer px-2"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Clean Highlighted Plan Header Card (zero stacked extra strips) */}
          <div className="rounded-2xl border border-[#E5E8E7] bg-white p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedStructureId(null);
                  setJustCreatedId(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#63716E] hover:text-[#0E4D41] cursor-pointer transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>All Pay Structures</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDuplicateStructure(selectedStructure)}
                  className="h-9 px-3.5 rounded-xl border border-[#DCE2E0] bg-white hover:border-[#0E4D41] text-[#203430] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Copy className="h-3.5 w-3.5 text-[#63716E]" />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsAssignModalOpen(true)}
                  className="h-9 px-3.5 rounded-xl border border-[#DCE2E0] bg-white hover:border-[#0E4D41] text-[#203430] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Users className="h-3.5 w-3.5 text-[#0E4D41]" />
                  <span>Assign Staff ({assignedEmployees.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingStructure(true)}
                  className="h-9 px-4 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit Template</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1 border-t border-[#F0F2F1]">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0 mt-0.5">
                  {React.createElement(getStructureIcon(selectedStructure.applicableScope), {
                    className: "h-5 w-5",
                  })}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="font-display text-[21px] sm:text-[23px] font-bold text-[#203430] tracking-[-0.02em]">
                      {selectedStructure.name}
                    </h1>
                    <span
                      className={cn(
                        "px-2.5 py-0.5 rounded-full text-[11px] font-bold",
                        selectedStructure.status === "Active"
                          ? "bg-[#E4F2D3] text-[#0E4D41]"
                          : "bg-[#F4F6F5] text-[#63716E]"
                      )}
                    >
                      {selectedStructure.status}
                    </span>
                  </div>
                  <p className="text-xs sm:text-[13px] text-[#63716E]">
                    {selectedStructure.description}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="px-3 py-1.5 rounded-xl bg-[#FAFBFB] border border-[#EBECEB] text-xs font-semibold text-[#203430]">
                  {selectedStructure.applicableScope}
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-[#FAFBFB] border border-[#EBECEB] text-xs font-semibold text-[#63716E]">
                  Eff. {selectedStructure.effectiveDate}
                </span>
              </div>
            </div>
          </div>

          {/* Balanced 7 / 5 Collapsible Accordion Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left 7 Cols: 3 Collapsible Summary-First Accordions */}
            <div className="lg:col-span-7 space-y-3.5">
              {/* 1. Earnings & Allowances Accordion */}
              {(() => {
                const extraEarn = selectedStructure.earnings.filter((c) => c.id !== "comp-base");
                const allowancesTotal = computeStructurePreview(
                  selectedStructure.earnings,
                  selectedStructure.deductions,
                  sampleBaseSalary
                ).allowancesTotal;
                const summaryText =
                  extraEarn.length > 0
                    ? extraEarn
                        .map(
                          (c) =>
                            `${c.name.replace(" Allowance", "").replace(" Stipend", "")} (${
                              c.type === "percentage" ? `${c.percentage || 0}%` : `+$${c.defaultAmount || 0}`
                            })`
                        )
                        .join(" · ")
                    : "Contract basic salary only";

                return (
                  <div className="rounded-2xl border border-[#E5E8E7] bg-white overflow-hidden shadow-2xs">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenViewSections((prev) => ({ ...prev, earnings: !prev.earnings }))
                      }
                      className="w-full px-5 py-3.5 bg-[#F8FCF3] hover:bg-[#F2F9E9] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-[#35BFA3] shrink-0" />
                          <span className="text-xs font-bold uppercase tracking-wider text-[#0E4D41]">
                            Earnings & Allowances
                          </span>
                        </div>
                        <p className="text-xs text-[#63716E] truncate mt-1">{summaryText}</p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#E4F2D3] text-xs font-bold text-[#0E4D41] tabular-nums">
                          +${allowancesTotal.toLocaleString()}/mo
                        </span>
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 text-[#0E4D41] transition-transform duration-200",
                            openViewSections.earnings && "rotate-180"
                          )}
                        />
                      </div>
                    </button>

                    {openViewSections.earnings && (
                      <div className="border-t border-[#E4F2D3] divide-y divide-[#F0F2F1]">
                        {selectedStructure.earnings.map((comp) => {
                          const isBase = comp.id === "comp-base";
                          return (
                            <div
                              key={comp.id}
                              className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAFBFB] transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-[13.5px] font-semibold text-[#203430]">
                                    {comp.name}
                                  </span>
                                  {isBase && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F4F6F5] text-[10.5px] font-semibold text-[#63716E]">
                                      <Lock className="h-2.5 w-2.5" />
                                      Base
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[#63716E] mt-0.5">{comp.description}</p>
                              </div>

                              <div className="shrink-0 text-right tabular-nums">
                                {isBase ? (
                                  <span className="text-xs font-semibold text-[#63716E]">
                                    From Contract
                                  </span>
                                ) : comp.type === "percentage" ? (
                                  <span className="px-2.5 py-1 rounded-lg bg-[#F8FCF3] border border-[#D4E9BF] text-xs font-bold text-[#0E4D41]">
                                    {comp.percentage || 0}% of Basic
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-lg bg-[#F8FCF3] border border-[#D4E9BF] text-xs font-bold text-[#0E4D41]">
                                    +${(comp.defaultAmount || 0).toLocaleString()}/mo
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 2. Tax & Statutory Deductions Accordion */}
              {(() => {
                const dedSummary = selectedStructure.deductions
                  .map((c) => {
                    const short = c.name
                      .replace(" Contribution", "")
                      .replace(" Fund", "")
                      .replace("Payroll Withholding ", "");
                    const val =
                      c.id === TAX_COMPONENT_ID
                        ? "Auto Slab"
                        : c.type === "percentage"
                          ? `${c.percentage || 0}%`
                          : `-$${c.defaultAmount || 0}`;
                    return `${short} (${val})`;
                  })
                  .join(" · ");

                return (
                  <div className="rounded-2xl border border-[#E5E8E7] bg-white overflow-hidden shadow-2xs">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenViewSections((prev) => ({
                          ...prev,
                          deductions: !prev.deductions,
                        }))
                      }
                      className="w-full px-5 py-3.5 bg-amber-50/70 hover:bg-amber-50 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-amber-500 shrink-0" />
                          <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
                            Tax & Statutory Deductions
                          </span>
                        </div>
                        <p className="text-xs text-[#63716E] truncate mt-1">{dedSummary}</p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="px-2.5 py-0.5 rounded-full bg-white border border-amber-200 text-xs font-bold text-amber-900">
                          {selectedStructure.deductions.length} rules
                        </span>
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 text-amber-900 transition-transform duration-200",
                            openViewSections.deductions && "rotate-180"
                          )}
                        />
                      </div>
                    </button>

                    {openViewSections.deductions && (
                      <div className="border-t border-amber-200/70 divide-y divide-[#F0F2F1]">
                        {selectedStructure.deductions.map((comp) => {
                          const isMandatory = comp.id === "comp-tax" || comp.id === "comp-soc";
                          return (
                            <div
                              key={comp.id}
                              className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAFBFB] transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-[13.5px] font-semibold text-[#203430]">
                                    {comp.name}
                                  </span>
                                  {isMandatory && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F4F6F5] text-[10.5px] font-semibold text-[#63716E]">
                                      <Lock className="h-2.5 w-2.5" />
                                      Required
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[#63716E] mt-0.5">{comp.description}</p>
                              </div>

                              <span className="px-2.5 py-1 rounded-lg bg-[#FAFBFB] border border-[#EBECEB] text-xs font-bold text-[#203430] tabular-nums shrink-0">
                                {comp.id === TAX_COMPONENT_ID
                                  ? "Tax Slabs"
                                  : comp.type === "percentage"
                                    ? `${comp.percentage || 0}%`
                                    : `-$${(comp.defaultAmount || 0).toLocaleString()}/mo`}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 3. Enrolled Staff Accordion */}
              <div className="rounded-2xl border border-[#E5E8E7] bg-white overflow-hidden shadow-2xs">
                <button
                  type="button"
                  onClick={() =>
                    setOpenViewSections((prev) => ({ ...prev, staff: !prev.staff }))
                  }
                  className="w-full px-5 py-3.5 bg-white hover:bg-[#FAFBFB] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#203430] shrink-0" />
                      <span className="text-xs font-bold uppercase tracking-wider text-[#203430]">
                        Enrolled Workforce
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1 min-w-0">
                      {assignedEmployees.length > 0 && (
                        <div className="flex -space-x-1.5 shrink-0">
                          {assignedEmployees.slice(0, 3).map((emp) => (
                            <img
                              key={emp.id}
                              src={emp.avatar}
                              alt={emp.name}
                              className="h-5 w-5 rounded-full object-cover ring-1 ring-white"
                            />
                          ))}
                        </div>
                      )}
                      <p className="text-xs text-[#63716E] truncate">
                        {assignedEmployees.length > 0
                          ? assignedEmployees.map((e) => e.name).join(", ")
                          : "No employees assigned yet — click to assign"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F4F6F5] border border-[#EBECEB] text-xs font-bold text-[#203430]">
                      {assignedEmployees.length} staff
                    </span>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 text-[#63716E] transition-transform duration-200",
                        openViewSections.staff && "rotate-180 text-[#0E4D41]"
                      )}
                    />
                  </div>
                </button>

                {openViewSections.staff && (
                  <div className="border-t border-[#F0F2F1]">
                    <div className="px-5 py-2.5 bg-[#FAFBFB] border-b border-[#F0F2F1] flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#63716E]">
                        Customize individual employee allowances without creating another template
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsAssignModalOpen(true)}
                        className="h-7.5 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:border-[#0E4D41] text-xs font-bold text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Manage Staff</span>
                      </button>
                    </div>

                    {assignedEmployees.length === 0 ? (
                      <div className="p-6 text-center space-y-2">
                        <p className="text-xs text-[#63716E]">
                          No employees assigned to {selectedStructure.name} yet.
                        </p>
                        <button
                          type="button"
                          onClick={() => setIsAssignModalOpen(true)}
                          className="h-8 px-3.5 rounded-lg bg-[#0E4D41] text-white text-xs font-bold cursor-pointer"
                        >
                          Assign Employees
                        </button>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#F0F2F1]">
                        {assignedEmployees.map((emp) => {
                          const empOverride = overrides.find(
                            (o) =>
                              o.employeeId === emp.id &&
                              o.structureId === selectedStructure.id
                          );
                          return (
                            <div
                              key={emp.id}
                              className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#FAFBFB] transition-colors"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  src={emp.avatar}
                                  alt={emp.name}
                                  className="h-8 w-8 rounded-full object-cover shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-[#203430] truncate flex items-center gap-1.5">
                                    <span className="truncate">{emp.name}</span>
                                    {emp.id === ownEmployeeId && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#E4F2D3] text-[9.5px] font-bold text-[#0E4D41]">
                                        You
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[#63716E] truncate flex items-center gap-1.5">
                                    <span className="truncate">{emp.role}</span>
                                    {empOverride && (
                                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#0E4D41]">
                                        · <Check className="h-2.5 w-2.5" /> Custom Override
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedEmployeeForOverride(emp);
                                  setIsOverrideModalOpen(true);
                                }}
                                className="h-7.5 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:border-[#0E4D41] text-[11px] font-bold text-[#203430] cursor-pointer shrink-0"
                              >
                                Customize
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right 5 Cols: Sticky Monthly Pay Preview Only (perfectly balanced height!) */}
            <div className="lg:col-span-5 lg:sticky lg:top-6">
              <PaycheckPreviewPanel
                earnings={selectedStructure.earnings}
                deductions={selectedStructure.deductions}
                sampleBase={sampleBaseSalary}
                onChangeSampleBase={setSampleBaseSalary}
                onOpenPolicyRules={() => setShowPoliciesModal(true)}
                title="Monthly Pay Preview"
                subtitle="Estimated take-home at sample base"
              />
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODALS
         ===================================================================== */}
      {builderModalOpen && (
        <PayStructureEditor
          mode="create"
          initialStructure={duplicateDraft}
          availableDepartments={availableDepts}
          onSave={handleSaveCreatedStructure}
          onCancel={() => {
            setBuilderModalOpen(false);
            setDuplicateDraft(null);
          }}
        />
      )}

      <AssignStructureModal
        isOpen={isAssignModalOpen}
        onClose={() => setIsAssignModalOpen(false)}
        structure={selectedStructure}
        allStructures={structures}
        employees={employees}
        onApplyAssignment={handleApplyAssignment}
      />

      <EmployeeOverrideModal
        isOpen={isOverrideModalOpen}
        onClose={() => {
          setIsOverrideModalOpen(false);
          setSelectedEmployeeForOverride(null);
        }}
        employee={selectedEmployeeForOverride}
        structure={selectedStructure}
        existingOverride={
          selectedEmployeeForOverride && selectedStructure
            ? overrides.find(
                (o) =>
                  o.employeeId === selectedEmployeeForOverride.id &&
                  o.structureId === selectedStructure.id
              ) || null
            : null
        }
        onSaveOverride={handleSaveOverride}
      />

      {showPoliciesModal && (
        <PolicyRulesModal initialTab="late" onClose={() => setShowPoliciesModal(false)} />
      )}

      <MobileQuickActionBar
        actions={[
          {
            id: "policies",
            label: "Policies",
            onClick: () => setShowPoliciesModal(true),
            variant: "neutral",
          },
          {
            id: "create-structure",
            label: "Create Plan",
            onClick: () => {
              setDuplicateDraft(null);
              setBuilderModalOpen(true);
            },
            variant: "forest",
          },
        ]}
      />
    </div>
  );

  if (embedded) return content;

  return (
    <AppLayout
      title="Pay Structures"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Compensation", href: "/compensation" },
        { label: "Pay Structures" },
      ]}
    >
      {content}
    </AppLayout>
  );
}
