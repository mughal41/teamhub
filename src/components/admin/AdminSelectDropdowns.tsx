import * as React from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, ShieldCheck, UserMinus, X } from "lucide-react";
import { cn } from "@/src/lib/utils";
import type { Employee } from "../../lib/db";
import { getOrgRole } from "../../lib/rbac";
import type { UserGovernanceRecord } from "../../lib/auditLog";

export interface StyledSelectOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
}

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

function useDropdownPortal(
  triggerRef: React.RefObject<HTMLButtonElement | null>,
  menuRef: React.RefObject<HTMLDivElement | null>,
  isOpen: boolean,
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>,
  minMenuWidth = 220,
  estimatedHeight = 290
) {
  const [coords, setCoords] = React.useState<PopoverCoords>({
    top: 0,
    left: 0,
    width: minMenuWidth,
    maxHeight: estimatedHeight,
  });

  const updatePosition = React.useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(rect.width, minMenuWidth), vw - 16);

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < Math.min(200, estimatedHeight) && spaceAbove > spaceBelow;
    const availableHeight = openUp ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(160, Math.min(estimatedHeight, availableHeight));

    const top = openUp
      ? Math.max(8, rect.top - Math.min(estimatedHeight, availableHeight) - 6)
      : rect.bottom + 6;

    let left = rect.left;
    if (left + width > vw - 8) {
      left = Math.max(8, vw - width - 8);
    }
    if (left < 8) left = 8;

    setCoords({ top, left, width, maxHeight });
  }, [triggerRef, minMenuWidth, estimatedHeight]);

  React.useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  React.useEffect(() => {
    if (!isOpen) return;
    const onResize = () => updatePosition();
    const onScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [isOpen, setIsOpen, triggerRef, menuRef, updatePosition]);

  return coords;
}

