import * as React from "react";
import { PayStructure, PayComponent } from "../../lib/db";
import { cn } from "../../lib/utils";
import {
  X,
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Lock,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  ShieldCheck,
  Building2,
  Laptop,
  Briefcase,
  Layers,
} from "lucide-react";
import { TeamHubDatePicker } from "../ui/DatePicker";
import { effectiveRate, monthlyWithholding, TAX_COMPONENT_ID } from "../../lib/tax";

export type EditorSectionTab = "details" | "earnings" | "deductions";

export interface PayStructureEditorProps {
  mode: "create" | "edit";
  initialStructure?: PayStructure | null;
  initialSection?: EditorSectionTab;
  assignedEmployeesCount?: number;
  availableDepartments?: string[];
  onSave: (structure: PayStructure) => void;
  onCancel: () => void;
  presentation?: "modal" | "page";
}

export const EARNINGS_CATALOG = [
  {
    name: "House Rent Allowance",
    shortLabel: "House Rent Allowance",
    description: "Monthly residential housing subsidy",
    defaultType: "fixed" as const,
    defaultAmount: 210,
    defaultPercentage: 0,
    defaultBasis: "basic" as const,
  },
  {
    name: "Transport Allowance",
    shortLabel: "Transport Allowance",
    description: "Commuter transit and travel stipend",
    defaultType: "fixed" as const,
    defaultAmount: 90,
    defaultPercentage: 0,
    defaultBasis: "basic" as const,
  },
  {
    name: "Remote Work & Internet Stipend",
    shortLabel: "Remote Work & Internet Stipend",
    description: "Home office and broadband stipend",
    defaultType: "fixed" as const,
    defaultAmount: 75,
    defaultPercentage: 0,
    defaultBasis: "basic" as const,
  },
  {
    name: "Medical Allowance",
    shortLabel: "Medical Allowance",
    description: "Monthly outpatient wellness allowance",
    defaultType: "fixed" as const,
    defaultAmount: 50,
    defaultPercentage: 0,
    defaultBasis: "basic" as const,
  },
  {
    name: "Meal Allowance",
    shortLabel: "Meal Allowance",
    description: "Daily meal and subsistence stipend",
    defaultType: "fixed" as const,
    defaultAmount: 80,
    defaultPercentage: 0,
    defaultBasis: "basic" as const,
  },
  {
    name: "Fuel Allowance",
    shortLabel: "Fuel Allowance",
    description: "Field travel and mileage allowance",
    defaultType: "fixed" as const,
    defaultAmount: 120,
    defaultPercentage: 0,
    defaultBasis: "basic" as const,
  },
];

export const DEDUCTIONS_CATALOG = [
  {
    name: "Retirement & Pension Fund",
    shortLabel: "Retirement & Pension Fund",
    description: "Employee provident / pension contribution",
    defaultType: "percentage" as const,
    defaultAmount: 0,
    defaultPercentage: 3,
    defaultBasis: "basic" as const,
  },
  {
    name: "Supplemental Health & Dental Plan",
    shortLabel: "Supplemental Health & Dental Plan",
    description: "Extended private medical coverage",
    defaultType: "fixed" as const,
    defaultAmount: 60,
    defaultPercentage: 0,
    defaultBasis: "basic" as const,
  },
  {
    name: "Employee Welfare Contribution",
    shortLabel: "Employee Welfare Contribution",
    description: "Staff welfare and mutual benefit fund",
    defaultType: "fixed" as const,
    defaultAmount: 40,
    defaultPercentage: 0,
    defaultBasis: "basic" as const,
  },
  {
    name: "Union & Association Dues",
    shortLabel: "Union & Association Dues",
    description: "Professional association membership",
    defaultType: "fixed" as const,
    defaultAmount: 25,
    defaultPercentage: 0,
    defaultBasis: "basic" as const,
  },
];

const STARTER_BUNDLES: {
  id: string;
  label: string;
  summary: string;
  desc: string;
  icon: React.ElementType;
  earnings: { name: string; type: "fixed" | "percentage"; amount: number; pct: number; desc: string }[];
}[] = [
  {
    id: "corporate",
    label: "Standard Corporate",
    summary: "+$350/mo extras",
    desc: "House Rent ($210), Transport ($90), Medical ($50)",
    icon: Building2,
    earnings: [
      { name: "House Rent Allowance", type: "fixed", amount: 210, pct: 0, desc: "Monthly residential housing subsidy" },
      { name: "Transport Allowance", type: "fixed", amount: 90, pct: 0, desc: "Commuter transit and travel stipend" },
      { name: "Medical Allowance", type: "fixed", amount: 50, pct: 0, desc: "Monthly outpatient wellness allowance" },
    ],
  },
  {
    id: "tech",
    label: "Tech & Remote",
    summary: "+$285/mo extras",
    desc: "House Rent ($210) & Remote Connectivity ($75)",
    icon: Laptop,
    earnings: [
      { name: "House Rent Allowance", type: "fixed", amount: 210, pct: 0, desc: "Monthly residential housing subsidy" },
      { name: "Remote Work & Internet Stipend", type: "fixed", amount: 75, pct: 0, desc: "Home office and broadband stipend" },
    ],
  },
  {
    id: "operations",
    label: "Field & Operations",
    summary: "+$200/mo extras",
    desc: "Meals ($80) & Field Fuel Allowance ($120)",
    icon: Briefcase,
    earnings: [
      { name: "Meal Allowance", type: "fixed", amount: 80, pct: 0, desc: "Daily meal and subsistence stipend" },
      { name: "Fuel Allowance", type: "fixed", amount: 120, pct: 0, desc: "Field travel and mileage allowance" },
    ],
  },
  {
    id: "minimal",
    label: "Base Salary Only",
    summary: "$0 extras",
    desc: "Contractual base salary and statutory deductions only",
    icon: Layers,
    earnings: [],
  },
];

