import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Shield, KeyRound, Laptop, Trash2, RefreshCw, CheckCircle2, Loader2, AlertCircle } from "lucide-react";
import { AppLayout } from "../../components/layout/AppLayout";
import { useAuth } from "../../context/AuthContext";
import { apiRequest, ApiError } from "../../api/client";
import { queryKeys } from "../../api/queryKeys";
import { queryClient } from "../../api/queryClient";
import type { components } from "../../api/generated";

type SessionsResp = components["schemas"]["SessionListResponse"];
type MfaSetupResp = components["schemas"]["MfaSetupResponse"];

export function LiveSecuritySettingsView() {
  const { user, refreshSession } = useAuth();
  const userId = user?.id ?? "";

  const sessionsQuery = useQuery({
    queryKey: queryKeys.sessions(userId),
    queryFn: () => apiRequest<SessionsResp>("/auth/sessions"),
    enabled: Boolean(userId),
  });

  const [mfaSetup, setMfaSetup] = React.useState<MfaSetupResp | null>(null);
  const [mfaCode, setMfaCode] = React.useState("");
  const [stepUpCode, setStepUpCode] = React.useState("");
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [errMsg, setErrMsg] = React.useState<string | null>(null);

  const rotateMutation = useMutation({
    mutationFn: () => apiRequest("/auth/sessions/rotate", { method: "POST" }),
    onSuccess: async () => {
      setErrMsg(null);
      setStatusMsg("Session token rotated.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.sessions(userId) });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (sessionId: string) =>
      apiRequest(`/auth/sessions/${sessionId}/revoke`, { method: "POST" }),
    onSuccess: async () => {
      setErrMsg(null);
      setStatusMsg("Session revoked.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.sessions(userId) });
    },
  });

  const revokeAllMutation = useMutation({
    mutationFn: () => apiRequest("/auth/sessions/revoke-all", { method: "POST" }),
    onSuccess: async () => {
      setErrMsg(null);
      setStatusMsg("All other active sessions signed out.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.sessions(userId) });
    },
  });

  const startMfaMutation = useMutation({
    mutationFn: () => apiRequest<MfaSetupResp>("/auth/mfa/setup", { method: "POST" }),
    onSuccess: (data) => {
      setErrMsg(null);
      setMfaSetup(data);
    },
  });

  const enableMfaMutation = useMutation({
    mutationFn: () =>
      apiRequest("/auth/mfa/enable", {
        method: "POST",
        body: { secret: mfaSetup?.secret ?? "", code: mfaCode },
      }),
    onSuccess: async () => {
      setMfaSetup(null);
      setMfaCode("");
      setErrMsg(null);
      setStatusMsg("Two-factor authentication enabled.");
      await refreshSession();
    },
    onError: (err) => setErrMsg(err instanceof ApiError ? err.message : "Invalid TOTP code."),
  });

  const stepUpMutation = useMutation({
    mutationFn: () => apiRequest("/auth/step-up", { method: "POST", body: { code: stepUpCode } }),
    onSuccess: () => {
      setStepUpCode("");
      setErrMsg(null);
      setStatusMsg("Step-up MFA verified for privileged administrative actions.");
    },
    onError: (err) => setErrMsg(err instanceof ApiError ? err.message : "Step-up failed."),
  });

  const sessions = sessionsQuery.data?.items ?? [];

  return (
    <AppLayout
      title="Security & Sessions"
      breadcrumbs={[{ label: "Settings" }, { label: "Security" }]}
    >
      <div className="space-y-5 max-w-4xl">
        {statusMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-[#CBE8DF] bg-[#E6F4F1] px-4 py-2.5 text-xs font-semibold text-[#0E4D41]">
            <CheckCircle2 className="h-4 w-4" />
            {statusMsg}
          </div>
        )}
        {errMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-[#B42318]">
            <AlertCircle className="h-4 w-4" />
            {errMsg}
          </div>
        )}

        {/* MFA & Step-Up */}
        <div className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Shield className="h-5 w-5 text-[#0E4D41]" />
              <div>
                <h2 className="text-sm font-bold text-[#203430]">
                  Multi-Factor Authentication (TOTP)
                </h2>
                <p className="text-xs text-[#475569]">
                  Status:{" "}
                  <span className="font-bold text-[#203430]">
                    {user?.mfaEnabled ? "Enabled" : "Not Enrolled"}
                  </span>
                </p>
              </div>
            </div>

            {!user?.mfaEnabled && !mfaSetup && (
              <button
                type="button"
                onClick={() => startMfaMutation.mutate()}
                className="h-9 rounded-xl bg-[#0E4D41] px-4 text-xs font-bold text-white"
              >
                Set Up TOTP MFA
              </button>
            )}
          </div>

          {mfaSetup && (
            <div className="rounded-xl border border-[#CBE8DF] bg-[#F9FAFB] p-4 space-y-3 text-xs">
              <p className="font-bold text-[#203430]">Enroll Authenticator Secret</p>
              <p className="font-mono break-all bg-white p-2 rounded-lg border border-[#EBECEB]">
                {mfaSetup.secret}
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="6-digit code"
                  className="h-9 rounded-xl border border-[#DCE2E0] px-3 text-sm bg-white"
                />
                <button
                  type="button"
                  disabled={enableMfaMutation.isPending}
                  onClick={() => enableMfaMutation.mutate()}
                  className="h-9 rounded-xl bg-[#0E4D41] px-4 text-xs font-bold text-white"
                >
                  Confirm Enable MFA
                </button>
              </div>
            </div>
          )}

          {user?.mfaEnabled && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EBECEB]">
              <KeyRound className="h-4 w-4 text-[#0E4D41]" />
              <input
                value={stepUpCode}
                onChange={(e) => setStepUpCode(e.target.value)}
                placeholder="Enter TOTP code for fresh 5-min step-up"
                className="h-9 w-72 rounded-xl border border-[#DCE2E0] px-3 text-xs"
              />
              <button
                type="button"
                disabled={stepUpMutation.isPending || !stepUpCode.trim()}
                onClick={() => stepUpMutation.mutate()}
                className="h-9 rounded-xl border border-[#0E4D41] px-4 text-xs font-bold text-[#0E4D41]"
              >
                Verify Step-Up
              </button>
            </div>
          )}
        </div>

        {/* Active Server-Side Sessions */}
        <div className="rounded-2xl border border-[#EBECEB] bg-white overflow-hidden">
          <div className="p-4 border-b border-[#EBECEB] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#203430]">Active Server Sessions</h2>
              <p className="text-xs text-[#475569]">
                Opaque cookie sessions stored in PostgreSQL with explicit revocation.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={rotateMutation.isPending}
                onClick={() => rotateMutation.mutate()}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-[#DCE2E0] px-3 text-xs font-bold text-[#203430]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Rotate Current Session
              </button>
              <button
                type="button"
                disabled={revokeAllMutation.isPending}
                onClick={() => revokeAllMutation.mutate()}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-red-200 px-3 text-xs font-bold text-[#B42318]"
              >
                Sign Out Other Devices
              </button>
            </div>
          </div>

          {sessionsQuery.isLoading ? (
            <div className="p-8 flex items-center justify-center gap-2 text-xs text-[#475569]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0E4D41]" />
              Loading active sessions...
            </div>
          ) : sessions.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#475569]">No active sessions found.</div>
          ) : (
            <div className="divide-y divide-[#EBECEB]">
              {sessions.map((s) => (
                <div key={s.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-start gap-3 min-w-0">
                    <Laptop className="h-4 w-4 text-[#0E4D41] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-[#203430] truncate">
                        Session {s.id.slice(0, 8)}{" "}
                        {s.is_current && (
                          <span className="ml-1 rounded-md bg-[#E6F4F1] px-1.5 py-0.5 text-[10px] text-[#0E4D41]">
                            Current
                          </span>
                        )}
                      </p>
                      <p className="text-[#475569]">
                        Last seen {s.last_seen_at.slice(0, 19).replace("T", " ")} UTC · Expires{" "}
                        {s.expires_at.slice(0, 10)}
                      </p>
                    </div>
                  </div>
                  {!s.is_current && (
                    <button
                      type="button"
                      disabled={revokeMutation.isPending}
                      onClick={() => revokeMutation.mutate(s.id)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 px-2.5 font-bold text-[#B42318]"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
