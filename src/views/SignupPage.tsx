import * as React from "react";
import { AuthLayout } from "../components/layout/AuthLayout";
import { Input } from "../components/ui/Input";
import { Button } from "../components/ui/Button";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, ChevronDown } from "lucide-react";
import { API_MODE } from "../lib/appConfig";
import { apiRequest, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function SignupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { refreshSession } = useAuth();

  const [inviteToken, setInviteToken] = React.useState(
    () => searchParams.get("token") ?? ""
  );
  const [fullName, setFullName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  if (API_MODE) {
    const handleAcceptInvite = async (e: React.FormEvent) => {
      e.preventDefault();
      setErrorMsg(null);
      if (!inviteToken.trim()) {
        setErrorMsg("An organization invitation token is required to register.");
        return;
      }
      if (!fullName.trim()) {
        setErrorMsg("Please enter your full name.");
        return;
      }
      if (password.length < 10) {
        setErrorMsg("Password must be at least 10 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg("Passwords do not match.");
        return;
      }

      setSubmitting(true);
      try {
        await apiRequest("/auth/invitations/accept", {
          method: "POST",
          body: {
            token: inviteToken.trim(),
            full_name: fullName.trim(),
            password,
          },
        });
        await refreshSession();
        navigate("/");
      } catch (err) {
        if (err instanceof ApiError) {
          setErrorMsg(err.message);
        } else {
          setErrorMsg("Unable to accept invitation.");
        }
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <AuthLayout
        title="Accept Organization Invitation"
        subtitle="TeamHub accounts are provisioned by invitation from your organization administrator"
      >
        <form className="space-y-4" onSubmit={handleAcceptInvite} noValidate>
          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-[#B42318] text-xs font-medium flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          <Input
            label="Invitation Token"
            placeholder="Paste your single-use invitation token"
            value={inviteToken}
            onChange={(e) => setInviteToken(e.target.value)}
            required
          />
          <Input
            label="Full Name"
            placeholder="e.g. Jordan Patel"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <Input
            label="Password"
            placeholder="Create a strong password (min 10 chars)"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <Input
            label="Confirm Password"
            placeholder="Re-enter your password"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />

          <Button
            type="submit"
            variant="primary"
            disabled={submitting}
            className="w-full h-12 text-base font-bold shadow-sm mt-2"
          >
            {submitting ? "Activating Account..." : "Accept Invitation"}
          </Button>

          <p className="text-center text-sm text-slate-500">
            Already have an account?{" "}
            <Link
              to="/login"
              className="font-bold text-[#0E4D41] hover:text-[#0B3C32] hover:underline underline-offset-4"
            >
              Login here
            </Link>
          </p>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create Your Account"
      subtitle="Join TeamHub to streamline your HR experience"
    >
      <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
        <Input label="Full Name" placeholder="e.g. Sarah Johnson" required />
        <Input
          label="Email Address"
          placeholder="e.g. sarah.johnson@email.com"
          type="email"
          required
        />
        <Input label="Password" placeholder="Create a strong password" type="password" required />
        <Input
          label="Confirm Password"
          placeholder="Re-enter your password"
          type="password"
          required
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700">Employment Type</label>
            <div className="relative">
              <select
                defaultValue=""
                className="h-11 w-full appearance-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-[#0E4D41]/20 focus:border-[#0E4D41] outline-none cursor-pointer"
              >
                <option value="" disabled>
                  Select employment type
                </option>
                <option>Full-Time</option>
                <option>Part-Time</option>
                <option>Contract</option>
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700">Department</label>
            <div className="relative">
              <select
                defaultValue=""
                className="h-11 w-full appearance-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-[#0E4D41]/20 focus:border-[#0E4D41] outline-none cursor-pointer"
              >
                <option value="" disabled>
                  Choose your department
                </option>
                <option>Product Design</option>
                <option>Engineering</option>
                <option>Marketing</option>
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            </div>
          </div>
        </div>

        <div className="space-y-1.5 pt-2">
          <label className="text-sm font-medium text-slate-700">Work Model</label>
          <div className="relative">
            <select
              defaultValue=""
              className="h-11 w-full appearance-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-[#0E4D41]/20 focus:border-[#0E4D41] outline-none cursor-pointer"
            >
              <option value="" disabled>
                Select your work model
              </option>
              <option>On-Site</option>
              <option>Remote</option>
              <option>Hybrid</option>
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          </div>
        </div>

        <Button variant="primary" className="w-full h-12 text-base font-bold shadow-sm mt-4">
          Sign Up
        </Button>

        <p className="text-center text-sm text-slate-500">
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-bold text-[#0E4D41] hover:text-[#0B3C32] hover:underline underline-offset-4"
          >
            Login here
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
