import * as React from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { PolicyRulesModal } from "../components/finance/PolicyRulesModal";
import { PayrollSubpage } from "../components/payroll/PayrollSubpage";
import { useAuth } from "../context/AuthContext";
import { payrollRulesPath, rulesBackPath } from "../lib/payrollPages";

export default function PayrollRulesPage() {
  const { user, canManage } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const tab = searchParams.get("tab") === "medical" ? "medical" : "late";
  const back = rulesBackPath(searchParams.get("from"));
  const allowed = canManage("payroll") || user?.roleId === "hr_manager";

  if (!allowed) {
    return <Navigate to="/compensation/payroll" replace />;
  }

  return (
    <PayrollSubpage
      title="Late & medical rules"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Payroll", href: "/compensation/payroll" },
        { label: "Late & medical rules" },
      ]}
      backTo={back.to}
      backLabel={back.label}
    >
      <PolicyRulesModal
        presentation="page"
        initialTab={tab}
        onClose={() => navigate(back.to)}
        onTabChange={(next) => navigate(payrollRulesPath(next, searchParams.get("from") || undefined), { replace: true })}
      />
    </PayrollSubpage>
  );
}
