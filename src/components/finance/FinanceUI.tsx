import * as React from "react";
import { CheckCircle, X } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { Card } from "../ui/LayoutAddons";
import type { Employee } from "../../lib/db";

/** Summary card — same markup as the Payroll page stat row */
export function FinanceStatCard({
  label,
  value,
  chip,
  chipNote,
  icon: Icon,
  highlight,
  borderless,
}: {
  label: string;
  value: string;
  chip?: string;
  chipNote?: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  highlight?: boolean;
  borderless?: boolean;
}) {
  return (
    <Card
      className={cn(
        "p-3 sm:p-4 rounded-[16px] flex items-center justify-between gap-2 sm:gap-3 min-h-[84px] sm:min-h-[108px] h-auto sm:h-[116px] bg-white",
        borderless
          ? "border border-[#EBECEB] shadow-none"
          : cn(
              "shadow-2xs transition-shadow hover:shadow-xs",
              highlight ? "border border-[#35BFA3]/25" : "border border-[#EBECEB]"
            )
      )}
    >
      <div className="space-y-1 sm:space-y-1.5 min-w-0 flex-1">
        <p className="text-[11px] sm:text-[12px] text-[#63716E] font-normal leading-[125%] truncate">
          {label}
        </p>
        <p className="text-[18px] sm:text-[26px] font-bold text-[#203430] tracking-[-0.03em] leading-[115%] tabular-nums truncate">
          {value}
        </p>
        {(chip || chipNote) && (
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            {chip && (
              <div
                className={cn(
                  "px-1.5 py-0.5 rounded-[8px] flex items-center shrink-0 whitespace-nowrap",
                  highlight ? "bg-[#E4F2D3]" : "bg-[#F2F4F3]"
                )}
              >
                <span className="text-[10px] sm:text-[11px] font-semibold text-[#0E4D41] leading-[125%]">
                  {chip}
                </span>
              </div>
            )}
            {chipNote && (
              <span className="text-[10px] text-[#63716E] font-normal leading-[125%] truncate">
                {chipNote}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="h-9 w-9 sm:h-[52px] sm:w-[52px] rounded-xl flex items-center justify-center shrink-0 bg-[#E4F2D3] text-[#006B5F]">
        <Icon className="h-4.5 w-4.5 sm:h-7 sm:w-7" />
      </div>
    </Card>
  );
}

const STATUS_STYLES: Record<string, string> = {
  Approved: "bg-[#35BFA3] text-white",
  Reimbursed: "bg-[#35BFA3] text-white",
  Pending: "bg-[#F8C947] text-[#203430]",
  Rejected: "bg-[#E63D4B] text-white",
  Active: "bg-[#35BFA3] text-white",
  Closed: "bg-[#E5E6E6] text-[#203430]",
};

export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-[12px] text-[11px] leading-tight font-normal whitespace-nowrap",
        STATUS_STYLES[status] || "bg-[#E5E6E6] text-[#203430]"
      )}
    >
      {status}
    </span>
  );
}

export function EmployeeCell({ employee, fallbackId }: { employee?: Employee; fallbackId: string }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {employee?.avatar ? (
        <img
          src={employee.avatar}
          alt={employee.name}
          className="h-8 w-8 rounded-full object-cover shrink-0"
        />
      ) : (
        <div className="h-8 w-8 rounded-full bg-[#D4E7D8] shrink-0" />
      )}
      <div className="min-w-0">
        <p className="text-[12px] font-semibold text-[#203430] truncate">
          {employee?.name || "Unknown employee"}
        </p>
        <p className="text-[10px] text-[#63716E] truncate">{employee?.id || fallbackId}</p>
      </div>
    </div>
  );
}

/** Tab strip used above finance tables (All / Pending / ...) */
export function FilterTabs<T extends string>({
  tabs,
  value,
  onChange,
  counts,
}: {
  tabs: T[];
  value: T;
  onChange: (t: T) => void;
  counts?: Partial<Record<T, number>>;
}) {
  return (
    <div className="flex items-center gap-1 bg-[#F2F4F3] rounded-[10px] p-1 overflow-x-auto no-scrollbar">
      {tabs.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onChange(t)}
          className={cn(
            "h-7 px-3 rounded-[8px] text-[11px] whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5",
            value === t
              ? "bg-white text-[#35BFA3] font-bold shadow-xs"
              : "text-[#63716E] font-medium hover:text-[#203430]"
          )}
        >
          {t}
          {counts?.[t] !== undefined && (
            <span
              className={cn(
                "min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-semibold tabular-nums flex items-center justify-center",
                value === t ? "bg-[#E4F2D3] text-[#0E4D41]" : "bg-[#E5E6E6] text-[#203430]"
              )}
            >
              {counts[t]}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function FinanceModal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  maxWidth = "max-w-xl",
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#203430]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "bg-white rounded-2xl w-full border border-[#EBECEB] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200",
          maxWidth
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#EBECEB] flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-display text-[17px] font-bold text-[#203430] tracking-[-0.02em]">{title}</h2>
            {subtitle && <p className="text-[11px] text-[#63716E]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#63716E] hover:text-[#203430] hover:bg-[#F7F7F7] transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4 flex-1 min-h-0">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-white flex items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);
  const node = toast ? (
    <div className="fixed bottom-16 sm:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-[60] bg-[#203430] text-white px-4 sm:px-5 py-3 rounded-xl shadow-2xl flex items-center gap-2 border border-[#35BFA3] animate-in fade-in slide-in-from-bottom-2">
      <CheckCircle className="h-4 w-4 text-[#35BFA3] shrink-0" />
      <span className="text-xs sm:text-[13px] font-semibold">{toast}</span>
    </div>
  ) : null;
  return { showToast: setToast, toastNode: node };
}

/** Re-reads data whenever any collection is saved (saveCollection broadcasts db_updated). */
export function useDbRefresh<T>(read: () => T): T {
  const [value, setValue] = React.useState<T>(read);
  React.useEffect(() => {
    const refresh = () => setValue(read());
    window.addEventListener("db_updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("db_updated", refresh);
      window.removeEventListener("storage", refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return value;
}

export const fieldLabel = "block text-[11px] font-semibold text-[#63716E] mb-1.5";
export const fieldInput =
  "w-full h-[38px] px-3 bg-[#F7F7F7] border border-[#EBECEB] rounded-[8px] text-[12px] text-[#203430] outline-none focus:border-[#35BFA3] transition-colors";
export const primaryBtn =
  "h-9 px-5 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5";
export const secondaryBtn =
  "h-9 px-4 rounded-xl text-xs font-semibold text-[#203430] bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5";
export const dangerBtn =
  "h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#E63D4B] hover:opacity-90 shadow-2xs transition-opacity cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5";
export const tableHead = "bg-[#F7F7F7] select-none";
export const thCell = "px-4 py-3 whitespace-nowrap text-[10px] font-normal text-[#63716E]";
