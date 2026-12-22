import * as React from "react";
import { RotateCcw } from "lucide-react";
import {
  AttendanceRecord,
  LeaveActivityItem,
  getCollection,
  initialAttendance,
  saveCollection,
} from "../lib/db";
import { useAuth } from "./AuthContext";
import { ROLE_IDENTITY } from "../lib/roleScope";
import { AddLeaveModal } from "../components/leave/AddLeaveModal";
import { EmployeeAttendanceRequestModal } from "../components/attendance/EmployeeAttendanceRequestModal";
import { AddTaskModal, SharedTaskItem } from "../components/tasks/AddTaskModal";

export interface ApplyLeaveModalOptions {
  lockedEmployeeId?: string;
  selfServiceMode?: boolean;
  onLeaveAdded?: (record: LeaveActivityItem) => void;
}

export interface FixPunchModalOptions {
  record?: AttendanceRecord | null;
  onUpdateRecord?: (updatedRecord: AttendanceRecord) => void;
  onWithdraw?: (record: AttendanceRecord) => void;
}

export interface AddTaskModalOptions {
  initialDate?: { year: number; month: number; day: number };
  storageKey?: string;
  titleLabel?: string;
  subtitleLabel?: string;
  onTaskAdded?: (task: SharedTaskItem) => void;
}

interface GlobalModalsContextValue {
  openApplyLeave: (options?: ApplyLeaveModalOptions) => void;
  openFixPunch: (options?: FixPunchModalOptions) => void;
  openAddTask: (options?: AddTaskModalOptions) => void;
}

const GlobalModalsContext = React.createContext<GlobalModalsContextValue | null>(
  null
);

