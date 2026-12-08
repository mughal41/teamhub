import * as React from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileCheck2,
  FileText,
  HelpCircle,
  MoreHorizontal,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UploadCloud,
} from "lucide-react";
import type { DocumentRecordMeta } from "../../lib/onboardingLifecycle";
import type { DocPolicySlotSpec } from "../../lib/onboardingPresets";
import { cn } from "@/src/lib/utils";

const ACCEPTED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

function isAcceptedDocumentFile(file: File): boolean {
  if (ACCEPTED_MIME_TYPES.has(file.type.toLowerCase())) return true;
  return /\.(pdf|png|jpe?g|webp)$/i.test(file.name || "");
}

export function DocumentRequirementCard({
  slot,
  doc,
  isFocused,
  isNextUp = false,
  expanded,
  onToggleExpand,
  onSelectFile,
  onVerifyDemo,
  onDefer,
  onWaive,
  onRemoveFile,
}: {
  slot: DocPolicySlotSpec;
  doc?: DocumentRecordMeta;
  isFocused?: boolean;
  isNextUp?: boolean;
  expanded?: boolean;
  onToggleExpand?: (slotId: string) => void;
  onSelectFile: (slotId: string, file: File) => void;
  onVerifyDemo: (slotId: string) => void;
  onDefer?: (slotId: string) => void;
  onWaive?: (slotId: string, reason: string) => void;
  onRemoveFile: (slotId: string) => void;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const [localExpanded, setLocalExpanded] = React.useState(false);
  const [isDragging, setIsDragging] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [showWaiveForm, setShowWaiveForm] = React.useState(false);
  const [waiveReason, setWaiveReason] = React.useState("");
  const [menuOpen, setMenuOpen] = React.useState(false);

  const isExpanded = expanded !== undefined ? expanded : localExpanded;
  const toggleOpen = () => {
    if (onToggleExpand) onToggleExpand(slot.id);
    else setLocalExpanded((v) => !v);
  };

  React.useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const isOptional = slot.tier === "optional";
  const isVerified = doc?.state === "Verified";
  const isWaived = doc?.state === "Waived";
  const isDeferred = doc?.state === "Completed Later";
  const isExpired = doc?.state === "Expired";
  const isRejected = doc?.state === "Rejected";
  const isSelected = doc?.state === "Selected Locally";
  const hasRealFile = Boolean(doc && !isDeferred && !isWaived);
  const isResolved = isVerified || isWaived;

  const deadlineText =
    slot.tier === "required_before_activation" || slot.tier === "required_before_creation"
      ? "Required before activation"
      : slot.tier === "due_within_window"
        ? "Due within 7 days"
        : "Optional supporting record";

  const statusText = isSelected
    ? "File attached (Demo)"
    : isVerified
      ? "Verified (Demo)"
      : isDeferred
        ? isOptional
          ? "Skipped"
          : "Deferred"
        : isWaived
          ? "Waived by HR"
          : isExpired
            ? "Expired"
            : isRejected
              ? "Rejected"
              : isOptional
                ? "Optional"
                : "Pending";

  const handleFile = (file: File) => {
    setErrorMsg(null);
    if (!isAcceptedDocumentFile(file)) {
      setErrorMsg("Unsupported file format. Choose a PDF, PNG, JPG, or WebP document.");
      if (!isExpanded) toggleOpen();
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg("File exceeds the 10 MB browser demo metadata limit.");
      if (!isExpanded) toggleOpen();
      return;
    }
    onSelectFile(slot.id, file);
  };

  // Exactly 1 primary CTA per collapsed/header row
  const renderPrimaryCta = () => {
    if (isSelected) {
      return (
        <button
          type="button"
          onClick={() => onVerifyDemo(slot.id)}
          className="h-9 px-3.5 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>Verify (Demo)</span>
        </button>
      );
    }

    if (isResolved) {
      return (
        <button
          type="button"
          onClick={toggleOpen}
          className="h-9 px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
        >
          <span>View Details</span>
        </button>
      );
    }

    if (isNextUp) {
      return (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="h-9 px-3.5 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
        >
          <Upload className="h-3.5 w-3.5 shrink-0" />
          <span>Upload File</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="h-9 px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
      >
        <Upload className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
        <span>{isOptional ? "Add Document" : "Upload File"}</span>
      </button>
    );
  };

  return (
    <div
      id={`doc-slot-${slot.id}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleFile(file);
      }}
      className={cn(
        "rounded-xl border transition-all",
        isDragging
          ? "border-[#0E4D41] bg-[#E4F2D3]/45"
          : isNextUp && !isResolved
            ? "border-[#9EC5A8] bg-[#F6FAF2] shadow-[0_1px_6px_-2px_rgba(14,77,65,0.08)]"
            : isVerified
              ? "border-[#CFE5C6] bg-[#F8FCF3]"
              : isWaived
                ? "border-[#DCE2E0] bg-[#FAFBFB]"
                : isExpired || isRejected
                  ? "border-[#CBD5E1] bg-[#F7F9F8]"
                  : isFocused
                    ? "border-[#0E4D41] ring-1 ring-[#35BFA3]/40 bg-[#FAFDF9]"
                    : isOptional
                      ? "border-[#EBECEB] bg-[#FAFBFB]/75"
                      : "border-[#DCE2E0] bg-white"
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />

      {/* Unified Row Header (~72px collapsed) */}
      <div className="px-3 py-3 sm:px-4 sm:py-3.5 min-h-[68px] sm:min-h-[72px] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={toggleOpen}
          aria-expanded={isExpanded}
          className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1 text-left cursor-pointer group"
        >
          <div
            className={cn(
              "h-9 w-9 rounded-[10px] flex items-center justify-center shrink-0 mt-0.5 transition-colors",
              isVerified
                ? "bg-[#E4F2D3] text-[#0E4D41]"
                : isExpired || isRejected
                  ? "bg-[#E2E8F0] text-[#334155]"
                  : isNextUp && !isResolved
                    ? "bg-[#E4F2D3] text-[#0E4D41]"
                    : isOptional
                      ? "bg-[#F1F3F2] text-[#63716E]"
                      : "bg-[#F2F6F4] text-[#0E4D41]"
            )}
          >
            {isVerified ? (
              <FileCheck2 className="h-4.5 w-4.5" />
            ) : (
              <FileText className="h-4.5 w-4.5" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <span
                className={cn(
                  "text-[13.5px] font-semibold leading-snug group-hover:text-[#0E4D41] transition-colors",
                  isOptional && !hasRealFile ? "text-[#3B4A47]" : "text-[#203430]"
                )}
              >
                {slot.label}
              </span>
              {isNextUp && !isResolved && (
                <span className="px-1.5 py-0.5 rounded-[4px] bg-[#E4F2D3]/85 text-[#0E4D41] text-[10.5px] font-bold tracking-tight">
                  Next Up
                </span>
              )}
              {slot.statutoryLocked && (
                <span className="text-[11px] font-medium text-[#5A6D68] inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-[#0E4D41]" />
                  Mandatory check
                </span>
              )}
            </div>

            <p className="text-[12px] text-[#5F6F6B] line-clamp-1">
              {doc
                ? isWaived
                  ? `Waived${doc.waivedBy ? ` by ${doc.waivedBy}` : ""}: ${doc.waiverReason || "HR policy exception"}`
                  : isDeferred
                    ? isOptional
                      ? "Skipped for now as optional supporting record."
                      : "Deferred — employee status stays Scheduled until verified."
                    : `${doc.name}${doc.size && doc.size !== "—" ? ` · ${doc.size}` : ""}`
                : slot.description}
            </p>

            <div className="flex items-center gap-2 text-[11px] pt-0.5">
              <span
                className={cn(
                  "font-semibold",
                  isVerified
                    ? "text-[#0E4D41]"
                    : isSelected || isExpired || isRejected
                      ? "text-[#475569]"
                      : isDeferred || isOptional
                        ? "text-[#63716E]"
                        : "text-[#475569]"
                )}
              >
                {statusText}
              </span>
              <span aria-hidden="true" className="text-[#CBD4D1]">
                ·
              </span>
              <span className="text-[#63716E]">{deadlineText}</span>
            </div>
          </div>
        </button>

        {/* Clean Action Group: 1 Primary CTA + Overflow Menu + Expand Chevron */}
        <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 pt-2.5 sm:pt-0 border-t border-[#EEF2EF] sm:border-t-0 w-full sm:w-auto">
          {renderPrimaryCta()}

          <div className="flex items-center gap-1.5 shrink-0">
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label={`More actions for ${slot.label}`}
                aria-expanded={menuOpen}
                className="h-9 w-9 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#5F6F6B] hover:text-[#203430] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-10 z-30 w-52 rounded-xl border border-[#DCE2E0] bg-white shadow-lg p-1.5 text-xs space-y-0.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      inputRef.current?.click();
                    }}
                    className="w-full px-3 py-2 rounded-lg text-left text-[#203430] hover:bg-[#F4F8F6] font-medium flex items-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#0E4D41]" />
                    <span>{hasRealFile ? "Replace File" : "Upload File"}</span>
                  </button>

                  {!isVerified && !isWaived && !isDeferred && onDefer && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDefer(slot.id);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-[#203430] hover:bg-[#F4F8F6] font-medium flex items-center gap-2 cursor-pointer"
                    >
                      <Clock className="h-3.5 w-3.5 text-[#5F6F6B]" />
                      <span>{isOptional ? "Skip for Now" : "Complete Later"}</span>
                    </button>
                  )}

                  {!slot.statutoryLocked && !isVerified && !isWaived && onWaive && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        if (!isExpanded) toggleOpen();
                        setShowWaiveForm(true);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-[#203430] hover:bg-[#F4F8F6] font-medium flex items-center gap-2 cursor-pointer"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-[#0E4D41]" />
                      <span>Record HR Waiver...</span>
                    </button>
                  )}

                  {doc && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onRemoveFile(slot.id);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-[#475569] hover:bg-[#F1F5F9] hover:text-[#203430] font-medium flex items-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{isDeferred ? "Reset to Pending" : "Remove Record"}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleOpen}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? `Collapse ${slot.label}` : `Expand ${slot.label}`}
              className="h-9 w-9 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#5F6F6B] inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Expanded Progressive Disclosure Panel */}
      {isExpanded && (
        <div className="px-3 pb-3.5 pt-3 sm:px-4 sm:pb-4 border-t border-[#E6ECE9] space-y-3 bg-white/75 rounded-b-xl">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-[#CBD5E1] bg-[#F7F9F8] px-3 py-2 flex items-center justify-between gap-2 text-xs text-[#203430]"
            >
              <span className="inline-flex items-center gap-1.5 font-medium">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                {errorMsg}
              </span>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  inputRef.current?.click();
                }}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Try another file
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
            {/* Dashed Drag & Drop Zone */}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className={cn(
                "md:col-span-7 rounded-xl border-2 border-dashed px-4 py-4 flex flex-col items-center justify-center text-center gap-1 transition-colors cursor-pointer",
                isDragging
                  ? "border-[#0E4D41] bg-[#E4F2D3]/50"
                  : hasRealFile
                    ? "border-[#BBD7B4] bg-white hover:border-[#0E4D41]"
                    : "border-[#CFD8D5] bg-[#FAFBFB] hover:border-[#0E4D41] hover:bg-[#F6FAF2]"
              )}
            >
              <UploadCloud className="h-5 w-5 text-[#0E4D41] mb-0.5" />
              <p className="text-xs font-semibold text-[#203430]">
                {hasRealFile ? (
                  <>
                    {doc?.name} · <span className="text-[#0E4D41] underline">replace file</span>
                  </>
                ) : (
                  <>
                    Drag &amp; drop files here, or{" "}
                    <span className="text-[#0E4D41] underline">browse</span>
                  </>
                )}
              </p>
              <p className="text-[11px] text-[#63716E]">
                PDF, PNG, JPG, or WebP · Max 10 MB · Browser Demo Metadata Only
              </p>
            </button>

            {/* Why This Is Needed Rationale Box */}
            <div className="md:col-span-5 rounded-xl border border-[#DCE6DA] bg-[#F7FAF5] p-3.5 flex flex-col justify-between gap-2 text-left">
              <div className="space-y-1">
                <p className="text-[12px] font-bold text-[#0E4D41] inline-flex items-center gap-1.5">
                  <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                  Why this is needed
                </p>
                <p className="text-[11.5px] text-[#3B4A47] leading-relaxed">{slot.whyNeeded}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-[#E4EDE1]">
                {!doc && onDefer && (
                  <button
                    type="button"
                    onClick={() => onDefer(slot.id)}
                    className="h-8 px-2.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[11.5px] font-semibold text-[#4B5855] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>{isOptional ? "Skip for Now" : "Complete Later"}</span>
                  </button>
                )}

                {!slot.statutoryLocked && !isVerified && !isWaived && onWaive && (
                  <button
                    type="button"
                    onClick={() => setShowWaiveForm((v) => !v)}
                    className="text-[11.5px] font-semibold text-[#5A6D68] hover:text-[#0E4D41] cursor-pointer underline ml-auto"
                  >
                    {showWaiveForm ? "Cancel waiver" : "Record waiver"}
                  </button>
                )}
              </div>
            </div>
          </div>

          {showWaiveForm && !isWaived && onWaive && (
            <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="text"
                value={waiveReason}
                onChange={(e) => setWaiveReason(e.target.value)}
                placeholder="Reason for HR policy waiver (at least 5 characters)"
                aria-label={`Waiver reason for ${slot.label}`}
                className="flex-1 h-9 px-3 rounded-lg border border-[#DCE2E0] bg-white text-xs text-[#203430] outline-none focus:border-[#0E4D41]"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={waiveReason.trim().length < 5}
                  onClick={() => {
                    onWaive(slot.id, waiveReason);
                    setShowWaiveForm(false);
                    setWaiveReason("");
                  }}
                  className="h-9 px-3 rounded-lg bg-[#0E4D41] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm Waiver
                </button>
                <button
                  type="button"
                  onClick={() => setShowWaiveForm(false)}
                  className="h-9 px-2.5 rounded-lg border border-[#DCE2E0] text-xs text-[#63716E] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
