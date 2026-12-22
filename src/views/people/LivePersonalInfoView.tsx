import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2, AlertCircle } from "lucide-react";
import { AppLayout } from "../../components/layout/AppLayout";
import { useAuth } from "../../context/AuthContext";
import { fetchMyProfile, updateOwnContact } from "../../api/people";
import { queryKeys } from "../../api/queryKeys";
import { queryClient } from "../../api/queryClient";
import { ApiError } from "../../api/client";

export function LivePersonalInfoView() {
  const { user, activeOrgId } = useAuth();
  const orgId = activeOrgId ?? "";
  const actorId = user?.id ?? "";

  const profileQuery = useQuery({
    queryKey: queryKeys.myProfile(orgId, actorId),
    queryFn: () => fetchMyProfile(orgId),
    enabled: Boolean(orgId && actorId),
  });

  const profile = profileQuery.data;
  const [preferredName, setPreferredName] = React.useState("");
  const [personalEmail, setPersonalEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [alternatePhone, setAlternatePhone] = React.useState("");
  const [residentialAddress, setResidentialAddress] = React.useState("");
  const [city, setCity] = React.useState("");
  const [country, setCountry] = React.useState("");
  const [dob, setDob] = React.useState("");
  const [gender, setGender] = React.useState("");
  const [emergencyName, setEmergencyName] = React.useState("");
  const [emergencyPhone, setEmergencyPhone] = React.useState("");
  const [emergencyRel, setEmergencyRel] = React.useState("");
  const [saveSuccess, setSaveSuccess] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!profile) return;
    setPreferredName(profile.preferred_name ?? "");
    setPersonalEmail(profile.contact?.personal_email ?? "");
    setPhone(profile.contact?.phone ?? "");
    setAlternatePhone(profile.contact?.alternate_phone ?? "");
    setResidentialAddress(profile.contact?.residential_address ?? "");
    setCity(profile.contact?.city ?? "");
    setCountry(profile.contact?.country ?? "");
    setDob(profile.contact?.dob ?? "");
    setGender(profile.contact?.gender ?? "");
    setEmergencyName(profile.contact?.emergency_contact_name ?? "");
    setEmergencyPhone(profile.contact?.emergency_contact_phone ?? "");
    setEmergencyRel(profile.contact?.emergency_contact_relation ?? "");
  }, [profile]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!profile?.contact) throw new Error("Contact version missing.");
      return updateOwnContact(orgId, profile.contact.version, {
        preferred_name: preferredName,
        personal_email: personalEmail,
        phone,
        alternate_phone: alternatePhone,
        residential_address: residentialAddress,
        city,
        country,
        dob: dob || null,
        gender,
        emergency_contact_name: emergencyName,
        emergency_contact_phone: emergencyPhone,
        emergency_contact_relation: emergencyRel,
      });
    },
    onSuccess: async () => {
      setSaveError(null);
      setSaveSuccess("Personal information saved to server.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.myProfile(orgId, actorId) });
    },
    onError: (err) => {
      setSaveSuccess(null);
      setSaveError(err instanceof ApiError ? err.message : "Failed to save contact updates.");
    },
  });

  return (
    <AppLayout
      title="Personal Information"
      breadcrumbs={[{ label: "Settings" }, { label: "Personal Information" }]}
    >
      {profileQuery.isLoading ? (
        <div className="p-10 flex items-center justify-center gap-2 text-sm text-[#475569]">
          <Loader2 className="h-4 w-4 animate-spin text-[#0E4D41]" />
          Loading your employee profile...
        </div>
      ) : profileQuery.isError || !profile ? (
        <div className="rounded-2xl border border-[#EBECEB] bg-white p-8 text-center space-y-3">
          <AlertCircle className="h-6 w-6 text-[#B42318] mx-auto" />
          <p className="text-sm font-semibold text-[#203430]">
            {profileQuery.error instanceof ApiError
              ? profileQuery.error.message
              : "No linked employee record in this organization."}
          </p>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
          className="space-y-5 max-w-4xl"
        >
          {saveSuccess && (
            <div className="flex items-center gap-2 rounded-xl border border-[#CBE8DF] bg-[#E6F4F1] px-4 py-2.5 text-xs font-semibold text-[#0E4D41]">
              <CheckCircle2 className="h-4 w-4" />
              {saveSuccess}
            </div>
          )}
          {saveError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-[#B42318]">
              <AlertCircle className="h-4 w-4" />
              {saveError}
            </div>
          )}

          <div className="rounded-2xl border border-[#EBECEB] bg-white p-5">
            <h2 className="text-sm font-bold text-[#203430] mb-3">
              Work Identity (Managed by HR)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-[#475569]">Full Name</span>
                <p className="font-bold text-[#203430] mt-0.5">{profile.full_name}</p>
              </div>
              <div>
                <span className="text-[#475569]">Employee ID</span>
                <p className="font-mono font-bold text-[#203430] mt-0.5">
                  {profile.employee_number}
                </p>
              </div>
              <div>
                <span className="text-[#475569]">Job Title</span>
                <p className="font-bold text-[#203430] mt-0.5">{profile.job_title}</p>
              </div>
              <div>
                <span className="text-[#475569]">Work Email</span>
                <p className="font-bold text-[#203430] mt-0.5">{profile.work_email}</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#203430]">Contact & Personal Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Preferred Name</span>
                <input
                  value={preferredName}
                  onChange={(e) => setPreferredName(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Personal Email</span>
                <input
                  type="email"
                  value={personalEmail}
                  onChange={(e) => setPersonalEmail(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Phone Number</span>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Alternate Phone</span>
                <input
                  value={alternatePhone}
                  onChange={(e) => setAlternatePhone(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1 sm:col-span-2">
                <span>Residential Address</span>
                <input
                  value={residentialAddress}
                  onChange={(e) => setResidentialAddress(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>City</span>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Country</span>
                <input
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Date of Birth</span>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Gender</span>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430] bg-white"
                >
                  <option value="">Not specified</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                  <option value="prefer_not_to_say">Prefer not to say</option>
                </select>
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#203430]">Emergency Contact</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Contact Name</span>
                <input
                  value={emergencyName}
                  onChange={(e) => setEmergencyName(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Contact Phone</span>
                <input
                  value={emergencyPhone}
                  onChange={(e) => setEmergencyPhone(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#475569] space-y-1">
                <span>Relationship</span>
                <input
                  value={emergencyRel}
                  onChange={(e) => setEmergencyRel(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#DCE2E0] px-3 text-sm text-[#203430]"
                />
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={mutation.isPending}
              className="h-10 rounded-xl bg-[#0E4D41] px-6 text-xs font-bold text-white hover:bg-[#0B3C32] disabled:opacity-50"
            >
              {mutation.isPending ? "Saving..." : "Save Personal Information"}
            </button>
          </div>
        </form>
      )}
    </AppLayout>
  );
}
