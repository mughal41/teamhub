import * as React from "react";
import { createPortal } from "react-dom";
import { X, Tag, ChevronDown, Check, Flag } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { getCollection, saveCollection } from "../../lib/db";
import { useAuth } from "../../context/AuthContext";
import { ROLE_IDENTITY } from "../../lib/roleScope";
import { TeamHubDatePicker } from "../ui/DatePicker";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../api/queryKeys";
import { createTask } from "../../api/timeCollab";
import { ApiError } from "../../api/client";

export interface SharedTaskItem {
  id: string;
  title: string;
  category: string;
  date: string;
  completed: boolean;
  priority?: "Normal" | "High";
}

export const TASK_CATEGORIES = [
  "Work",
  "Meetings",
  "Follow-Up",
  "Admin & HR",
  "Learning",
  "Personal",
] as const;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export interface AddTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  storageKey?: string;
  initialDate?: { year: number; month: number; day: number };
  titleLabel?: string;
  subtitleLabel?: string;
  onTaskAdded?: (task: SharedTaskItem) => void;
}

export function AddTaskModal({
  isOpen,
  onClose,
  storageKey,
  initialDate,
  titleLabel,
  subtitleLabel,
  onTaskAdded,
}: AddTaskModalProps) {
  const { user, isApiMode, activeOrgId } = useAuth();
  const queryClient = useQueryClient();
  const roleId = user?.roleId ?? "employee";
  const identity = ROLE_IDENTITY[roleId];
  const selfId = identity?.employeeId || "EMP-0178";

  const resolvedStorageKey =
    storageKey ||
    (roleId === "employee" ? `db_emp_tasks_${selfId}` : "db_tasks");

  const resolvedTitle =
    titleLabel || (roleId === "employee" ? "Add Personal Task" : "Add Task");
  const resolvedSubtitle =
    subtitleLabel ||
    "Add an action item with category, due date, and priority";

  const defaultToday = React.useMemo(() => {
    const now = new Date();
    return isApiMode
      ? { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() }
      : { year: 2035, month: 5, day: 20 };
  }, [isApiMode]);

  const [newTaskTitle, setNewTaskTitle] = React.useState("");
  const [newTaskCategory, setNewTaskCategory] = React.useState<string>("Work");
  const [newTaskPriority, setNewTaskPriority] = React.useState<"Normal" | "High">(
    "Normal"
  );
  const [newTaskDate, setNewTaskDate] = React.useState<{
    year: number;
    month: number;
    day: number;
  }>(initialDate ?? defaultToday);
  const [isTaskCatOpen, setIsTaskCatOpen] = React.useState(false);
  const [taskTitleError, setTaskTitleError] = React.useState<string | null>(null);
  const [taskTitleShake, setTaskTitleShake] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!isOpen) return;
    setNewTaskTitle("");
    setNewTaskCategory("Work");
    setNewTaskPriority("Normal");
    setNewTaskDate(initialDate ?? defaultToday);
    setTaskTitleError(null);
    setTaskTitleShake(false);
    setIsTaskCatOpen(false);
    setIsSubmitting(false);
  }, [isOpen, initialDate, defaultToday]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!newTaskTitle.trim()) {
      setTaskTitleError("Please enter a task description");
      setTaskTitleShake(true);
      window.setTimeout(() => setTaskTitleShake(false), 450);
      return;
    }

    const formattedDate = `${newTaskDate.day} ${MONTH_NAMES[newTaskDate.month]} ${newTaskDate.year}`;
    if (isApiMode && activeOrgId) {
      setIsSubmitting(true);
      const isoDue = `${newTaskDate.year}-${String(newTaskDate.month + 1).padStart(2, "0")}-${String(newTaskDate.day).padStart(2, "0")}`;
      try {
        const res = await createTask(activeOrgId, {
          title: newTaskTitle.trim(),
          description: `Category: ${newTaskCategory}`,
          priority: newTaskPriority === "High" ? "high" : "medium",
          due_date: isoDue,
        });
        if (user?.id) {
          await queryClient.invalidateQueries({
            queryKey: queryKeys.orgScope(activeOrgId, user.id),
          });
        }
        onTaskAdded?.({
          id: res.id,
          title: res.title,
          category: newTaskCategory,
          date: formattedDate,
          completed: false,
          priority: newTaskPriority,
        });
        onClose();
      } catch (err) {
        setTaskTitleError(
          err instanceof ApiError ? err.message : "Failed to save task."
        );
        setTaskTitleShake(true);
        window.setTimeout(() => setTaskTitleShake(false), 450);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const newTask: SharedTaskItem = {
      id: `task-${Date.now()}`,
      title: newTaskTitle.trim(),
      category: newTaskCategory,
      date: formattedDate,
      completed: false,
      priority: newTaskPriority,
    };

    const existing = getCollection<SharedTaskItem[]>(resolvedStorageKey, []);
    const updated = [newTask, ...existing];
    saveCollection(resolvedStorageKey, updated);

    onTaskAdded?.(newTask);
    onClose();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-task-modal-title"
      className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-[#203430]/40 backdrop-blur-[2px] p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[92dvh] sm:max-h-[90vh] flex flex-col bg-white rounded-t-2xl sm:rounded-[20px] shadow-2xl border border-[#EBECEB] overflow-hidden animate-in zoom-in-95 duration-150 text-left"
      >
        {/* Mobile Bottom-Sheet Drag Handle */}
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 bg-white rounded-t-2xl shrink-0">
          <div className="h-1 w-9 rounded-full bg-slate-200" />
        </div>

        {/* Modal Header */}
        <div className="px-3.5 sm:px-6 py-2.5 sm:py-4 border-b border-[#EBECEB] flex items-center justify-between gap-2 shrink-0 bg-white sm:rounded-t-[20px]">
          <div className="min-w-0">
            <h2
              id="add-task-modal-title"
              className="font-display text-[15px] sm:text-[17px] font-bold text-[#203430] leading-tight truncate"
            >
              {resolvedTitle}
            </h2>
            <p className="text-[10.5px] sm:text-[12px] text-[#63716E] mt-0.5 truncate">
              {resolvedSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg hover:bg-[#F7F7F7] flex items-center justify-center text-[#63716E] hover:text-[#203430] border-none bg-transparent cursor-pointer transition-colors shrink-0"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="px-3.5 sm:px-6 py-3 sm:py-5 space-y-3 sm:space-y-4 overflow-y-auto overflow-x-hidden flex-1 min-h-0">
            {/* Task Title */}
            <div className={cn(taskTitleShake && "animate-field-shake")}>
              <label className="block text-[11px] sm:text-[12px] font-bold text-[#203430] mb-1">
                Task Description <span className="text-[#0E4D41]">*</span>
              </label>
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => {
                  setNewTaskTitle(e.target.value);
                  if (taskTitleError) setTaskTitleError(null);
                }}
                placeholder="e.g., Submit Q2 handoff checklist or review pending requests..."
                autoFocus
                className={cn(
                  "w-full px-3 py-2 text-[12px] sm:text-[13px] text-[#203430] bg-[#F7F7F7] rounded-xl border outline-none transition-colors",
                  taskTitleError
                    ? "border-amber-400 bg-amber-50/40 focus:border-amber-500"
                    : "border-[#EBECEB] focus:border-[#0E4D41] focus:bg-white"
                )}
              />
              {taskTitleError && (
                <p className="text-[10.5px] font-semibold text-amber-700 mt-1">
                  {taskTitleError}
                </p>
              )}
            </div>

            {/* Category & Due Date Row */}
            <div className="grid grid-cols-2 gap-2 sm:gap-4">
              {/* Category Dropdown */}
              <div className="relative min-w-0">
                <label className="block text-[11px] sm:text-[12px] font-bold text-[#203430] mb-1">
                  Category
                </label>
                <button
                  type="button"
                  onClick={() => setIsTaskCatOpen((v) => !v)}
                  className="w-full px-2.5 sm:px-3.5 py-2 rounded-xl bg-[#F7F7F7] hover:bg-[#F0F2F1] border border-[#EBECEB] flex items-center justify-between gap-1 text-[12px] sm:text-[13px] font-medium text-[#203430] cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    <Tag className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                    <span className="truncate">{newTaskCategory}</span>
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#63716E] shrink-0" />
                </button>
                {isTaskCatOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-[1010]"
                      onClick={() => setIsTaskCatOpen(false)}
                    />
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-[1020] bg-white rounded-xl border border-[#EBECEB] shadow-xl py-1 animate-in fade-in duration-100">
                      {TASK_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setNewTaskCategory(cat);
                            setIsTaskCatOpen(false);
                          }}
                          className={cn(
                            "w-full text-left px-3 py-1.5 text-[12px] flex items-center justify-between cursor-pointer border-none transition-colors",
                            newTaskCategory === cat
                              ? "bg-[#F2F6F4] text-[#0E4D41] font-bold"
                              : "bg-transparent text-[#203430] hover:bg-[#F7F7F7] font-medium"
                          )}
                        >
                          <span>{cat}</span>
                          {newTaskCategory === cat && (
                            <Check className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Due Date using Global TeamHubDatePicker */}
              <div className="min-w-0">
                <label className="block text-[11px] sm:text-[12px] font-bold text-[#203430] mb-1">
                  Due Date
                </label>
                <div className="w-full [&>div]:w-full">
                  <TeamHubDatePicker
                    mode="date"
                    align="right"
                    year={newTaskDate.year}
                    month={newTaskDate.month}
                    day={newTaskDate.day}
                    onChange={({ year, month, day }) =>
                      setNewTaskDate({ year, month, day })
                    }
                    buttonClassName="w-full justify-between px-2.5 sm:px-3.5 py-2 rounded-xl bg-[#F7F7F7] hover:bg-[#F0F2F1] border border-[#EBECEB] text-[12px] sm:text-[13px] font-medium text-[#203430]"
                  />
                </div>
              </div>
            </div>

            {/* Priority Selector */}
            <div>
              <label className="block text-[11px] sm:text-[12px] font-bold text-[#203430] mb-1">
                Priority
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["Normal", "High"] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setNewTaskPriority(level)}
                    className={cn(
                      "px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11.5px] sm:text-[12px] font-semibold flex items-center justify-center gap-1.5 border cursor-pointer transition-all",
                      newTaskPriority === level
                        ? level === "High"
                          ? "bg-amber-50 border-amber-300 text-amber-800 shadow-2xs"
                          : "bg-[#F2F6F4] border-[#0E4D41] text-[#0E4D41] shadow-2xs"
                        : "bg-[#F7F7F7] border-[#EBECEB] text-[#63716E] hover:text-[#203430]"
                    )}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{level} Priority</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Pinned Footer */}
          <div className="px-3.5 sm:px-6 py-2.5 sm:py-3.5 border-t border-[#EBECEB] bg-[#FAFAFA] sm:rounded-b-[20px] grid grid-cols-2 sm:flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[12px] font-semibold text-[#203430] cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 px-5 rounded-xl border-none bg-[#0E4D41] hover:bg-[#0B3C32] text-[12px] font-bold text-white cursor-pointer transition-colors shadow-xs"
            >
              Create Task
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
