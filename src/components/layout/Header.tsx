import * as React from "react"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../api/queryKeys";
import { fetchNotifications, markNotificationRead } from "../../api/timeCollab";
import { 
  Search, 
  Bell, 
  Settings, 
  Building2, 
  Shield, 
  BellRing, 
  Lock, 
  Cpu, 
  User, 
  FileText, 
  RefreshCw, 
  LogOut, 
  ChevronRight,
  UsersRound,
  Menu,
  Plus,
  CalendarPlus,
  Clock,
  CheckSquare,
  SlidersHorizontal
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import { Link, useNavigate } from "react-router-dom";
import { TeamHubIcon } from "../ui/TeamHubLogo";
import { useAuth, DEMO_USERS } from "../../context/AuthContext";
import { DEMO_MODE } from "../../lib/appConfig";
import { isNotificationFor } from "../../lib/notify";
import { useGlobalModals } from "../../context/GlobalModalsContext";
import {
  AttendanceRecord,
  LeaveActivityItem,
  getCollection,
  initialAttendance,
  initialLeaves,
  saveCollection,
} from "../../lib/db";
import { filterByRoleScope, ROLE_IDENTITY } from "../../lib/roleScope";

export function Header({
  title,
  breadcrumbs,
  onOpenMobileMenu,
}: {
  title: string;
  breadcrumbs: { label: string; href?: string }[];
  onOpenMobileMenu?: () => void;
}) {
  const [isOpenSettings, setIsOpenSettings] = useState(false);
  const [isOpenProfile, setIsOpenProfile] = useState(false);
  const [isOpenNotifications, setIsOpenNotifications] = useState(false);
  const [isOpenQuickActions, setIsOpenQuickActions] = useState(false);
  const [isOpenRoleSwitch, setIsOpenRoleSwitch] = useState(false);
  const [flyoutCategory, setFlyoutCategory] = useState<"all" | "requests" | "payroll" | "system">("all");

  // Notifications expect an array of feeds stored in localStorage under 'db_notifications'
  // with schema: { id: string, title: string, category: string, time: string, unread: boolean, avatar: string }
  const [flyoutNotifications, setFlyoutNotifications] = useState<any[]>(() => {
    return getCollection<any[]>("db_notifications", []);
  });
  const [leavesRaw, setLeavesRaw] = useState<LeaveActivityItem[]>(() =>
    getCollection<LeaveActivityItem[]>("db_leaves", initialLeaves)
  );
  const [attendanceRaw, setAttendanceRaw] = useState<AttendanceRecord[]>(() =>
    getCollection<AttendanceRecord[]>("db_attendance", initialAttendance)
  );

  React.useEffect(() => {
    const syncAll = () => {
      setFlyoutNotifications(getCollection<any[]>("db_notifications", []));
      setLeavesRaw(getCollection<LeaveActivityItem[]>("db_leaves", initialLeaves));
      setAttendanceRaw(getCollection<AttendanceRecord[]>("db_attendance", initialAttendance));
    };
    window.addEventListener("db_updated", syncAll);
    window.addEventListener("storage", syncAll);
    return () => {
      window.removeEventListener("db_updated", syncAll);
      window.removeEventListener("storage", syncAll);
    };
  }, []);

  const navigate = useNavigate();
  const {
    user,
    logout,
    switchRole,
    isApiMode,
    memberships,
    activeOrgId,
    switchOrg,
    canView,
    canManage,
    canApprove,
  } = useAuth();
  const queryClient = useQueryClient();
  const [isOpenOrgSwitch, setIsOpenOrgSwitch] = React.useState(false);
  const { openApplyLeave, openFixPunch, openAddTask } = useGlobalModals();
  const canOpenRoles = canManage("roles") || canView("roles");
  const canOpenOrgSettings = canManage("roles");

  const liveNotifsQuery = useQuery({
    queryKey:
      activeOrgId && user?.id
        ? queryKeys.notifications(activeOrgId, user.id)
        : ["notifications", "none"],
    queryFn: () => fetchNotifications(activeOrgId!),
    enabled: Boolean(isApiMode && activeOrgId && user?.id),
    staleTime: 15_000,
  });

  const markNotifMutation = useMutation({
    mutationFn: async (notifId: string) => {
      if (!activeOrgId) return;
      await markNotificationRead(activeOrgId, notifId);
    },
    onSuccess: () => {
      if (activeOrgId && user?.id) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.notifications(activeOrgId, user.id),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.dashboard(activeOrgId, user.id),
        });
      }
    },
  });

  const pendingActionAlerts = React.useMemo(() => {
    if (isApiMode) return [];
    const roleId = user?.roleId ?? "hr_manager";
    const identity = ROLE_IDENTITY[roleId];
    const selfId = identity?.employeeId || "";
    const selfName = (identity?.employeeName || "").trim().toLowerCase();
    const isOwn = (rec: { id?: string; name?: string }) =>
      rec.id === selfId || (rec.name || "").trim().toLowerCase() === selfName;

    const items: {
      id: string;
      title: string;
      subtitle: string;
      category: "requests";
      time: string;
      unread: boolean;
      avatar?: string;
      href: string;
    }[] = [];

    if (canView("leave")) {
      const scopedLeaves = filterByRoleScope(leavesRaw, roleId, "leave");
      if (canApprove("leave")) {
        scopedLeaves
          .filter((l) => l.status === "Pending" && !isOwn(l))
          .forEach((lv, idx) => {
            items.push({
              id: `pending-team-lv-${lv.id}-${lv.submit}-${idx}`,
              title: `${lv.name} requested ${lv.type}`,
              subtitle: `${lv.period} (${lv.duration}) · Needs Review`,
              category: "requests",
              time: lv.submit || "Pending",
              unread: true,
              avatar: lv.avatar,
              href: "/leave",
            });
          });
      }
      leavesRaw
        .filter((l) => l.status === "Pending" && isOwn(l))
        .forEach((lv, idx) => {
          items.push({
            id: `pending-my-lv-${lv.id}-${lv.submit}-${idx}`,
            title: `My ${lv.type} · Pending approval`,
            subtitle: `${lv.period} (${lv.duration})`,
            category: "requests",
            time: lv.submit || "Pending",
            unread: true,
            href: "/leave",
          });
        });
    }

    if (canView("attendance")) {
      const scopedAttendance = filterByRoleScope(attendanceRaw, roleId, "attendance");
      if (canApprove("attendance")) {
        scopedAttendance
          .filter((a) => a.forwardedStatus === "Pending" && !isOwn(a))
          .forEach((fx, idx) => {
            items.push({
              id: `pending-team-fx-${fx.id}-${fx.date}-${idx}`,
              title: `${fx.name} requested a punch fix`,
              subtitle: `${fx.date} · Forwarded for approval`,
              category: "requests",
              time: fx.date,
              unread: true,
              avatar: fx.avatar,
              href: "/attendance",
            });
          });
      }
      attendanceRaw
        .filter((a) => a.forwardedStatus === "Pending" && isOwn(a))
        .forEach((fx, idx) => {
          items.push({
            id: `pending-my-fx-${fx.id}-${fx.date}-${idx}`,
            title: `My Punch Fix · Pending`,
            subtitle: `${fx.date} · ${fx.requestedIn || fx.in} – ${fx.requestedOut || fx.out}`,
            category: "requests",
            time: fx.date,
            unread: true,
            href: "/attendance",
          });
        });
    }

    return items;
  }, [isApiMode, user?.roleId, leavesRaw, attendanceRaw, canView, canApprove]);

  const isSystemAdmin = user?.roleId === "system_admin";

  const roleFilteredFlyoutNotifications = React.useMemo(() => {
    if (isApiMode) {
      return (liveNotifsQuery.data?.items ?? []).map((n) => ({
        id: n.id,
        title: `${n.title}${n.summary ? ` — ${n.summary}` : ""}`,
        category: n.category === "leave" || n.category === "attendance" ? "requests" : n.category,
        time: new Date(n.created_at).toLocaleDateString(),
        unread: n.unread,
        link: n.action_href,
        avatar:
          "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='32' fill='%23E4F2D3'/%3E%3Ccircle cx='32' cy='25' r='11' fill='%230E4D41'/%3E%3Cpath d='M14 54c3-10 11-15 18-15s15 5 18 15' fill='%230E4D41'/%3E%3C/svg%3E",
      }));
    }
    // Targeted items (payroll approvals, payslips, claim decisions) only reach their recipient
    const mine = flyoutNotifications.filter((n) => isNotificationFor(n, user?.roleId));
    if (!isSystemAdmin) return mine;
    return mine.filter(
      (n) => n.category === "system" || n.category === "billing"
    );
  }, [isApiMode, liveNotifsQuery.data?.items, flyoutNotifications, isSystemAdmin, user?.roleId]);

  const unreadFlyoutCount = roleFilteredFlyoutNotifications.filter((n) => n.unread).length;
  const totalBellCount = unreadFlyoutCount + pendingActionAlerts.length;

  return (
    <header className="fixed top-0 inset-x-0 z-30 lg:sticky lg:top-0 lg:inset-x-auto flex h-14 sm:h-20 items-center justify-between border-b border-slate-100 bg-white/95 px-3 sm:px-8 backdrop-blur-md gap-2">
      <div className="space-y-0 sm:space-y-1 min-w-0">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          {onOpenMobileMenu && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="Open navigation menu"
              className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#203430] hover:bg-slate-50 transition-colors shrink-0 cursor-pointer"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
          )}
          <Link to="/" className="lg:hidden flex items-center shrink-0 hover:opacity-85 transition-opacity" aria-label="TeamHub Home">
            <TeamHubIcon size={20} color="#35BFA3" />
          </Link>
          <h1 className="text-[14.5px] sm:text-xl font-bold text-slate-900 truncate">{title}</h1>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-slate-400 truncate">
          {breadcrumbs.map((crumb, i) => (
            <div key={crumb.label} className="flex items-center gap-2">
              {crumb.href ? (
                <Link to={crumb.href} className="text-[#28C2A9] hover:underline font-bold transition-colors">
                  {crumb.label}
                </Link>
              ) : (
                <span className="text-slate-500 font-bold">{crumb.label}</span>
              )}
              {i < breadcrumbs.length - 1 && <span className="text-slate-300">/</span>}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-6 shrink-0">
        <div className="relative hidden md:block">
          <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search anything"
            className="h-10 w-80 rounded-full border border-slate-200 bg-white pl-11 pr-4 text-sm outline-none transition-all focus:border-[#28C2A9] focus:ring-1 focus:ring-[#28C2A9]"
          />
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Global Quick Actions Trigger (Apply Leave, Fix My Punch, Add Task) */}
          <div className="relative">
            <button
              type="button"
              id="quick-actions-trigger"
              onClick={() => {
                setIsOpenQuickActions((v) => !v);
                setIsOpenSettings(false);
                setIsOpenProfile(false);
                setIsOpenNotifications(false);
              }}
              aria-label="Quick actions"
              title="Quick actions: Apply Leave, Fix My Punch, Add Task"
              className={cn(
                "flex h-9 w-9 sm:h-10 sm:w-auto sm:px-3 items-center justify-center gap-1.5 rounded-lg sm:rounded-xl bg-[#E4F2D3] border border-[#D4E6BE] hover:bg-[#d8e8c5] text-[#0E4D41] transition-colors relative z-50 cursor-pointer font-semibold text-xs whitespace-nowrap",
                isOpenQuickActions && "border-[#0E4D41]/45 bg-[#d8e8c5]"
              )}
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Quick Action</span>
            </button>

            {isOpenQuickActions && (
              <>
                <div
                  className="fixed inset-0 z-40 cursor-default bg-transparent"
                  onClick={() => setIsOpenQuickActions(false)}
                />
                <div
                  id="quick-actions-dropdown"
                  className="fixed inset-x-3 top-[60px] sm:inset-x-auto sm:absolute sm:right-0 sm:top-12 z-50 sm:w-64 rounded-2xl border border-slate-100 bg-white p-2 shadow-2xl animate-in fade-in slide-in-from-top-2 duration-150"
                >
                  <p className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Global Quick Actions
                  </p>
                  {canView("leave") && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpenQuickActions(false);
                        openApplyLeave();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[#F8FCF3] text-left transition-colors cursor-pointer border-none bg-transparent"
                    >
                      <span className="h-8 w-8 rounded-lg bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                        <CalendarPlus className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-bold text-[#203430]">
                          {canManage("leave") ? "Add / Apply Leave" : "Apply Leave"}
                        </span>
                        <span className="block text-[10.5px] text-[#63716E] truncate">
                          Submit time-off request
                        </span>
                      </span>
                    </button>
                  )}
                  {canView("attendance") && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpenQuickActions(false);
                        openFixPunch();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[#F8FCF3] text-left transition-colors cursor-pointer border-none bg-transparent"
                    >
                      <span className="h-8 w-8 rounded-lg bg-[#28C2A9]/15 text-[#0E4D41] flex items-center justify-center shrink-0">
                        <Clock className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-bold text-[#203430]">
                          Fix My Punch
                        </span>
                        <span className="block text-[10.5px] text-[#63716E] truncate">
                          Correct time or missing date
                        </span>
                      </span>
                    </button>
                  )}
                  {canManage("roles") && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpenQuickActions(false);
                          navigate("/settings/roles");
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[#F8FCF3] text-left transition-colors cursor-pointer border-none bg-transparent"
                      >
                        <span className="h-8 w-8 rounded-lg bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                          <Lock className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[12.5px] font-bold text-[#203430]">
                            Roles & Team Setup
                          </span>
                          <span className="block text-[10.5px] text-[#63716E] truncate">
                            Assign roles, sub-roles & teams
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpenQuickActions(false);
                          navigate("/audit-logs");
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[#F8FCF3] text-left transition-colors cursor-pointer border-none bg-transparent"
                      >
                        <span className="h-8 w-8 rounded-lg bg-[#28C2A9]/15 text-[#0E4D41] flex items-center justify-center shrink-0">
                          <Shield className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[12.5px] font-bold text-[#203430]">
                            View Activity History
                          </span>
                          <span className="block text-[10.5px] text-[#63716E] truncate">
                            Check & download recent changes
                          </span>
                        </span>
                      </button>
                    </>
                  )}
                  {(!isApiMode || canView("attendance") || canView("leave")) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpenQuickActions(false);
                        openAddTask(
                          isSystemAdmin
                            ? {
                                storageKey: "db_admin_tasks_EMP-0312",
                                titleLabel: "Add Admin Task",
                                subtitleLabel: "Create admin or team checklist item",
                              }
                            : undefined
                        );
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[#F8FCF3] text-left transition-colors cursor-pointer border-none bg-transparent"
                    >
                      <span className="h-8 w-8 rounded-lg bg-slate-100 text-[#203430] flex items-center justify-center shrink-0">
                        <CheckSquare className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-bold text-[#203430]">
                          {isSystemAdmin ? "Add Admin Task" : "Add Task"}
                        </span>
                      <span className="block text-[10.5px] text-[#63716E] truncate">
                        Create checklist item
                      </span>
                    </span>
                  </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Settings Trigger & Dropdown (hidden on <640px to keep header title readable; accessible via Profile menu) */}
          <div className="relative">
            <button
              id="settings-trigger"
              onClick={() => {
                setIsOpenSettings(!isOpenSettings);
                setIsOpenQuickActions(false);
                setIsOpenProfile(false);
                setIsOpenNotifications(false);
              }}
              className={cn(
                "hidden sm:flex h-10 w-10 items-center justify-center rounded-xl bg-[#E4F2D3] border border-[#D4E6BE] text-[#0E4D41] hover:bg-[#d8e8c5] transition-colors relative z-50 cursor-pointer",
                isOpenSettings && "border-[#0E4D41]/45 bg-[#d8e8c5]"
              )}
            >
              <Settings className="h-5 w-5" />
            </button>

            {isOpenSettings && (
              <>
                {/* Transparent overlay to intercept clicks without dimming header */}
                <div 
                  className="fixed inset-0 z-40 cursor-default bg-transparent" 
                  onClick={() => setIsOpenSettings(false)}
                />
                
                {/* Settings Dropdown Card */}
                <div 
                  id="settings-dropdown"
                  className="fixed inset-x-3 top-[60px] sm:inset-x-auto sm:absolute sm:right-0 sm:top-12 z-50 sm:w-[520px] max-h-[calc(100vh-80px)] overflow-y-auto rounded-2xl border border-slate-100 bg-white py-4 sm:py-5 px-3 sm:px-4 shadow-2xl animate-in fade-in slide-in-from-top-2 duration-200 origin-top-right scale-100"
                >
                  <div className="px-3 pb-3 mb-2 border-b border-slate-100">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Workspace Settings</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <button 
                      onClick={() => {
                        setIsOpenSettings(false);
                        navigate("/settings/personal-info");
                      }}
                      className="group flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl hover:bg-brand/5 text-left transition-all w-full"
                    >
                      <div className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-50 group-hover:bg-brand/10 text-slate-500 group-hover:text-brand-dark transition-colors shrink-0">
                        <Settings className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-800">General Settings</p>
                      </div>
                    </button>

                    {canOpenOrgSettings && (
                      <button 
                        onClick={() => {
                          setIsOpenSettings(false);
                          navigate("/settings/organization");
                        }}
                        className="group flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl hover:bg-brand/5 text-left transition-all w-full"
                      >
                        <div className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-50 group-hover:bg-brand/10 text-slate-500 group-hover:text-brand-dark transition-colors shrink-0">
                          <Building2 className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-800">Organization Profile</p>
                        </div>
                      </button>
                    )}

                    <button 
                      onClick={() => {
                        setIsOpenSettings(false);
                        navigate("/settings/security");
                      }}
                      className="group flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl hover:bg-brand/5 text-left transition-all w-full"
                    >
                      <div className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-50 group-hover:bg-brand/10 text-slate-500 group-hover:text-brand-dark transition-colors shrink-0">
                        <Shield className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-800">Security & Privacy</p>
                      </div>
                    </button>

                    <button 
                      onClick={() => {
                        setIsOpenSettings(false);
                        navigate("/settings/notifications");
                      }}
                      className="group flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl hover:bg-brand/5 text-left transition-all w-full"
                    >
                      <div className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-50 group-hover:bg-brand/10 text-slate-500 group-hover:text-brand-dark transition-colors shrink-0">
                        <BellRing className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-800">Notifications</p>
                      </div>
                    </button>

                    {canOpenRoles && (
                      <button 
                        onClick={() => {
                          setIsOpenSettings(false);
                          navigate("/settings/roles");
                        }}
                        className="group flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl hover:bg-brand/5 text-left transition-all w-full"
                      >
                        <div className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-50 group-hover:bg-brand/10 text-slate-500 group-hover:text-brand-dark transition-colors shrink-0">
                          <Lock className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-800">Roles & Teams</p>
                        </div>
                      </button>
                    )}

                    {canOpenOrgSettings && (
                      <button 
                        onClick={() => {
                          setIsOpenSettings(false);
                          navigate("/settings/organization");
                        }}
                        className="group flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl hover:bg-brand/5 text-left transition-all w-full"
                      >
                        <div className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-50 group-hover:bg-brand/10 text-slate-500 group-hover:text-brand-dark transition-colors shrink-0">
                          <Cpu className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-800">API & Integrations</p>
                        </div>
                      </button>
                    )}
                  </div>
                  {canOpenOrgSettings && (
                    <div className="mt-4 pt-3 border-t border-slate-100 flex justify-center">
                      <button 
                        onClick={() => {
                          setIsOpenSettings(false);
                          navigate("/settings/billing");
                        }}
                        className="text-xs font-bold text-brand-dark hover:underline tracking-wide"
                      >
                        Manage Billing & Subscription
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Notifications Trigger & Dropdown Flyout */}
          <div className="relative">
            <button
              type="button"
              id="notification-trigger"
              onClick={() => {
                setIsOpenNotifications(!isOpenNotifications);
                setIsOpenQuickActions(false);
                setIsOpenSettings(false);
                setIsOpenProfile(false);
              }}
              className={cn(
                "relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg sm:rounded-xl bg-[#E4F2D3] border border-[#D4E6BE] text-[#0E4D41] hover:bg-[#d8e8c5] transition-colors cursor-pointer z-50",
                isOpenNotifications && "border-[#0E4D41]/45 bg-[#d8e8c5]"
              )}
            >
              <Bell className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
              {totalBellCount > 0 && (
                <span
                  aria-label={`${totalBellCount} notifications and pending actions`}
                  className="absolute -right-1 -top-1 min-w-[18px] h-[18px] px-1 rounded-full border-2 border-white bg-[#28C2A9] text-white text-[10px] font-bold leading-none flex items-center justify-center tabular-nums shadow-2xs"
                >
                  {totalBellCount > 99 ? "99+" : totalBellCount}
                </span>
              )}
            </button>

            {isOpenNotifications && (
              <>
                {/* Transparent backdrop overlay */}
                <div 
                  className="fixed inset-0 z-40 cursor-default bg-transparent" 
                  onClick={() => setIsOpenNotifications(false)}
                />

                {/* Dropdown Container */}
                <div 
                  id="notification-dropdown"
                  className="fixed inset-x-3 top-[60px] sm:inset-x-auto sm:absolute sm:right-0 sm:top-12 z-50 sm:w-[400px] bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200 origin-top-right transform"
                >
                  {/* Header */}
                  <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 bg-white">
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-sm text-slate-900">Notifications</h2>
                      {totalBellCount > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold tabular-nums">
                          {totalBellCount}
                        </span>
                      )}
                    </div>
                    <button 
                      type="button"
                      onClick={() => {
                        if (isApiMode) {
                          roleFilteredFlyoutNotifications
                            .filter((n) => n.unread)
                            .forEach((n) => markNotifMutation.mutate(String(n.id)));
                          return;
                        }
                        const updated = flyoutNotifications.map(n => ({ ...n, unread: false }));
                        setFlyoutNotifications(updated);
                        saveCollection("db_notifications", updated);
                      }}
                      className="text-[#006b5f] hover:text-[#005047] font-bold text-[11px] tracking-wide cursor-pointer hover:underline"
                    >
                      Mark all as read
                    </button>
                  </div>

                  {/* Categories/Tabs in Popover */}
                  <div className="flex px-4 pt-2 border-b border-slate-150 bg-slate-50/40 gap-1 overflow-x-auto no-scrollbar">
                    {(isSystemAdmin
                      ? (["all", "system"] as const)
                      : (["all", "requests", "payroll", "system"] as const)
                    ).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setFlyoutCategory(tab)}
                        className={cn(
                          "px-3 pb-2 text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer border-b-2 border-transparent whitespace-nowrap flex items-center gap-1.5",
                          flyoutCategory === tab 
                            ? "text-[#0E4D41] border-[#0E4D41] font-bold" 
                            : "text-slate-400 hover:text-slate-600 font-semibold"
                        )}
                      >
                        <span>{tab}</span>
                        {tab === "requests" && pendingActionAlerts.length > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[9.5px] font-bold tabular-nums">
                            {pendingActionAlerts.length}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>

                  {/* List Items of alerts */}
                  <div className="max-h-[360px] overflow-y-auto divide-y divide-slate-100 custom-scrollbar">
                    {(() => {
                      const visiblePending =
                        flyoutCategory === "all" || flyoutCategory === "requests"
                          ? pendingActionAlerts
                          : [];
                      const visibleAlerts = roleFilteredFlyoutNotifications.filter(
                        (n) => flyoutCategory === "all" || n.category === flyoutCategory
                      );

                      if (visiblePending.length === 0 && visibleAlerts.length === 0) {
                        return (
                          <div className="p-8 text-center text-slate-400 font-medium text-xs">
                            No alerts in this category.
                          </div>
                        );
                      }

                      return (
                        <>
                          {visiblePending.map((reqItem) => (
                            <div
                              key={reqItem.id}
                              onClick={() => {
                                setIsOpenNotifications(false);
                                navigate(reqItem.href);
                              }}
                              className="p-3.5 sm:p-4 flex gap-3 hover:bg-[#F8FCF3] bg-[#F8FCF3]/60 transition-colors cursor-pointer relative group"
                            >
                              <div className="absolute right-4 top-1/2 -translate-y-1/2 w-2 h-2 bg-[#28C2A9] rounded-full shrink-0" />
                              <div className="shrink-0 mt-0.5">
                                {reqItem.avatar ? (
                                  <img
                                    src={reqItem.avatar}
                                    className="w-8 h-8 rounded-full border border-slate-100 object-cover"
                                    alt={reqItem.title}
                                  />
                                ) : (
                                  <div className="w-8 h-8 rounded-lg flex items-center justify-center text-xs shrink-0 bg-[#E4F2D3] text-[#0E4D41]">
                                    <Bell className="h-4 w-4" />
                                  </div>
                                )}
                              </div>
                              <div className="flex-grow pr-4 min-w-0">
                                <p className="text-xs leading-snug text-[#203430] font-bold truncate">
                                  {reqItem.title}
                                </p>
                                <p className="text-[11px] text-[#63716E] truncate mt-0.5">
                                  {reqItem.subtitle}
                                </p>
                                <span className="text-[10px] text-[#0E4D41] uppercase tracking-wide font-bold inline-block mt-1">
                                  {reqItem.time} • Pending Action
                                </span>
                              </div>
                            </div>
                          ))}

                          {visibleAlerts.map((item) => (
                            <div 
                              key={item.id}
                              className={cn(
                                "p-4 flex gap-3 hover:bg-slate-50 transition-colors cursor-pointer relative group",
                                item.unread ? "bg-[#d4e7d8]/10" : "bg-white"
                              )}
                              onClick={() => {
                                if (isApiMode) {
                                  if (item.unread) markNotifMutation.mutate(String(item.id));
                                } else {
                                  const updated = flyoutNotifications.map(n => n.id === item.id ? { ...n, unread: false } : n);
                                  setFlyoutNotifications(updated);
                                  saveCollection("db_notifications", updated);
                                }
                                if (item.link) {
                                  setIsOpenNotifications(false);
                                  navigate(item.link);
                                }
                              }}
                            >
                              {/* Circle indicators of unread state */}
                              {item.unread && (
                                <div className="absolute right-4 top-1/2 -translate-y-1/2 w-2 h-2 bg-[#006b5f] rounded-full shrink-0" />
                              )}

                              {/* Icon or Avatar */}
                              <div className="shrink-0 mt-0.5">
                                {item.avatar ? (
                                  <img src={item.avatar} className="w-8 h-8 rounded-full border border-slate-100 object-cover" alt="Avatar" />
                                ) : (
                                  <div className={cn(
                                    "w-8 h-8 rounded-lg flex items-center justify-center text-xs shrink-0 select-none",
                                    item.category === "payroll" ? "bg-emerald-50 text-[#006b5f]" : "bg-slate-50 text-slate-500"
                                  )}>
                                    <Bell className="h-4 w-4" />
                                  </div>
                                )}
                              </div>

                              <div className="flex-grow pr-4">
                                <p className={cn(
                                  "text-xs leading-snug text-slate-800",
                                  item.unread ? "font-bold" : "font-semibold"
                                )}>
                                  {item.title}
                                </p>
                                <span className="text-[10px] text-slate-400 uppercase tracking-wide font-bold inline-block mt-1">
                                  {item.time} • {item.category}
                                </span>
                              </div>
                            </div>
                          ))}
                        </>
                      );
                    })()}
                  </div>

                  {/* Popover Footer link layout */}
                  <div className="p-3 text-center bg-slate-50/50 border-t border-slate-100">
                    <Link 
                      to="/notifications"
                      onClick={() => setIsOpenNotifications(false)}
                      className="text-[#006b5f] hover:text-[#005047] font-bold text-xs tracking-wider uppercase hover:underline block py-1.5"
                    >
                      View All Notifications
                    </Link>
                  </div>

                </div>
              </>
            )}
          </div>
        </div>

        <div className="hidden sm:block h-10 w-[1px] bg-slate-100" />

        {/* Profile Trigger & Dropdown */}
        <div className="relative">
          <button 
            onClick={() => {
              setIsOpenProfile(!isOpenProfile);
              setIsOpenQuickActions(false);
              setIsOpenSettings(false);
              setIsOpenNotifications(false);
            }}
            className={cn(
              "flex items-center gap-3 cursor-pointer hover:bg-slate-50 p-1 sm:p-1.5 rounded-xl transition-all relative z-50 focus:outline-none text-left",
              isOpenProfile && "bg-slate-100"
            )}
          >
            <div className="relative">
              <img
                src={user?.avatar}
                alt={user?.name ?? "User"}
                className="h-8 w-8 sm:h-10 sm:w-10 rounded-full object-cover ring-2 ring-slate-100"
              />
              <div className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 sm:h-3 sm:w-3 rounded-full border-2 border-white bg-emerald-500" />
            </div>
            <div className="flex flex-col items-start hidden sm:flex leading-tight">
              <span className="text-sm font-bold text-slate-900">{user?.name ?? "User"}</span>
              <span className="text-[10px] font-medium text-slate-400">{user?.roleLabel ?? "Guest"}</span>
            </div>
          </button>

          {isOpenProfile && (
            <>
              {/* Transparent overlay for profile dropdown */}
              <div 
                className="fixed inset-0 z-40 cursor-default bg-transparent" 
                onClick={() => setIsOpenProfile(false)}
              />

              {/* Profile Dropdown menu card */}
              <div 
                id="profile-dropdown"
                className="fixed inset-x-3 top-[60px] sm:inset-x-auto sm:absolute sm:right-0 sm:top-12 z-50 sm:w-80 max-h-[calc(100vh-80px)] overflow-y-auto rounded-2xl border border-slate-100 bg-white shadow-2xl animate-in fade-in slide-in-from-top-2 duration-200"
              >
                {/* Header profile panel */}
                <div className="p-5 bg-slate-50/50 flex flex-col items-center text-center border-b border-slate-100">
                  <div className="relative mb-3">
                    <img 
                      src={user?.avatar}
                      alt={user?.name ?? "User"} 
                      className="w-20 h-20 rounded-full border-2 border-brand object-cover" 
                    />
                    <div className="absolute bottom-0 right-0 w-6 h-6 bg-brand-dark border-2 border-white rounded-full flex items-center justify-center">
                      <span className="text-[10px] text-white font-bold">✓</span>
                    </div>
                  </div>
                  <h3 className="font-bold text-slate-800 text-base">{user?.name}</h3>
                  <p className="text-brand-dark font-semibold text-xs mt-0.5">{user?.roleLabel}</p>
                  <p className="text-[11px] text-slate-400 mt-1">{user?.email}</p>
                </div>

                {/* List items */}
                <div className="p-2 space-y-0.5">
                  <button 
                    onClick={() => {
                      setIsOpenProfile(false);
                      navigate("/my-profile");
                    }}
                    className="flex items-center gap-3.5 w-full px-4.5 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors font-medium text-sm text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <User className="h-4.5 w-4.5 text-slate-400" />
                    <span>Personal Information</span>
                  </button>

                  <button 
                    onClick={() => {
                      setIsOpenProfile(false);
                      navigate("/settings/security");
                    }}
                    className="flex items-center justify-between w-full px-4.5 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors font-medium text-sm text-slate-600 hover:text-slate-900"
                  >
                    <div className="flex items-center gap-3.5">
                      <Settings className="h-4.5 w-4.5 text-slate-400" />
                      <span>Account Settings</span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </button>

                  <button 
                    onClick={() => {
                      setIsOpenProfile(false);
                      navigate("/settings/personal-documents");
                    }}
                    className="flex items-center gap-3.5 w-full px-4.5 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors font-medium text-sm text-slate-600 hover:text-slate-900"
                  >
                    <FileText className="h-4.5 w-4.5 text-slate-400" />
                    <span>Personal Documents</span>
                  </button>

                  <button 
                    type="button"
                    onClick={() => {
                      setIsOpenProfile(false);
                      setIsOpenSettings(true);
                    }}
                    className="sm:hidden flex items-center justify-between w-full px-4.5 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors font-medium text-sm text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5">
                      <SlidersHorizontal className="h-4.5 w-4.5 text-slate-400" />
                      <span>Workspace Settings</span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </button>

                  <div className="h-px bg-slate-100 my-1" />

                  {/* Demo only: switch role without re-login (off unless VITE_DEMO_MODE=true) */}
                  {DEMO_MODE && (
                  <div className="relative">
                    <button 
                      onClick={() => setIsOpenRoleSwitch(!isOpenRoleSwitch)}
                      className="flex items-center justify-between w-full px-4.5 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors font-medium text-sm text-slate-600 hover:text-slate-900"
                    >
                      <div className="flex items-center gap-3.5">
                        <UsersRound className="h-4.5 w-4.5 text-slate-400" />
                        <span>Switch Role (demo)</span>
                      </div>
                      <ChevronRight className={cn("h-4 w-4 text-slate-400 transition-transform", isOpenRoleSwitch && "rotate-90")} />
                    </button>
                    {isOpenRoleSwitch && (
                      <div className="mx-2 mb-2 rounded-xl border border-slate-100 bg-slate-50 p-1.5 space-y-0.5 max-h-48 overflow-y-auto">
                        {DEMO_USERS.map((demo) => (
                          <button
                            key={demo.id}
                            type="button"
                            onClick={() => {
                              switchRole(demo.roleId);
                              setIsOpenRoleSwitch(false);
                              setIsOpenProfile(false);
                              navigate("/");
                            }}
                            className={cn(
                              "w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors",
                              user?.roleId === demo.roleId
                                ? "bg-[#0E4D41] text-white"
                                : "text-slate-600 hover:bg-white"
                            )}
                          >
                            {demo.roleLabel}
                            <span className="block text-[10px] font-medium opacity-70">{demo.email}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  )}

                  {isApiMode && memberships.length > 0 && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setIsOpenOrgSwitch(!isOpenOrgSwitch)}
                        className="flex items-center justify-between w-full px-4.5 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors font-medium text-sm text-slate-600 hover:text-slate-900"
                      >
                        <div className="flex items-center gap-3.5">
                          <RefreshCw className="h-4.5 w-4.5 text-slate-400" />
                          <span>Switch Workspace</span>
                        </div>
                        <ChevronRight className={cn("h-4 w-4 text-slate-400 transition-transform", isOpenOrgSwitch && "rotate-90")} />
                      </button>
                      {isOpenOrgSwitch && (
                        <div className="mx-2 mb-2 rounded-xl border border-slate-100 bg-slate-50 p-1.5 space-y-0.5 max-h-44 overflow-y-auto">
                          {memberships.map((m) => (
                            <button
                              key={m.org_id}
                              type="button"
                              onClick={() => {
                                void switchOrg(m.org_id).then(() => {
                                  setIsOpenOrgSwitch(false);
                                  setIsOpenProfile(false);
                                  navigate("/");
                                });
                              }}
                              className={cn(
                                "w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors",
                                activeOrgId === m.org_id
                                  ? "bg-[#0E4D41] text-white"
                                  : "text-slate-600 hover:bg-white"
                              )}
                            >
                              {m.org_name}
                              <span className="block text-[10px] font-medium opacity-70">{m.org_slug}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {!isApiMode && (
                    <button
                      onClick={() => {
                        setIsOpenProfile(false);
                      }}
                      className="flex items-center gap-3.5 w-full px-4.5 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors font-medium text-sm text-slate-600 hover:text-slate-900"
                    >
                      <RefreshCw className="h-4.5 w-4.5 text-slate-400" />
                      <span>Switch Workspace</span>
                    </button>
                  )}

                  <button 
                    onClick={() => {
                      setIsOpenProfile(false);
                      logout();
                      navigate("/login");
                    }}
                    className="flex items-center gap-3.5 w-full px-4.5 py-2.5 rounded-xl hover:bg-slate-100 text-left transition-colors font-semibold text-sm text-[#203430] hover:text-[#0E4D41] cursor-pointer"
                  >
                    <LogOut className="h-4.5 w-4.5 text-[#63716E]" />
                    <span>Log Out</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
