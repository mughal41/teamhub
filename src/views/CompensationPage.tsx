import * as React from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { AppLayout } from "../components/layout/AppLayout";
import { useAuth } from "../context/AuthContext";
import { cn } from "@/src/lib/utils";
import {
  getVisibleCompensationTabs,
  resolveCompensationTab,
  type CompensationTabId,
} from "../lib/compensationTabs";
import PayrollPage from "./PayrollPage";
import PayStructuresPage from "./PayStructuresPage";
import IncrementsPage from "./IncrementsPage";
import MedicalBenefitsPage from "./MedicalBenefitsPage";
import LoansPage from "./LoansPage";

const TAB_PANELS: Record<
  CompensationTabId,
  React.ComponentType<{ embedded?: boolean }>
> = {
  payroll: PayrollPage,
  structures: PayStructuresPage,
  increments: IncrementsPage,
  benefits: MedicalBenefitsPage,
  loans: LoansPage,
};

export default function CompensationPage() {
  const { tab: tabParam } = useParams<{ tab?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const roleId = user?.roleId;

  const visibleTabs = React.useMemo(
    () => (roleId ? getVisibleCompensationTabs(roleId) : []),
    [roleId]
  );

  if (!roleId || visibleTabs.length === 0) {
    return <Navigate to="/" replace />;
  }

  const active = resolveCompensationTab(roleId, tabParam);
  if (!active) {
    return <Navigate to="/" replace />;
  }

  if (tabParam !== active.id) {
    return <Navigate to={`/compensation/${active.id}`} replace />;
  }

  const Panel = TAB_PANELS[active.id];
  const ActiveIcon = active.icon;

  return (
    <AppLayout
      title="Compensation"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Compensation" },
        { label: active.label },
      ]}
    >
      <div className="space-y-5 pb-16 sm:pb-0">
        {/* Same card language as Payroll / Leave / Attendance */}
        <div className="bg-white rounded-[16px] p-4 border border-[#EBECEB] shadow-2xs space-y-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
              <ActiveIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0 pt-0.5">
              <h2 className="text-[16px] font-bold text-[#203430] leading-tight truncate">
                {active.label}
              </h2>
              <p className="text-[12px] text-[#63716E] mt-0.5 leading-snug">
                {active.description}
              </p>
            </div>
          </div>

          {/* Filter-pill tab strip — canonical TeamHub pattern */}
          <div
            role="tablist"
            aria-label="Compensation sections"
            className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {visibleTabs.map((t) => {
              const Icon = t.icon;
              const isActive = t.id === active.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    if (!isActive) navigate(t.path);
                  }}
                  className={cn(
                    "h-[34px] px-3 rounded-[8px] text-[12px] font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer",
                    isActive
                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                      : "bg-[#F7F7F7] text-[#63716E] hover:bg-[#E4F2D3] hover:text-[#0E4D41]"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="sm:hidden whitespace-nowrap">{t.shortLabel}</span>
                  <span className="hidden sm:inline whitespace-nowrap">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div key={active.id} role="tabpanel">
          <Panel embedded />
        </div>
      </div>
    </AppLayout>
  );
}