export function StyledSelectDropdown({
  value,
  options,
  onChange,
  placeholder = "Select option",
  ariaLabel,
  disabled = false,
  size = "sm",
  variant = "default",
  searchable = false,
  searchPlaceholder = "Search options...",
  className,
  minMenuWidth = 230,
}: {
  value: string;
  options: StyledSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  size?: "xs" | "sm" | "md";
  variant?: "default" | "sage" | "mint";
  searchable?: boolean;
  searchPlaceholder?: string;
  className?: string;
  minMenuWidth?: number;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  const coords = useDropdownPortal(
    triggerRef,
    menuRef,
    isOpen,
    setIsOpen,
    minMenuWidth,
    310
  );

  React.useEffect(() => {
    if (!isOpen) {
      setQuery("");
    } else if (searchable) {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [isOpen, searchable]);

  const selected = options.find((o) => o.value === value);
  const q = query.trim().toLowerCase();
  const filteredOptions = React.useMemo(() => {
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subtitle && o.subtitle.toLowerCase().includes(q)) ||
        (o.badge && o.badge.toLowerCase().includes(q))
    );
  }, [options, q]);

  const heightCls =
    size === "xs"
      ? "h-8 px-2.5 text-[11px] rounded-lg"
      : size === "md"
      ? "h-10 px-3 text-xs rounded-xl"
      : "h-9 px-3 text-xs rounded-xl";

  const triggerThemeCls =
    variant === "sage"
      ? "bg-[#F8FCF3] border-[#35BFA3]/35 text-[#0E4D41] hover:bg-[#E4F2D3]/60"
      : variant === "mint"
      ? "bg-[#E4F2D3]/70 border-[#28C2A9]/40 text-[#0E4D41] hover:bg-[#E4F2D3]"
      : "bg-white border-slate-200 text-[#0E4D41] hover:border-[#35BFA3]/60 hover:bg-[#FAFCF9]";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        onClick={() => !disabled && setIsOpen((v) => !v)}
        className={cn(
          "inline-flex items-center justify-between gap-2 border font-bold transition-all cursor-pointer select-none text-left",
          heightCls,
          triggerThemeCls,
          isOpen && "border-[#28C2A9] ring-2 ring-[#28C2A9]/15 bg-white",
          disabled && "opacity-60 cursor-not-allowed bg-slate-50 text-slate-400",
          className
        )}
      >
        <span className="truncate min-w-0">
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-[#63716E] transition-transform duration-150",
            isOpen && "rotate-180 text-[#28C2A9]"
          )}
        />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
            }}
            className="fixed z-[1600] rounded-2xl bg-white border border-slate-100 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100"
          >
            {searchable && (
              <div className="p-2 border-b border-slate-100 bg-[#F8F9F8]">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[#63716E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full h-8 pl-8 pr-7 rounded-lg bg-white border border-slate-200 text-xs text-[#203430] placeholder:text-slate-400 focus:outline-none focus:border-[#28C2A9]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div
              style={{ maxHeight: coords.maxHeight - (searchable ? 50 : 0) }}
              className="overflow-y-auto p-1.5 space-y-0.5 custom-scrollbar"
            >
              {filteredOptions.length === 0 ? (
                <div className="py-5 px-3 text-center text-[11px] text-[#63716E]">
                  No matching options found.
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const isActive = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setIsOpen(false);
                      }}
                      className={cn(
                        "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer",
                        isActive
                          ? "bg-[#E4F2D3] text-[#0E4D41]"
                          : "hover:bg-[#F8FCF3] text-[#203430]"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={cn(
                              "text-xs truncate",
                              isActive ? "font-bold text-[#0E4D41]" : "font-semibold text-[#203430]"
                            )}
                          >
                            {opt.label}
                          </span>
                          {opt.badge && (
                            <span
                              className={cn(
                                "px-1.5 py-0.5 rounded-md text-[9.5px] font-bold shrink-0",
                                isActive
                                  ? "bg-white/90 text-[#0E4D41]"
                                  : "bg-slate-100 text-[#63716E]"
                              )}
                            >
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.subtitle && (
                          <p className="text-[10.5px] text-[#63716E] truncate mt-0.5">
                            {opt.subtitle}
                          </p>
                        )}
                      </div>
                      {isActive && (
                        <Check className="h-3.5 w-3.5 text-[#0E4D41] shrink-0 stroke-[2.5]" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export function ReportsToSelectDropdown({
  value,
  candidates,
  governanceMap,
  onChange,
  disabled = false,
  size = "sm",
  showPrefix = true,
  emptyLabel,
  ariaLabel,
  className,
}: {
  value: string;
  candidates: Employee[];
  governanceMap: Record<string, UserGovernanceRecord>;
  onChange: (managerId: string) => void;
  disabled?: boolean;
  size?: "xs" | "sm" | "md";
  showPrefix?: boolean;
  emptyLabel?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  const coords = useDropdownPortal(
    triggerRef,
    menuRef,
    isOpen,
    setIsOpen,
    275,
    330
  );

  React.useEffect(() => {
    if (!isOpen) {
      setQuery("");
    } else {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const selectedManager = candidates.find((c) => c.id === value);
  const selectedManagerRole = selectedManager
    ? getOrgRole(governanceMap[selectedManager.id]?.assignedRoleId).label
    : "";

  const q = query.trim().toLowerCase();
  const filteredCandidates = React.useMemo(() => {
    if (!q) return candidates;
    return candidates.filter((head) => {
      const roleLabel = getOrgRole(
        governanceMap[head.id]?.assignedRoleId
      ).label.toLowerCase();
      return (
        head.name.toLowerCase().includes(q) ||
        head.id.toLowerCase().includes(q) ||
        head.dept.toLowerCase().includes(q) ||
        roleLabel.includes(q)
      );
    });
  }, [candidates, governanceMap, q]);

  const heightCls =
    size === "xs"
      ? "h-8 px-2.5 text-[11px] rounded-lg"
      : size === "md"
      ? "h-10 px-3 text-xs rounded-xl"
      : "h-9 px-3 text-xs rounded-xl";

  const isDisabled = disabled || (candidates.length === 0 && !value);

  const displayLabel = selectedManager
    ? showPrefix
      ? `Reports to: ${selectedManager.name} (${selectedManagerRole})`
      : `${selectedManager.name} (${selectedManagerRole})`
    : emptyLabel ||
      (candidates.length === 0
        ? "Top level (no manager)"
        : showPrefix
        ? "Reports to: None"
        : "No direct manager");

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={isDisabled}
        aria-label={ariaLabel || "Select manager"}
        aria-expanded={isOpen}
        onClick={() => !isDisabled && setIsOpen((v) => !v)}
        className={cn(
          "inline-flex items-center justify-between gap-2 border transition-all cursor-pointer select-none text-left",
          heightCls,
          selectedManager
            ? "bg-[#F8FCF3] border-[#35BFA3]/40 text-[#0E4D41] font-semibold hover:bg-[#E4F2D3]/50"
            : "bg-white border-slate-200 text-[#203430] font-medium hover:border-[#35BFA3]/60 hover:bg-[#FAFCF9]",
          isOpen && "border-[#28C2A9] ring-2 ring-[#28C2A9]/15 bg-white",
          isDisabled && "opacity-60 cursor-not-allowed bg-slate-50 text-slate-400",
          className
        )}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {selectedManager && (
            <img
              src={selectedManager.avatar}
              alt={selectedManager.name}
              className="h-4.5 w-4.5 rounded-full object-cover shrink-0 border border-slate-200"
            />
          )}
          <span className="truncate">{displayLabel}</span>
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-[#63716E] transition-transform duration-150",
            isOpen && "rotate-180 text-[#28C2A9]"
          )}
        />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
            }}
            className="fixed z-[1600] rounded-2xl bg-white border border-slate-100 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100"
          >
            {/* Searchable Employee Bar */}
            <div className="p-2.5 border-b border-slate-100 bg-[#F8F9F8] space-y-1.5">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#63716E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search manager by name, role, or dept..."
                  className="w-full h-8 pl-8 pr-7 rounded-lg bg-white border border-slate-200 text-xs text-[#203430] placeholder:text-slate-400 focus:outline-none focus:border-[#28C2A9]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear manager search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              <p className="text-[10px] text-[#63716E] flex items-center gap-1 px-0.5">
                <ShieldCheck className="h-3 w-3 text-[#28C2A9] shrink-0" />
                <span>Showing only higher-ranking eligible leaders</span>
              </p>
            </div>

            {/* Option List */}
            <div
              style={{ maxHeight: coords.maxHeight - 70 }}
              className="overflow-y-auto p-1.5 space-y-0.5 custom-scrollbar"
            >
              {/* No manager option */}
              {(!q || "none clear no manager".includes(q)) && (
                <button
                  type="button"
                  onClick={() => {
                    onChange("");
                    setIsOpen(false);
                  }}
                  className={cn(
                    "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer",
                    !value
                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                      : "hover:bg-[#F8FCF3] text-[#63716E]"
                  )}
                >
                  <span className="flex items-center gap-2 text-xs font-semibold">
                    <span className="h-6 w-6 rounded-full bg-slate-100 text-[#63716E] flex items-center justify-center shrink-0">
                      <UserMinus className="h-3.5 w-3.5" />
                    </span>
                    <span>No direct manager</span>
                  </span>
                  {!value && (
                    <Check className="h-3.5 w-3.5 text-[#0E4D41] shrink-0 stroke-[2.5]" />
                  )}
                </button>
              )}

              {filteredCandidates.length === 0 ? (
                <div className="py-5 px-3 text-center text-[11px] text-[#63716E]">
                  No managers match &ldquo;{query}&rdquo;.
                </div>
              ) : (
                filteredCandidates.map((head) => {
                  const headRole = getOrgRole(
                    governanceMap[head.id]?.assignedRoleId
                  );
                  const isActive = value === head.id;
                  return (
                    <button
                      key={head.id}
                      type="button"
                      onClick={() => {
                        onChange(head.id);
                        setIsOpen(false);
                      }}
                      className={cn(
                        "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer",
                        isActive
                          ? "bg-[#E4F2D3] text-[#0E4D41]"
                          : "hover:bg-[#F8FCF3] text-[#203430]"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <img
                          src={head.avatar}
                          alt={head.name}
                          className="h-7 w-7 rounded-full object-cover shrink-0 border border-slate-100"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "text-xs truncate",
                                isActive
                                  ? "font-bold text-[#0E4D41]"
                                  : "font-semibold text-[#203430]"
                              )}
                            >
                              {head.name}
                            </span>
                          </div>
                          <p className="text-[10.5px] text-[#63716E] truncate">
                            {headRole.label} · {head.dept}
                          </p>
                        </div>
                      </div>
                      {isActive && (
                        <Check className="h-3.5 w-3.5 text-[#0E4D41] shrink-0 stroke-[2.5]" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
