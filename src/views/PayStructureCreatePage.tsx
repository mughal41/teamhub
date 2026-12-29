import * as React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PayStructureEditor } from "../components/payroll/PayStructureEditor";
import { PayrollMissingState, PayrollSubpage } from "../components/payroll/PayrollSubpage";
import { getCollection, saveCollection, type Employee, type PayStructure } from "../lib/db";
import { logAudit } from "../lib/audit";
import { structuresListPath } from "../lib/payrollPages";

export default function PayStructureCreatePage() {
  const { structureId } = useParams<{ structureId?: string }>();
  const navigate = useNavigate();
  const isDuplicate = Boolean(structureId);
  const structures = getCollection<PayStructure[]>("db_pay_structures", []);
  const employees = getCollection<Employee[]>("db_employees", []);
  const source = structureId ? structures.find((s) => s.id === structureId) || null : null;
  const availableDepartments = Array.from(new Set(employees.map((e) => e.dept).filter(Boolean))).sort();

  const draft = React.useMemo(() => {
    if (!isDuplicate || !source) return null;
    return {
      ...JSON.parse(JSON.stringify(source)),
      id: `STRUC-00${Date.now().toString().slice(-3)}`,
      name: `${source.name} (Copy)`,
      assignedEmployeeIds: [],
      assignedDepartments: [],
    } as PayStructure;
  }, [isDuplicate, source]);

  if (isDuplicate && !source) {
    return (
      <PayrollSubpage
        title="Duplicate pay structure"
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Pay Structures", href: "/compensation/structures" },
          { label: "Duplicate" },
        ]}
        backTo="/compensation/structures"
        backLabel="Back to pay structures"
      >
        <PayrollMissingState
          title="That pay structure was not found"
          detail="Go back and pick a structure to copy."
        />
      </PayrollSubpage>
    );
  }

  const handleSave = (saved: PayStructure) => {
    const next = [...structures, saved];
    saveCollection("db_pay_structures", next);
    logAudit({
      module: "Compensation",
      action: isDuplicate ? "Duplicated Pay Structure" : "Created Pay Structure",
      target: saved.name,
      note: `Scope: ${saved.applicableScope}`,
    });
    navigate(structuresListPath(saved.id, { created: "1" }));
  };

  return (
    <PayrollSubpage
      title={isDuplicate ? "Duplicate pay structure" : "Create pay structure"}
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Pay Structures", href: "/compensation/structures" },
        { label: isDuplicate ? "Duplicate" : "Create" },
      ]}
      backTo={isDuplicate && structureId ? structuresListPath(structureId) : "/compensation/structures"}
      backLabel="Back to pay structures"
    >
      <PayStructureEditor
        mode="create"
        presentation="page"
        initialStructure={draft}
        availableDepartments={availableDepartments}
        onSave={handleSave}
        onCancel={() =>
          navigate(isDuplicate && structureId ? structuresListPath(structureId) : "/compensation/structures")
        }
      />
    </PayrollSubpage>
  );
}
