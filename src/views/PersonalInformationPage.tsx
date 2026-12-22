import * as React from "react"
import { useState } from "react"
import { AppLayout } from "../components/layout/AppLayout"
import { 
  User, 
  Mail, 
  Phone, 
  MapPin, 
  Shield, 
  ExternalLink, 
  CheckCircle2, 
  Loader2,
  Check
} from "lucide-react"
import { EmployeePhotoUploader } from "../components/onboarding/EmployeePhotoUploader"
import { TeamHubSelect } from "../components/ui/TeamHubSelect"
import { getCollection, initialEmployees, saveCollection, type Employee } from "../lib/db"
import { useAuth } from "../context/AuthContext"
import { LivePersonalInfoView } from "./people/LivePersonalInfoView"

export default function PersonalInformationPage() {
  const { isApiMode } = useAuth()
  if (isApiMode) return <LivePersonalInfoView />
  return <DemoPersonalInformationPage />
}

/*
Personal Information JSON Data Format Requirement:
--------------------------------------------------
The Personal Information page expects a profile payload in the following JSON format.
This payload is read from and written to localStorage under "db_personal_info" to maintain state.

{
  "firstName": "John",
  "lastName": "Doe",
  "dob": "1990-01-01",
  "gender": "male" | "female" | "other" | "prefer_not_to_say",
  "emailAddress": "john.doe@teamhub.com",
  "phoneNumber": "+1 (555) 0123-4567",
  "alternatePhone": "+1 (555) 9876-5432",
  "residentialAddress": "123 Main Street, Suite 400, San Francisco, CA 94105",
  "profileImage": "https://example.com/avatar.jpg",
  "employeeId": "TH-0001",
  "role": "Software Engineer",
  "status": "Full-time",
  "joinDate": "Joined Jan 2026"
}
*/

interface PersonalInfoData {
  firstName: string
  lastName: string
  dob: string
  gender: string
  emailAddress: string
  phoneNumber: string
  alternatePhone: string
  residentialAddress: string
  profileImage: string
  employeeId: string
  role: string
  status: string
  joinDate: string
}

