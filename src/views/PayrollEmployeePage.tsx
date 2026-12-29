import * as React from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { EmployeePayrollModal } from "../components/payroll/EmployeePayrollModal";
import { PayrollMissingState, PayrollSubpage } from "../components/payroll/PayrollSubpage";
import { useAuth } from "../context/AuthContext";
import { filterByRoleScope } from "../lib/roleScope";
import { isLocked, periodLabel, upsertPayrollRecord } from "../lib/payrollRun";
import { logAudit } from "../lib/audit";
import {
  buildPeriodPayrolls,
  isPeriodKey,
  loadPayrollWorkspace,
  nextPersonToCheck,
  payrollCheckPath,
  payrollListPath,
  payrollPayslipPath,
  periodPartsFromKey,
} from "../lib/payrollPages";

export default function PayrollEmployeePage() {
  const { periodKey: periodParam, employeeId: rawId } = useParams<{ periodKey: string; employeeId: string }>();
  const employeeId = rawId ? decodeURIComponent(rawId) : "";
  const navigate = useNavigate();
  const { user, canManage } = useAuth();
  const canRunPayroll = canManage("payroll");
  const [tick, setTick] = React.useState(0);
  const [toast, setToast] = React.useState<string | null>(null);

  React.useEffect(() => {
    const refresh = () => setTick((n) => n + 1);
    window.addEventListener("db_updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("db_updated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 4000);
  };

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
  const rows = buildPeriodPayrolls({
    payrolls,
    employees,
    payStructures: workspace.payStructures,
    compOverrides: workspace.compOverrides,
    month: parts.month,
    year: parts.year,
  });
  const employee = rows.find((row) => row.id === employeeId) || null;
  const next = employee ? nextPersonToCheck(rows, employee.id) : null;
  const listPath = payrollListPath(period);
  void tick;

  const goList = (message?: string) => {
    navigate(listPath, message ? { state: { toast: message } } : undefined);
  };

  const savePayslip = (updatedRecord: any, okMsg: string) => {
    if (!canRunPayroll) return false;
    const res = upsertPayrollRecord(updatedRecord);
    if (!res.ok) {
      showToast(res.reason || "This payroll period is locked.");
      return false;
    }
    setTick((n) => n + 1);
    showToast(okMsg);
    return true;
  };

  return (
    <PayrollSubpage
      title="Check payslip"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Payroll", href: listPath },
        { label: employee?.name || "Person" },
      ]}
      backTo={listPath}
      backLabel="Back to people this month"
    >
      {toast && (
        <div className="fixed top-8 left-1/2 -translate-x-1/2 bg-slate-900 text-white rounded-full px-6 py-3.5 shadow-2xl z-50 text-xs font-bold">
          {toast}
        </div>
      )}

      {!employee ? (
        <PayrollMissingState
          title="This person is not on this payroll month"
          detail="Go back to the payroll list and open someone from People this month."
        />
      ) : (
        <EmployeePayrollModal
          isOpen
          presentation="page"
          onClose={() => goList()}
          employee={employee}
          period={period}
          locked={isLocked(period)}
          onSaveDraft={(updated) => {
            savePayslip(updated, `Saved ${updated.name}'s payslip. You can finish it later.`);
          }}
          onFinalize={(updated) => {
            const ok = savePayslip(updated, `${updated.name}'s payslip is ready.`);
            if (!ok) return;
            logAudit({
              module: "Payroll",
              action: "Finalized payslip",
              target: `${updated.id} · ${updated.name} · ${period}`,
              amount: parseFloat(String(updated.total).replace(/[^0-9.-]/g, "")) || 0,
            });
            goList(`${updated.name}'s payslip is ready.`);
          }}
          onPreviewPayslip={() => navigate(payrollPayslipPath(period, employee.id, "check"))}
          nextPerson={next ? { id: next.id, name: next.name } : null}
          onNext={next ? () => navigate(payrollCheckPath(period, next.id)) : undefined}
        />
      )}
    </PayrollSubpage>
  );
}
