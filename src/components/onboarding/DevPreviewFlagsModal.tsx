import * as React from "react";
import { X } from "lucide-react";
import { DeveloperWorkspaceControlsCard } from "../admin/DeveloperWorkspaceControlsCard";

export function DevPreviewFlagsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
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
    <div className="animate-backdrop-in fixed inset-0 z-[1300] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="fixed inset-0" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dev-flags-title"
        className="animate-modal-in relative z-10 w-full max-w-2xl bg-white rounded-2xl border border-[#EBECEB] shadow-2xl overflow-hidden text-left"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#EBECEB] bg-[#FAFBFB]">
          <h2 id="dev-flags-title" className="text-sm font-bold text-[#203430]">
            Administrator Workspace Capabilities
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace capabilities"
            className="p-2 rounded-lg text-[#63716E] hover:bg-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 max-h-[75vh] overflow-y-auto">
          <DeveloperWorkspaceControlsCard showPlannedIntegrations={false} className="border-0 p-0 shadow-none" />
        </div>

        <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
