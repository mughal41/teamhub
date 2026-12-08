import * as React from "react";
import {
  X,
  UserCheck,
  AlertTriangle,
  Check,
  Briefcase,
  Search,
} from "lucide-react";
import type { Candidate } from "../../lib/db";
import type { CandidateConflictAnalysis } from "../../hooks/useOnboardingForm";
import { cn } from "@/src/lib/utils";

const EMPTY_IDS: string[] = [];

export function CandidateImporterModal({
  isOpen,
  candidates,
  analyzeCandidate,
  onClose,
  onApplyCandidate,
  multiSelect = false,
  alreadyInBatchCandidateIds = EMPTY_IDS,
  onApplyMultiple,
}: {
  isOpen: boolean;
  candidates: Candidate[];
  analyzeCandidate?: (cand: Candidate) => CandidateConflictAnalysis;
  onClose: () => void;
  onApplyCandidate?: (
    cand: Candidate,
    resolution?: { salaryChoice?: "offer" | "keep_manual" }
  ) => void;
  multiSelect?: boolean;
  alreadyInBatchCandidateIds?: string[];
  onApplyMultiple?: (candidates: Candidate[]) => void;
}) {
  const [conflictTarget, setConflictTarget] =
    React.useState<CandidateConflictAnalysis | null>(null);
  const [salaryChoice, setSalaryChoice] = React.useState<"offer" | "keep_manual">("offer");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [showOnboarded, setShowOnboarded] = React.useState(false);

  const hiredCandidates = React.useMemo(
    () => candidates.filter((c) => c.stage === 5),
    [candidates]
  );

  const eligibleCandidates = React.useMemo(
    () =>
      hiredCandidates.filter(
        (c) => !c.onboardedEmployeeId && !alreadyInBatchCandidateIds.includes(c.id)
      ),
    [alreadyInBatchCandidateIds, hiredCandidates]
  );

  const prevOpenRef = React.useRef(false);
  React.useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = isOpen;
    if (wasOpen && !isOpen) {
      setConflictTarget(null);
      setSalaryChoice("offer");
      setSearchQuery("");
      setSelectedIds([]);
      setShowOnboarded(false);
    } else if (!wasOpen && isOpen && multiSelect) {
      setSelectedIds(eligibleCandidates.map((c) => c.id));
    }
  }, [isOpen, multiSelect, eligibleCandidates]);

  React.useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const filteredCandidates = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hiredCandidates.filter((c) => {
      if (!showOnboarded && c.onboardedEmployeeId) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.subJob.toLowerCase().includes(q) ||
        (c.dept || "").toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
      );
    });
  }, [hiredCandidates, searchQuery, showOnboarded]);

  if (!isOpen) return null;

  const handleSelectCandidate = (cand: Candidate) => {
    if (analyzeCandidate) {
      const analysis = analyzeCandidate(cand);
      const hasConflict =
        analysis.hasSalaryMismatch ||
        analysis.hasDuplicateEmail ||
        analysis.hasNamesake ||
        analysis.hasMissingRequired;
      if (hasConflict) {
        setConflictTarget(analysis);
        setSalaryChoice("offer");
        return;
      }
    }
    onApplyCandidate?.(cand);
    onClose();
  };

  const toggleMultiId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleApplyBatch = () => {
    const chosen = eligibleCandidates.filter((c) => selectedIds.includes(c.id));
    if (chosen.length === 0) return;
    onApplyMultiple?.(chosen);
    onClose();
  };

  return (
    <div className="animate-backdrop-in fixed inset-0 z-[1300] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="fixed inset-0" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cand-import-title"
        className="animate-modal-in relative z-10 w-full max-w-xl bg-white rounded-2xl border border-[#EBECEB] shadow-2xl overflow-hidden text-left"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#EBECEB]">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
              <Briefcase className="h-4 w-4" />
            </div>
            <div>
              <h2 id="cand-import-title" className="text-sm font-bold text-[#203430]">
                {conflictTarget
                  ? "Confirm Candidate Import Details"
                  : multiSelect
                    ? "Select Hired Candidates for Batch"
                    : "Import Hired Candidate from Recruitment"}
              </h2>
              <p className="text-[11px] text-[#63716E]">
                {conflictTarget
                  ? "Review detected differences before applying accepted offer fields."
                  : multiSelect
                    ? "Choose one or more hired candidates to prefill roles and accepted offers."
                    : "Select a stage-5 Hired candidate to prefill profile, role, and accepted offer."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close candidate importer"
            className="p-2 rounded-lg text-[#63716E] hover:bg-[#F7F9F8] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {conflictTarget ? (
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F7F9F8] border border-[#EBECEB]">
              <img
                src={conflictTarget.candidate.avatar}
                alt={conflictTarget.candidate.name}
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-full object-cover"
              />
              <div>
                <p className="text-xs font-bold text-[#203430]">
                  {conflictTarget.candidate.name}
                </p>
                <p className="text-[11px] text-[#63716E]">
                  {conflictTarget.candidate.subJob} · {conflictTarget.candidate.dept || "General"}
                </p>
              </div>
            </div>

            {conflictTarget.hasDuplicateEmail && (
              <div className="p-3 rounded-xl bg-[#F7F9F8] border border-[#CBD5E1] text-xs text-[#203430] flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#0E4D41]" />
                <span>
                  Candidate email ({conflictTarget.candidate.email}) matches existing roster
                  record ({conflictTarget.duplicateMatchName}). You will need a unique work email
                  prior to saving.
                </span>
              </div>
            )}

            {conflictTarget.hasNamesake && !conflictTarget.hasDuplicateEmail && (
              <div className="p-3 rounded-xl bg-[#FAFBFB] border border-[#DCE2E0] text-xs text-[#203430] flex items-start gap-2">
                <UserCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#0E4D41]" />
                <span>
                  An existing record shares this name ({conflictTarget.duplicateMatchName}). You
                  can confirm rehire linking after import.
                </span>
              </div>
            )}

            {conflictTarget.hasSalaryMismatch && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-[#203430]">
                  Accepted Offer vs. Entered Compensation
                </p>
                <p className="text-[11px] text-[#63716E]">
                  {conflictTarget.existingSalaryDiffNotice}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSalaryChoice("offer")}
                    className={cn(
                      "p-3 rounded-xl border text-left text-xs cursor-pointer",
                      salaryChoice === "offer"
                        ? "border-[#0E4D41] bg-[#E4F2D3]/45 text-[#0E4D41]"
                        : "border-[#DCE2E0] bg-white text-[#203430]"
                    )}
                  >
                    <span className="font-bold block">Use Accepted Offer</span>
                    <span className="text-[11px] tabular-nums">
                      {conflictTarget.candidate.currency || "USD"}{" "}
                      {conflictTarget.candidate.acceptedSalary?.toLocaleString()} /{" "}
                      {conflictTarget.candidate.payFrequency || "Monthly"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalaryChoice("keep_manual")}
                    className={cn(
                      "p-3 rounded-xl border text-left text-xs cursor-pointer",
                      salaryChoice === "keep_manual"
                        ? "border-[#0E4D41] bg-[#E4F2D3]/45 text-[#0E4D41]"
                        : "border-[#DCE2E0] bg-white text-[#203430]"
                    )}
                  >
                    <span className="font-bold block">Keep My Manual Override</span>
                    <span className="text-[11px]">Preserves your edited salary figure</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[#EBECEB]">
              <button
                type="button"
                onClick={() => setConflictTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
              >
                Back to Candidates
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyCandidate?.(conflictTarget.candidate, { salaryChoice });
                  onClose();
                }}
                className="h-9 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
              >
                Apply Import
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="px-4 pt-3.5 pb-2.5 border-b border-[#EBECEB] bg-[#FAFBFB] space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-[#63716E] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search hired candidates by name, role, or department..."
                    aria-label="Search hired candidates"
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#DCE2E0] bg-white text-xs focus:outline-none focus:border-[#0E4D41]"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#63716E] cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={showOnboarded}
                    onChange={(e) => setShowOnboarded(e.target.checked)}
                    className="accent-[#0E4D41]"
                  />
                  Show already onboarded
                </label>
              </div>

              {multiSelect && eligibleCandidates.length > 0 && (
                <div className="flex items-center justify-between text-[11px] text-[#63716E]">
                  <span>
                    {selectedIds.length} of {eligibleCandidates.length} eligible hired
                    candidate{eligibleCandidates.length === 1 ? "" : "s"} selected
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedIds(eligibleCandidates.map((c) => c.id))}
                      className="font-semibold text-[#0E4D41] hover:underline cursor-pointer"
                    >
                      Select All Eligible
                    </button>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="font-semibold text-[#63716E] hover:text-[#203430] cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 max-h-[55vh] overflow-y-auto space-y-2.5">
              {filteredCandidates.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#63716E]">
                  No matching Hired candidates found.
                </div>
              ) : (
                filteredCandidates.map((c) => {
                  const alreadyOnboarded = Boolean(c.onboardedEmployeeId);
                  const alreadyInBatch = alreadyInBatchCandidateIds.includes(c.id);
                  const isDisabled = alreadyOnboarded || alreadyInBatch;
                  const isChecked = selectedIds.includes(c.id);

                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        if (multiSelect && !isDisabled) toggleMultiId(c.id);
                      }}
                      className={cn(
                        "p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors",
                        isDisabled
                          ? "border-[#EBECEB] bg-[#FAFBFB] opacity-75"
                          : multiSelect && isChecked
                            ? "border-[#0E4D41] bg-[#F8FCF3] cursor-pointer"
                            : "border-[#EBECEB] bg-white hover:border-[#0E4D41]/40",
                        multiSelect && !isDisabled && "cursor-pointer"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {multiSelect && (
                          <input
                            type="checkbox"
                            disabled={isDisabled}
                            checked={isChecked}
                            onChange={() => toggleMultiId(c.id)}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Select ${c.name}`}
                            className="accent-[#0E4D41] shrink-0"
                          />
                        )}
                        <img
                          src={c.avatar}
                          alt={c.name}
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-xs font-bold text-[#203430] truncate">{c.name}</p>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#F2F4F3] text-[#63716E] tabular-nums">
                              {c.id}
                            </span>
                            {alreadyOnboarded && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41] inline-flex items-center gap-1">
                                <Check className="h-3 w-3" />
                                Onboarded ({c.onboardedEmployeeId})
                              </span>
                            )}
                            {!alreadyOnboarded && alreadyInBatch && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41]">
                                In Batch
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#63716E] truncate mt-0.5">
                            {c.subJob} · {c.dept || "General"} · {c.type} ({c.model})
                            {c.acceptedSalary
                              ? ` · Offer: ${c.currency || "USD"} ${c.acceptedSalary.toLocaleString()}`
                              : ""}
                          </p>
                        </div>
                      </div>

                      {!multiSelect && (
                        <button
                          type="button"
                          disabled={alreadyOnboarded}
                          onClick={() => handleSelectCandidate(c)}
                          className={cn(
                            "h-9 px-3.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer",
                            alreadyOnboarded
                              ? "bg-[#F2F4F3] text-[#63716E] cursor-not-allowed"
                              : "bg-[#0E4D41] hover:bg-[#0B3C32] text-white"
                          )}
                        >
                          {alreadyOnboarded ? "Already Onboarded" : "Import Details"}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {multiSelect && (
              <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={handleApplyBatch}
                  className="h-9 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer tabular-nums"
                >
                  Import {selectedIds.length} Selected
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
