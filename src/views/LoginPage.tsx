import * as React from "react";
import { AuthLayout } from "../components/layout/AuthLayout";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, AlertCircle, X, Loader2, CheckCircle2 } from "lucide-react";
import { useAuth, DEMO_USERS } from "../context/AuthContext";
import type { RoleId } from "../lib/rbac";
import { API_MODE, DEMO_MODE } from "../lib/appConfig";
import { apiRequest, ApiError } from "../api/client";

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, loginAsRole, loginWithCredentials } = useAuth();

  // Form input states (clean authentic initial values per policy — zero hardcoded credentials)
  const [email, setEmail] = React.useState<string>("");
  const [password, setPassword] = React.useState<string>("");
  const [selectedRole, setSelectedRole] = React.useState<RoleId>("hr_manager");
  const [showPassword, setShowPassword] = React.useState<boolean>(false);
  const [rememberMe, setRememberMe] = React.useState<boolean>(false);
  const [isLoading, setIsLoading] = React.useState<boolean>(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Forgot password modal state
  const [isForgotModalOpen, setIsForgotModalOpen] = React.useState<boolean>(false);
  const [forgotEmail, setForgotEmail] = React.useState<string>("");
  const [forgotSent, setForgotSent] = React.useState<boolean>(false);
  const [forgotLoading, setForgotLoading] = React.useState<boolean>(false);

  // Prefill demo email when role chip changes (demo mode only)
  React.useEffect(() => {
    if (!DEMO_MODE) return;
    const demo = DEMO_USERS.find((u) => u.roleId === selectedRole);
    if (demo) setEmail(demo.email);
  }, [selectedRole]);

  // Handle Login submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim()) {
      setErrorMessage("Please enter your corporate email address.");
      return;
    }
    if (!password) {
      setErrorMessage("Please enter your password.");
      return;
    }

    setIsLoading(true);
    try {
      if (API_MODE) {
        await loginWithCredentials(email.trim(), password);
        navigate("/");
        return;
      }

      const matched = DEMO_USERS.find(
        (u) => u.email.toLowerCase() === email.trim().toLowerCase()
      );
      if (matched) {
        login(matched, rememberMe);
      } else if (DEMO_MODE) {
        loginAsRole(selectedRole, rememberMe);
      } else {
        setErrorMessage("No account found for this email address.");
        return;
      }
      navigate("/");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Unable to sign in.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const quickLogin = (roleId: RoleId) => {
    setSelectedRole(roleId);
    setPassword("demo");
    setIsLoading(true);
    setTimeout(() => {
      setIsLoading(false);
      loginAsRole(roleId, rememberMe);
      navigate("/");
    }, 350);
  };

  return (
    <AuthLayout
      heroTitle="Welcome to TeamHub"
      heroSubtitle="Manage your HR tasks smarter, faster, and easier — all in one place"
      formTitle="Welcome Back"
      formSubtitle="Enter your email and password to access your account"
      showLogoInForm={true}
    >
      <form className="w-full space-y-5" onSubmit={handleSubmit} noValidate>
        {/* Error notification banner */}
        {errorMessage && (
          <div className="p-3.5 rounded-[10px] bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1 font-medium">{errorMessage}</div>
          </div>
        )}

        {/* Static role picker (demo RBAC) — only when VITE_DEMO_MODE=true */}
        {DEMO_MODE && (
        <div className="space-y-2 text-left">
          <label className="block text-sm font-semibold text-[#111827]">
            Sign in as role
          </label>
          <p className="text-[11px] text-[#64748B]">
            Static demo — any password works. Pick a role to test access.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {DEMO_USERS.map((demo) => (
              <button
                key={demo.id}
                type="button"
                onClick={() => quickLogin(demo.roleId)}
                disabled={isLoading}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                  selectedRole === demo.roleId
                    ? "bg-[#0E4D41] border-[#0E4D41] text-white"
                    : "bg-white border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8]"
                }`}
              >
                {demo.roleLabel}
              </button>
            ))}
          </div>
        </div>
        )}

        {/* Email Address */}
        <div className="space-y-1.5 text-left">
          <label
            htmlFor="login-email"
            className="block text-sm font-semibold text-[#111827]"
          >
            Email Address
          </label>
          <div className="relative">
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="e.g. name@company.com"
              required
              autoComplete="email"
              className="w-full h-12 px-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-sm placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#0E4D41] focus:ring-2 focus:ring-[#0E4D41]/20 transition-all"
            />
          </div>
        </div>

        {/* Password */}
        <div className="space-y-1.5 text-left">
          <div className="flex items-center justify-between">
            <label
              htmlFor="login-password"
              className="block text-sm font-semibold text-[#111827]"
            >
              Password
            </label>
          </div>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="Enter your password"
              required
              autoComplete="current-password"
              className="w-full h-12 pl-4 pr-11 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-sm placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#0E4D41] focus:ring-2 focus:ring-[#0E4D41]/20 transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#94A3B8] hover:text-[#0F172A] transition-colors cursor-pointer"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Remember Me & Forgot Password */}
        <div className="flex items-center justify-between pt-1">
          <label className="flex items-center gap-2.5 cursor-pointer select-none group">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#0E4D41] focus:ring-[#0E4D41] cursor-pointer accent-[#0E4D41]"
            />
            <span className="text-sm font-medium text-[#64748B] group-hover:text-[#111827] transition-colors">
              Remember Me
            </span>
          </label>
          <button
            type="button"
            onClick={() => {
              setForgotEmail(email);
              setForgotSent(false);
              setIsForgotModalOpen(true);
            }}
            className="text-sm font-semibold text-[#0E4D41] hover:text-[#0B3C32] transition-colors cursor-pointer focus:outline-none focus:underline"
          >
            Forgot Password?
          </button>
        </div>

        {/* Log In Button */}
        <button
          type="submit"
          disabled={isLoading}
          className="w-full h-12 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] active:bg-[#082C25] text-white font-bold text-base flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0E4D41]/40"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Authenticating...</span>
            </>
          ) : (
            <span>Log In</span>
          )}
        </button>

        {/* Footer Navigation */}
        <p className="text-center text-sm text-[#64748B] pt-4">
          Don't have an account?{" "}
          <Link
            to="/signup"
            className="font-bold text-[#0E4D41] hover:text-[#0B3C32] hover:underline underline-offset-4 transition-colors"
          >
            Register now
          </Link>
        </p>
      </form>

      {/* =========================================================================
          FORGOT PASSWORD MODAL DIALOG
          ========================================================================= */}
      {isForgotModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-[16px] shadow-2xl border border-[#E2E8F0] p-4 sm:p-6 space-y-3.5 sm:space-y-4 max-h-[92dvh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
            <div className="sm:hidden flex justify-center -mt-1 pb-1">
              <div className="w-9 h-1 rounded-full bg-slate-300" />
            </div>
            <div className="flex items-center justify-between pb-2 border-b border-[#EBECEB]">
              <h3 className="font-display text-base sm:text-lg font-bold text-[#203430]">Reset Password</h3>
              <button
                type="button"
                onClick={() => setIsForgotModalOpen(false)}
                className="h-8 w-8 rounded-full hover:bg-[#F7F9F8] flex items-center justify-center text-[#63716E] hover:text-[#203430] transition-colors cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {forgotSent ? (
              <div className="text-center py-4 space-y-3">
                <CheckCircle2 className="h-12 w-12 text-[#0E4D41] mx-auto" />
                <h4 className="font-display text-base font-bold text-[#203430]">
                  Recovery Email Dispatched
                </h4>
                <p className="text-sm text-[#63716E]">
                  Instructions have been sent to{" "}
                  <span className="font-semibold text-[#203430]">{forgotEmail}</span> if an active corporate profile exists.
                </p>
                <button
                  type="button"
                  onClick={() => setIsForgotModalOpen(false)}
                  className="w-full mt-4 h-11 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  Return to Sign In
                </button>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!forgotEmail) return;
                  setForgotLoading(true);
                  try {
                    if (API_MODE) {
                      await apiRequest("/auth/password-reset-requests", {
                        method: "POST",
                        body: { email: forgotEmail.trim() },
                      });
                    }
                    setForgotSent(true);
                  } finally {
                    setForgotLoading(false);
                  }
                }}
                className="space-y-4"
              >
                <p className="text-sm text-[#63716E]">
                  Enter your registered work email address below to receive password recovery instructions.
                </p>
                <div>
                  <label
                    htmlFor="forgot-email"
                    className="block text-xs font-semibold text-[#203430] mb-1"
                  >
                    Email Address
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="e.g. name@company.com"
                    required
                    className="w-full h-11 px-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-sm focus:outline-none focus:border-[#0E4D41] focus:bg-white transition-colors"
                  />
                </div>
                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsForgotModalOpen(false)}
                    className="flex-1 h-11 rounded-[10px] bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] font-medium text-sm transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading || !forgotEmail}
                    className="flex-1 h-11 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold text-sm transition-colors disabled:opacity-60 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    {forgotLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <span>Send Link</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
