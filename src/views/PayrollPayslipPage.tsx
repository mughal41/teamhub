import * as React from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { PayslipModal } from "../components/payroll/PayslipModal";
import { PayrollMissingState, PayrollSubpage } from "../components/payroll/PayrollSubpage";
import { useAuth } from "../context/AuthContext";
import { filterByRoleScope } from "../lib/roleScope";
import { periodLabel } from "../lib/payrollRun";
import {
  buildPeriodPayrolls,
  isPeriodKey,
  loadPayrollWorkspace,
  payrollCheckPath,
  payrollListPath,
  periodPartsFromKey,
} from "../lib/payrollPages";

export default function PayrollPayslipPage() {
  const { periodKey: periodParam, employeeId: rawId } = useParams<{ periodKey: string; employeeId: string }>();
  const employeeId = rawId ? decodeURIComponent(rawId) : "";
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const fromCheck = searchParams.get("from") === "check";

  if (!isPeriodKey(periodParam) || !employeeId) {
    return <Navigate to="/compensation/payroll" replace />;
  }

  const parts = periodPartsFromKey(periodParam);
  if (!parts) return <Navigate to="/compensation/payroll" replace />;

  const period = periodLabel(periodParam);
  const workspace = loadPayrollWorkspace();
  const employees = user
    ? filterByRoleScope(workspace.employees, user.roleId, "payroll")
    : workspace.employees;
  const payrolls = user
    ? filterByRoleScope(workspace.payrolls, user.roleId, "payroll")
    : workspace.payrolls;
  const employee =
    buildPeriodPayrolls({
      payrolls,
      employees,
      payStructures: workspace.payStructures,
      compOverrides: workspace.compOverrides,
      month: parts.month,
      year: parts.year,
    }).find((row) => row.id === employeeId) || null;

  const listPath = payrollListPath(period);
  const backTo = fromCheck ? payrollCheckPath(period, employeeId) : listPath;
  const backLabel = fromCheck ? "Back to check payslip" : "Back to people this month";

  return (
    <PayrollSubpage
      title="Payslip"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Payroll", href: listPath },
        { label: employee?.name || "Person", href: payrollCheckPath(period, employeeId) },
        { label: "Payslip" },
      ]}
      backTo={backTo}
      backLabel={backLabel}
    >
      {!employee ? (
        <PayrollMissingState
          title="Payslip not found"
          detail="Go back to the payroll list and open this person again."
        />
      ) : (
        <PayslipModal
          isOpen
          presentation="page"
          onClose={() => navigate(backTo)}
          employee={employee}
          period={period}
        />
      )}
    </PayrollSubpage>
  );
}
