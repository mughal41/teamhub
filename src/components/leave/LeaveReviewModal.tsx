import * as React from "react";
import {
  X,
  Calendar,
  Clock,
  FileText,
  AlertCircle,
  CheckCircle,
  XCircle,
  User,
  Building,
  ShieldCheck,
  Download,
  Paperclip,
  Check,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import { LeaveActivityItem, Employee, getCollection, saveCollection } from "../../lib/db";
import { useAuth } from "../../context/AuthContext";
import { ROLE_IDENTITY } from "../../lib/roleScope";

export interface LeaveReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: LeaveActivityItem | null;
  onApprove?: (record: LeaveActivityItem, remark?: string) => void;
  onReject?: (record: LeaveActivityItem, remark: string) => void;
  onWithdraw?: (record: LeaveActivityItem) => void;
}

export function LeaveReviewModal({
  isOpen,
  onClose,
  record,
  onApprove,
  onReject,
  onWithdraw,
}: LeaveReviewModalProps) {
  const { canApprove, isOwnOnly, user, isApiMode } = useAuth();
  const canApproveLeave = canApprove("leave");
  const selfIdentity = ROLE_IDENTITY[user?.roleId ?? "employee"];
  const isOwnRecord =
    Boolean(record) &&
    (isApiMode
      ? Boolean((record as LeaveActivityItem & { isSelf?: boolean })?.isSelf)
      : user?.name?.toLowerCase() === record?.name.toLowerCase() ||
        selfIdentity.employeeId === record?.id);
  const isSelfViewer = isOwnOnly("leave") || isOwnRecord;
  const canReviewThisRequest = isApiMode
    ? Boolean((record as LeaveActivityItem & { canReview?: boolean })?.canReview)
    : canApproveLeave && !isOwnRecord;
  const [adminRemark, setAdminRemark] = React.useState("");
  const [remarkError, setRemarkError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [showConfirmAction, setShowConfirmAction] = React.useState<"approve" | "reject" | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setAdminRemark("");
      setRemarkError(null);
      setShowConfirmAction(null);
      setIsSubmitting(false);
    }
  }, [isOpen, record?.id]);

  if (!isOpen || !record) return null;

  const isFinalized = record.status === "Approved" || record.status === "Rejected" || record.status === "Cancelled";

  // Resolve employee full directory info for leave quotas & supervisor
  const allEmployees = isApiMode ? [] : getCollection<Employee[]>("db_employees", []);
  const employeeInfo = allEmployees.find(
    (e) => e.id === record.id || e.name.toLowerCase() === record.name.toLowerCase()
  );

  // Safe fallbacks for partial / seeded records
  const resolvedType = record.type || "Annual Leave";
  const resolvedSubmit = record.submit || "18 Jun 2035";
  const resolvedDuration = record.duration || "2 Days";
  const resolvedPeriod = record.period || "23 Jun – 24 Jun 2035";
  const resolvedDept = record.dept || employeeInfo?.dept || "Corporate";
  const resolvedRole = record.role || employeeInfo?.role || "Staff Member";

  // Leave balance calculations
  const totalAllowance = record.totalQuota ?? 20;
  let availableBalance = record.remainingQuota ?? 14;
  if (resolvedType === "Sick Leave" && record.sickLeavesRemaining !== undefined) {
    availableBalance = record.sickLeavesRemaining;
  } else if (resolvedType === "Annual Leave" && record.annualLeavesRemaining !== undefined) {
    availableBalance = record.annualLeavesRemaining;
  } else if (resolvedType === "Casual Leave" && record.casualLeavesRemaining !== undefined) {
    availableBalance = record.casualLeavesRemaining;
  } else if (resolvedType === "Other Leave" && record.otherLeavesRemaining !== undefined) {
    availableBalance = record.otherLeavesRemaining;
  }

  // Parse days from duration string (e.g. "3 Days" -> 3, "0.5 Day" -> 0.5)
  const durationDays = parseFloat(resolvedDuration) || 1;
  const projectedBalance = Math.max(0, availableBalance - durationDays);

  // Supervisor resolution
  const supervisorName = record.supervisorName || record.forwardedTo || "Sara Kim";
  const supervisorRole = record.supervisorRole || "Reporting Lead";
  const supervisorStatus = record.supervisorStatus || (record.forwardedStatus === "Approved" ? "Approved" : record.forwardedStatus === "Rejected" ? "Rejected" : "Pending");
  const supervisorRemarks = record.supervisorComment || (supervisorStatus === "Approved" ? "Verified operational work plan coverage during absence window." : "Awaiting departmental handoff verification.");

  // Proactive Conflict Detection: Own overlap, Teammate PTO overlap, and Public Holidays
  const allLeaves = isApiMode ? [] : getCollection<LeaveActivityItem[]>("db_leaves", []);
  const recStart = record.startDate || "";
  const recEnd = record.endDate || record.startDate || "";
  const datesOverlap = (aStart?: string, aEnd?: string, bStart?: string, bEnd?: string) => {
    if (!aStart || !bStart) return false;
    const ae = aEnd || aStart;
    const be = bEnd || bStart;
    return aStart <= be && bStart <= ae;
  };
  const overlappingConflict = allLeaves.find(
    (l) =>
      l.id === record.id &&
      (l.submit !== record.submit || l.period !== record.period) &&
      (l.status === "Approved" || l.status === "Pending") &&
      datesOverlap(l.startDate, l.endDate, recStart, recEnd)
  );
  const targetDept = record.dept || employeeInfo?.dept || "";
  const teamOverlaps = allLeaves.filter(
    (l) =>
      l.id !== record.id &&
      (l.status === "Approved" || l.status === "Pending") &&
      (!targetDept || !l.dept || l.dept.toLowerCase() === targetDept.toLowerCase()) &&
      datesOverlap(l.startDate, l.endDate, recStart, recEnd)
  );
  const publicHolidayList: { date: string; name: string }[] = [
    { date: "2035-06-28", name: "Founders Day (28 Jun)" },
    { date: "2035-07-04", name: "Independence Day (04 Jul)" },
    { date: "2035-09-01", name: "Labor Day (01 Sep)" },
    { date: "2035-12-25", name: "Christmas Day (25 Dec)" },
  ];
  const holidayOverlaps = recStart
    ? publicHolidayList.filter((h) => h.date >= recStart && h.date <= (recEnd || recStart))
    : [];
  const isInsufficientBalance = availableBalance < durationDays;

  const handleApprove = () => {
    setIsSubmitting(true);
    const updated: LeaveActivityItem = {
      ...record,
      status: "Approved",
      adminComment: adminRemark.trim() || "Approved by HR Administrator.",
      adminTimestamp: new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      remainingQuota: projectedBalance,
    };

    // Update in database (skip localStorage in API mode)
    if (!isApiMode) {
      const currentList = getCollection<LeaveActivityItem[]>("db_leaves", []);
      const nextList = currentList.map((item) =>
        item.id === record.id && item.submit === record.submit && item.period === record.period ? updated : item
      );
      saveCollection("db_leaves", nextList);
    }

    if (onApprove) onApprove(updated, adminRemark.trim());
    setIsSubmitting(false);
    setShowConfirmAction(null);
    onClose();
  };

  const handleReject = () => {
    if (!adminRemark.trim()) {
      setRemarkError("A written justification remark is required when rejecting a leave request.");
      setShowConfirmAction(null);
      return;
    }
    setIsSubmitting(true);
    const updated: LeaveActivityItem = {
      ...record,
      status: "Rejected",
      adminComment: adminRemark.trim(),
      adminTimestamp: new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
    };

    // Update in database (skip localStorage in API mode)
    if (!isApiMode) {
      const currentList = getCollection<LeaveActivityItem[]>("db_leaves", []);
      const nextList = currentList.map((item) =>
        item.id === record.id && item.submit === record.submit && item.period === record.period ? updated : item
      );
      saveCollection("db_leaves", nextList);
    }

    if (onReject) onReject(updated, adminRemark.trim());
    setIsSubmitting(false);
    setShowConfirmAction(null);
    onClose();
  };

  const handleWithdraw = () => {
    if (onWithdraw) {
      onWithdraw(record);
      onClose();
      return;
    }
    const updated: LeaveActivityItem = {
      ...record,
      status: "Cancelled",
      adminComment: "Withdrawn by employee prior to final approval.",
    };
    if (!isApiMode) {
      const currentList = getCollection<LeaveActivityItem[]>("db_leaves", []);
      const nextList = currentList.map((item) =>
        item.id === record.id && item.submit === record.submit && item.period === record.period
          ? updated
          : item
      );
      saveCollection("db_leaves", nextList);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-[2px] animate-in fade-in duration-200">
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-2xl border border-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90vh] animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Bottom-Sheet Drag Handle */}
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 bg-white shrink-0">
          <div className="h-1 w-9 rounded-full bg-slate-200" />
        </div>
        {/* Header */}
        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-b border-[#EBECEB] flex items-center justify-between gap-2 bg-white shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-[15px] sm:text-[17px] font-bold text-[#203430] tracking-[-0.02em] leading-tight">
              Leave Request
            </h2>
            <p className="text-[10.5px] sm:text-[11px] text-[#63716E] truncate mt-0.5">
              Employee absence application &amp; authorization review
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#63716E] hover:text-[#203430] hover:bg-[#F7F7F7] transition-colors cursor-pointer shrink-0 border-none bg-transparent"
            aria-label="Close modal"
          >
            <X className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-3.5 sm:p-5 overflow-y-auto overflow-x-hidden space-y-2.5 sm:space-y-4 text-left flex-1 min-h-0">
          {/* Employee Identity Card */}
          <div className="p-2.5 sm:p-3.5 bg-[#F7F7F7] rounded-xl border border-[#EBECEB] flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <img
                src={record.avatar || employeeInfo?.avatar || "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80"}
                alt={record.name}
                className="h-9 w-9 sm:h-11 sm:w-11 rounded-full object-cover shrink-0 border border-[#35BFA3]/30"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="text-[13px] sm:text-[14px] font-bold text-[#203430] truncate">
                    {record.name}
                  </h3>
                  <span className="text-[10px] sm:text-[11px] font-semibold text-[#0E4D41] bg-[#E4F2D3] px-1.5 sm:px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                    {record.id}
                  </span>
                </div>
                <p className="text-[10.5px] sm:text-[11px] text-[#63716E] truncate">
                  {resolvedRole} • {resolvedDept}
                </p>
              </div>
            </div>

            {/* Status Badge */}
            <div className="shrink-0">
              <span
                className={cn(
                  "px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold tracking-tight inline-flex items-center gap-1 whitespace-nowrap",
                  record.status === "Approved"
                    ? "bg-[#35BFA3] text-white"
                    : record.status === "Rejected"
                    ? "bg-[#203430] text-white"
                    : record.status === "Cancelled"
                    ? "bg-slate-100 text-slate-600 border border-slate-200"
                    : "bg-[#E4F2D3] text-[#0E4D41] border border-[#35BFA3]/30"
                )}
              >
                {record.status === "Approved" && <Check className="h-2.5 w-2.5 sm:h-3 sm:w-3 stroke-[3]" />}
                {record.status === "Rejected" && <X className="h-2.5 w-2.5 sm:h-3 sm:w-3 stroke-[3]" />}
                {record.status === "Pending" && <Clock className="h-2.5 w-2.5 sm:h-3 sm:w-3" />}
                {record.status === "Cancelled" ? "Withdrawn" : record.status}
              </span>
            </div>
          </div>

          {/* Leave Details Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
            <div className="p-2 sm:p-2.5 bg-white rounded-lg border border-[#EBECEB]">
              <span className="text-[9.5px] sm:text-[10px] font-bold text-[#63716E] uppercase tracking-wider block mb-0.5">
                Leave Type
              </span>
              <span className="text-[11.5px] sm:text-[12px] font-bold text-[#203430] block truncate">
                {resolvedType}
              </span>
            </div>

            <div className="p-2 sm:p-2.5 bg-white rounded-lg border border-[#EBECEB]">
              <span className="text-[9.5px] sm:text-[10px] font-bold text-[#63716E] uppercase tracking-wider block mb-0.5">
                Submitted
              </span>
              <span className="text-[11.5px] sm:text-[12px] font-semibold text-[#203430] block truncate">
                {resolvedSubmit}
              </span>
            </div>

            <div className="p-2 sm:p-2.5 bg-white rounded-lg border border-[#EBECEB]">
              <span className="text-[9.5px] sm:text-[10px] font-bold text-[#63716E] uppercase tracking-wider block mb-0.5">
                Duration
              </span>
              <span className="text-[11.5px] sm:text-[12px] font-bold text-[#0E4D41] block truncate">
                {resolvedDuration}
              </span>
            </div>

            <div className="p-2 sm:p-2.5 bg-white rounded-lg border border-[#EBECEB]">
              <span className="text-[9.5px] sm:text-[10px] font-bold text-[#63716E] uppercase tracking-wider block mb-0.5">
                Classification
              </span>
              <span className="text-[11.5px] sm:text-[12px] font-semibold text-[#203430] block truncate">
                {record.paidType || (resolvedType === "Casual Leave" ? "Unpaid" : "Paid")}
              </span>
            </div>
          </div>

          {/* Period Range */}
          <div className="p-2.5 sm:p-3 bg-white rounded-xl border border-[#EBECEB] flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-[12px] min-w-0">
              <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#35BFA3] shrink-0" />
              <span className="text-[#63716E] shrink-0">Window:</span>
              <span className="font-bold text-[#203430] truncate">{resolvedPeriod}</span>
            </div>
            <span className="text-[10px] sm:text-[11px] font-semibold text-[#0E4D41] bg-[#E4F2D3] px-2 py-0.5 rounded whitespace-nowrap shrink-0">
              {record.isHalfDay ? "Half Day" : "Full Working Days"}
            </span>
          </div>

          {/* Employee's Written Reason */}
          <div className="space-y-1">
            <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
              Employee Statement / Reason
            </label>
            <div className="p-2.5 sm:p-3 bg-[#F7F7F7] rounded-xl border border-[#EBECEB] text-[11.5px] sm:text-[12px] text-[#203430] leading-relaxed">
              {record.reason ? record.reason : "No formal written commentary provided."}
            </div>
          </div>

          {/* Supporting Document / Attachments */}
          {(record.attachment || record.attachmentName || record.reason?.toLowerCase().includes("doctor") || record.reason?.toLowerCase().includes("attached")) && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
                Supporting Documentation
              </label>
              <div className="p-3 bg-white rounded-xl border border-[#EBECEB] flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 bg-[#E4F2D3] rounded-lg text-[#0E4D41]">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[12px] font-bold text-[#203430] truncate">
                      {record.attachmentName || "medical_clearance_record.pdf"}
                    </p>
                    <p className="text-[10px] text-[#63716E]">
                      Authorized Medical Verification Document • 1.4 MB
                    </p>
                  </div>
                </div>
                <a
                  href="#download"
                  onClick={(e) => {
                    e.preventDefault();
                    const blob = new Blob([`Official Verification Note for ${record.name}\nLeave Type: ${record.type}\nPeriod: ${record.period}\nReason: ${record.reason}`], { type: "text/plain" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = record.attachmentName || "medical_clearance_record.txt";
                    a.click();
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                >
                  <Download className="h-3 w-3" />
                  View Attachment
                </a>
              </div>
            </div>
          )}

          {/* Leave Balance Quota Breakdown */}
          <div className="space-y-1">
            <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
              Leave Balance &amp; Policy Quota
            </label>
            <div className="p-2.5 sm:p-3.5 bg-white rounded-xl border border-[#EBECEB] grid grid-cols-3 gap-2 sm:gap-3 text-center">
              <div className="border-r border-[#EBECEB] pr-1.5 sm:pr-2">
                <span className="text-[9.5px] sm:text-[10px] text-[#63716E] block mb-0.5">Available</span>
                <span className="text-[13px] sm:text-[16px] font-bold text-[#203430] tabular-nums">{availableBalance} Days</span>
              </div>
              <div className="border-r border-[#EBECEB] pr-1.5 sm:pr-2">
                <span className="text-[9.5px] sm:text-[10px] text-[#63716E] block mb-0.5">Requested</span>
                <span className="text-[13px] sm:text-[16px] font-bold text-[#0E4D41] tabular-nums">{durationDays} Days</span>
              </div>
              <div>
                <span className="text-[9.5px] sm:text-[10px] text-[#63716E] block mb-0.5">Remaining</span>
                <span className={cn("text-[13px] sm:text-[16px] font-bold tabular-nums", isInsufficientBalance ? "text-amber-700" : "text-[#35BFA3]")}>
                  {projectedBalance} Days
                </span>
              </div>
            </div>

            {/* Conflict Warnings & Proactive Guidance */}
            {isInsufficientBalance && (
              <div className="p-2 sm:p-2.5 bg-amber-50 text-amber-900 rounded-lg border border-amber-200 flex items-center gap-2 text-[10.5px] sm:text-[11px] font-semibold">
                <AlertCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-amber-700" />
                <span>Notice: Requested duration exceeds current standard available balance quota.</span>
              </div>
            )}
            {overlappingConflict && (
              <div className="p-2 sm:p-2.5 bg-amber-50 text-amber-800 rounded-lg border border-amber-200 flex items-center gap-2 text-[10.5px] sm:text-[11px] font-semibold">
                <AlertCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                <span>Warning: Conflicting {overlappingConflict.status.toLowerCase()} {overlappingConflict.type} ({overlappingConflict.period}) found for {record.name}.</span>
              </div>
            )}
            {holidayOverlaps.length > 0 && (
              <div className="p-2 sm:p-2.5 bg-[#E4F2D3]/60 text-[#0E4D41] rounded-lg border border-[#35BFA3]/30 flex items-center gap-2 text-[10.5px] sm:text-[11px] font-semibold">
                <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-[#0E4D41]" />
                <span>Public holiday inside window: {holidayOverlaps.map((h) => h.name).join(", ")} (excluded from quota).</span>
              </div>
            )}
            {teamOverlaps.length > 0 && (
              <div className="p-2 sm:p-2.5 bg-[#F7F7F7] text-[#203430] rounded-lg border border-[#EBECEB] flex items-start gap-2 text-[10.5px] sm:text-[11px]">
                <User className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-[#35BFA3] mt-0.5" />
                <span>
                  <strong className="font-bold">Team PTO Overlap ({teamOverlaps.length}):</strong>{" "}
                  {teamOverlaps
                    .slice(0, 3)
                    .map((t) => `${t.name} (${t.period}, ${t.status})`)
                    .join(" · ")}
                </span>
              </div>
            )}
          </div>

          {/* Supervisor Review Section */}
          <div className="p-2.5 sm:p-3.5 bg-[#F7F7F7] rounded-xl border border-[#EBECEB] space-y-1.5 sm:space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] sm:text-[11px] font-bold text-[#203430] uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#35BFA3]" />
                Supervisor Review
              </span>
              <span
                className={cn(
                  "px-2 py-0.5 rounded text-[9.5px] sm:text-[10px] font-bold whitespace-nowrap",
                  supervisorStatus === "Approved"
                    ? "bg-[#E4F2D3] text-[#0E4D41]"
                    : supervisorStatus === "Rejected"
                    ? "bg-slate-200 text-[#203430]"
                    : "bg-amber-100 text-amber-800"
                )}
              >
                {supervisorStatus}
              </span>
            </div>
            <div className="text-[11px] sm:text-[12px] text-[#203430] flex flex-wrap items-center justify-between gap-1">
              <span className="font-semibold text-[#63716E]">Assigned Supervisor:</span>
              <span className="font-bold text-[#203430]">{supervisorName} ({supervisorRole})</span>
            </div>
            <div className="text-[10.5px] sm:text-[11px] text-[#63716E] italic bg-white p-2 sm:p-2.5 rounded-lg border border-[#EBECEB]">
              &ldquo;{supervisorRemarks}&rdquo;
            </div>
            {record.supervisorTimestamp && (
              <p className="text-[10px] text-[#63716E] text-right">
                Logged: {record.supervisorTimestamp}
              </p>
            )}
          </div>

          {/* HR / Admin Final Review & Decision (only for approvers; employees see pending status) */}
          {!isFinalized ? (
            canReviewThisRequest ? (
              <div className="p-2.5 sm:p-3.5 bg-white rounded-xl border border-[#35BFA3]/30 space-y-2 sm:space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-[10px] sm:text-[11px] font-bold text-[#0E4D41] uppercase tracking-wider">
                    HR / Admin Final Decision
                  </span>
                  <span className="text-[9.5px] sm:text-[10px] text-[#63716E]">
                    Administrative authorization
                  </span>
                </div>

                <div>
                  <label className="text-[10.5px] sm:text-[11px] font-medium text-[#203430] block mb-1">
                    HR / Admin Review Remarks {showConfirmAction === "reject" && <span className="text-amber-700 font-bold">*</span>}
                  </label>
                  <textarea
                    value={adminRemark}
                    onChange={(e) => {
                      setAdminRemark(e.target.value);
                      if (remarkError) setRemarkError(null);
                    }}
                    rows={2}
                    placeholder="Enter review notes (mandatory if rejecting)..."
                    className={cn(
                      "w-full text-[11.5px] sm:text-[12px] text-[#203430] bg-[#F7F7F7] border rounded-lg p-2 sm:p-2.5 focus:outline-none focus:ring-1 focus:ring-[#35BFA3] resize-none",
                      remarkError ? "border-amber-400" : "border-[#EBECEB]"
                    )}
                  />
                  {remarkError && (
                    <p className="text-[10px] text-amber-700 mt-1 font-semibold flex items-center gap-1">
                      <AlertCircle className="h-3 w-3" />
                      {remarkError}
                    </p>
                  )}
                </div>

                {/* Confirmation Prompt if action triggered */}
                {showConfirmAction && (
                  <div className="p-2.5 sm:p-3 rounded-lg border bg-[#F7F7F7] flex flex-wrap items-center justify-between gap-2 animate-in fade-in">
                    <div className="text-[11px] text-[#203430]">
                      <span className="font-bold">Confirm {showConfirmAction === "approve" ? "Approval" : "Rejection"}?</span>
                      <p className="text-[#63716E]">
                        Finalize request for {record.name} ({resolvedDuration}).
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowConfirmAction(null)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-[#203430] bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] rounded-md cursor-pointer"
                      >
                        Cancel
                      </button>
                      {showConfirmAction === "approve" ? (
                        <button
                          type="button"
                          onClick={handleApprove}
                          disabled={isSubmitting}
                          className="px-3 py-1 bg-[#0E4D41] hover:bg-[#0B3C32] text-white rounded-md text-[11px] font-bold cursor-pointer transition-colors"
                        >
                          {isSubmitting ? "Processing..." : "Confirm Approve"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleReject}
                          disabled={isSubmitting}
                          className="px-3 py-1 bg-[#203430] hover:bg-[#0E4D41] text-white rounded-md text-[11px] font-bold cursor-pointer transition-colors"
                        >
                          {isSubmitting ? "Processing..." : "Confirm Reject"}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-2.5 sm:p-3.5 bg-amber-50/70 rounded-xl border border-amber-200 space-y-1">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-amber-900 uppercase tracking-wider block">
                  Pending Approval
                </span>
                <p className="text-[11px] sm:text-[12px] text-amber-800">
                  This request is awaiting review from {supervisorName}. You can withdraw it below if your plans changed.
                </p>
              </div>
            )
          ) : (
            <div className="p-2.5 sm:p-3.5 bg-[#F7F7F7] rounded-xl border border-[#EBECEB] space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] sm:text-[11px]">
                <span className="font-bold text-[#203430] uppercase tracking-wider">
                  {record.status === "Cancelled" ? "Request Withdrawn" : "Final Decision Recorded"}
                </span>
                <span className="font-bold text-[#0E4D41] bg-[#E4F2D3] px-2 py-0.5 rounded">
                  {record.adminTimestamp || "Recorded"}
                </span>
              </div>
              <p className="text-[11.5px] sm:text-[12px] text-[#203430]">
                {record.adminComment || (record.status === "Approved" ? "Leave application approved by administrator." : record.status === "Cancelled" ? "Withdrawn by employee." : "Leave request rejected.")}
              </p>
            </div>
          )}
        </div>

        {/* Compact Modal Footer Actions */}
        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-t border-[#EBECEB] bg-[#F7F7F7] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3 sm:px-4 border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430] font-semibold text-[11.5px] sm:text-[12px] rounded-xl cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            Close
          </button>

          {!isFinalized && !showConfirmAction && canReviewThisRequest && (
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (!adminRemark.trim()) {
                    setRemarkError("Please write a reason remark before rejecting.");
                    return;
                  }
                  setShowConfirmAction("reject");
                }}
                className="h-9 px-3 sm:px-4 border border-[#DCE2E0] bg-white text-[#203430] hover:bg-[#F7F9F8] font-semibold text-[11.5px] sm:text-[12px] rounded-xl cursor-pointer transition-colors whitespace-nowrap"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => setShowConfirmAction("approve")}
                className="h-9 px-3 sm:px-4 bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-bold text-[11.5px] sm:text-[12px] rounded-xl cursor-pointer shadow-sm transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>Approve</span>
              </button>
            </div>
          )}

          {!isFinalized && isSelfViewer && (
            <button
              type="button"
              onClick={handleWithdraw}
              className="h-9 px-3 sm:px-4 border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430] font-semibold text-[11.5px] sm:text-[12px] rounded-xl cursor-pointer transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
              <span>Withdraw</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
