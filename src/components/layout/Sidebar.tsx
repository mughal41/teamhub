import { cn } from "@/src/lib/utils";
import {
  LayoutDashboard,
  Mail,
  Calendar,
  Users,
  UserCheck,
  LineChart,
  CircleDollarSign,
  CalendarX,
  UserPlus2,
  ShieldCheck,
  FileClock,
  Building2,
  Lock,
  CreditCard,
  TrendingUp,
  HeartPulse,
  HandCoins,
  FileBarChart,
  ScrollText,
  Wallet,
  X,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import * as React from "react";
import { TeamHubIcon } from "../ui/TeamHubLogo";
import { useAuth } from "../../context/AuthContext";
import type { NavModule } from "../../lib/rbac";

const navItems: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  id: NavModule;
  path: string;
}[] = [
  { icon: LayoutDashboard, label: "Dashboard", id: "dashboard", path: "/" },
  { icon: Mail, label: "Inbox", id: "inbox", path: "/inbox" },
  { icon: Calendar, label: "Calendar", id: "calendar", path: "/calendar" },
  { icon: Users, label: "Employees", id: "employees", path: "/employees" },
  { icon: UserCheck, label: "Attendance", id: "attendance", path: "/attendance" },
  { icon: LineChart, label: "Performance", id: "performance", path: "/performance" },
  { icon: CircleDollarSign, label: "Payroll", id: "payroll", path: "/payroll" },
  { icon: Wallet, label: "My Pay", id: "my_pay", path: "/my-pay" },
  { icon: TrendingUp, label: "Increments", id: "increments", path: "/increments" },
  { icon: HeartPulse, label: "Medical & Benefits", id: "benefits", path: "/benefits" },
  { icon: HandCoins, label: "Loans & Advances", id: "loans", path: "/loans" },
  { icon: FileBarChart, label: "Finance Reports", id: "reports", path: "/reports" },
  { icon: ScrollText, label: "Audit Log", id: "audit", path: "/audit" },
  { icon: CalendarX, label: "Leave Management", id: "leave", path: "/leave" },
  { icon: UserPlus2, label: "Recruitment", id: "recruitment", path: "/recruitment" },
];

const adminNavItems: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  id: NavModule;
  path: string;
}[] = [
  { icon: LayoutDashboard, label: "Admin Home", id: "dashboard", path: "/" },
  { icon: Users, label: "Staff Directory", id: "employees", path: "/employees" },
  { icon: Lock, label: "Roles & Teams", id: "roles_settings", path: "/settings/roles" },
  { icon: FileClock, label: "Activity History", id: "audit_logs", path: "/audit-logs" },
  { icon: Wallet, label: "My Pay", id: "my_pay", path: "/my-pay" },
  { icon: Building2, label: "Company Info", id: "org_settings", path: "/settings/organization" },
  { icon: ShieldCheck, label: "Security & Login", id: "security", path: "/settings/security" },
  { icon: CreditCard, label: "Plan & Billing", id: "billing", path: "/settings/billing" },
];