export function computeStructurePreview(
  earnings: PayComponent[],
  deductions: PayComponent[],
  sampleBase: number
) {
  const base = Math.max(0, sampleBase);
  const earnLines = earnings.map((c) => {
    if (c.id === "comp-base") {
      return { id: c.id, name: c.name, amount: base, isBase: true };
    }
    const amt =
      c.type === "percentage"
        ? Math.round((base * (c.percentage || 0)) / 100)
        : c.defaultAmount || 0;
    return { id: c.id, name: c.name, amount: amt, isBase: false };
  });

  const allowancesTotal = earnLines
    .filter((l) => !l.isBase)
    .reduce((sum, l) => sum + l.amount, 0);
  const gross = earnLines.reduce((sum, l) => sum + l.amount, 0);

  const dedLines = deductions.map((c) => {
    if (c.id === TAX_COMPONENT_ID) {
      return {
        id: c.id,
        name: c.name,
        amount: monthlyWithholding(gross),
        meta: `${effectiveRate(gross).toFixed(1)}% slab`,
      };
    }
    const basisAmt = c.basis === "gross" ? gross : base;
    const amt =
      c.type === "percentage"
        ? Math.round((basisAmt * (c.percentage || 0)) / 100)
        : c.defaultAmount || 0;
    return {
      id: c.id,
      name: c.name,
      amount: amt,
      meta: c.type === "percentage" && c.percentage ? `${c.percentage}%` : "Fixed",
    };
  });

  const totalDed = dedLines.reduce((sum, l) => sum + l.amount, 0);
  const net = Math.max(0, gross - totalDed);
  const safeGross = Math.max(1, gross);

  return {
    base,
    earnLines,
    allowancesTotal,
    gross,
    dedLines,
    totalDed,
    net,
    netPct: Math.round((net / safeGross) * 100),
    allowancesPct: Math.round((allowancesTotal / safeGross) * 100),
    dedPct: Math.round((totalDed / safeGross) * 100),
  };
}

/**
 * Simplified, colorful, high-signal Monthly Pay Preview.
 * Highlights Net Take-Home in TeamHub Forest/Sage + clear 4-line summary (zero duplicate clutter).
 */
