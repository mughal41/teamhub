import * as React from "react";
import { ShieldCheck, X, Loader2, AlertCircle } from "lucide-react";
import { apiRequest, ApiError } from "../../api/client";

interface StepUpMfaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVerified: () => void;
  actionLabel?: string;
}

export function StepUpMfaModal({
  isOpen,
  onClose,
  onVerified,
  actionLabel = "this privileged action",
}: StepUpMfaModalProps) {
  const [code, setCode] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setCode("");
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setErrorMsg("Enter your 6-digit verification code.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest("/auth/step-up", {
        method: "POST",
        body: { code: code.trim() },
      });
      onVerified();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Step-up verification failed.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stepup-title"
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white rounded-[16px] shadow-2xl border border-[#E2E8F0] p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#EBECEB] pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#0E4D41]" />
            <h3 id="stepup-title" className="font-display text-base font-bold text-[#203430]">
              Step-Up MFA Verification
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close step-up dialog"
            className="h-8 w-8 rounded-full hover:bg-[#F7F9F8] flex items-center justify-center text-[#63716E] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm text-[#475569]">
          Confirm your authenticator code before proceeding with {actionLabel}.
        </p>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-[#B42318] text-xs font-medium flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="stepup-code" className="block text-xs font-semibold text-[#203430] mb-1">
              6-Digit Authenticator Code
            </label>
            <input
              id="stepup-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              maxLength={12}
              className="w-full h-11 px-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-sm tracking-widest focus:outline-none focus:border-[#0E4D41] focus:bg-white"
              autoFocus
            />
          </div>
          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-10 rounded-[10px] bg-white border border-[#DCE2E0] text-[#203430] text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 h-10 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-sm font-semibold disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <span>Verify & Continue</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
