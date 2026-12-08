import * as React from "react";
import { RotateCcw, FolderOpen, AlertTriangle, Plus } from "lucide-react";
import type { OnboardingDraftRecord, PendingTxJournal } from "../../hooks/useOnboardingForm";

export function DraftRecoveryBanner({
  drafts,
  activeDraftId,
  pendingTx,
  onResumeDraft,
  onOpenDraftManager,
  onStartFresh,
  onRepairPendingTx,
}: {
  drafts: OnboardingDraftRecord[];
  activeDraftId: string | null;
  pendingTx: PendingTxJournal | null;
  onResumeDraft: (draft: OnboardingDraftRecord) => void;
  onOpenDraftManager: () => void;
  onStartFresh: () => void;
  onRepairPendingTx: () => void;
}) {
  // Never nag the user about the draft they are currently editing, and avoid showing
  // unrelated draft recovery prompts once an active session draft is established.
  const latestUnopenedDraft = React.useMemo(() => {
    if (drafts.length === 0 || activeDraftId) return null;
    return drafts.find((d) => d.draftId !== activeDraftId) ?? null;
  }, [drafts, activeDraftId]);

  if (!pendingTx && !latestUnopenedDraft) return null;

  return (
    <div className="space-y-2.5">
      {pendingTx && (
        <div
          role="alert"
          className="rounded-2xl border border-[#CBD5E1] bg-[#F7F9F8] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-xs text-[#203430]">
            <AlertTriangle className="h-4 w-4 text-[#0E4D41] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Unfinished onboarding commit detected ({pendingTx.employeeId})
              </p>
              <p className="text-[11px] text-[#5C6E69] mt-0.5">
                A previous submission interrupted before completing candidate linkage cleanup.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRepairPendingTx}
            className="h-9 px-3.5 rounded-[10px] bg-white border border-[#DCE2E0] text-xs font-semibold text-[#0E4D41] hover:bg-[#EFF6EA] hover:border-[#0E4D41]/40 cursor-pointer shrink-0 transition-colors"
          >
            Complete Cleanup
          </button>
        </div>
      )}

      {latestUnopenedDraft && (
        <div className="rounded-2xl border border-[#EBECEB] bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
              <RotateCcw className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#203430] truncate">
                Resume saved draft:{" "}
                {latestUnopenedDraft.label ||
                  latestUnopenedDraft.data?.fullName ||
                  "Untitled Draft"}
              </p>
              <p className="text-[11.5px] text-[#63716E] mt-0.5">
                {drafts.length > 1
                  ? `${drafts.length} drafts saved locally · Sensitive bank and tax entries are excluded.`
                  : "Saved locally on this device · Sensitive bank and tax entries are excluded."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onResumeDraft(latestUnopenedDraft)}
              className="h-9 px-3.5 rounded-[10px] border border-[#0E4D41] bg-[#E4F2D3]/60 hover:bg-[#E4F2D3] text-[#0E4D41] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Resume Draft
            </button>
            {drafts.length > 1 && (
              <button
                type="button"
                onClick={onOpenDraftManager}
                className="h-9 px-3 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#63716E]" />
                Manage ({drafts.length})
              </button>
            )}
            <button
              type="button"
              onClick={onStartFresh}
              className="h-9 px-3 rounded-[10px] text-[#63716E] hover:text-[#203430] hover:bg-[#F4F6F5] text-xs font-medium cursor-pointer inline-flex items-center gap-1 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Start Fresh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
