import { cn } from "@/src/lib/utils";
import {
  LayoutDashboard,
  Mail,
  Calendar,
  Users,
  UserCheck,
  LineChart,
  CalendarX,
  UserPlus2,
  ShieldCheck,
  FileClock,
  Building2,
  Lock,
  CreditCard,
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
import { getVisibleCompensationTabs } from "../../lib/compensationTabs";

type NavItemDef = {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  id: NavModule | string;
  path: string;
  section: string;
};

const navItems: NavItemDef[] = [
  { icon: LayoutDashboard, label: "Dashboard", id: "dashboard", path: "/", section: "Overview" },
  { icon: Mail, label: "Inbox", id: "inbox", path: "/inbox", section: "Overview" },
  { icon: Calendar, label: "Calendar", id: "calendar", path: "/calendar", section: "Overview" },

  { icon: Users, label: "Employees", id: "employees", path: "/employees", section: "People & Time" },
  { icon: UserCheck, label: "Attendance", id: "attendance", path: "/attendance", section: "People & Time" },
  { icon: CalendarX, label: "Leave Management", id: "leave", path: "/leave", section: "People & Time" },
  { icon: LineChart, label: "Performance", id: "performance", path: "/performance", section: "People & Time" },

  { icon: Wallet, label: "My Pay", id: "my_pay", path: "/my-pay", section: "Compensation" },

  { icon: FileBarChart, label: "Finance Reports", id: "reports", path: "/reports", section: "Reports & Audit" },
  { icon: ScrollText, label: "Audit Log", id: "audit", path: "/audit", section: "Reports & Audit" },

  { icon: UserPlus2, label: "Recruitment", id: "recruitment", path: "/recruitment", section: "Talent" },
];

const adminNavItems: NavItemDef[] = [
  { icon: LayoutDashboard, label: "Admin Home", id: "dashboard", path: "/", section: "Overview" },
  { icon: Users, label: "Staff Directory", id: "employees", path: "/employees", section: "People & Access" },
  { icon: Lock, label: "Roles & Teams", id: "roles_settings", path: "/settings/roles", section: "People & Access" },
  { icon: FileClock, label: "Activity History", id: "audit_logs", path: "/audit-logs", section: "People & Access" },
  { icon: Wallet, label: "My Pay", id: "my_pay", path: "/my-pay", section: "Workspace" },
  { icon: Building2, label: "Company Info", id: "org_settings", path: "/settings/organization", section: "Workspace" },
  { icon: ShieldCheck, label: "Security & Login", id: "security", path: "/settings/security", section: "Workspace" },
  { icon: CreditCard, label: "Plan & Billing", id: "billing", path: "/settings/billing", section: "Workspace" },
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
  const desktopNavRef = React.useRef<HTMLDivElement>(null);
  const mobileNavRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  /** Keep the active nav item visible inside the sidebar scroll area (not the page) */
  React.useEffect(() => {
    const scrollActiveIntoView = (container: HTMLElement | null) => {
      if (!container) return;
      const active = container.querySelector<HTMLElement>('[data-active-nav="true"]');
      if (!active) return;
      const cRect = container.getBoundingClientRect();
      const aRect = active.getBoundingClientRect();
      const fullyVisible = aRect.top >= cRect.top + 4 && aRect.bottom <= cRect.bottom - 4;
      if (fullyVisible) return;
      const relativeTop = aRect.top - cRect.top + container.scrollTop;
      const target = relativeTop - container.clientHeight / 2 + aRect.height / 2;
      container.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
    };

    const id = window.requestAnimationFrame(() => {
      scrollActiveIntoView(desktopNavRef.current);
      if (mobileOpen) scrollActiveIntoView(mobileNavRef.current);
    });
    return () => window.cancelAnimationFrame(id);
  }, [location.pathname, mobileOpen, user?.roleId]);

  const visibleItems = React.useMemo(() => {
    if (isSystemAdmin) {
      return adminNavItems.filter((item) => canAccessNav(item.id as NavModule));
    }
    const compItems: NavItemDef[] = user?.roleId
      ? getVisibleCompensationTabs(user.roleId).map((t) => ({
          icon: t.icon,
          label: t.label,
          id: `comp-${t.id}`,
          path: t.path,
          section: "Compensation",
        }))
      : [];
    const base = navItems.filter((item) => canAccessNav(item.id as NavModule));
    const myPayIdx = base.findIndex((i) => i.id === "my_pay");
    if (myPayIdx >= 0) {
      return [...base.slice(0, myPayIdx), ...compItems, ...base.slice(myPayIdx)];
    }
    return [...base, ...compItems];
  }, [isSystemAdmin, user?.roleId, canAccessNav]);

  const groupedSections = React.useMemo(() => {
    const groups: { section: string; items: NavItemDef[] }[] = [];
    for (const item of visibleItems) {
      const last = groups[groups.length - 1];
      if (last && last.section === item.section) {
        last.items.push(item);
      } else {
        groups.push({ section: item.section, items: [item] });
      }
    }
    return groups;
  }, [visibleItems]);

  const roleHelperCard = React.useMemo(() => {
    if (isSystemAdmin) {
      return {
        title: "Privacy & Access Rules",
        description: "Private HR and pay records stay hidden. Review roles, teams, and activity.",
        ctaLabel: "View Activity History",
        to: "/audit-logs",
        dark: true,
      };
    }
    if (user?.roleId === "finance_manager") {
      return {
        title: "Payroll Cycle Ready",
        description: "Run monthly payroll, check increments, and settle approved claims in one flow.",
        ctaLabel: "Open Compensation",
        to: "/compensation/payroll",
        dark: false,
      };
    }
    if (user?.roleId === "hr_manager") {
      return {
        title: "Daily HR Priorities",
        description: "Review pending time-off requests, attendance fixes, and open vacancies.",
        ctaLabel: "Review Leave Queue",
        to: "/leave",
        dark: false,
      };
    }
    if (user?.roleId === "team_lead" || user?.roleId === "senior") {
      return {
        title: "Squad Operations",
        description: "Keep team check-ins accurate and verify pending requests promptly.",
        ctaLabel: "Team Attendance",
        to: "/attendance",
        dark: false,
      };
    }
    return {
      title: "Self-Service Hub",
      description: "Check monthly payslips, yearly medical limits, and submit benefit claims.",
      ctaLabel: "Open My Pay",
      to: "/my-pay",
      dark: false,
    };
  }, [isSystemAdmin, user?.roleId]);

  const renderNavLinks = (onItemClick?: () => void, compact = false) => (
    <div className={cn("px-3 sm:px-4", compact ? "space-y-3 py-2" : "space-y-4 py-2")}>
      {groupedSections.map((group) => (
        <div key={group.section} className="space-y-0.5">
          {groupedSections.length > 1 && (
            <p className="px-3.5 sm:px-4 pb-1 text-[10px] font-bold uppercase tracking-[0.07em] text-[#95A3A0]">
              {group.section}
            </p>
          )}
          {group.items.map((item) => {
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
                data-active-nav={isActive ? "true" : undefined}
                className={cn(
                  "group flex items-center justify-between rounded-xl px-3.5 sm:px-4 text-[13.5px] font-medium transition-all",
                  compact ? "py-2 min-h-[38px]" : "py-2.5 min-h-[40px]",
                  isActive
                    ? "bg-[#28C2A9] text-white shadow-sm font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <item.icon
                    className={cn(
                      "h-4.5 w-4.5 shrink-0",
                      isActive ? "text-white" : "text-slate-400 group-hover:text-slate-900"
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </div>
              </Link>
            );
          })}
        </div>
      ))}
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
              <span className="text-xl font-bold tracking-tight text-[#0E4D41] font-display">
                TeamHub
              </span>
            </Link>
          </div>

          {user && (
            <div className="mx-4 mb-3 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Active role
              </p>
              <p className="text-xs font-bold text-[#28C2A9] truncate">{user.roleLabel}</p>
            </div>
          )}

          {/* Scrolls when a role has many modules, keeping the card below visible */}
          <div
            ref={desktopNavRef}
            className="min-h-0 flex-1 overflow-y-auto custom-scrollbar [scrollbar-gutter:stable]"
          >
            {renderNavLinks()}
          </div>
        </div>

        <div className="shrink-0 p-4 mb-4">
          <div className="rounded-[16px] bg-[#E4F2D3] p-4">
            <h4 className="font-display mb-1 text-sm font-bold text-[#0E4D41]">{roleHelperCard.title}</h4>
            <p className="mb-3.5 text-xs leading-relaxed text-[#63716E]">
              {roleHelperCard.description}
            </p>
            <Link
              to={roleHelperCard.to}
              className={cn(
                "flex h-9 w-full items-center justify-center rounded-lg text-xs font-bold text-white transition-colors",
                roleHelperCard.dark
                  ? "bg-[#0E4D41] hover:bg-[#0B3C32]"
                  : "bg-[#28C2A9] hover:bg-[#209f8a]"
              )}
            >
              {roleHelperCard.ctaLabel}
            </Link>
          </div>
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
                  <span className="text-lg font-bold tracking-tight text-[#0E4D41] font-display">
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
                  <p className="text-xs font-bold text-[#28C2A9] truncate">{user.roleLabel}</p>
                </div>
              )}

              <div ref={mobileNavRef} className="min-h-0 flex-1 overflow-y-auto">
                {renderNavLinks(onCloseMobile, true)}
              </div>
            </div>

            <div className="p-3">
              <div className="rounded-[14px] bg-[#E4F2D3] p-3.5">
                <h4 className="font-display mb-1 text-xs font-bold text-[#0E4D41]">{roleHelperCard.title}</h4>
                  <p className="mb-2.5 text-[11px] leading-snug text-[#63716E]">
                    {roleHelperCard.description}
                  </p>
                  <Link
                    to={roleHelperCard.to}
                    onClick={onCloseMobile}
                    className={cn(
                      "flex h-9 w-full items-center justify-center rounded-lg text-xs font-bold text-white transition-colors",
                      roleHelperCard.dark
                        ? "bg-[#0E4D41] hover:bg-[#0B3C32]"
                        : "bg-[#28C2A9] hover:bg-[#209f8a]"
                    )}
                  >
                    {roleHelperCard.ctaLabel}
                  </Link>
                </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
