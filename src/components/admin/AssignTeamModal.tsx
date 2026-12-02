import * as React from "react";
import { createPortal } from "react-dom";
import { Check, Lock, Search, ShieldCheck, Users, X } from "lucide-react";
import { cn } from "@/src/lib/utils";
import type { Employee } from "../../lib/db";
import { canLeadOutrankMember, getOrgRole } from "../../lib/rbac";
import {
  assignTeamMembersToLeader,
  UserGovernanceRecord,
  wouldCreateReportingCycle,
} from "../../lib/auditLog";

interface AssignTeamModalProps {
  isOpen: boolean;
  leader: Employee | null;
  employees: Employee[];
  governanceMap: Record<string, UserGovernanceRecord>;
  actorName: string;
  actorRole: string;
  onClose: () => void;
  onSaved: (
    nextMap: Record<string, UserGovernanceRecord>,
    selectedCount: number
  ) => void;
}

export function AssignTeamModal({
  isOpen,
  leader,
  employees,
  governanceMap,
  actorName,
  actorRole,
  onClose,
  onSaved,
}: AssignTeamModalProps) {
  const [search, setSearch] = React.useState("");
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen || !leader) return;
    setSearch("");
    setErrorMsg(null);
    const currentDirect = employees
      .filter(
        (e) =>
          e.id !== leader.id &&
          governanceMap[e.id]?.reportsToEmployeeId === leader.id
      )
      .map((e) => e.id);
    setSelectedIds(currentDirect);
  }, [isOpen, leader, employees, governanceMap]);

  if (!isOpen || !leader) return null;

  const leaderRoleId = governanceMap[leader.id]?.assignedRoleId ?? "employee";
  const leaderRole = getOrgRole(leaderRoleId);

  const q = search.trim().toLowerCase();
  const candidates = employees.filter((emp) => {
    if (emp.id === leader.id) return false;
    if (!q) return true;
    const rLabel = getOrgRole(governanceMap[emp.id]?.assignedRoleId).label;
    return (
      emp.name.toLowerCase().includes(q) ||
      emp.id.toLowerCase().includes(q) ||
      emp.dept.toLowerCase().includes(q) ||
      rLabel.toLowerCase().includes(q)
    );
  });

  const eligibleList: Employee[] = [];
  const lockedList: { emp: Employee; reason: string }[] = [];

  candidates.forEach((emp) => {
    const memberRoleId = governanceMap[emp.id]?.assignedRoleId ?? "employee";
    const rankCheck = canLeadOutrankMember(leaderRoleId, memberRoleId);
    if (!rankCheck.allowed) {
      lockedList.push({
        emp,
        reason: rankCheck.reason || "Higher or equal role",
      });
      return;
    }
    if (wouldCreateReportingCycle(emp.id, leader.id, governanceMap)) {
      lockedList.push({
        emp,
        reason: `Currently supervises ${leader.name}`,
      });
      return;
    }
    eligibleList.push(emp);
  });

  const toggleMember = (id: string) => {
    setErrorMsg(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSave = () => {
    const res = assignTeamMembersToLeader(
      leader,
      selectedIds,
      actorName,
      actorRole
    );
    if (!res.ok) {
      setErrorMsg(res.error || "Could not save team assignment.");
      return;
    }
    onSaved(res.map, selectedIds.length);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 backdrop-blur-[2px] animate-in fade-in duration-150">
      <div className="w-full sm:max-w-[540px] max-h-[88vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-100 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={leader.avatar}
              alt={leader.name}
              className="h-10 w-10 rounded-full object-cover border border-slate-200 shrink-0"
            />
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold text-[#203430] truncate">
                Assign Team to {leader.name}
              </h3>
              <p className="text-[11px] text-[#63716E] truncate">
                {leaderRole.label} · Only staff below this level can be assigned
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Assign Team modal"
            className="h-8 w-8 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Info */}
        <div className="px-4 sm:px-5 pt-3 pb-2 space-y-2.5 border-b border-slate-100 bg-[#FAFBFA]">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff by name, department, or role..."
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-white border border-slate-200 text-xs text-[#203430] focus:outline-none focus:border-[#0E4D41]"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#63716E]">
            <span className="inline-flex items-center gap-1 font-semibold text-[#0E4D41]">
              <Users className="h-3.5 w-3.5 text-[#0E4D41]" />
              {selectedIds.length} member(s) selected
            </span>
            <span>Higher roles locked automatically</span>
          </div>
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-semibold text-[#0E4D41]">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Member List */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3 space-y-4">
          {/* Eligible Section */}
          <div className="space-y-1.5">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#63716E]">
              Eligible Staff ({eligibleList.length})
            </p>
            {eligibleList.length === 0 ? (
              <p className="text-xs text-[#63716E] py-3 text-center bg-slate-50 rounded-xl">
                No eligible staff match your search.
              </p>
            ) : (
              eligibleList.map((emp) => {
                const checked = selectedIds.includes(emp.id);
                const empRole = getOrgRole(governanceMap[emp.id]?.assignedRoleId);
                const currentHeadId = governanceMap[emp.id]?.reportsToEmployeeId;
                const currentHead =
                  currentHeadId && currentHeadId !== leader.id
                    ? employees.find((e) => e.id === currentHeadId)?.name
                    : null;

                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => toggleMember(emp.id)}
                    className={cn(
                      "w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border text-left transition-all cursor-pointer",
                      checked
                        ? "border-[#0E4D41]/50 bg-[#F7F9F8]"
                        : "border-slate-100 bg-white hover:bg-slate-50"
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={cn(
                          "h-4.5 w-4.5 rounded-md flex items-center justify-center shrink-0 border",
                          checked
                            ? "bg-[#0E4D41] border-[#0E4D41] text-white"
                            : "border-slate-300 bg-white"
                        )}
                      >
                        {checked && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                      <img
                        src={emp.avatar}
                        alt={emp.name}
                        className="h-8 w-8 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#203430] truncate">
                          {emp.name}
                        </p>
                        <p className="text-[10.5px] text-[#63716E] truncate">
                          {empRole.label} · {emp.dept}
                          {currentHead ? ` · Reports to ${currentHead}` : ""}
                        </p>
                      </div>
                    </div>
                    {checked && (
                      <span className="px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold shrink-0">
                        In Team
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Locked Higher-Ranking Staff Section */}
          {lockedList.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Lock className="h-3 w-3" />
                <span>Cannot Report to {leaderRole.label} ({lockedList.length})</span>
              </p>
              <div className="space-y-1.5">
                {lockedList.map(({ emp, reason }) => {
                  const empRole = getOrgRole(governanceMap[emp.id]?.assignedRoleId);
                  return (
                    <div
                      key={emp.id}
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-slate-100 bg-slate-50/70 opacity-75"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <img
                          src={emp.avatar}
                          alt={emp.name}
                          className="h-7 w-7 rounded-full object-cover shrink-0 grayscale-[30%]"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-600 truncate">
                            {emp.name} ({empRole.label})
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">{reason}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-100 bg-white flex items-center justify-between gap-2">
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[#63716E]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#0E4D41]" />
            Updates Team Lead visibility immediately
          </span>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="h-9 px-4 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold cursor-pointer shadow-2xs"
            >
              Save Team ({selectedIds.length})
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
