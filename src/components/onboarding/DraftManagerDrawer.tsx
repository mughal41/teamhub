import * as React from "react";
import { X, Trash2, ArrowRight, FileText, ShieldAlert } from "lucide-react";
import type { OnboardingDraftRecord } from "../../hooks/useOnboardingForm";

export function DraftManagerDrawer({
  isOpen,
  drafts,
  onClose,
  onResume,
  onDelete,
}: {
  isOpen: boolean;
  drafts: OnboardingDraftRecord[];
  onClose: () => void;
  onResume: (draft: OnboardingDraftRecord) => void;
  onDelete: (draftId: string) => void;
}) {
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="animate-backdrop-in fixed inset-0 z-[1300] bg-black/40 backdrop-blur-xs flex justify-end">
      <div className="fixed inset-0" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="draft-manager-title"
        className="animate-drawer-in relative z-10 w-full max-w-md bg-white h-full border-l border-[#EBECEB] shadow-2xl flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#EBECEB]">
          <div>
            <h2 id="draft-manager-title" className="text-sm font-bold text-[#203430]">
              Saved Onboarding Drafts ({drafts.length})
            </h2>
            <p className="text-[11px] text-[#63716E] mt-0.5">
              Isolated from the active employee roster. Auto-expires after 30 days.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close draft manager"
            className="p-2 rounded-lg text-[#63716E] hover:bg-[#F7F9F8] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {drafts.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-[#DCE2E0] rounded-xl bg-[#FAFBFB] px-4">
              <FileText className="h-6 w-6 text-[#63716E] mx-auto mb-2" />
              <p className="text-xs font-bold text-[#203430]">No saved onboarding drafts</p>
              <p className="text-[11px] text-[#63716E] mt-1">
                Edits in Quick Add or Full Setup auto-save safely without sensitive bank or tax data.
              </p>
            </div>
          ) : (
            drafts.map((d) => (
              <div
                key={d.draftId}
                className="p-3.5 rounded-xl border border-[#EBECEB] bg-white space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#203430] truncate">{d.label}</p>
                    <p className="text-[11px] text-[#63716E] mt-0.5 tabular-nums">
                      {d.data.department || "No dept"} ·{" "}
                      {d.mode === "full_setup"
                        ? `Full Setup (Part ${d.fullSetupPart})`
                        : d.mode === "invite"
                          ? "Invite Preview"
                          : "Quick Add"}
                    </p>
                  </div>
                  <span className="text-[10px] text-[#63716E] tabular-nums shrink-0">
                    {new Date(d.updatedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                {d.strippedSensitiveNotice && (
                  <p className="text-[10.5px] text-[#334155] bg-[#F7F9F8] border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                    Bank & Tax details were stripped on auto-save and must be re-entered if needed.
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  {confirmDeleteId === d.draftId ? (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[#203430]">Delete draft?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(d.draftId);
                          setConfirmDeleteId(null);
                        }}
                        className="font-bold text-[#0E4D41] hover:underline cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-[#63716E] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(d.draftId)}
                      className="text-[11px] font-semibold text-[#63716E] hover:text-[#203430] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onResume(d);
                      onClose();
                    }}
                    className="h-8 px-3 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    Resume
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