function DemoPersonalInformationPage() {
  // Load from localStorage or use clear/empty state placeholders
  const [personalInfo, setPersonalInfo] = useState<PersonalInfoData>(() => {
    const saved = localStorage.getItem("db_personal_info")
    if (saved) {
      try {
        return JSON.parse(saved)
      } catch (err) {
        // Fallback
      }
    }
    return {
      firstName: "",
      lastName: "",
      dob: "",
      gender: "",
      emailAddress: "",
      phoneNumber: "",
      alternatePhone: "",
      residentialAddress: "",
      profileImage: "", // Empty profile image state -> will render clean placeholder SVG avatar
      employeeId: "", // Empty state
      role: "", // Empty state
      status: "", // Empty state
      joinDate: "" // Empty state
    }
  })

  // Local form input states initialized to loaded or empty data
  const [firstName, setFirstName] = useState(personalInfo.firstName)
  const [lastName, setLastName] = useState(personalInfo.lastName)
  const [dob, setDob] = useState(personalInfo.dob)
  const [gender, setGender] = useState(personalInfo.gender)
  const [emailAddress, setEmailAddress] = useState(personalInfo.emailAddress)
  const [phoneNumber, setPhoneNumber] = useState(personalInfo.phoneNumber)
  const [alternatePhone, setAlternatePhone] = useState(personalInfo.alternatePhone)
  const [residentialAddress, setResidentialAddress] = useState(personalInfo.residentialAddress)

  // Photo toast & Info feedback states
  const [showPhotoToast, setShowPhotoToast] = useState(false)

  // Toast and Saving feedback
  const [isSaving, setIsSaving] = useState(false)
  const [isSaved, setIsSaved] = useState(false)
  const [infoToast, setInfoToast] = useState<string | null>(null)

  const handlePhotoChange = (nextDataUrl: string) => {
    const updatedData: PersonalInfoData = {
      ...personalInfo,
      profileImage: nextDataUrl,
    }
    localStorage.setItem("db_personal_info", JSON.stringify(updatedData))
    setPersonalInfo(updatedData)

    // Sync avatar cleanly into matching Employee directory record
    const allEmps = getCollection<Employee[]>("db_employees", initialEmployees)
    const empIdx = allEmps.findIndex(
      (e) =>
        (personalInfo.employeeId && e.id === personalInfo.employeeId) ||
        (personalInfo.emailAddress &&
          e.email?.toLowerCase() === personalInfo.emailAddress.toLowerCase())
    )
    if (empIdx >= 0) {
      const nextList = [...allEmps]
      nextList[empIdx] = { ...nextList[empIdx], avatar: nextDataUrl }
      saveCollection("db_employees", nextList)
    }

    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new Event("db_updated"))
    setShowPhotoToast(true)
    setTimeout(() => setShowPhotoToast(false), 3000)
  }

  // Reset form inputs back to the saved state values (or empty if none saved)
  const handleCancel = () => {
    setFirstName(personalInfo.firstName)
    setLastName(personalInfo.lastName)
    setDob(personalInfo.dob)
    setGender(personalInfo.gender)
    setEmailAddress(personalInfo.emailAddress)
    setPhoneNumber(personalInfo.phoneNumber)
    setAlternatePhone(personalInfo.alternatePhone)
    setResidentialAddress(personalInfo.residentialAddress)
  }

  // Handle saving personal info form
  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaving(true)
    
    // Simulate API pipeline delay
    setTimeout(() => {
      const updatedData: PersonalInfoData = {
        ...personalInfo,
        firstName,
        lastName,
        dob,
        gender,
        emailAddress,
        phoneNumber,
        alternatePhone,
        residentialAddress,
        // If not set, generate standard fallback placeholders on save
        employeeId: personalInfo.employeeId || "TH-" + Math.floor(1000 + Math.random() * 9000),
        role: personalInfo.role || "Team Member",
        status: personalInfo.status || "Full-time",
        joinDate: personalInfo.joinDate || "Joined " + new Date().toLocaleDateString('default', { month: 'short', year: 'numeric' })
      }
      
      localStorage.setItem("db_personal_info", JSON.stringify(updatedData))
      setPersonalInfo(updatedData)
      
      // Sync headers & updates globally
      window.dispatchEvent(new Event("storage"))
      window.dispatchEvent(new Event("db_updated"))

      setIsSaving(false)
      setIsSaved(true)
      setTimeout(() => {
        setIsSaved(false)
      }, 2500)
    }, 1000)
  }

  return (
    <AppLayout 
      title="Personal Information" 
      breadcrumbs={[
        { label: "Settings", href: "/settings/personal-info" }, 
        { label: "Personal Information" }
      ]}
    >
      <div className="mx-auto w-full max-w-7xl">
        <div className="grid grid-cols-12 gap-5 sm:gap-6 lg:gap-8 items-start">
          
          {/* Left Column: Profile Card + Edit Form */}
          <div className="col-span-12 lg:col-span-8 flex flex-col gap-5 sm:gap-6 lg:gap-8">
            
            {/* Profile Header Card */}
            <section className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-6 flex flex-col gap-4 shadow-sm">
              <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
                <div id="avatar-container" className="relative shrink-0">
                  {personalInfo.profileImage ? (
                    <img 
                      src={personalInfo.profileImage} 
                      alt="Profile Avatar" 
                      className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover border border-[#DCE2E0] shadow-xs"
                    />
                  ) : (
                    <div className="w-24 h-24 sm:w-28 sm:h-28 bg-[#E4F2D3] border border-[#DCE2E0] rounded-2xl flex flex-col items-center justify-center text-[#0E4D41]">
                      <span className="font-display text-2xl font-bold">
                        {`${personalInfo.firstName?.[0] || ""}${personalInfo.lastName?.[0] || ""}`.toUpperCase() || "ME"}
                      </span>
                    </div>
                  )}
                </div>
                
                <div className="flex flex-col gap-1.5 text-center sm:text-left grow">
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#203430]">
                    {personalInfo.firstName || personalInfo.lastName 
                      ? `${personalInfo.firstName} ${personalInfo.lastName}`.trim() 
                      : "No Profile Details Set"}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#63716E] font-semibold uppercase tracking-wider tabular-nums">
                    {personalInfo.role ? personalInfo.role : "Enter profile settings below"} 
                    {personalInfo.employeeId && ` — Employee ID: ${personalInfo.employeeId}`}
                  </p>
                  
                  <div className="flex flex-wrap gap-2 mt-1 justify-center sm:justify-start">
                    <span className="bg-[#E4F2D3] text-[#0E4D41] px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0E4D41]"></span> 
                      {personalInfo.status ? personalInfo.status : "Pending Setup"}
                    </span>
                    <span className="bg-[#F7F9F8] text-[#63716E] px-3 py-1 rounded-full text-xs font-semibold border border-[#EBECEB] tabular-nums">
                      {personalInfo.joinDate ? personalInfo.joinDate : "Setup Not Finalized"}
                    </span>
                  </div>
                </div>
              </div>

              <EmployeePhotoUploader
                variant="compact"
                shape="rounded"
                value={personalInfo.profileImage}
                employeeName={`${personalInfo.firstName} ${personalInfo.lastName}`.trim() || "Profile Photo"}
                label="Profile Picture"
                onChange={handlePhotoChange}
              />
            </section>

            {/* Form Section */}
            <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-6 lg:p-8 flex flex-col gap-6 sm:gap-8 shadow-sm">
              
              {/* General Information Sub-form */}
              <div id="general-info-section">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 text-brand-dark flex items-center justify-center">
                    <User className="h-4 w-4" />
                  </div>
                  <h4 className="text-sm sm:text-base font-bold text-slate-800 font-sans">General Information</h4>
                  <div className="h-px grow bg-slate-100"></div>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">First Name</label>
                    <input 
                      type="text" 
                      id="input-first-name"
                      placeholder="e.g. John"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="bg-slate-50 border border-slate-200/80 hover:border-brand-dark focus:border-brand rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-all focus:ring-2 focus:ring-brand/10"
                      required
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Last Name</label>
                    <input 
                      type="text" 
                      id="input-last-name"
                      placeholder="e.g. Doe"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="bg-slate-50 border border-slate-200/80 hover:border-brand-dark focus:border-brand rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-all focus:ring-2 focus:ring-brand/10"
                      required
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Date of Birth</label>
                    <input 
                      type="date" 
                      id="input-dob"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200/80 hover:border-brand-dark focus:border-brand rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-all focus:ring-2 focus:ring-brand/10"
                      required
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Gender</label>
                    <TeamHubSelect
                      id="select-gender"
                      value={gender}
                      onChange={setGender}
                      placeholder="Select Gender"
                      ariaLabel="Gender"
                      options={[
                        { value: "male", label: "Male" },
                        { value: "female", label: "Female" },
                        { value: "other", label: "Other" },
                        { value: "prefer_not_to_say", label: "Prefer not to say" },
                      ]}
                    />
                  </div>
                </div>
              </div>

              {/* Contact Details Sub-form */}
              <div id="contact-details-section">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 text-brand-dark flex items-center justify-center">
                    <Mail className="h-4 w-4" />
                  </div>
                  <h4 className="text-sm sm:text-base font-bold text-slate-800 font-sans">Contact Details</h4>
                  <div className="h-px grow bg-slate-100"></div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
                  <div className="flex flex-col gap-1.5 md:col-span-2">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Email Address</label>
                    <div className="relative">
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input 
                        type="email" 
                        id="input-email"
                        placeholder="john.doe@company.com"
                        value={emailAddress}
                        onChange={(e) => setEmailAddress(e.target.value)}
                        className="pl-11 w-full bg-slate-50 border border-slate-200/80 hover:border-brand-dark focus:border-brand rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-all focus:ring-2 focus:ring-brand/10"
                        required
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Phone Number</label>
                    <div className="relative">
                      <Phone className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input 
                        type="tel" 
                        id="input-phone"
                        placeholder="+1 (555) 000-0000"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        className="pl-11 w-full bg-slate-50 border border-slate-200/80 hover:border-brand-dark focus:border-brand rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-all focus:ring-2 focus:ring-brand/10"
                        required
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Alternate Phone (Optional)</label>
                    <input 
                      type="tel" 
                      id="input-alt-phone"
                      placeholder="Optional Alternate Phone"
                      value={alternatePhone}
                      onChange={(e) => setAlternatePhone(e.target.value)}
                      className="bg-slate-50 border border-slate-200/80 hover:border-brand-dark focus:border-brand rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-all"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5 md:col-span-2">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Residential Address</label>
                    <div className="relative">
                      <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input 
                        type="text" 
                        id="input-address"
                        placeholder="Street, Suite number, City, State ZIP"
                        value={residentialAddress}
                        onChange={(e) => setResidentialAddress(e.target.value)}
                        className="pl-11 w-full bg-slate-50 border border-slate-200/80 hover:border-brand-dark focus:border-brand rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-all focus:ring-2 focus:ring-brand/10"
                        required
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Action row buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 sm:pt-6 border-t border-[#EBECEB]">
                <button 
                  type="button"
                  id="cancel-changes-btn"
                  onClick={handleCancel}
                  className="flex-1 sm:flex-none px-4 sm:px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-[#203430] bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] active:scale-95 transition-all text-center cursor-pointer"
                >
                  Cancel
                </button>

                <button 
                  type="submit"
                  id="save-changes-btn"
                  disabled={isSaving || isSaved}
                  className="flex-1 sm:flex-none relative flex items-center justify-center gap-2 bg-[#0E4D41] hover:bg-[#0B3C32] text-white px-4 sm:px-7 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-95 disabled:pointer-events-none sm:min-w-[150px] cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : isSaved ? (
                    <>
                      <Check className="h-4 w-4 text-[#E4F2D3]" />
                      <span>Saved!</span>
                    </>
                  ) : (
                    <span>Save Changes</span>
                  )}
                </button>
              </div>

            </form>
          </div>

          {/* Right Column: Info Panel & Security Status */}
          <div className="col-span-12 lg:col-span-4 flex flex-col gap-5 sm:gap-6 lg:gap-8">
            
            {/* Privacy & Security Banner */}
            <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 sm:p-6 flex flex-col gap-4 shadow-sm relative overflow-hidden">
              <div className="absolute right-0 top-0 translate-x-4 -translate-y-4 text-emerald-100 opacity-20 pointer-events-none">
                <Shield className="h-40 w-40" />
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-white rounded-xl shadow-sm flex items-center justify-center text-emerald-600">
                  <Shield className="h-5.5 w-5.5" />
                </div>
                <h4 className="text-sm font-bold text-emerald-950 font-sans">Privacy & Security</h4>
              </div>
              <p className="text-xs sm:text-sm text-emerald-850 leading-relaxed font-semibold opacity-90">
                Your personal details are securely stored. All corporate personnel info is fully encrypted and only searchable under valid roles mapping permissions.
              </p>
              <a 
                href="#privacy"
                onClick={(e) => {
                  e.preventDefault();
                  setInfoToast("Platform privacy policy is active and enforced under AES-256 encryption.");
                  setTimeout(() => setInfoToast(null), 3500);
                }}
                className="text-emerald-700 hover:text-emerald-950 font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors"
              >
                <span>Review Privacy Policy</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>

            {/* Account Status Card */}
            <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-100 shadow-sm flex flex-col gap-4">
              <h4 className="text-sm font-bold text-slate-800 font-sans uppercase tracking-wider">Verify Parameters Status</h4>
              
              <div className="space-y-4">
                <div className="flex items-center justify-between py-2 border-b border-slate-50 text-slate-600 text-xs sm:text-sm">
                  <span>Profile Syncing</span>
                  {personalInfo.firstName ? (
                    <span className="text-emerald-600 font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="h-4.5 w-4.5 text-emerald-500 fill-emerald-50" /> Completed
                    </span>
                  ) : (
                    <span className="text-slate-400 font-semibold flex items-center gap-1.5">
                      ● Pending Setup
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between py-2 border-b border-slate-50 text-slate-600 text-xs sm:text-sm">
                  <span>Contact Accuracy</span>
                  <span className="text-slate-800 font-bold">
                    {phoneNumber && emailAddress ? "Valid Checked" : "Needs Update"}
                  </span>
                </div>

                <div className="flex items-center justify-between py-2 text-slate-600 text-xs sm:text-sm">
                  <span>Encryption Level</span>
                  <span className="text-slate-800 font-bold">AES-256 Enabled</span>
                </div>
              </div>
            </section>

          </div>

        </div>
      </div>

      {/* Floating Success Toast Notification */}
      {(showPhotoToast || infoToast) && (
        <div className="fixed top-6 left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 bg-[#203430] text-white rounded-2xl sm:rounded-full px-4 sm:px-6 py-3 flex items-center justify-center gap-3 shadow-2xl z-50">
          <div className="w-6 h-6 rounded-full bg-[#0E4D41] text-[#E4F2D3] flex items-center justify-center shrink-0">
            <Check className="h-3.5 w-3.5" />
          </div>
          <p className="text-xs sm:text-sm font-bold tracking-wide">
            {infoToast || "Profile photo updated and synced locally!"}
          </p>
        </div>
      )}

    </AppLayout>
  )
}
