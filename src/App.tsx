import * as React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import DashboardPage from "./views/DashboardPage";
import EmployeeDashboardPage from "./views/EmployeeDashboardPage";
import TeamLeadDashboardPage from "./views/TeamLeadDashboardPage";
import SeniorDashboardPage from "./views/SeniorDashboardPage";
import SystemAdminDashboardPage from "./views/SystemAdminDashboardPage";
import AuditLogsPage from "./views/AuditLogsPage";
import RecruitmentPage from "./views/RecruitmentPage";
import EmployeeListPage from "./views/EmployeeListPage";
import EmployeeDetailsPage from "./views/EmployeeDetailsPage";
import LeaveManagementPage from "./views/LeaveManagementPage";
import CompensationPage from "./views/CompensationPage";
import PayrollEmployeePage from "./views/PayrollEmployeePage";
import PayrollPayslipPage from "./views/PayrollPayslipPage";
import PayrollRulesPage from "./views/PayrollRulesPage";
import PayStructureCreatePage from "./views/PayStructureCreatePage";
import PayStructureAssignPage from "./views/PayStructureAssignPage";
import PayStructureOverridePage from "./views/PayStructureOverridePage";
import AttendancePage from "./views/AttendancePage";
import PerformancePage from "./views/PerformancePage";
import InboxPage from "./views/InboxPage";
import CalendarPage from "./views/CalendarPage";
import AddEmployeePage from "./views/AddEmployeePage";
import BatchOnboardingPage from "./views/BatchOnboardingPage";
import LoginPage from "./views/LoginPage";
import SignupPage from "./views/SignupPage";
import PersonalInformationPage from "./views/PersonalInformationPage";
import SecurityPrivacyPage from "./views/SecurityPrivacyPage";
import NotificationsPage from "./views/NotificationsPage";
import NotificationSettingPage from "./views/NotificationSettingPage";
import PersonalDocumentsPage from "./views/PersonalDocumentsPage";
import RolesPermissionsPage from "./views/RolesPermissionsPage";
import OrganizationProfilePage from "./views/OrganizationProfilePage";
import BillingPage from "./views/BillingPage";
import FinanceDashboardPage from "./views/FinanceDashboardPage";
import FinanceReportsPage from "./views/FinanceReportsPage";
import AuditLogPage from "./views/AuditLogPage";
import MyPayPage from "./views/MyPayPage";
import { initDB } from "./lib/db";
import { DEMO_MODE } from "./lib/appConfig";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { GlobalModalsProvider } from "./context/GlobalModalsContext";
import { ProtectedRoute, GuestOnly } from "./components/auth/ProtectedRoute";

function RoleDashboardHome() {
  const { user } = useAuth();
  if (user?.roleId === "employee") {
    return <EmployeeDashboardPage />;
  }
  if (user?.roleId === "team_lead") {
    return <TeamLeadDashboardPage />;
  }
  if (user?.roleId === "senior") {
    return <SeniorDashboardPage />;
  }
  if (user?.roleId === "finance_manager") {
    return <FinanceDashboardPage />;
  }
  if (user?.roleId === "system_admin") {
    return <SystemAdminDashboardPage />;
  }
  return <DashboardPage />;
}

export default function App() {
  React.useEffect(() => {
    if (DEMO_MODE) {
      initDB();
    }
  }, []);

  return (
    <AuthProvider>
      <GlobalModalsProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <Routes>
          <Route
            path="/login"
            element={
              <GuestOnly>
                <LoginPage />
              </GuestOnly>
            }
          />
          <Route
            path="/signup"
            element={
              <GuestOnly>
                <SignupPage />
              </GuestOnly>
            }
          />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <RoleDashboardHome />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/employee"
            element={
              <ProtectedRoute>
                <EmployeeDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/team-lead"
            element={
              <ProtectedRoute>
                <TeamLeadDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/senior"
            element={
              <ProtectedRoute>
                <SeniorDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute>
                <SystemAdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/audit-logs"
            element={
              <ProtectedRoute>
                <AuditLogsPage />
              </ProtectedRoute>
            }
          />
          <Route path="/legacy-dashboard" element={<Navigate to="/" replace />} />
          <Route
            path="/inbox"
            element={
              <ProtectedRoute>
                <InboxPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/calendar"
            element={
              <ProtectedRoute>
                <CalendarPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employees"
            element={
              <ProtectedRoute>
                <EmployeeListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employees/new"
            element={
              <ProtectedRoute>
                <AddEmployeePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employees/batch"
            element={
              <ProtectedRoute>
                <BatchOnboardingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employees/:id"
            element={
              <ProtectedRoute>
                <EmployeeDetailsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/attendance"
            element={
              <ProtectedRoute>
                <AttendancePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/performance"
            element={
              <ProtectedRoute>
                <PerformancePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/compensation/payroll/rules"
            element={
              <ProtectedRoute>
                <PayrollRulesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/compensation/payroll/:periodKey/:employeeId/payslip"
            element={
              <ProtectedRoute>
                <PayrollPayslipPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/compensation/payroll/:periodKey/:employeeId"
            element={
              <ProtectedRoute>
                <PayrollEmployeePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/compensation/structures/new"
            element={
              <ProtectedRoute>
                <PayStructureCreatePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/compensation/structures/:structureId/duplicate"
            element={
              <ProtectedRoute>
                <PayStructureCreatePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/compensation/structures/:structureId/assign"
            element={
              <ProtectedRoute>
                <PayStructureAssignPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/compensation/structures/:structureId/people/:employeeId"
            element={
              <ProtectedRoute>
                <PayStructureOverridePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/compensation/:tab?"
            element={
              <ProtectedRoute>
                <CompensationPage />
              </ProtectedRoute>
            }
          />
          {/* Legacy compensation routes → hub tabs */}
          <Route path="/payroll/pay-structures" element={<Navigate to="/compensation/structures" replace />} />
          <Route path="/payroll" element={<Navigate to="/compensation/payroll" replace />} />
          <Route path="/increments" element={<Navigate to="/compensation/increments" replace />} />
          <Route path="/benefits" element={<Navigate to="/compensation/benefits" replace />} />
          <Route path="/loans" element={<Navigate to="/compensation/loans" replace />} />
          <Route
            path="/my-pay"
            element={
              <ProtectedRoute>
                <MyPayPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedRoute>
                <FinanceReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/audit"
            element={
              <ProtectedRoute>
                <AuditLogPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/leave"
            element={
              <ProtectedRoute>
                <LeaveManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/leave-management"
            element={
              <ProtectedRoute>
                <LeaveManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/recruitment"
            element={
              <ProtectedRoute>
                <RecruitmentPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-profile"
            element={
              <ProtectedRoute>
                <EmployeeDetailsPage selfProfileMode />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/personal-info"
            element={
              <ProtectedRoute>
                <PersonalInformationPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/personal-documents"
            element={
              <ProtectedRoute>
                <PersonalDocumentsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/security"
            element={
              <ProtectedRoute>
                <SecurityPrivacyPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/notifications"
            element={
              <ProtectedRoute>
                <NotificationSettingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <ProtectedRoute>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/roles"
            element={
              <ProtectedRoute>
                <RolesPermissionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/organization"
            element={
              <ProtectedRoute>
                <OrganizationProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/billing"
            element={
              <ProtectedRoute>
                <BillingPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </GlobalModalsProvider>
    </AuthProvider>
  );
}
