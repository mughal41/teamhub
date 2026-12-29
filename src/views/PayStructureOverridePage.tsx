import * as React from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { EmployeeOverrideModal } from "../components/payroll/EmployeeOverrideModal";
import { PayrollMissingState, PayrollSubpage } from "../components/payroll/PayrollSubpage";
import {
  getCollection,
  saveCollection,
  type Employee,
  type EmployeeCompensationOverride,
  type PayStructure,
} from "../lib/db";
import { logAudit } from "../lib/audit";
import { structuresListPath } from "../lib/payrollPages";

export default function PayStructureOverridePage() {
  const { structureId, employeeId: rawId } = useParams<{ structureId: string; employeeId: string }>();
  const employeeId = rawId ? decodeURIComponent(rawId) : "";
  const navigate = useNavigate();
  const structures = getCollection<PayStructure[]>("db_pay_structures", []);
  const employees = getCollection<Employee[]>("db_employees", []);
  const overrides = getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", []);
  const structure = structures.find((s) => s.id === structureId) || null;
  const employee = employees.find((e) => e.id === employeeId) || null;
  const backTo = structureId ? structuresListPath(structureId) : "/compensation/structures";
  const existingOverride =
    structure && employee
      ? overrides.find((o) => o.employeeId === employee.id && o.structureId === structure.id) || null
      : null;

  if (!structureId || !employeeId) return <Navigate to="/compensation/structures" replace />;

  const handleSave = (newOverride: EmployeeCompensationOverride) => {
    const filtered = overrides.filter(
      (o) => !(o.employeeId === newOverride.employeeId && o.structureId === newOverride.structureId)
    );
    saveCollection("db_comp_overrides", [...filtered, newOverride]);
    logAudit({
      module: "Compensation",
      action: "Saved Employee Pay Override",
      target: employee?.name || newOverride.employeeId,
      note: `Structure ${newOverride.structureId}`,
    });
    navigate(backTo, {
      state: { toast: `Saved custom allowances for ${employee?.name || "employee"}` },
    });
  };

  return (
    <PayrollSubpage
      title="Customize allowances"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Pay Structures", href: "/compensation/structures" },
        { label: structure?.name || "Structure", href: backTo },
        { label: employee?.name || "Person" },
      ]}
      backTo={backTo}
      backLabel="Back to pay structure"
    >
      {!structure || !employee ? (
        <PayrollMissingState
          title="This person or pay structure was not found"
          detail="Go back to the pay structure and open Customize again."
        />
      ) : (
        <EmployeeOverrideModal
          isOpen
          presentation="page"
          onClose={() => navigate(backTo)}
          employee={employee}
          structure={structure}
          existingOverride={existingOverride}
          onSaveOverride={handleSave}
        />
      )}
    </PayrollSubpage>
  );
}
