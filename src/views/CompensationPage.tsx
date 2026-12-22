import * as React from "react";
import { Navigate, useParams } from "react-router-dom";
import { AppLayout } from "../components/layout/AppLayout";
import { useAuth } from "../context/AuthContext";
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

  return (
    <AppLayout
      title={active.label}
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Compensation" },
        { label: active.label },
      ]}
    >
      <div key={active.id} role="tabpanel" className="pb-16 sm:pb-0">
        <Panel embedded />
      </div>
    </AppLayout>
  );
}
