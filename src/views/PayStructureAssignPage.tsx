import * as React from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { AssignStructureModal } from "../components/payroll/AssignStructureModal";
import { PayrollMissingState, PayrollSubpage } from "../components/payroll/PayrollSubpage";
import {
  getCollection,
  saveCollection,
  type Employee,
  type PayStructure,
} from "../lib/db";
import { logAudit } from "../lib/audit";
import { structuresListPath } from "../lib/payrollPages";

export default function PayStructureAssignPage() {
  const { structureId } = useParams<{ structureId: string }>();
  const navigate = useNavigate();
  const structures = getCollection<PayStructure[]>("db_pay_structures", []);
  const employees = getCollection<Employee[]>("db_employees", []);
  const structure = structures.find((s) => s.id === structureId) || null;
  const backTo = structureId ? structuresListPath(structureId) : "/compensation/structures";

  const handleApply = (
    id: string,
    assignedEmployeeIds: string[],
    assignedDepartments: string[],
    effectiveDate: string
  ) => {
    const next = structures.map((s) =>
      s.id === id ? { ...s, assignedEmployeeIds, assignedDepartments, effectiveDate } : s
    );
    saveCollection("db_pay_structures", next);
    logAudit({
      module: "Compensation",
      action: "Assigned Staff to Structure",
      target: structure?.name || id,
      note: `${assignedEmployeeIds.length} employee(s) enrolled`,
    });
    navigate(backTo, { state: { toast: `Updated enrollment (${assignedEmployeeIds.length} staff enrolled)` } });
  };

  if (!structureId) return <Navigate to="/compensation/structures" replace />;

  return (
    <PayrollSubpage
      title="Assign staff"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Pay Structures", href: "/compensation/structures" },
        { label: structure?.name || "Structure", href: backTo },
        { label: "Assign staff" },
      ]}
      backTo={backTo}
      backLabel="Back to pay structure"
    >
      {!structure ? (
        <PayrollMissingState
          title="Pay structure not found"
          detail="Go back to Pay Structures and open the plan again."
        />
      ) : (
        <AssignStructureModal
          isOpen
          presentation="page"
          onClose={() => navigate(backTo)}
          structure={structure}
          allStructures={structures}
          employees={employees}
          onApplyAssignment={handleApply}
        />
      )}
    </PayrollSubpage>
  );
}