export function PaycheckPreviewPanel({
  earnings,
  deductions,
  sampleBase,
  onChangeSampleBase,
  onOpenPolicyRules,
  title = "Monthly Pay Preview",
  subtitle = "Estimated take-home at sample base",
}: {
  earnings: PayComponent[];
  deductions: PayComponent[];
  sampleBase: number;
  onChangeSampleBase: (v: number) => void;
  onOpenPolicyRules?: () => void;
  title?: string;
  subtitle?: string;
}) {
  const preview = React.useMemo(
    () => computeStructurePreview(earnings, deductions, sampleBase),
    [earnings, deductions, sampleBase]
  );

  const safeGross = Math.max(1, preview.gross);
  const netBaseRatio = Math.max(
    0,
    Math.min(100, Math.round(((preview.base - preview.totalDed) / safeGross) * 100))
  );
  const allowanceRatio = Math.max(0, Math.min(100 - netBaseRatio, preview.allowancesPct));
  const dedRatio = Math.max(0, 100 - netBaseRatio - allowanceRatio);

  return (
    <div className="space-y-3.5">
      <div className="rounded-2xl border border-[#E5E8E7] bg-white overflow-hidden shadow-2xs">
        {/* Header + Inline Salary Test */}
        <div className="p-5 pb-4 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#203430]">{title}</h3>
              <p className="text-xs text-[#63716E] mt-0.5">{subtitle}</p>
            </div>
          </div>

          {/* Salary Quick Tester */}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FAFBFB] border border-[#EBECEB] px-3 py-2">
            <div className="flex items-center gap-1">
              {[3000, 5000, 7500].map((val) => {
                const active = sampleBase === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onChangeSampleBase(val)}
                    className={cn(
                      "px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer tabular-nums",
                      active
                        ? "bg-[#0E4D41] text-white"
                        : "text-[#63716E] hover:bg-white hover:text-[#203430]"
                    )}
                  >
                    ${val / 1000}k
                  </button>
                );
              })}
            </div>
            <div className="relative w-24">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs font-bold text-[#63716E]">
                $
              </span>
              <input
                type="number"
                min={0}
                aria-label="Sample Basic Salary"
                onFocus={(e) => e.target.select()}
                value={sampleBase || ""}
                placeholder="0"
                onChange={(e) => onChangeSampleBase(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-7.5 pl-5 pr-2 bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-lg text-xs font-bold text-[#203430] text-right outline-none tabular-nums"
              />
            </div>
          </div>

          {/* Highlighted Net Take-Home Hero Box */}
          <div className="rounded-xl bg-[#F8FCF3] border border-[#D4E9BF] p-4 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#0E4D41]">
                  Net Take-Home
                </div>
                <div className="text-[28px] font-bold tracking-tight text-[#0E4D41] tabular-nums leading-tight mt-0.5">
                  ${preview.net.toLocaleString()}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#E4F2D3] text-[11px] font-bold text-[#0E4D41] tabular-nums">
                {preview.netPct}% of gross
              </span>
            </div>

            {/* Clean Color Split Bar */}
            <div className="space-y-1.5">
              <div className="h-2 w-full rounded-full bg-[#E4F2D3] overflow-hidden flex gap-0.5">
                <div style={{ width: `${netBaseRatio}%` }} className="h-full bg-[#0E4D41]" />
                {allowanceRatio > 0 && (
                  <div style={{ width: `${allowanceRatio}%` }} className="h-full bg-[#35BFA3]" />
                )}
                {dedRatio > 0 && (
                  <div style={{ width: `${dedRatio}%` }} className="h-full bg-amber-400" />
                )}
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium text-[#63716E]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#0E4D41]" />
                  Net
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#35BFA3]" />
                  Allowances
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  Deductions
                </span>
              </div>
            </div>
          </div>

          {/* 4 High-Signal Summary Totals (no repeated line-by-line duplication!) */}
          <div className="space-y-2 pt-1 text-xs">
            <div className="flex items-center justify-between text-[#63716E]">
              <span>Sample Base</span>
              <span className="font-semibold text-[#203430] tabular-nums">
                ${preview.base.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#63716E]">
              <span>+ Allowances ({Math.max(0, earnings.length - 1)})</span>
              <span className="font-bold text-[#007A66] tabular-nums">
                +${preview.allowancesTotal.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#63716E]">
              <span>- Tax & Statutory ({deductions.length})</span>
              <span className="font-bold text-amber-700 tabular-nums">
                -${preview.totalDed.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-[#F0F2F1] font-bold text-[#203430]">
              <span>Gross Monthly Pay</span>
              <span className="tabular-nums">${preview.gross.toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>

      {onOpenPolicyRules && (
        <button
          type="button"
          onClick={onOpenPolicyRules}
          className="w-full px-4 py-3.5 rounded-2xl border border-[#D4E9BF] bg-[#F8FCF3] hover:bg-[#EFF8E4] text-left transition-colors cursor-pointer flex items-center justify-between gap-2 group"
        >
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#0E4D41]">
              Late Penalties & Medical Caps
            </div>
            <div className="text-[11px] text-[#63716E] truncate">
              Configure per-minute formulas & quotas
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-[#0E4D41] group-hover:translate-x-0.5 transition-transform shrink-0" />
        </button>
      )}
    </div>
  );
}

function getDynamicEffectiveDate(): string {
  const d = new Date();
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${String(d.getDate()).padStart(2, "0")} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function PayStructureEditor(props: PayStructureEditorProps) {
  if (props.mode === "edit") {
    return <EditPayStructureWorkspace {...props} />;
  }
  return <CreatePayStructureModal {...props} />;
}

/**
 * Clean, calm, highlighted Component Editor for Edit Mode & Create Step 2.
 * Uses subtle Forest/Mint (Earnings) & Amber (Deductions) accents without overwhelming clutter.
 */
function SalaryComponentsTable({
  earnings,
  deductions,
  onUpdate,
  onRemove,
  onAddCatalog,
  onAddCustom,
  collapsible = false,
}: {
  earnings: PayComponent[];
  deductions: PayComponent[];
  onUpdate: (category: "earnings" | "deductions", id: string, patch: Partial<PayComponent>) => void;
  onRemove: (category: "earnings" | "deductions", id: string) => void;
  onAddCatalog: (
    category: "earnings" | "deductions",
    item: (typeof EARNINGS_CATALOG)[0] | (typeof DEDUCTIONS_CATALOG)[0]
  ) => void;
  onAddCustom: (
    category: "earnings" | "deductions",
    name: string,
    type: "fixed" | "percentage",
    val: number
  ) => void;
  collapsible?: boolean;
}) {
  const [openGroups, setOpenGroups] = React.useState<{ earnings: boolean; deductions: boolean }>({
    earnings: true,
    deductions: !collapsible,
  });
  const [addingCategory, setAddingCategory] = React.useState<"earnings" | "deductions" | null>(null);
  const [customName, setCustomName] = React.useState("");
  const [customType, setCustomType] = React.useState<"fixed" | "percentage">("fixed");
  const [customVal, setCustomVal] = React.useState("100");

  const remainingEarn = EARNINGS_CATALOG.filter(
    (item) => !earnings.some((e) => e.name.toLowerCase() === item.name.toLowerCase())
  );
  const remainingDed = DEDUCTIONS_CATALOG.filter(
    (item) => !deductions.some((d) => d.name.toLowerCase() === item.name.toLowerCase())
  );

  const openAddRow = (category: "earnings" | "deductions") => {
    setOpenGroups((prev) => ({ ...prev, [category]: true }));
    setAddingCategory((prev) => (prev === category ? null : category));
    setCustomName("");
    setCustomType("fixed");
    setCustomVal(category === "earnings" ? "100" : "35");
  };

  const handlePresetPick = (category: "earnings" | "deductions", presetName: string) => {
    const list = category === "earnings" ? remainingEarn : remainingDed;
    const match = list.find((i) => i.name === presetName);
    if (match) {
      onAddCatalog(category, match);
      setAddingCategory(null);
    }
  };

  const handleCreateCustom = (category: "earnings" | "deductions") => {
    if (!customName.trim()) return;
    onAddCustom(category, customName.trim(), customType, Math.max(0, Number(customVal) || 0));
    setAddingCategory(null);
    setCustomName("");
  };

  const renderGroup = (
    category: "earnings" | "deductions",
    title: string,
    items: PayComponent[],
    presets: typeof EARNINGS_CATALOG | typeof DEDUCTIONS_CATALOG
  ) => {
    const isEarn = category === "earnings";
    const isOpen = collapsible ? openGroups[category] : true;

    const summaryText = isEarn
      ? (() => {
          const extras = items.filter((i) => i.id !== "comp-base");
          if (extras.length === 0) return "Basic salary anchor only";
          return extras
            .map(
              (c) =>
                `${c.name.replace(" Allowance", "").replace(" Stipend", "")} (${
                  c.type === "percentage" ? `${c.percentage || 0}%` : `+$${c.defaultAmount || 0}`
                })`
            )
            .join(" · ");
        })()
      : items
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
        {/* Highlighted Collapsible Header */}
        <div
          onClick={() =>
            collapsible && setOpenGroups((prev) => ({ ...prev, [category]: !prev[category] }))
          }
          className={cn(
            "px-5 py-3.5 flex items-center justify-between gap-3 transition-colors",
            collapsible && "cursor-pointer",
            isEarn
              ? "bg-[#F8FCF3] hover:bg-[#F2F9E9]"
              : "bg-amber-50/70 hover:bg-amber-50"
          )}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "h-2.5 w-2.5 rounded-full shrink-0",
                  isEarn ? "bg-[#35BFA3]" : "bg-amber-500"
                )}
              />
              <span
                className={cn(
                  "text-xs font-bold uppercase tracking-wider",
                  isEarn ? "text-[#0E4D41]" : "text-amber-900"
                )}
              >
                {title}
              </span>
            </div>
            <p className="text-xs text-[#63716E] truncate mt-1">{summaryText}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openAddRow(category);
              }}
              className={cn(
                "h-7.5 px-3 rounded-lg bg-white border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors",
                isEarn
                  ? "border-[#D4E9BF] text-[#0E4D41] hover:bg-[#E4F2D3]/50"
                  : "border-amber-200 text-amber-900 hover:bg-amber-50"
              )}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isEarn ? "Add Allowance" : "Add Deduction"}</span>
            </button>
            {collapsible && (
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform duration-200",
                  isEarn ? "text-[#0E4D41]" : "text-amber-900",
                  isOpen && "rotate-180"
                )}
              />
            )}
          </div>
        </div>

        {/* Clean Uncluttered Rows */}
        {isOpen && (
          <div
            className={cn(
              "divide-y divide-[#F0F2F1] border-t",
              isEarn ? "border-[#E4F2D3]" : "border-amber-200/70"
            )}
          >
          {items.map((comp) => {
            const isLocked =
              comp.id === "comp-base" || comp.id === "comp-tax" || comp.id === "comp-soc";
            const isBase = comp.id === "comp-base";

            return (
              <div
                key={comp.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFBFB] transition-colors"
              >
                <div className="min-w-0 flex-1 pr-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-semibold text-[#203430]">
                      {comp.name}
                    </span>
                    {isLocked && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F4F6F5] text-[10.5px] font-semibold text-[#63716E]">
                        <Lock className="h-2.5 w-2.5" />
                        {isBase ? "Base" : "Required"}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#63716E] mt-0.5">{comp.description}</p>
                </div>

                {isLocked ? (
                  <span className="text-xs font-semibold text-[#63716E] tabular-nums shrink-0">
                    {isBase
                      ? "Contract Rate"
                      : comp.id === TAX_COMPONENT_ID
                        ? "Tax Slabs"
                        : `${comp.percentage || 0}% of Basic`}
                  </span>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="inline-flex rounded-lg bg-[#F4F6F5] p-0.5">
                      {(["fixed", "percentage"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => onUpdate(category, comp.id, { type: t })}
                          className={cn(
                            "h-7 w-8 rounded-md text-xs font-bold cursor-pointer transition-colors",
                            comp.type === t
                              ? "bg-white text-[#0E4D41] shadow-2xs"
                              : "text-[#63716E]"
                          )}
                        >
                          {t === "fixed" ? "$" : "%"}
                        </button>
                      ))}
                    </div>

                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      aria-label={`${comp.name} amount`}
                      onFocus={(e) => e.target.select()}
                      value={
                        (comp.type === "percentage" ? comp.percentage : comp.defaultAmount) || ""
                      }
                      onChange={(e) => {
                        const raw = e.target.value;
                        const val = raw === "" ? 0 : Math.max(0, Number(raw) || 0);
                        onUpdate(
                          category,
                          comp.id,
                          comp.type === "percentage" ? { percentage: val } : { defaultAmount: val }
                        );
                      }}
                      className="w-22 h-8.5 px-2.5 bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-lg text-xs font-bold text-[#203430] text-right outline-none tabular-nums"
                    />

                    <button
                      type="button"
                      onClick={() => onRemove(category, comp.id)}
                      aria-label={`Remove ${comp.name}`}
                      className="h-8.5 w-8 rounded-lg text-[#8A9491] hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {addingCategory === category && (
            <div className="px-5 py-4 bg-[#FAFBFB] space-y-3">
              {presets.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-[#63716E]">Quick Preset:</span>
                  <select
                    aria-label="Choose preset component"
                    defaultValue=""
                    onChange={(e) => handlePresetPick(category, e.target.value)}
                    className="h-8.5 px-3 bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-lg text-xs font-semibold text-[#203430] outline-none min-w-[240px]"
                  >
                    <option value="">
                      Select standard {isEarn ? "allowance" : "deduction"}...
                    </option>
                    {presets.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name} (
                        {p.defaultType === "percentage"
                          ? `${p.defaultPercentage}%`
                          : `$${p.defaultAmount}/mo`}
                        )
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={isEarn ? "Or custom allowance name..." : "Or custom deduction name..."}
                  className="flex-1 min-w-[180px] h-8.5 px-3 bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-lg text-xs text-[#203430] outline-none"
                />
                <div className="inline-flex rounded-lg bg-[#EBECEB]/70 p-0.5">
                  {(["fixed", "percentage"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setCustomType(t)}
                      className={cn(
                        "h-7 w-8 rounded-md text-xs font-bold cursor-pointer",
                        customType === t ? "bg-white text-[#0E4D41] shadow-2xs" : "text-[#63716E]"
                      )}
                    >
                      {t === "fixed" ? "$" : "%"}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={0}
                  value={customVal}
                  onChange={(e) => setCustomVal(e.target.value)}
                  className="w-20 h-8.5 px-2.5 bg-white border border-[#DCE2E0] rounded-lg text-xs font-bold text-right text-[#203430] outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => handleCreateCustom(category)}
                  className="h-8.5 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>
          )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {renderGroup("earnings", "Earnings & Allowances", earnings, remainingEarn)}
      {renderGroup("deductions", "Tax & Deductions", deductions, remainingDed)}
    </div>
  );
}

/**
 * Clean, Highlighted Edit Pay Structure Screen (balanced hierarchy, zero intimidation)
 */
function EditPayStructureWorkspace({
  initialStructure,
  assignedEmployeesCount = 0,
  availableDepartments = [
    "Executive Marketing",
    "Human Resources",
    "Operations",
    "Customer Service",
    "Product Design",
    "R&D",
  ],
  onSave,
  onCancel,
}: PayStructureEditorProps) {
  const defaultEarnings: PayComponent[] = React.useMemo(
    () =>
      initialStructure?.earnings && initialStructure.earnings.length > 0
        ? JSON.parse(JSON.stringify(initialStructure.earnings))
        : [
            {
              id: "comp-base",
              name: "Basic Salary",
              category: "earnings",
              type: "fixed",
              defaultAmount: 2800,
              isRecurring: true,
              allowOverride: true,
              description: "Employee-specific contractual base salary gross",
            },
          ],
    [initialStructure]
  );

  const defaultDeductions: PayComponent[] = React.useMemo(
    () =>
      initialStructure?.deductions && initialStructure.deductions.length > 0
        ? JSON.parse(JSON.stringify(initialStructure.deductions))
        : [
            {
              id: "comp-tax",
              name: "Payroll Withholding Tax",
              category: "deductions",
              type: "percentage",
              percentage: 8,
              basis: "gross",
              isRecurring: true,
              allowOverride: false,
              description: "Progressive withholding per company tax slabs",
            },
            {
              id: "comp-soc",
              name: "Social Security Contribution",
              category: "deductions",
              type: "percentage",
              percentage: 4,
              basis: "basic",
              isRecurring: true,
              allowOverride: false,
              description: "Mandatory social protection insurance",
            },
          ],
    [initialStructure]
  );

  const [name, setName] = React.useState(initialStructure?.name || "");
  const [description, setDescription] = React.useState(initialStructure?.description || "");
  const [effectiveDate, setEffectiveDate] = React.useState(
    () => initialStructure?.effectiveDate || getDynamicEffectiveDate()
  );
  const [status, setStatus] = React.useState<"Active" | "Inactive">(
    initialStructure?.status || "Active"
  );
  const [applicableScope, setApplicableScope] = React.useState(
    initialStructure?.applicableScope || "Organization-Wide"
  );
  const [earnings, setEarnings] = React.useState<PayComponent[]>(defaultEarnings);
  const [deductions, setDeductions] = React.useState<PayComponent[]>(defaultDeductions);
  const [sampleBase, setSampleBase] = React.useState<number>(() => {
    const base = defaultEarnings.find((e) => e.id === "comp-base");
    return base?.defaultAmount && base.defaultAmount > 0 ? base.defaultAmount : 3500;
  });

  const [detailsOpen, setDetailsOpen] = React.useState(false);
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);
  const [confirmImpactOpen, setConfirmImpactOpen] = React.useState(false);

  const editDiffs = React.useMemo(() => {
    if (!initialStructure) return [];
    const changes: string[] = [];
    if (name.trim() !== initialStructure.name) changes.push(`Renamed to "${name.trim()}"`);
    if (status !== initialStructure.status) changes.push(`Status: ${initialStructure.status} → ${status}`);
    if (applicableScope.trim() !== initialStructure.applicableScope) {
      changes.push(`Scope: ${initialStructure.applicableScope} → ${applicableScope.trim()}`);
    }
    if (effectiveDate !== initialStructure.effectiveDate) {
      changes.push(`Effective Date: ${initialStructure.effectiveDate} → ${effectiveDate}`);
    }
    if (description.trim() !== initialStructure.description) {
      changes.push("Updated description");
    }
    const describe = (list: PayComponent[]) =>
      new Map(
        list.map((c) => [
          c.name,
          c.type === "percentage" ? `${c.percentage || 0}%` : `$${c.defaultAmount || 0}`,
        ])
      );
    const oldMap = describe([...initialStructure.earnings, ...initialStructure.deductions]);
    const newMap = describe([...earnings, ...deductions]);
    Array.from(new Set([...oldMap.keys(), ...newMap.keys()])).forEach((k) => {
      const a = oldMap.get(k);
      const b = newMap.get(k);
      if (a !== b) changes.push(`${k}: ${a ?? "Added"} → ${b ?? "Removed"}`);
    });
    return changes;
  }, [initialStructure, name, status, applicableScope, effectiveDate, description, earnings, deductions]);

  const isDirty = editDiffs.length > 0;

  const updateComponent = (
    category: "earnings" | "deductions",
    id: string,
    patch: Partial<PayComponent>
  ) => {
    const setter = category === "earnings" ? setEarnings : setDeductions;
    setter((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeComponent = (category: "earnings" | "deductions", id: string) => {
    const setter = category === "earnings" ? setEarnings : setDeductions;
    setter((prev) => prev.filter((c) => c.id !== id));
  };

  const addCatalogItem = (
    category: "earnings" | "deductions",
    item: (typeof EARNINGS_CATALOG)[0] | (typeof DEDUCTIONS_CATALOG)[0]
  ) => {
    const setter = category === "earnings" ? setEarnings : setDeductions;
    setter((prev) => [
      ...prev,
      {
        id: `comp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        name: item.name,
        category,
        type: item.defaultType,
        defaultAmount: item.defaultAmount,
        percentage: item.defaultPercentage,
        basis: item.defaultBasis,
        isRecurring: true,
        allowOverride: category === "earnings",
        description: item.description,
      },
    ]);
  };

  const addCustomItem = (
    category: "earnings" | "deductions",
    compName: string,
    compType: "fixed" | "percentage",
    val: number
  ) => {
    const setter = category === "earnings" ? setEarnings : setDeductions;
    setter((prev) => [
      ...prev,
      {
        id: `comp-custom-${Date.now()}`,
        name: compName,
        category,
        type: compType,
        defaultAmount: compType === "fixed" ? val : 0,
        percentage: compType === "percentage" ? val : 0,
        basis: "basic",
        isRecurring: true,
        allowOverride: category === "earnings",
        description:
          category === "earnings" ? "Custom recurring monthly allowance" : "Custom payroll deduction",
      },
    ]);
  };

  const finalPayload: PayStructure = {
    id: initialStructure?.id || `STRUC-00${Date.now().toString().slice(-3)}`,
    name: name.trim(),
    description: description.trim() || "Configured organizational pay structure.",
    applicableScope: applicableScope.trim() || "Organization-Wide",
    effectiveDate: effectiveDate.trim(),
    status,
    assignedEmployeeIds: initialStructure?.assignedEmployeeIds || [],
    assignedDepartments: initialStructure?.assignedDepartments || [],
    earnings,
    deductions,
  };

  const handleSaveClick = () => {
    if (!name.trim()) {
      setValidationError("Pay structure name is required.");
      setDetailsOpen(true);
      return;
    }
    setValidationError(null);
    if (assignedEmployeesCount > 0 && editDiffs.length > 0) {
      setConfirmImpactOpen(true);
    } else {
      onSave(finalPayload);
    }
  };

  return (
    <div className="space-y-5 text-left">
      {/* Highlighted Edit Header Card */}
      <div className="rounded-2xl border border-[#D4E9BF] bg-[#F8FCF3] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <button
            type="button"
            onClick={() => (isDirty ? setConfirmDiscard(true) : onCancel())}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0E4D41] hover:underline cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to {initialStructure?.name || "Structure"}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[20px] font-bold tracking-tight text-[#203430]">
              Editing Pay Structure
            </h1>
            {assignedEmployeesCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#D4E9BF] text-[11px] font-bold text-[#0E4D41]">
                {assignedEmployeesCount} enrolled staff
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => (isDirty ? setConfirmDiscard(true) : onCancel())}
            className="h-9.5 px-4 rounded-xl border border-[#DCE2E0] bg-white hover:bg-[#FAFBFB] text-xs font-semibold text-[#203430] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveClick}
            className="h-9.5 px-5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Save Changes{editDiffs.length > 0 ? ` (${editDiffs.length})` : ""}</span>
          </button>
        </div>
      </div>

      {confirmDiscard && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-amber-900 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            Discard {editDiffs.length} unsaved change(s)?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDiscard(false)}
              className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
            >
              Keep Editing
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="h-8 px-3 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {validationError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-amber-900">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            {validationError}
          </span>
          <button
            type="button"
            onClick={() => setValidationError(null)}
            className="text-amber-800 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Balanced 7 / 5 Collapsible Accordion Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-3.5">
          {/* 1. Structure Details & Scope (Collapsible with Crisp Summary) */}
          <div className="rounded-2xl border border-[#E5E8E7] bg-white overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => setDetailsOpen((v) => !v)}
              className="w-full px-5 py-3.5 bg-white hover:bg-[#FAFBFB] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#0E4D41] shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wider text-[#203430]">
                    Plan Details & Scope
                  </span>
                </div>
                <p className="text-xs text-[#63716E] truncate mt-1">
                  {name || "Untitled Structure"} · {applicableScope || "Organization-Wide"} · Eff.{" "}
                  {effectiveDate}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  className={cn(
                    "px-2.5 py-0.5 rounded-full text-[11px] font-bold",
                    status === "Active"
                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                      : "bg-[#F4F6F5] text-[#63716E]"
                  )}
                >
                  {status}
                </span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 text-[#63716E] transition-transform duration-200",
                    detailsOpen && "rotate-180 text-[#0E4D41]"
                  )}
                />
              </div>
            </button>

            {detailsOpen && (
              <div className="p-5 border-t border-[#F0F2F1] space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                  <div className="sm:col-span-5 space-y-1">
                    <label htmlFor="edit-structure-name" className="block text-xs font-semibold text-[#203430]">
                      Structure Name *
                    </label>
                    <input
                      id="edit-structure-name"
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className="w-full h-9.5 px-3 bg-[#FAFBFB] focus:bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-xl text-[13px] font-semibold text-[#203430] outline-none"
                    />
                  </div>

                  <div className="sm:col-span-4 space-y-1">
                    <label htmlFor="edit-structure-scope" className="block text-xs font-semibold text-[#203430]">
                      Department / Scope
                    </label>
                    <input
                      id="edit-structure-scope"
                      list="teamhub-scope-suggestions"
                      type="text"
                      value={applicableScope}
                      onChange={(e) => setApplicableScope(e.target.value)}
                      className="w-full h-9.5 px-3 bg-[#FAFBFB] focus:bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-xl text-[13px] text-[#203430] outline-none"
                    />
                    <datalist id="teamhub-scope-suggestions">
                      <option value="Organization-Wide" />
                      {availableDepartments.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>

                  <div className="sm:col-span-3 space-y-1">
                    <span className="block text-xs font-semibold text-[#203430]">Status</span>
                    <div className="grid grid-cols-2 gap-1 h-9.5 p-1 rounded-xl bg-[#F4F6F5]">
                      {(["Active", "Inactive"] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setStatus(s)}
                          className={cn(
                            "rounded-lg text-xs font-bold transition-colors cursor-pointer",
                            status === s ? "bg-white text-[#0E4D41] shadow-2xs" : "text-[#63716E]"
                          )}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="sm:col-span-8 space-y-1">
                    <label htmlFor="edit-structure-desc" className="block text-xs font-semibold text-[#203430]">
                      Short Summary
                    </label>
                    <input
                      id="edit-structure-desc"
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full h-9.5 px-3 bg-[#FAFBFB] focus:bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-xl text-[13px] text-[#203430] outline-none"
                    />
                  </div>

                  <div className="sm:col-span-4 space-y-1">
                    <span className="block text-xs font-semibold text-[#203430]">Effective Date</span>
                    <TeamHubDatePicker
                      mode="date"
                      label={effectiveDate}
                      align="left"
                      onChange={(val) => setEffectiveDate(val.label)}
                      buttonClassName="w-full h-9.5 justify-start bg-[#FAFBFB] border border-[#DCE2E0] rounded-xl text-xs font-semibold text-[#203430] hover:bg-white"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <SalaryComponentsTable
            earnings={earnings}
            deductions={deductions}
            onUpdate={updateComponent}
            onRemove={removeComponent}
            onAddCatalog={addCatalogItem}
            onAddCustom={addCustomItem}
            collapsible
          />
        </div>

        {/* Right 5 Cols: Sticky Highlighted Preview + Pending Updates */}
        <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-4">
          <PaycheckPreviewPanel
            earnings={earnings}
            deductions={deductions}
            sampleBase={sampleBase}
            onChangeSampleBase={setSampleBase}
            title="Live Take-Home"
            subtitle="Recalculates as you adjust allowances"
          />

          {editDiffs.length > 0 && (
            <div className="rounded-2xl border border-[#D4E9BF] bg-[#F8FCF3] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0E4D41]">
                  {editDiffs.length} Pending Update{editDiffs.length === 1 ? "" : "s"}
                </span>
                {assignedEmployeesCount > 0 && (
                  <span className="text-[11px] font-semibold text-[#63716E]">
                    {assignedEmployeesCount} enrolled
                  </span>
                )}
              </div>
              <ul className="space-y-1">
                {editDiffs.map((diff, i) => (
                  <li key={i} className="text-xs font-medium text-[#203430] flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#35BFA3] shrink-0" />
                    <span>{diff}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {confirmImpactOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#161c1a]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#EBECEB] p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#F8FCF3] border border-[#D4E9BF] text-[#0E4D41] flex items-center justify-center shrink-0">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#203430]">Confirm Template Updates</h3>
                <p className="text-xs text-[#63716E] mt-1">
                  Saving updates upcoming payroll calculations for{" "}
                  <strong className="text-[#203430]">{assignedEmployeesCount} enrolled staff</strong>:
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#FAFBFB] border border-[#EBECEB] p-3.5 space-y-1.5 max-h-48 overflow-y-auto">
              {editDiffs.map((diff, i) => (
                <div key={i} className="text-xs font-medium text-[#203430] flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#35BFA3] shrink-0" />
                  <span>{diff}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmImpactOpen(false)}
                className="h-9.5 px-4 rounded-xl border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmImpactOpen(false);
                  onSave(finalPayload);
                }}
                className="h-9.5 px-4 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Apply to {assignedEmployeesCount} Staff</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Clean 2-Step Guided Create / Duplicate Modal
 */
function CreatePayStructureModal({
  mode,
  initialStructure,
  availableDepartments = [
    "Executive Marketing",
    "Human Resources",
    "Operations",
    "Customer Service",
    "Product Design",
    "R&D",
  ],
  onSave,
  onCancel,
  presentation = "modal",
}: PayStructureEditorProps) {
  const isPage = presentation === "page";
  const isDuplicate = mode === "create" && Boolean(initialStructure);

  const defaultEarnings: PayComponent[] = React.useMemo(() => {
    if (initialStructure?.earnings && initialStructure.earnings.length > 0) {
      return JSON.parse(JSON.stringify(initialStructure.earnings));
    }
    return [
      {
        id: "comp-base",
        name: "Basic Salary",
        category: "earnings",
        type: "fixed",
        defaultAmount: 2800,
        isRecurring: true,
        allowOverride: true,
        description: "Employee-specific contractual base salary gross",
      },
      ...STARTER_BUNDLES[0].earnings.map((e, i) => ({
        id: `comp-start-${i}`,
        name: e.name,
        category: "earnings" as const,
        type: e.type,
        defaultAmount: e.amount,
        percentage: e.pct,
        basis: "basic" as const,
        isRecurring: true,
        allowOverride: true,
        description: e.desc,
      })),
    ];
  }, [initialStructure]);

  const defaultDeductions: PayComponent[] = React.useMemo(() => {
    if (initialStructure?.deductions && initialStructure.deductions.length > 0) {
      return JSON.parse(JSON.stringify(initialStructure.deductions));
    }
    return [
      {
        id: "comp-tax",
        name: "Payroll Withholding Tax",
        category: "deductions",
        type: "percentage",
        percentage: 8,
        basis: "gross",
        isRecurring: true,
        allowOverride: false,
        description: "Progressive withholding per company tax slabs",
      },
      {
        id: "comp-soc",
        name: "Social Security Contribution",
        category: "deductions",
        type: "percentage",
        percentage: 4,
        basis: "basic",
        isRecurring: true,
        allowOverride: false,
        description: "Mandatory social protection insurance",
      },
    ];
  }, [initialStructure]);

  const [step, setStep] = React.useState<1 | 2>(1);
  const [selectedStarter, setSelectedStarter] = React.useState<string>(
    isDuplicate ? "custom" : "corporate"
  );
  const [name, setName] = React.useState(initialStructure?.name || "");
  const [description, setDescription] = React.useState(initialStructure?.description || "");
  const [effectiveDate, setEffectiveDate] = React.useState(
    () => initialStructure?.effectiveDate || getDynamicEffectiveDate()
  );
  const [status, setStatus] = React.useState<"Active" | "Inactive">(
    initialStructure?.status || "Active"
  );
  const [scopeType, setScopeType] = React.useState<string>(() => {
    const existing = initialStructure?.applicableScope || "";
    if (!existing || existing === "All Departments" || existing === "Organization-Wide") {
      return "Organization-Wide";
    }
    if (availableDepartments.includes(existing)) return "Department";
    if (existing.includes("Executive") || existing.includes("Staff") || existing.includes("Group")) {
      return "Pay Group";
    }
    return "Custom";
  });
  const [scopeValue, setScopeValue] = React.useState<string>(
    initialStructure?.applicableScope || "Organization-Wide"
  );

  const [earnings, setEarnings] = React.useState<PayComponent[]>(defaultEarnings);
  const [deductions, setDeductions] = React.useState<PayComponent[]>(defaultDeductions);
  const [sampleBase, setSampleBase] = React.useState<number>(3500);
  const [detailsOpen, setDetailsOpen] = React.useState(false);
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);

  const isDirty = React.useMemo(
    () =>
      name.trim().length > 0 ||
      description.trim().length > 0 ||
      scopeValue !== "Organization-Wide" ||
      isDuplicate,
    [name, description, scopeValue, isDuplicate]
  );

  const applyStarter = (starter: (typeof STARTER_BUNDLES)[0]) => {
    setSelectedStarter(starter.id);
    const baseComp = earnings.find((e) => e.id === "comp-base") || defaultEarnings[0];
    const extras: PayComponent[] = starter.earnings.map((e, i) => ({
      id: `comp-starter-${Date.now()}-${i}`,
      name: e.name,
      category: "earnings",
      type: e.type,
      defaultAmount: e.amount,
      percentage: e.pct,
      basis: "basic",
      isRecurring: true,
      allowOverride: true,
      description: e.desc,
    }));
    setEarnings([baseComp, ...extras]);
    if (!name.trim() && starter.id !== "minimal") {
      setName(`${starter.label} Plan`);
    }
    setValidationError(null);
  };

  const updateComponent = (
    category: "earnings" | "deductions",
    id: string,
    patch: Partial<PayComponent>
  ) => {
    const setter = category === "earnings" ? setEarnings : setDeductions;
    setter((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeComponent = (category: "earnings" | "deductions", id: string) => {
    const setter = category === "earnings" ? setEarnings : setDeductions;
    setter((prev) => prev.filter((c) => c.id !== id));
  };

  const addCatalogItem = (
    category: "earnings" | "deductions",
    item: (typeof EARNINGS_CATALOG)[0] | (typeof DEDUCTIONS_CATALOG)[0]
  ) => {
    const setter = category === "earnings" ? setEarnings : setDeductions;
    setter((prev) => [
      ...prev,
      {
        id: `comp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        name: item.name,
        category,
        type: item.defaultType,
        defaultAmount: item.defaultAmount,
        percentage: item.defaultPercentage,
        basis: item.defaultBasis,
        isRecurring: true,
        allowOverride: category === "earnings",
        description: item.description,
      },
    ]);
  };

  const addCustomItem = (
    category: "earnings" | "deductions",
    compName: string,
    compType: "fixed" | "percentage",
    val: number
  ) => {
    const setter = category === "earnings" ? setEarnings : setDeductions;
    setter((prev) => [
      ...prev,
      {
        id: `comp-custom-${Date.now()}`,
        name: compName,
        category,
        type: compType,
        defaultAmount: compType === "fixed" ? val : 0,
        percentage: compType === "percentage" ? val : 0,
        basis: "basic",
        isRecurring: true,
        allowOverride: category === "earnings",
        description:
          category === "earnings" ? "Custom recurring allowance" : "Custom payroll deduction",
      },
    ]);
  };

  const goStep2 = () => {
    if (!name.trim()) {
      setValidationError("Enter a Pay Structure name before continuing.");
      return;
    }
    setValidationError(null);
    setStep(2);
  };

  const handleSave = () => {
    if (!name.trim()) {
      setValidationError("Please enter a Pay Structure name.");
      setStep(1);
      return;
    }
    onSave({
      id: `STRUC-00${Date.now().toString().slice(-3)}`,
      name: name.trim(),
      description: description.trim() || "Configured organizational pay structure.",
      applicableScope: scopeValue.trim() || "Organization-Wide",
      effectiveDate: effectiveDate.trim(),
      status,
      assignedEmployeeIds: [],
      assignedDepartments: [],
      earnings,
      deductions,
    });
  };

  return (
    <div
      className={
        isPage
          ? "w-full"
          : "fixed inset-0 z-50 bg-[#161c1a]/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      }
      role={isPage ? undefined : "dialog"}
      aria-modal={isPage ? undefined : true}
      aria-label={isDuplicate ? "Duplicate Pay Structure" : "Create Pay Structure"}
    >
      <div
        className={
          isPage
            ? "w-full rounded-[16px] bg-white border border-[#EBECEB] shadow-sm overflow-hidden flex flex-col"
            : "w-full max-w-5xl rounded-2xl bg-white border border-[#EBECEB] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        }
      >
        <div className="px-6 py-4 border-b border-[#EBECEB] bg-[#FAFBFB] flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-[17px] font-bold text-[#203430] leading-tight">
              {isDuplicate ? "Duplicate Pay Structure" : "Create Pay Structure"}
            </h2>
            <p className="text-xs text-[#63716E] mt-0.5">
              {step === 1
                ? "Pick a starter bundle and define who uses this structure"
                : "Adjust recurring allowances and verify the take-home preview"}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="inline-flex items-center rounded-xl bg-white border border-[#DCE2E0] p-0.5">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={cn(
                  "h-7.5 px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors",
                  step === 1 ? "bg-[#0E4D41] text-white" : "text-[#63716E]"
                )}
              >
                1. Identity & Scope
              </button>
              <button
                type="button"
                onClick={goStep2}
                className={cn(
                  "h-7.5 px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors",
                  step === 2 ? "bg-[#0E4D41] text-white" : "text-[#63716E]"
                )}
              >
                2. Salary Rules
              </button>
            </div>

            <button
              type="button"
              onClick={() => (isDirty ? setConfirmDiscard(true) : onCancel())}
              aria-label="Close builder"
              className="h-8.5 w-8.5 rounded-xl border border-[#DCE2E0] bg-white text-[#63716E] hover:text-[#203430] flex items-center justify-center cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-8 p-6 space-y-5">
            {validationError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-amber-900">
                <span className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  {validationError}
                </span>
                <button
                  type="button"
                  onClick={() => setValidationError(null)}
                  className="text-amber-800 hover:underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {step === 1 ? (
              <div className="space-y-5">
                <div className="space-y-2.5">
                  <span className="block text-xs font-bold text-[#203430]">
                    Quick Starter Bundle
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {STARTER_BUNDLES.map((starter) => {
                      const active = selectedStarter === starter.id;
                      const Icon = starter.icon;
                      return (
                        <button
                          key={starter.id}
                          type="button"
                          onClick={() => applyStarter(starter)}
                          className={cn(
                            "text-left rounded-xl p-3.5 border transition-colors cursor-pointer",
                            active
                              ? "border-[#0E4D41] bg-[#F8FCF3]"
                              : "border-[#EBECEB] bg-white hover:border-[#35BFA3]"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-[13px] font-bold text-[#203430]">
                              <Icon className="h-4 w-4 text-[#0E4D41]" />
                              <span>{starter.label}</span>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[10.5px] font-bold text-[#0E4D41]">
                              {starter.summary}
                            </span>
                          </div>
                          <p className="text-xs text-[#63716E] mt-1">{starter.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-4 pt-4 border-t border-[#F0F2F1]">
                  <div className="space-y-1">
                    <label htmlFor="create-structure-name" className="block text-xs font-semibold text-[#203430]">
                      Pay Structure Name *
                    </label>
                    <input
                      id="create-structure-name"
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      placeholder="e.g. Engineering & Product Band B"
                      className="w-full h-9.5 px-3 bg-[#FAFBFB] focus:bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-xl text-[13px] font-semibold text-[#203430] outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="create-structure-desc" className="block text-xs font-semibold text-[#203430]">
                      Description
                    </label>
                    <input
                      id="create-structure-desc"
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Brief note on eligibility and included stipends"
                      className="w-full h-9.5 px-3 bg-[#FAFBFB] focus:bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-xl text-[13px] text-[#203430] outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-[#203430]">Target Scope</span>
                    <div className="flex flex-wrap gap-2">
                      {["Organization-Wide", "Department", "Pay Group", "Custom"].map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setScopeType(opt);
                            if (opt === "Organization-Wide") setScopeValue("Organization-Wide");
                            else if (opt === "Department")
                              setScopeValue(availableDepartments[0] || "Operations");
                            else if (opt === "Pay Group") setScopeValue("Senior Staff Group");
                            else setScopeValue("");
                          }}
                          className={cn(
                            "h-8 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer",
                            scopeType === opt
                              ? "bg-[#0E4D41] border-[#0E4D41] text-white"
                              : "bg-white border-[#DCE2E0] text-[#63716E] hover:text-[#203430]"
                          )}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>

                    {scopeType === "Department" && (
                      <select
                        value={scopeValue}
                        onChange={(e) => setScopeValue(e.target.value)}
                        className="w-full h-9.5 px-3 bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-xl text-[13px] text-[#203430] outline-none"
                      >
                        {availableDepartments.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    )}

                    {(scopeType === "Pay Group" || scopeType === "Custom") && (
                      <input
                        type="text"
                        value={scopeValue}
                        onChange={(e) => setScopeValue(e.target.value)}
                        placeholder="Enter team, grade, or group name"
                        className="w-full h-9.5 px-3 bg-white border border-[#DCE2E0] focus:border-[#0E4D41] rounded-xl text-[13px] text-[#203430] outline-none"
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <span className="block text-xs font-semibold text-[#203430] mb-1.5">
                        Effective Date
                      </span>
                      <TeamHubDatePicker
                        mode="date"
                        label={effectiveDate}
                        align="left"
                        onChange={(val) => setEffectiveDate(val.label)}
                        buttonClassName="w-full h-9.5 justify-start bg-white border border-[#DCE2E0] rounded-xl text-xs font-semibold text-[#203430]"
                      />
                    </div>
                    <div>
                      <span className="block text-xs font-semibold text-[#203430] mb-1.5">
                        Initial Status
                      </span>
                      <div className="grid grid-cols-2 gap-1.5 h-9.5 p-1 rounded-xl bg-[#F4F6F5]">
                        {(["Active", "Inactive"] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setStatus(s)}
                            className={cn(
                              "rounded-lg text-xs font-bold cursor-pointer transition-colors",
                              status === s
                                ? "bg-white text-[#0E4D41] shadow-2xs"
                                : "text-[#63716E]"
                            )}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <SalaryComponentsTable
                earnings={earnings}
                deductions={deductions}
                onUpdate={updateComponent}
                onRemove={removeComponent}
                onAddCatalog={addCatalogItem}
                onAddCustom={addCustomItem}
              />
            )}
          </div>

          <div className="lg:col-span-4 p-5 bg-[#F8FAF9] border-t lg:border-t-0 lg:border-l border-[#EBECEB]">
            <div className="lg:sticky lg:top-0">
              <PaycheckPreviewPanel
                earnings={earnings}
                deductions={deductions}
                sampleBase={sampleBase}
                onChangeSampleBase={setSampleBase}
                title="Live Take-Home"
                subtitle={
                  name.trim()
                    ? `Preview for "${name.trim()}"`
                    : "Updates immediately as rules change"
                }
              />
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-[#EBECEB] bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          {confirmDiscard ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2">
              <span className="text-xs font-semibold text-amber-900">
                Discard unsaved changes to this pay structure?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  className="h-8 px-3 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                >
                  Discard
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={
                  step === 1 ? () => (isDirty ? setConfirmDiscard(true) : onCancel()) : () => setStep(1)
                }
                className="h-9.5 px-4 rounded-xl border border-[#DCE2E0] bg-white hover:bg-[#FAFBFB] text-xs font-bold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {step === 2 && <ArrowLeft className="h-3.5 w-3.5" />}
                <span>{step === 1 ? "Cancel" : "Back"}</span>
              </button>

              {step === 1 ? (
                <button
                  type="button"
                  onClick={goStep2}
                  className="h-9.5 px-5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Continue to Salary Rules</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSave}
                  className="h-9.5 px-5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isDuplicate ? "Save Duplicated Plan" : "Create Pay Structure"}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