export function GlobalModalsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, canManage, isApiMode } = useAuth();
  const roleId = user?.roleId ?? "employee";
  const identity = ROLE_IDENTITY[roleId];
  const selfId = identity?.employeeId || "EMP-0178";
  const selfName = identity?.employeeName || user?.name || "";

  // Global toast fallback (used when a page didn't attach its own feedback toast)
  const [toastState, setToastState] = React.useState<{
    message: string;
    onUndo?: () => void;
  } | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);

  const showGlobalToast = React.useCallback(
    (message: string, onUndo?: () => void) => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToastState({ message, onUndo });
      toastTimerRef.current = window.setTimeout(() => {
        setToastState(null);
        toastTimerRef.current = null;
      }, onUndo ? 6000 : 3200);
    },
    []
  );

  React.useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // 1. Apply Leave Modal state
  const [isLeaveOpen, setIsLeaveOpen] = React.useState(false);
  const [leaveOptions, setLeaveOptions] =
    React.useState<ApplyLeaveModalOptions>({});

  // 2. Fix Punch / Attendance Request Modal state
  const [isFixOpen, setIsFixOpen] = React.useState(false);
  const [fixRecord, setFixRecord] = React.useState<AttendanceRecord | null>(
    null
  );
  const [fixOptions, setFixOptions] = React.useState<FixPunchModalOptions>({});

  // 3. Add Task Modal state
  const [isTaskOpen, setIsTaskOpen] = React.useState(false);
  const [taskOptions, setTaskOptions] = React.useState<AddTaskModalOptions>({});

  const openApplyLeave = React.useCallback(
    (options?: ApplyLeaveModalOptions) => {
      const defaultSelfMode =
        options?.selfServiceMode ?? !canManage("leave");
      const defaultLockedId =
        options?.lockedEmployeeId !== undefined
          ? options.lockedEmployeeId
          : defaultSelfMode
          ? selfId
          : undefined;
      setLeaveOptions({
        ...options,
        selfServiceMode: defaultSelfMode,
        lockedEmployeeId: defaultLockedId,
      });
      setIsLeaveOpen(true);
    },
    [canManage, selfId]
  );

  const openFixPunch = React.useCallback(
    (options?: FixPunchModalOptions) => {
      if (isApiMode) {
        setFixRecord(options?.record ?? null);
        setFixOptions(options ?? {});
        setIsFixOpen(true);
        return;
      }
      let resolvedRecord: AttendanceRecord | null = null;
      if (options && "record" in options) {
        resolvedRecord = options.record ?? null;
      } else {
        const allAtt = getCollection<AttendanceRecord[]>(
          "db_attendance",
          initialAttendance
        );
        const list = allAtt.length > 0 ? allAtt : initialAttendance;
        resolvedRecord =
          list.find(
            (r) =>
              r.id === selfId ||
              (selfName && r.name.toLowerCase() === selfName.toLowerCase())
          ) ?? null;
      }
      setFixRecord(resolvedRecord);
      setFixOptions(options ?? {});
      setIsFixOpen(true);
    },
    [isApiMode, selfId, selfName]
  );

  const openAddTask = React.useCallback((options?: AddTaskModalOptions) => {
    setTaskOptions(options ?? {});
    setIsTaskOpen(true);
  }, []);

  const handleGlobalAttendanceUpdated = React.useCallback(
    (updatedRecord: AttendanceRecord) => {
      if (isApiMode) {
        setFixRecord(updatedRecord);
        if (fixOptions.onUpdateRecord) {
          fixOptions.onUpdateRecord(updatedRecord);
        } else {
          showGlobalToast(
            `Attendance correction for ${updatedRecord.date} submitted!`
          );
        }
        return;
      }
      const fullAtt = getCollection<AttendanceRecord[]>(
        "db_attendance",
        initialAttendance
      );
      const baseList = fullAtt.length > 0 ? fullAtt : initialAttendance;
      const exists = baseList.some(
        (r) => r.id === updatedRecord.id && r.date === updatedRecord.date
      );
      const next = exists
        ? baseList.map((r) =>
            r.id === updatedRecord.id && r.date === updatedRecord.date
              ? updatedRecord
              : r
          )
        : [updatedRecord, ...baseList];
      saveCollection("db_attendance", next);
      setFixRecord(updatedRecord);

      if (fixOptions.onUpdateRecord) {
        fixOptions.onUpdateRecord(updatedRecord);
      } else {
        showGlobalToast(
          exists
            ? `Punch correction for ${updatedRecord.date} submitted!`
            : `Attendance request for ${updatedRecord.date} submitted!`
        );
      }
    },
    [isApiMode, fixOptions, showGlobalToast]
  );

  const handleGlobalWithdrawFix = React.useCallback(
    (rec: AttendanceRecord) => {
      if (fixOptions.onWithdraw) {
        fixOptions.onWithdraw(rec);
        return;
      }
      if (isApiMode) {
        showGlobalToast(`Punch correction withdrawal requested for ${rec.date}`);
        return;
      }

      const snapshot = { ...rec };
      const cleared: AttendanceRecord = {
        ...rec,
        forwardedStatus: "None",
        hrApprovalStatus: "Approved",
        requestedIn: undefined,
        requestedOut: undefined,
        requestedBreakOut: undefined,
        requestedBreakIn: undefined,
        reasonCategory: undefined,
        comment: "",
        forwardedTo: "",
      };
      const fullAtt = getCollection<AttendanceRecord[]>(
        "db_attendance",
        initialAttendance
      );
      const next = fullAtt.map((r) =>
        r.id === rec.id && r.date === rec.date ? cleared : r
      );
      saveCollection("db_attendance", next);
      setFixRecord(cleared);
      showGlobalToast(`Punch fix for ${rec.date} withdrawn`, () => {
        const latest = getCollection<AttendanceRecord[]>(
          "db_attendance",
          initialAttendance
        );
        const restored = latest.map((r) =>
          r.id === snapshot.id && r.date === snapshot.date ? snapshot : r
        );
        saveCollection("db_attendance", restored);
        showGlobalToast(`Restored punch fix for ${snapshot.date}`);
      });
    },
    [fixOptions, showGlobalToast]
  );

  const value = React.useMemo(
    () => ({
      openApplyLeave,
      openFixPunch,
      openAddTask,
    }),
    [openApplyLeave, openFixPunch, openAddTask]
  );

  return (
    <GlobalModalsContext.Provider value={value}>
      {children}

      {/* Global Updated Apply Leave Modal */}
      <AddLeaveModal
        isOpen={isLeaveOpen}
        onClose={() => setIsLeaveOpen(false)}
        lockedEmployeeId={leaveOptions.lockedEmployeeId}
        selfServiceMode={leaveOptions.selfServiceMode}
        onLeaveAdded={(newRec) => {
          if (leaveOptions.onLeaveAdded) {
            leaveOptions.onLeaveAdded(newRec);
          } else {
            showGlobalToast(
              leaveOptions.selfServiceMode
                ? `${newRec.type} request submitted for approval.`
                : `Leave recorded for ${newRec.name}.`
            );
          }
        }}
      />

      {/* Global Updated Fix Punch / Fix My Punch / Missing-Date Attendance Request Modal */}
      <EmployeeAttendanceRequestModal
        isOpen={isFixOpen}
        onClose={() => {
          setIsFixOpen(false);
          setFixRecord(null);
        }}
        record={fixRecord}
        onUpdateRecord={handleGlobalAttendanceUpdated}
        onWithdraw={handleGlobalWithdrawFix}
      />

      {/* Global Updated Add Task Modal */}
      <AddTaskModal
        isOpen={isTaskOpen}
        onClose={() => setIsTaskOpen(false)}
        initialDate={taskOptions.initialDate}
        storageKey={taskOptions.storageKey}
        titleLabel={taskOptions.titleLabel}
        subtitleLabel={taskOptions.subtitleLabel}
        onTaskAdded={(newTask) => {
          if (taskOptions.onTaskAdded) {
            taskOptions.onTaskAdded(newTask);
          } else {
            showGlobalToast(`Task added to ${newTask.category}`);
          }
        }}
      />

      {/* Global Feedback Toast */}
      {toastState && (
        <div className="fixed bottom-16 sm:bottom-6 right-3 sm:right-6 left-3 sm:left-auto z-[2000] bg-[#203430] text-white px-4 sm:px-5 py-3 rounded-[14px] shadow-2xl flex items-center justify-between gap-3 border border-white/10 animate-in fade-in slide-in-from-bottom-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-6 w-6 bg-[#35BFA3] rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0">
              ✓
            </div>
            <p className="text-[12px] font-bold leading-tight truncate">
              {toastState.message}
            </p>
          </div>
          {toastState.onUndo && (
            <button
              type="button"
              onClick={() => {
                const undoFn = toastState.onUndo;
                setToastState(null);
                if (toastTimerRef.current)
                  window.clearTimeout(toastTimerRef.current);
                undoFn?.();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F2F4F3] text-[#0E4D41] text-[11px] font-bold border-none cursor-pointer shrink-0 transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              Undo
            </button>
          )}
        </div>
      )}
    </GlobalModalsContext.Provider>
  );
}

export function useGlobalModals(): GlobalModalsContextValue {
  const ctx = React.useContext(GlobalModalsContext);
  if (!ctx) {
    throw new Error(
      "useGlobalModals must be used inside <GlobalModalsProvider>"
    );
  }
  return ctx;
}
