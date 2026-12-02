import * as React from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Layers, ShieldCheck, X } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { StyledSelectDropdown } from "./AdminSelectDropdowns";
import {
  ACCESS_LEVEL_META,
  ACCESS_RANK,
  AccessLevel,
  capPermissionsToParent,
  MODULE_LABELS,
  ModuleKey,
  OrgRoleDefinition,
  RolePermissions,
} from "../../lib/rbac";

const MODULE_ORDER: ModuleKey[] = [
  "profile",
  "attendance",
  "leave",
  "timesheet",
  "payroll",
  "compensation",
  "benefits",
  "employees",
  "reports",
  "roles",
  "delete",
];

const ALL_LEVELS: AccessLevel[] = ["full", "approve", "view", "own", "none"];

interface SubRoleModalProps {
  isOpen: boolean;
  editingRole: OrgRoleDefinition | null;
  allRoles: OrgRoleDefinition[];
  onClose: () => void;
  onSave: (role: OrgRoleDefinition, isNew: boolean) => void;
}

export function SubRoleModal({
  isOpen,
  editingRole,
  allRoles,
  onClose,
  onSave,
}: SubRoleModalProps) {
  const parentCandidates = React.useMemo(
    () =>
      allRoles.filter(
        (r) =>
          !r.parentRoleId &&
          r.id !== "employee" &&
          r.id !== editingRole?.id
      ),
    [allRoles, editingRole]
  );

  const [label, setLabel] = React.useState("");
  const [parentRoleId, setParentRoleId] = React.useState("hr_manager");
  const [inheritanceMode, setInheritanceMode] = React.useState<"all" | "subset">("subset");
  const [canManageTeam, setCanManageTeam] = React.useState(false);
  const [permissions, setPermissions] = React.useState<RolePermissions>({
    profile: "view",
    attendance: "view",
    leave: "view",
    timesheet: "view",
    payroll: "none",
    compensation: "none",
    benefits: "view",
    employees: "view",
    reports: "view",
    roles: "none",
    delete: "none",
  });
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (editingRole) {
      setLabel(editingRole.label);
      setParentRoleId(editingRole.parentRoleId || "hr_manager");
      setInheritanceMode(
        editingRole.inheritanceMode === "all" ? "all" : "subset"
      );
      setCanManageTeam(editingRole.canManageTeam);
      setPermissions({ ...editingRole.permissions });
    } else {
      const defParent =
        parentCandidates.find((r) => r.id === "hr_manager") || parentCandidates[0];
      setLabel("");
      setParentRoleId(defParent?.id || "hr_manager");
      setInheritanceMode("subset");
      setCanManageTeam(false);
      if (defParent) {
        setPermissions({ ...defParent.permissions });
      }
    }
  }, [isOpen, editingRole, parentCandidates]);

  if (!isOpen) return null;

  const parentRole =
    allRoles.find((r) => r.id === parentRoleId) || parentCandidates[0];

  const handleParentChange = (nextParentId: string) => {
    setParentRoleId(nextParentId);
    const nextParent = allRoles.find((r) => r.id === nextParentId);
    if (nextParent) {
      setPermissions((prev) =>
        inheritanceMode === "all"
          ? { ...nextParent.permissions }
          : capPermissionsToParent(prev, nextParent.permissions)
      );
    }
  };

  const handleInheritanceChange = (mode: "all" | "subset") => {
    setInheritanceMode(mode);
    if (mode === "all" && parentRole) {
      setPermissions({ ...parentRole.permissions });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = label.trim();
    if (!cleanName) {
      setErrorMsg("Please enter a name for this role.");
      return;
    }
    if (!parentRole) {
      setErrorMsg("Please select a parent role.");
      return;
    }

    const finalPerms =
      inheritanceMode === "all"
        ? { ...parentRole.permissions }
        : capPermissionsToParent(permissions, parentRole.permissions);

    const slug =
      editingRole?.id ||
      `${cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "")}_${Date.now().toString().slice(-4)}`;

    const nextRole: OrgRoleDefinition = {
      id: slug,
      label: cleanName,
      baseRoleId: parentRole.baseRoleId,
      parentRoleId: parentRole.id,
      inheritanceMode,
      rank: editingRole?.rank ?? Math.max(25, parentRole.rank - 15),
      canManageTeam,
      scope:
        inheritanceMode === "all"
          ? `Under ${parentRole.label} (all parent permissions)`
          : `Under ${parentRole.label} (custom subset)`,
      notes: [
        inheritanceMode === "all"
          ? `Copies all access from ${parentRole.label}`
          : `Limited access under ${parentRole.label}`,
        canManageTeam
          ? "Can supervise junior staff assigned below this level"
          : "Individual contributor under parent manager",
      ],
      permissions: finalPerms,
      isBuiltin: editingRole?.isBuiltin ?? false,
    };

    onSave(nextRole, !editingRole);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 backdrop-blur-[2px] animate-in fade-in duration-150">
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-[560px] max-h-[90vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-100 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-[#F2F6F4] text-[#0E4D41] flex items-center justify-center shrink-0">
              <Layers className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-[#203430]">
                {editingRole ? `Edit ${editingRole.label}` : "Create Associate / Assistant Role"}
              </h3>
              <p className="text-[11px] text-[#63716E]">
                Sub-roles can copy all or part of their parent role&apos;s access
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sub-role modal"
            className="h-8 w-8 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-[#0E4D41]">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-[#63716E] block mb-1">
                Role Name
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. HR Assistant or Senior Finance"
                disabled={Boolean(editingRole?.isBuiltin)}
                className="w-full h-9 px-3 rounded-xl bg-[#F8F9F8] border border-slate-200 text-xs font-semibold text-[#203430] focus:outline-none focus:border-[#0E4D41] disabled:opacity-70"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-[#63716E] block mb-1">
                Parent Role
              </label>
              <StyledSelectDropdown
                value={parentRoleId}
                onChange={handleParentChange}
                ariaLabel="Select parent role"
                disabled={Boolean(editingRole?.isBuiltin)}
                size="sm"
                variant="default"
                className="w-full"
                options={parentCandidates.map((p) => ({
                  value: p.id,
                  label: p.label,
                  subtitle: p.scope,
                }))}
              />
            </div>
          </div>

          {/* Inheritance Mode */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-[#63716E] block">
              How Should Permissions Work?
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleInheritanceChange("all")}
                className={cn(
                  "p-3 rounded-xl border text-left transition-all cursor-pointer",
                  inheritanceMode === "all"
                    ? "border-[#0E4D41] bg-[#F7F9F8] ring-1 ring-[#0E4D41]/15"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0E4D41]">
                    Same as {parentRole?.label}
                  </span>
                  {inheritanceMode === "all" && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D41]" />
                  )}
                </div>
                <p className="text-[11px] text-[#63716E] mt-0.5">
                  Copies all permissions from parent role
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleInheritanceChange("subset")}
                className={cn(
                  "p-3 rounded-xl border text-left transition-all cursor-pointer",
                  inheritanceMode === "subset"
                    ? "border-[#0E4D41] bg-[#F7F9F8] ring-1 ring-[#0E4D41]/15"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0E4D41]">
                    Limited Access (Subset)
                  </span>
                  {inheritanceMode === "subset" && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D41]" />
                  )}
                </div>
                <p className="text-[11px] text-[#63716E] mt-0.5">
                  Pick specific permissions (cannot exceed parent)
                </p>
              </button>
            </div>
          </div>

          {/* Can Manage Team Toggle */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F8F9F8] border border-slate-100">
            <div>
              <p className="text-xs font-bold text-[#203430]">
                Can Lead Team Members?
              </p>
              <p className="text-[11px] text-[#63716E]">
                Allow assigning lower-level staff to report to people in this role
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCanManageTeam((v) => !v)}
              aria-label="Toggle team lead capability"
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
                canManageTeam ? "bg-[#0E4D41]" : "bg-slate-200"
              )}
            >
              <span
                className={cn(
                  "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition",
                  canManageTeam ? "translate-x-5" : "translate-x-0"
                )}
              />
            </button>
          </div>

          {/* Permission Breakdown */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#63716E]">
                What This Role Can Do
              </span>
              <span className="text-[10.5px] text-[#63716E]">
                Capped at {parentRole?.label}&apos;s level
              </span>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
              {MODULE_ORDER.map((mod) => {
                const parentLevel = parentRole?.permissions[mod] ?? "none";
                const maxRank = ACCESS_RANK[parentLevel];
                const currentLevel =
                  inheritanceMode === "all" ? parentLevel : permissions[mod] ?? "none";
                const allowedOptions = ALL_LEVELS.filter(
                  (lvl) => ACCESS_RANK[lvl] <= maxRank
                );

                return (
                  <div
                    key={mod}
                    className="flex items-center justify-between gap-3 px-3 py-2 bg-white text-xs"
                  >
                    <span className="font-semibold text-[#203430]">
                      {MODULE_LABELS[mod]}
                    </span>
                    {inheritanceMode === "all" || allowedOptions.length <= 1 ? (
                      <span
                        className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold"
                        style={{
                          backgroundColor: ACCESS_LEVEL_META[currentLevel].bg,
                          color: ACCESS_LEVEL_META[currentLevel].color,
                        }}
                      >
                        {ACCESS_LEVEL_META[currentLevel].label}
                      </span>
                    ) : (
                      <select
                        value={currentLevel}
                        onChange={(e) =>
                          setPermissions((prev) => ({
                            ...prev,
                            [mod]: e.target.value as AccessLevel,
                          }))
                        }
                        aria-label={`Access level for ${MODULE_LABELS[mod]}`}
                        className="h-8 px-2.5 rounded-lg bg-[#F8F9F8] border border-slate-200 text-[11px] font-bold text-[#0E4D41] cursor-pointer"
                      >
                        {allowedOptions.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {ACCESS_LEVEL_META[lvl].label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-100 bg-white flex items-center justify-between gap-2">
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[#63716E]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#0E4D41]" />
            Changes save immediately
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
              type="submit"
              className="h-9 px-4 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold cursor-pointer shadow-2xs"
            >
              {editingRole ? "Save Role Changes" : "Create Sub-Role"}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}
