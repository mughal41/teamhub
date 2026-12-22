import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  Users,
  UserCheck,
  FileClock,
  Building2,
  UserPlus,
  UsersRound,
  RotateCcw,
  ChevronRight,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { AppLayout } from "../../components/layout/AppLayout";
import { useAuth } from "../../context/AuthContext";
import { fetchDirectory, fetchOrgUnits } from "../../api/people";
import { queryKeys } from "../../api/queryKeys";
import { ApiError } from "../../api/client";

export function LiveEmployeeListView() {
  const navigate = useNavigate();
  const { user, activeOrgId, hasCapability } = useAuth();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("All");
  const [deptFilter, setDeptFilter] = React.useState("All");
  const [workModelFilter, setWorkModelFilter] = React.useState("All");
  const [cursor, setCursor] = React.useState<string | null>(null);

  const orgId = activeOrgId ?? "";
  const actorId = user?.id ?? "";
  const canOnboard = hasCapability("employees.onboarding.manage");

  const unitsQuery = useQuery({
    queryKey: queryKeys.orgUnits(orgId, actorId),
    queryFn: () => fetchOrgUnits(orgId),
    enabled: Boolean(orgId && actorId),
  });

  const filters = React.useMemo(
    () => ({
      search,
      status: statusFilter,
      departmentId: deptFilter,
      workModel: workModelFilter,
      cursor,
    }),
    [search, statusFilter, deptFilter, workModelFilter, cursor]
  );

  const directoryQuery = useQuery({
    queryKey: queryKeys.employees(orgId, actorId, filters),
    queryFn: () => fetchDirectory(orgId, { ...filters, limit: 25 }),
    enabled: Boolean(orgId && actorId),
  });

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("All");
    setDeptFilter("All");
    setWorkModelFilter("All");
    setCursor(null);
  };

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== "All" ||
    deptFilter !== "All" ||
    workModelFilter !== "All";

  const counts = directoryQuery.data?.counts;
  const items = directoryQuery.data?.items ?? [];

  return (
    <AppLayout
      title="Employees"
      breadcrumbs={[{ label: "People" }, { label: "Employees" }]}
    >
      <div className="space-y-5">
        {canOnboard && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => navigate("/employees/new")}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0E4D41] px-3.5 text-xs font-bold text-white hover:bg-[#0B3C32] transition-colors"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add Employee
            </button>
            <button
              type="button"
              onClick={() => navigate("/employees/batch")}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DCE2E0] bg-white px-3.5 text-xs font-bold text-[#203430] hover:bg-slate-50 transition-colors"
            >
              <UsersRound className="h-3.5 w-3.5" />
              Batch Import
            </button>
          </div>
        )}
        {/* KPI cards derived strictly from same-scope counts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#EBECEB] bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#475569]">Scoped Headcount</span>
              <Users className="h-4 w-4 text-[#0E4D41]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#203430]">
              {counts?.total ?? 0}
            </p>
            <p className="mt-1 text-xs text-[#475569]">Matches active policy scope</p>
          </div>

          <div className="rounded-2xl border border-[#EBECEB] bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#475569]">Active</span>
              <UserCheck className="h-4 w-4 text-[#0E4D41]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#203430]">
              {counts?.by_status?.active ?? 0}
            </p>
            <p className="mt-1 text-xs text-[#475569]">Currently active members</p>
          </div>

          <div className="rounded-2xl border border-[#EBECEB] bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#475569]">Onboarding</span>
              <FileClock className="h-4 w-4 text-[#8A4B08]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#203430]">
              {counts?.by_status?.onboarding ?? 0}
            </p>
            <p className="mt-1 text-xs text-[#475569]">Pre-start or active onboarding</p>
          </div>

          <div className="rounded-2xl border border-[#EBECEB] bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#475569]">Visible Departments</span>
              <Building2 className="h-4 w-4 text-[#35BFA3]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#203430]">
              {counts?.by_department?.length ?? 0}
            </p>
            <p className="mt-1 text-xs text-[#475569]">Scoped department summary</p>
          </div>
        </div>

        {/* Scoped Department Breakdown */}
        {counts && counts.by_department.length > 0 && (
          <div className="rounded-2xl border border-[#EBECEB] bg-white p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#203430]">Department Breakdown</h2>
              {deptFilter !== "All" && (
                <button
                  type="button"
                  onClick={() => {
                    setDeptFilter("All");
                    setCursor(null);
                  }}
                  className="text-xs font-semibold text-[#0E4D41] hover:underline"
                >
                  Clear department filter
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {counts.by_department.map((dept) => {
                const isSelected = dept.department_id && deptFilter === dept.department_id;
                return (
                  <button
                    key={dept.department_id ?? dept.department_name}
                    type="button"
                    disabled={!dept.department_id}
                    onClick={() => {
                      if (!dept.department_id) return;
                      setDeptFilter((prev) =>
                        prev === dept.department_id ? "All" : (dept.department_id ?? "All")
                      );
                      setCursor(null);
                    }}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isSelected
                        ? "border-[#0E4D41] bg-[#0E4D41] text-white"
                        : "border-[#EBECEB] bg-[#F9FAFB] text-[#203430] hover:bg-slate-100"
                    }`}
                  >
                    <span>{dept.department_name}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                        isSelected ? "bg-white/20 text-white" : "bg-white text-[#0E4D41]"
                      }`}
                    >
                      {dept.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Filter Bar & Directory Table */}
        <div className="rounded-2xl border border-[#EBECEB] bg-white overflow-hidden">
          <div className="p-4 border-b border-[#EBECEB] flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search scoped employees"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCursor(null);
                }}
                placeholder="Search name, work email, ID, or title..."
                className="w-full h-9 rounded-xl border border-[#DCE2E0] bg-[#F9FAFB] pl-9 pr-3 text-sm text-[#203430] focus:border-[#0E4D41] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCursor(null);
                }}
                className="h-9 rounded-xl border border-[#DCE2E0] bg-white px-3 text-xs font-semibold text-[#203430]"
              >
                <option value="All">All Statuses</option>
                <option value="active">Active</option>
                <option value="onboarding">Onboarding</option>
                <option value="leave">On Leave</option>
                <option value="inactive">Inactive</option>
              </select>

              <select
                aria-label="Filter by department"
                value={deptFilter}
                onChange={(e) => {
                  setDeptFilter(e.target.value);
                  setCursor(null);
                }}
                className="h-9 rounded-xl border border-[#DCE2E0] bg-white px-3 text-xs font-semibold text-[#203430]"
              >
                <option value="All">All Departments</option>
                {(unitsQuery.data?.departments ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by work model"
                value={workModelFilter}
                onChange={(e) => {
                  setWorkModelFilter(e.target.value);
                  setCursor(null);
                }}
                className="h-9 rounded-xl border border-[#DCE2E0] bg-white px-3 text-xs font-semibold text-[#203430]"
              >
                <option value="All">All Work Models</option>
                <option value="remote">Remote</option>
                <option value="hybrid">Hybrid</option>
                <option value="onsite">Onsite</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#DCE2E0] px-3 text-xs font-semibold text-[#475569] hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {directoryQuery.isLoading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-sm text-[#475569]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0E4D41]" />
              Loading scoped directory...
            </div>
          ) : directoryQuery.isError ? (
            <div className="p-8 text-center space-y-3">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#B42318]">
                <AlertCircle className="h-4 w-4" />
                {directoryQuery.error instanceof ApiError
                  ? directoryQuery.error.message
                  : "Unable to load directory."}
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => void directoryQuery.refetch()}
                  className="inline-flex h-9 items-center rounded-xl bg-[#0E4D41] px-4 text-xs font-bold text-white"
                >
                  Retry
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-bold text-[#203430]">
                {hasActiveFilters ? "No matching employees in your scope" : "No employees found"}
              </p>
              <p className="text-xs text-[#475569]">
                {hasActiveFilters
                  ? "Adjust search or filter criteria, or reset filters."
                  : "Employees within your organization scope will appear here."}
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto hidden md:block">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#EBECEB] bg-[#F9FAFB] text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">ID</th>
                      <th className="py-3 px-4">Role / Title</th>
                      <th className="py-3 px-4">Department & Team</th>
                      <th className="py-3 px-4">Work Model</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBECEB] text-sm">
                    {items.map((emp) => (
                      <tr
                        key={emp.id}
                        onClick={() => navigate(`/employees/${emp.id}`)}
                        className="hover:bg-[#F9FAFB] cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#203430]">
                            {emp.full_name}
                            {emp.is_self && (
                              <span className="ml-2 rounded-md bg-[#E6F4F1] px-1.5 py-0.5 text-[10px] font-bold text-[#0E4D41]">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#475569]">{emp.work_email}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#475569]">
                          {emp.employee_number}
                        </td>
                        <td className="py-3 px-4 text-[#203430]">{emp.job_title}</td>
                        <td className="py-3 px-4 text-xs text-[#475569]">
                          <div className="font-medium text-[#203430]">
                            {emp.department_name || "Unassigned"}
                          </div>
                          <div>{emp.primary_team_name || "No primary team"}</div>
                        </td>
                        <td className="py-3 px-4 capitalize text-xs font-semibold text-[#475569]">
                          {emp.work_model}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex rounded-lg bg-[#E6F4F1] px-2 py-0.5 text-xs font-bold capitalize text-[#0E4D41]">
                            {emp.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/employees/${emp.id}`);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold text-[#0E4D41] hover:bg-[#E6F4F1]"
                          >
                            View <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile card layout */}
              <div className="divide-y divide-[#EBECEB] md:hidden">
                {items.map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => navigate(`/employees/${emp.id}`)}
                    className="w-full text-left p-4 hover:bg-[#F9FAFB] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#203430] truncate">
                        {emp.full_name}
                      </p>
                      <p className="text-xs text-[#475569] truncate">
                        {emp.job_title} · {emp.employee_number}
                      </p>
                      <p className="text-xs text-[#475569] mt-0.5 truncate">
                        {emp.department_name || "Unassigned"} · {emp.work_model}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#475569] shrink-0" />
                  </button>
                ))}
              </div>

              {directoryQuery.data?.next_cursor && (
                <div className="p-4 border-t border-[#EBECEB] flex justify-end">
                  <button
                    type="button"
                    onClick={() => setCursor(directoryQuery.data?.next_cursor ?? null)}
                    className="inline-flex h-9 items-center rounded-xl border border-[#DCE2E0] px-4 text-xs font-bold text-[#203430] hover:bg-slate-50"
                  >
                    Next Page
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