export function Sidebar({
  mobileOpen = false,
  onCloseMobile,
}: {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const location = useLocation();
  const { canAccessNav, user } = useAuth();
  const isSystemAdmin = user?.roleId === "system_admin";

  const visibleItems = (isSystemAdmin ? adminNavItems : navItems).filter((item) =>
    canAccessNav(item.id)
  );

  const renderNavLinks = (onItemClick?: () => void, compact = false) => (
    <div className={cn("px-3 sm:px-4", compact ? "space-y-0.5 py-1.5" : "space-y-1 py-2")}>
      {visibleItems.map((item) => {
        const isActive =
          location.pathname === item.path ||
          (item.path === "/" &&
            (location.pathname === "/dashboard/employee" ||
              location.pathname === "/dashboard/team-lead" ||
              location.pathname === "/dashboard/senior" ||
              location.pathname === "/dashboard/admin")) ||
          (item.path !== "/" && location.pathname.startsWith(item.path));
        return (
          <Link
            key={item.id}
            to={item.path}
            onClick={onItemClick}
            className={cn(
              "group flex items-center justify-between rounded-xl px-3.5 sm:px-4 text-sm font-medium transition-all",
              compact ? "py-2.5 min-h-[42px]" : "py-3 min-h-[44px]",
              isActive
                ? "bg-[#28C2A9] text-white shadow-sm"
                : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
            )}
          >
            <div className="flex items-center gap-3">
              <item.icon
                className={cn(
                  "h-5 w-5 shrink-0",
                  isActive ? "text-white" : "text-slate-400 group-hover:text-slate-900"
                )}
              />
              <span>{item.label}</span>
            </div>
          </Link>
        );
      })}
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="fixed left-0 top-0 hidden h-screen w-64 flex-col border-r border-slate-100 bg-white lg:flex justify-between">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-20 items-center px-8">
            <Link to="/" className="flex items-center gap-2.5 group">
              <TeamHubIcon
                size={30}
                color="#35BFA3"
                className="shrink-0 transition-transform group-hover:scale-105"
              />
              <span className="text-xl font-bold tracking-tight text-[#0E4D41] font-['DM_Sans',sans-serif]">
                TeamHub
              </span>
            </Link>
          </div>

          {user && (
            <div className="mx-4 mb-3 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Active role
              </p>
              <p className="text-xs font-bold text-[#0E4D41] truncate">{user.roleLabel}</p>
            </div>
          )}

          {/* Scrolls when a role has many modules, keeping the card below visible */}
          <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar">{renderNavLinks()}</div>
        </div>

        <div className="shrink-0 p-4 mb-4">
          {isSystemAdmin ? (
            <div className="rounded-[16px] bg-[#E4F2D3] p-5">
              <h4 className="mb-1.5 text-sm font-bold text-[#0E4D41]">Privacy & Access Rules</h4>
              <p className="mb-4 text-xs leading-relaxed text-[#4a5754]">
                Private HR and pay records stay hidden. Review roles, team structure, and recent
                changes.
              </p>
              <Link
                to="/audit-logs"
                className="flex h-9 w-full items-center justify-center rounded-lg bg-[#0E4D41] hover:bg-[#0b3c32] text-xs font-bold text-white transition-colors"
              >
                View Activity History
              </Link>
            </div>
          ) : (
            <div className="rounded-[16px] bg-[#E4F2D3] p-5">
              <h4 className="mb-2 text-sm font-bold text-[#0E4D41]">Level Up Your HR System</h4>
              <p className="mb-4 text-xs leading-relaxed text-[#4a5754]">
                TeamHub Pro gives you full control with advanced modules and extended layouts
              </p>
              <Link
                to="#"
                className="flex h-9 w-full items-center justify-center rounded-lg bg-[#28C2A9] hover:bg-[#209f8a] text-xs font-bold text-white transition-colors"
              >
                Get TeamHub Pro
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile & Tablet Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px] animate-in fade-in duration-150"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col justify-between bg-white border-r border-slate-100 shadow-2xl overflow-y-auto animate-in slide-in-from-left duration-200">
            <div>
              <div className="flex h-14 items-center justify-between px-4 border-b border-slate-100">
                <Link
                  to="/"
                  onClick={onCloseMobile}
                  className="flex items-center gap-2.5"
                >
                  <TeamHubIcon size={26} color="#35BFA3" className="shrink-0" />
                  <span className="text-lg font-bold tracking-tight text-[#0E4D41] font-['DM_Sans',sans-serif]">
                    TeamHub
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={onCloseMobile}
                  aria-label="Close navigation menu"
                  className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 border-none bg-transparent cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {user && (
                <div className="mx-3 mt-3 mb-1.5 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Active role
                  </p>
                  <p className="text-xs font-bold text-[#0E4D41] truncate">{user.roleLabel}</p>
                </div>
              )}

              {renderNavLinks(onCloseMobile, true)}
            </div>

            <div className="p-3">
              {isSystemAdmin ? (
                <div className="rounded-[14px] bg-[#E4F2D3] p-3.5">
                  <h4 className="mb-1 text-xs font-bold text-[#0E4D41]">Privacy & Access Rules</h4>
                  <p className="mb-2.5 text-[11px] leading-snug text-[#4a5754]">
                    Private HR and pay records stay hidden. Check security and recent activity.
                  </p>
                  <Link
                    to="/audit-logs"
                    onClick={onCloseMobile}
                    className="flex h-9 w-full items-center justify-center rounded-lg bg-[#0E4D41] hover:bg-[#0b3c32] text-xs font-bold text-white transition-colors"
                  >
                    View Activity History
                  </Link>
                </div>
              ) : (
                <div className="rounded-[14px] bg-[#E4F2D3] p-3.5">
                  <h4 className="mb-1 text-xs font-bold text-[#0E4D41]">Level Up Your HR System</h4>
                  <p className="mb-2.5 text-[11px] leading-snug text-[#4a5754]">
                    TeamHub Pro gives you full control with advanced modules.
                  </p>
                  <Link
                    to="#"
                    onClick={onCloseMobile}
                    className="flex h-9 w-full items-center justify-center rounded-lg bg-[#28C2A9] hover:bg-[#209f8a] text-xs font-bold text-white transition-colors"
                  >
                    Get TeamHub Pro
                  </Link>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
