import * as React from "react";
import {
  X,
  Users,
  Building,
  CheckCircle,
  Calendar,
  Layers,
  Check,
  Search,
} from "lucide-react";
import { Employee, PayStructure } from "../../lib/db";
import { cn } from "../../lib/utils";

export interface AssignStructureModalProps {
  isOpen: boolean;
  onClose: () => void;
  structure: PayStructure | null;
  allStructures?: PayStructure[];
  employees: Employee[];
  onApplyAssignment: (
    structureId: string,
    assignedEmployeeIds: string[],
    assignedDepartments: string[],
    effectiveDate: string
  ) => void;
  presentation?: "modal" | "page";
}

export function AssignStructureModal({
  isOpen,
  onClose,
  structure,
  allStructures = [],
  employees,
  onApplyAssignment,
  presentation = "modal",
}: AssignStructureModalProps) {
  const isPage = presentation === "page";
  const [scopeType, setScopeType] = React.useState<"department" | "employees">("employees");
  const [selectedDept, setSelectedDept] = React.useState<string>("All");
  const [selectedEmpIds, setSelectedEmpIds] = React.useState<string[]>(
    structure?.assignedEmployeeIds || []
  );
  const [effectiveDate, setEffectiveDate] = React.useState(
    structure?.effectiveDate || "01 Jan 2035"
  );
  const [searchTerm, setSearchTerm] = React.useState("");

  // Reset modal state cleanly whenever opened for a structure
  React.useEffect(() => {
    if (!isOpen || !structure) return;
    setSelectedEmpIds(structure.assignedEmployeeIds || []);
    setEffectiveDate(structure.effectiveDate || "01 Jan 2035");
    setSearchTerm("");
    setScopeType(
      structure.assignedDepartments && structure.assignedDepartments.length > 0
        ? "department"
        : "employees"
    );
    setSelectedDept(structure.assignedDepartments?.[0] || "All");
  }, [isOpen, structure?.id]);

  // Unique departments from actual employee records
  const availableDepts = React.useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (e.dept) set.add(e.dept);
    });
    return Array.from(set).sort();
  }, [employees]);

  // Map each employee ID to any OTHER structure they currently belong to
  const existingStructureByEmp = React.useMemo(() => {
    const map = new Map<string, string>();
    allStructures.forEach((s) => {
      if (s.id === structure?.id) return;
      (s.assignedEmployeeIds || []).forEach((empId) => {
        map.set(empId, s.name);
      });
    });
    return map;
  }, [allStructures, structure?.id]);

  if (!isOpen || !structure) return null;

  const fixedAllowancesTotal = (structure.earnings || [])
    .filter((e) => e.id !== "comp-base" && e.type === "fixed")
    .reduce((sum, e) => sum + (e.defaultAmount || 0), 0);
  const extraAllowanceCount = Math.max(0, (structure.earnings?.length || 1) - 1);

  const handleDeptSelect = (dept: string) => {
    setSelectedDept(dept);
    if (dept === "All") {
      setSelectedEmpIds(employees.map((e) => e.id));
    } else {
      setSelectedEmpIds(employees.filter((e) => e.dept === dept).map((e) => e.id));
    }
  };

  const handleToggleEmployee = (id: string) => {
    setSelectedEmpIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedEmpIds.length === employees.length) {
      setSelectedEmpIds([]);
    } else {
      setSelectedEmpIds(employees.map((e) => e.id));
    }
  };

  const filteredEmployees = (employees || []).filter((e) => {
    if (!e) return false;
    const q = (searchTerm || "").toLowerCase();
    const name = String(e.name || "").toLowerCase();
    const id = String(e.id || "").toLowerCase();
    const dept = String(e.dept || "").toLowerCase();
    return name.includes(q) || id.includes(q) || dept.includes(q);
  });

  const handleApply = () => {
    const depts = scopeType === "department" && selectedDept !== "All" ? [selectedDept] : [];
    onApplyAssignment(structure.id, selectedEmpIds, depts, effectiveDate);
    onClose();
  };

  return (
    <div
      className={
        isPage
          ? "w-full"
          : "fixed inset-0 bg-[#161c1a]/60 backdrop-blur-[3px] z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      }
      onClick={isPage ? undefined : onClose}
      role={isPage ? undefined : "dialog"}
      aria-modal={isPage ? undefined : true}
      aria-label="Assign Pay Structure"
    >
      <div
        className={
          isPage
            ? "bg-white w-full rounded-[16px] shadow-sm flex flex-col overflow-hidden border border-[#EBECEB] select-none"
            : "bg-white w-full max-w-[640px] max-h-[92dvh] sm:max-h-[90vh] rounded-t-2xl sm:rounded-[18px] shadow-2xl flex flex-col overflow-hidden border border-[#EBECEB] select-none"
        }
        onClick={(e) => e.stopPropagation()}
      >
        {!isPage && (
          <div className="sm:hidden flex justify-center pt-2 pb-0.5 bg-white shrink-0">
            <div className="h-1 w-9 rounded-full bg-slate-200" />
          </div>
        )}

        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#EBECEB] flex items-center justify-between gap-2 shrink-0 bg-white">
          <div className="min-w-0">
            <h3 className="font-display text-[17px] font-bold text-[#203430] tracking-[-0.02em] leading-tight truncate">
              Assign Pay Structure
            </h3>
            <p className="text-xs text-[#63716E] mt-0.5 truncate">
              Enroll workforce members into the selected compensation template
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#63716E] hover:text-[#203430] hover:bg-[#F7F7F7] transition-colors cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto overflow-x-hidden space-y-4 text-left flex-1 min-h-0">
          {/* Selected Pay Structure Context Banner */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
              Selected Pay Structure *
            </span>
            <div className="rounded-xl border border-[#E4F2D3] bg-[#F8FCF3] p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                  <Layers className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#203430] truncate">
                      {structure.name}
                    </span>
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded-full text-[10px] font-bold",
                        structure.status === "Active"
                          ? "bg-[#E4F2D3] text-[#0E4D41]"
                          : "bg-slate-200 text-slate-700"
                      )}
                    >
                      {structure.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#63716E] truncate mt-0.5">
                    {structure.applicableScope || "Organization-Wide"} · {extraAllowanceCount}{" "}
                    {extraAllowanceCount === 1 ? "allowance" : "allowances"} ·{" "}
                    {structure.deductions?.length || 0} deductions
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-[#DCE2E0] text-xs font-bold text-[#0E4D41] shrink-0 tabular-nums">
                {fixedAllowancesTotal > 0 ? `+$${fixedAllowancesTotal.toLocaleString()}/mo` : "Base Only"}
              </span>
            </div>
          </div>

          {/* Scope Selector */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
              Assignment Scope
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setScopeType("department")}
                className={cn(
                  "p-3 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer",
                  scopeType === "department"
                    ? "bg-[#F8FCF3] border-[#0E4D41] text-[#0E4D41] shadow-2xs"
                    : "bg-[#FAFBFB] border-[#EBECEB] text-[#203430] hover:bg-white"
                )}
              >
                <Building className="h-4 w-4 text-[#0E4D41] shrink-0" />
                <div>
                  <p className="text-xs font-bold leading-tight">By Department</p>
                  <p className="text-[10.5px] text-[#63716E] leading-tight mt-0.5">
                    Assign all staff in division
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setScopeType("employees")}
                className={cn(
                  "p-3 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer",
                  scopeType === "employees"
                    ? "bg-[#F8FCF3] border-[#0E4D41] text-[#0E4D41] shadow-2xs"
                    : "bg-[#FAFBFB] border-[#EBECEB] text-[#203430] hover:bg-white"
                )}
              >
                <Users className="h-4 w-4 text-[#0E4D41] shrink-0" />
                <div>
                  <p className="text-xs font-bold leading-tight">Selected Employees</p>
                  <p className="text-[10.5px] text-[#63716E] leading-tight mt-0.5">
                    Selective person assignment
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Department Dropdown if By Department */}
          {scopeType === "department" && (
            <div className="space-y-1.5 animate-in fade-in">
              <label className="text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
                Target Department
              </label>
              <select
                value={selectedDept}
                onChange={(e) => handleDeptSelect(e.target.value)}
                className="w-full h-9.5 px-3 text-xs font-medium bg-[#FAFBFB] border border-[#DCE2E0] rounded-xl outline-none focus:border-[#0E4D41]"
              >
                <option value="All">All Departments ({employees.length} Staff)</option>
                {availableDepts.map((d) => (
                  <option key={d} value={d}>
                    {d} ({employees.filter((e) => e.dept === d).length} Staff)
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Effective Date */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
              Effective Date
            </label>
            <div className="flex items-center gap-2 bg-[#FAFBFB] px-3 h-9.5 rounded-xl border border-[#DCE2E0] focus-within:border-[#0E4D41]">
              <Calendar className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
              <input
                type="text"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                placeholder="e.g. 01 Jan 2035"
                className="bg-transparent text-xs text-[#203430] w-full outline-none font-medium"
              />
            </div>
          </div>

          {/* Employee Selection List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#203430]">
                Assigned Staff ({selectedEmpIds.length} of {employees.length})
              </span>
              <button
                type="button"
                onClick={handleSelectAll}
                className="text-[11px] font-bold text-[#0E4D41] hover:underline cursor-pointer"
              >
                {selectedEmpIds.length === employees.length ? "Deselect All" : "Select All"}
              </button>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#63716E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search staff by name, ID or department..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-9 pl-8.5 pr-3 text-xs bg-[#FAFBFB] rounded-xl border border-[#DCE2E0] focus:border-[#0E4D41] outline-none"
              />
            </div>

            <div className="max-h-52 overflow-y-auto space-y-1.5 border border-[#EBECEB] rounded-xl p-2 bg-white">
              {filteredEmployees.map((emp) => {
                const isSelected = selectedEmpIds.includes(emp.id);
                const otherPlan = existingStructureByEmp.get(emp.id);
                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => handleToggleEmployee(emp.id)}
                    className={cn(
                      "w-full text-left flex items-center justify-between p-2 rounded-xl border cursor-pointer transition-colors text-xs",
                      isSelected
                        ? "bg-[#F8FCF3] border-[#35BFA3]/50 text-[#0E4D41]"
                        : "border-transparent hover:bg-[#FAFBFB] text-[#203430]"
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={emp.avatar}
                        alt={emp.name}
                        className="h-7 w-7 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold truncate">{emp.name}</p>
                          {otherPlan && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9.5px] font-medium text-[#63716E] truncate max-w-[140px]">
                              In: {otherPlan}
                            </span>
                          )}
                        </div>
                        <p className="text-[10.5px] text-[#63716E] truncate">
                          {emp.id} · {emp.dept}
                        </p>
                      </div>
                    </div>

                    <span
                      className={cn(
                        "h-4.5 w-4.5 rounded-md border flex items-center justify-center shrink-0 transition-colors",
                        isSelected
                          ? "bg-[#0E4D41] border-[#0E4D41] text-white"
                          : "bg-white border-[#DCE2E0]"
                      )}
                    >
                      {isSelected && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Safety Notice */}
          <div className="bg-[#FAFBFB] rounded-xl p-3 border border-[#EBECEB] flex items-start gap-2.5 text-xs text-[#63716E]">
            <CheckCircle className="h-4 w-4 text-[#0E4D41] shrink-0 mt-0.5" />
            <p className="text-[11px] leading-relaxed">
              Applying <strong className="text-[#203430]">{structure.name}</strong> sets
              recurring allowance eligibility for selected staff while preserving individual
              contractual base salary rates.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9.5 px-4 rounded-xl border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] hover:bg-[#F7F9F8] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="h-9.5 px-5 rounded-xl text-xs font-bold text-white bg-[#0E4D41] hover:bg-[#0B3C32] transition-colors shadow-2xs cursor-pointer whitespace-nowrap tabular-nums"
          >
            Apply to {selectedEmpIds.length} Staff
          </button>
        </div>
      </div>
    </div>
  );
}
