import * as React from "react"
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { AppLayout } from "../components/layout/AppLayout"
import { StepUpMfaModal } from "../components/auth/StepUpMfaModal"
import { apiRequest, ApiError } from "../api/client"
import { queryKeys } from "../api/queryKeys"
import type { components } from "../api/generated"
import { 
  Building, 
  UploadCloud, 
  MapPin, 
  Globe2, 
  Palette, 
  Check, 
  Mail, 
  Phone,
  Workflow,
  Sparkles,
  Link,
  Briefcase,
  X,
  Info,
  Loader2
} from "lucide-react"
import { useAuth } from "../context/AuthContext"
import { DeveloperWorkspaceControlsCard } from "../components/admin/DeveloperWorkspaceControlsCard"
import { TeamHubSelect } from "../components/ui/TeamHubSelect"

/*
Organization Profile JSON Data Format Requirement:
-------------------------------------------------+
The Organization Profile settings page expects database information in the following JSON format.
You can read/write this model through localStorage under "db_organization_profile".

{
  "companyName": "TeamHub Technologies, Inc.",
  "legalName": "TeamHub Tech Private Limited",
  "regNo": "REG-2025-9988112",
  "industry": "Technology & Softwares",
  "currencyPref": "USD",
  "primaryColor": "#006B5F",
  "secondaryColor": "#D4E7D8",
  "tagline": "Empowering teams through transparent management and automated HR workflows.",
  "address": "500 Howard Street, Suite 300",
  "city": "San Francisco",
  "state": "CA",
  "zip": "94105",
  "country": "United States of America",
  "phone": "+1 (415) 555-0199",
  "email": "contact@teamhubtech.io",
  "linkedin": "https://linkedin.com/company/teamhub-tech",
  "twitter": "https://twitter.com/teamhub_tech",
  "website": "https://teamhubtech.io",
  "logoPreview": "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&q=80&w=120"
}
*/

type ConfigRevisionListResponse = components["schemas"]["ConfigRevisionListResponse"]
type ConfigRevisionSummary = components["schemas"]["ConfigRevisionSummary"]

export default function OrganizationProfilePage() {
  const { user, isApiMode, activeOrgId, refreshSession } = useAuth()
  const qc = useQueryClient()
  const isSystemAdmin = user?.roleId === "system_admin"
  // Read saved demo data or fall back to empty placeholders (API mode uses server revisions only)
  const [profileData, setProfileData] = useState(() => {
    if (isApiMode) {
      return {
        companyName: "",
        legalName: "",
        regNo: "",
        industry: "",
        currencyPref: "USD",
        primaryColor: "#0E4D41",
        secondaryColor: "#35BFA3",
        tagline: "",
        address: "",
        city: "",
        state: "",
        zip: "",
        country: "",
        phone: "",
        email: "",
        linkedin: "",
        twitter: "",
        website: "",
        logoPreview: ""
      }
    }
    const saved = localStorage.getItem("db_organization_profile")
    if (saved) {
      try {
        return JSON.parse(saved)
      } catch (err) {}
    }
    return {
      companyName: "",
      legalName: "",
      regNo: "",
      industry: "",
      currencyPref: "USD",
      primaryColor: "",
      secondaryColor: "",
      tagline: "",
      address: "",
      city: "",
      state: "",
      zip: "",
      country: "",
      phone: "",
      email: "",
      linkedin: "",
      twitter: "",
      website: "",
      logoPreview: ""
    }
  })

  // Company details info
  const [companyName, setCompanyName] = useState(profileData.companyName || "")
  const [legalName, setLegalName] = useState(profileData.legalName || "")
  const [regNo, setRegNo] = useState(profileData.regNo || "")
  const [industry, setIndustry] = useState(profileData.industry || "")
  const [currencyPref, setCurrencyPref] = useState(profileData.currencyPref || "USD")

  // Brand details
  const [primaryColor, setPrimaryColor] = useState(profileData.primaryColor || "#006B5F")
  const [secondaryColor, setSecondaryColor] = useState(profileData.secondaryColor || "#D4E7D8")
  const [tagline, setTagline] = useState(profileData.tagline || "")

  // Headquarters
  const [address, setAddress] = useState(profileData.address || "")
  const [city, setCity] = useState(profileData.city || "")
  const [state, setState] = useState(profileData.state || "")
  const [zip, setZip] = useState(profileData.zip || "")
  const [country, setCountry] = useState(profileData.country || "")
  const [phone, setPhone] = useState(profileData.phone || "")
  const [email, setEmail] = useState(profileData.email || "")

  // Socials
  const [linkedin, setLinkedin] = useState(profileData.linkedin || "")
  const [twitter, setTwitter] = useState(profileData.twitter || "")
  const [website, setWebsite] = useState(profileData.website || "")

  // Status indicators & Custom Upload Logo Modal states
  const [isSaving, setIsSaving] = useState(false)
  const [successToast, setSuccessToast] = useState(false)
  const [logoPreview, setLogoPreview] = useState(profileData.logoPreview || "")
  const [showUploadLogoModal, setShowUploadLogoModal] = useState(false)
  const [uploadedLogoFile, setUploadedLogoFile] = useState<File | null>(null)
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null)
  const [isUploadingLogo, setIsUploadingLogo] = useState(false)
  const [dragActiveLogo, setDragActiveLogo] = useState(false)
  const [apiTimezone, setApiTimezone] = useState("UTC")
  const [apiPunchMode, setApiPunchMode] = useState<"two_punch" | "four_punch">("two_punch")
  const [apiErrorMsg, setApiErrorMsg] = useState<string | null>(null)
  const [stepUpOpen, setStepUpOpen] = useState(false)
  const [pendingStepUpAction, setPendingStepUpAction] = useState<(() => Promise<void>) | null>(null)

  const revisionsQuery = useQuery({
    queryKey:
      isApiMode && activeOrgId && user?.id
        ? queryKeys.configRevisions(activeOrgId, user.id)
        : ["disabled", "config-revisions"],
    enabled: Boolean(isApiMode && activeOrgId && user?.id),
    queryFn: () =>
      apiRequest<ConfigRevisionListResponse>(`/orgs/${activeOrgId}/settings/config-revisions`),
  })

  const latestDraft: ConfigRevisionSummary | undefined = React.useMemo(
    () => (revisionsQuery.data?.items ?? []).find((r) => r.status === "draft"),
    [revisionsQuery.data]
  )
  const latestPublished: ConfigRevisionSummary | undefined = React.useMemo(
    () => (revisionsQuery.data?.items ?? []).find((r) => r.status === "published"),
    [revisionsQuery.data]
  )

  React.useEffect(() => {
    if (!isApiMode) return
    const activeRev = latestDraft ?? latestPublished
    if (!activeRev) return
    setCompanyName(activeRev.settings_payload.display_name)
    setApiTimezone(activeRev.settings_payload.timezone)
    setApiPunchMode(activeRev.settings_payload.attendance_punch_mode)
    setPrimaryColor(activeRev.settings_payload.brand_primary_color)
    setSecondaryColor(activeRev.settings_payload.brand_accent_color)
  }, [isApiMode, latestDraft, latestPublished])

  const buildApiSettingsPayload = () => ({
    display_name: (companyName || "TeamHub Organization").trim(),
    timezone: apiTimezone.trim() || "UTC",
    attendance_punch_mode: apiPunchMode,
    brand_primary_color: /^#[0-9A-Fa-f]{6}$/.test(primaryColor) ? primaryColor : "#0E4D41",
    brand_accent_color: /^#[0-9A-Fa-f]{6}$/.test(secondaryColor) ? secondaryColor : "#35BFA3",
    enabled_modules: latestDraft?.settings_payload.enabled_modules ??
      latestPublished?.settings_payload.enabled_modules ?? ["people", "attendance", "leave"],
  })

  const saveApiDraft = async () => {
    if (!activeOrgId || !user?.id) return
    setApiErrorMsg(null)
    setIsSaving(true)
    try {
      const settingsPayload = buildApiSettingsPayload()
      if (latestDraft) {
        await apiRequest(`/orgs/${activeOrgId}/settings/config-revisions/${latestDraft.id}`, {
          method: "PATCH",
          ifMatch: `"${latestDraft.version}"`,
          body: { settings_payload: settingsPayload },
        })
      } else {
        await apiRequest(`/orgs/${activeOrgId}/settings/config-revisions`, {
          method: "POST",
          body: { settings_payload: settingsPayload },
        })
      }
      await qc.invalidateQueries({
        queryKey: queryKeys.configRevisions(activeOrgId, user.id),
      })
      setSuccessToast(true)
      setTimeout(() => setSuccessToast(false), 3500)
    } catch (err) {
      if (err instanceof ApiError && err.code === "step_up_required") {
        setPendingStepUpAction(() => saveApiDraft)
        setStepUpOpen(true)
      } else if (err instanceof ApiError) {
        setApiErrorMsg(err.message)
      } else {
        setApiErrorMsg("Failed to save configuration draft.")
      }
    } finally {
      setIsSaving(false)
    }
  }

  const publishApiDraft = async (rev: ConfigRevisionSummary) => {
    if (!activeOrgId || !user?.id) return
    setApiErrorMsg(null)
    setIsSaving(true)
    try {
      const todayISO = new Date().toISOString().slice(0, 10)
      await apiRequest(`/orgs/${activeOrgId}/settings/config-revisions/${rev.id}/publish`, {
        method: "POST",
        ifMatch: `"${rev.version}"`,
        body: { effective_date: todayISO },
      })
      await qc.invalidateQueries({
        queryKey: queryKeys.configRevisions(activeOrgId, user.id),
      })
      await refreshSession()
      setSuccessToast(true)
      setTimeout(() => setSuccessToast(false), 3500)
    } catch (err) {
      if (err instanceof ApiError && err.code === "step_up_required") {
        setPendingStepUpAction(() => () => publishApiDraft(rev))
        setStepUpOpen(true)
      } else if (err instanceof ApiError) {
        setApiErrorMsg(err.message)
      } else {
        setApiErrorMsg("Failed to publish configuration revision.")
      }
    } finally {
      setIsSaving(false)
    }
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    if (isApiMode) {
      void saveApiDraft()
      return
    }
    
    const payload = {
      companyName,
      legalName,
      regNo,
      industry,
      currencyPref,
      primaryColor,
      secondaryColor,
      tagline,
      address,
      city,
      state,
      zip,
      country,
      phone,
      email,
      linkedin,
      twitter,
      website,
      logoPreview
    }
    
    localStorage.setItem("db_organization_profile", JSON.stringify(payload))
    localStorage.setItem("currency_preference", currencyPref)
    window.dispatchEvent(new Event("currency_change"))
    setIsSaving(true)
    setTimeout(() => {
      setIsSaving(false)
      setSuccessToast(true)
      setTimeout(() => {
        setSuccessToast(false)
      }, 3500)
    }, 1100)
  }

  const handleDiscard = () => {
    // Clear out profile inputs to default blank entries/empty states
    setCompanyName("")
    setLegalName("")
    setRegNo("")
    setIndustry("")
    setCurrencyPref("USD")
    setPrimaryColor("#006B5F")
    setSecondaryColor("#D4E7D8")
    setTagline("")
    setAddress("")
    setCity("")
    setState("")
    setZip("")
    setCountry("")
    setPhone("")
    setEmail("")
    setLinkedin("")
    setTwitter("")
    setWebsite("")
    setLogoPreview("")
    localStorage.removeItem("db_organization_profile")
  }

  // Restore sample data for review/testing on click
  const restoreDemoProfile = () => {
    setCompanyName("TeamHub Technologies, Inc.")
    setLegalName("TeamHub Tech Private Limited")
    setRegNo("REG-2025-9988112")
    setIndustry("Technology & Softwares")
    setCurrencyPref("USD")
    setPrimaryColor("#006B5F")
    setSecondaryColor("#D4E7D8")
    setTagline("Empowering teams through transparent management and automated HR workflows.")
    setAddress("500 Howard Street, Suite 300")
    setCity("San Francisco")
    setState("CA")
    setZip("94105")
    setCountry("United States of America")
    setPhone("+1 (415) 555-0199")
    setEmail("contact@teamhubtech.io")
    setLinkedin("https://linkedin.com/company/teamhub-tech")
    setTwitter("https://twitter.com/teamhub_tech")
    setWebsite("https://teamhubtech.io")
    setLogoPreview("https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&q=80&w=120")
  }

  // File logo upload simulated
  const triggerLogoUpload = () => {
    const urls = [
      "https://images.unsplash.com/photo-1626785774573-4b799315345d?auto=format&fit=crop&q=80&w=120",
      "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&q=80&w=120",
      "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&q=80&w=120"
    ]
    const randomUrl = urls[Math.floor(Math.random() * urls.length)]
    setLogoPreview(randomUrl)
    setSuccessToast(true)
    setTimeout(() => setSuccessToast(false), 2000)
  }

  return (
    <AppLayout
      title="Organization Profile"
      breadcrumbs={[
        { label: "Settings", href: "/settings/personal-info" },
        { label: "Organization Profile" }
      ]}
    >
      <div className="mx-auto w-full max-w-7xl pb-24 sm:pb-28 animate-fade-in duration-300 relative">
        
        {/* Floating Toast notification */}
        {successToast && (
          <div className="fixed top-6 left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 bg-[#203430] text-white rounded-2xl sm:rounded-full px-4 sm:px-6 py-3 flex items-center justify-center gap-3 shadow-2xl z-50">
            <div className="w-6 h-6 rounded-full bg-[#0E4D41] text-[#E4F2D3] flex items-center justify-center shrink-0">
              <Check className="h-4 w-4" />
            </div>
            <p className="text-xs sm:text-sm font-bold tracking-wide">Organization settings successfully updated!</p>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <p className="text-sm text-[#63716E] font-medium">
            Customize corporate identity information, color schemes, address markers, and contact handles.
          </p>
          {!isApiMode && !companyName && (
            <button
              type="button"
              onClick={restoreDemoProfile}
              className="text-xs font-bold bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] rounded-xl px-4 py-2 cursor-pointer transition-colors shrink-0"
            >
              Restore Placeholder Corporate Info
            </button>
          )}
        </div>

        {isApiMode && (
          <div className="mb-6 bg-white border border-[#DCE2E0] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider text-[#63716E]">
                  Configuration Revisions
                </span>
                {latestPublished && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-bold">
                    Published Rev #{latestPublished.revision_number} ({latestPublished.effective_date})
                  </span>
                )}
                {latestDraft && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                    Draft Rev #{latestDraft.revision_number} (v{latestDraft.version})
                  </span>
                )}
              </div>
              <p className="text-xs text-[#63716E]">
                Published revisions are immutable. Saving creates or updates a draft revision; publishing activates it atomically.
              </p>
              {apiErrorMsg && (
                <p className="text-xs font-semibold text-[#B42318]">{apiErrorMsg}</p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label="Attendance punch mode"
                value={apiPunchMode}
                onChange={(e) => setApiPunchMode(e.target.value as "two_punch" | "four_punch")}
                className="h-9 rounded-xl border border-[#DCE2E0] bg-white px-3 text-xs font-semibold text-[#203430]"
              >
                <option value="two_punch">Two-Punch</option>
                <option value="four_punch">Four-Punch</option>
              </select>
              <input
                aria-label="Organization IANA timezone"
                value={apiTimezone}
                onChange={(e) => setApiTimezone(e.target.value)}
                placeholder="UTC"
                className="h-9 w-36 rounded-xl border border-[#DCE2E0] bg-white px-3 text-xs font-semibold text-[#203430]"
              />
              {latestDraft && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void publishApiDraft(latestDraft)}
                  className="h-9 px-4 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  Publish Rev #{latestDraft.revision_number}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Main profile form columns wrapper */}
        <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          
          <div className="lg:col-span-8 space-y-6 lg:space-y-8">
            
            {/* Section 1: Company Details */}
            <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-6 lg:p-8 flex flex-col gap-5 sm:gap-6 shadow-sm">
              <div className="flex items-center gap-3.5 pb-4 border-b border-[#EBECEB]">
                <div className="w-10 h-10 rounded-xl bg-[#F2F4F3] text-[#0E4D41] flex items-center justify-center shrink-0">
                  <Building className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[#203430]">Company Details</h3>
                  <p className="text-xs text-[#63716E] font-medium">Legal designation and regulatory records</p>
                </div>
              </div>

              {/* Logo block upload left + inputs right */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                
                 {/* Logo layout */}
                <div className="md:col-span-4 flex flex-col items-center justify-center p-5 rounded-2xl border border-dashed border-[#DCE2E0] bg-[#F8FAF9] text-center gap-3">
                  <div 
                    onClick={() => { setShowUploadLogoModal(true); setUploadedLogoFile(null); setLogoPreviewUrl(null); }}
                    className="relative w-24 h-24 rounded-2xl border border-[#EBECEB] bg-white shadow-2xs overflow-hidden flex items-center justify-center group cursor-pointer"
                  >
                    {logoPreview ? (
                      <img 
                        src={logoPreview} 
                        alt="Brand abstract mark" 
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#F2F4F3] flex flex-col items-center justify-center text-[#63716E] font-bold text-xs p-2">
                        <Building className="h-7 w-7 text-[#8C9694] mb-1" />
                        <span>No Logo</span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <span className="text-[10px] font-bold text-white uppercase">Replace</span>
                    </div>
                  </div>
                  <div>
                    <h5 className="text-xs font-bold text-[#203430]">Organization Logo</h5>
                    <p className="text-[10px] text-[#63716E] font-medium mt-1">Recommended size 400x400 JPG or PNG</p>
                  </div>
                  <button 
                    type="button"
                    onClick={() => { setShowUploadLogoModal(true); setUploadedLogoFile(null); setLogoPreviewUrl(null); }}
                    className="mt-1 px-3 py-1.5 bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] rounded-lg text-[10px] font-bold text-[#203430] flex items-center gap-1 transition-all cursor-pointer"
                  >
                    <UploadCloud className="h-3 w-3" />
                    Update Logo
                  </button>
                </div>

                {/* Form fields */}
                <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-[#63716E]">Company Name</label>
                    <input 
                      type="text" 
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#0E4D41] rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none transition-all"
                      required
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-[#63716E]">Legal Entity Name</label>
                    <input 
                      type="text" 
                      value={legalName}
                      onChange={(e) => setLegalName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#0E4D41] rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none transition-all"
                      required
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-[#63716E]">Registration Number</label>
                    <input 
                      type="text" 
                      value={regNo}
                      onChange={(e) => setRegNo(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#0E4D41] rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none transition-all tabular-nums"
                      required
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-[#63716E]">Industry Sector</label>
                    <TeamHubSelect
                      value={industry || "Technology & Softwares"}
                      onChange={setIndustry}
                      ariaLabel="Industry Sector"
                      options={[
                        { value: "Technology & Softwares", label: "Technology & Softwares" },
                        { value: "Finance & Venture Capital", label: "Finance & Venture Capital" },
                        { value: "Healthcare & BioTech", label: "Healthcare & BioTech" },
                        { value: "E-Commerce & Retail", label: "E-Commerce & Retail" },
                      ]}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-500">Currency Preference</label>
                    <TeamHubSelect
                      value={currencyPref}
                      onChange={setCurrencyPref}
                      ariaLabel="Currency Preference"
                      options={[
                        { value: "USD", label: "US Dollar ($)" },
                        { value: "EUR", label: "Euro (€)" },
                        { value: "PKR", label: "Pakistani Rupee (PKR / Rs.)" },
                      ]}
                    />
                  </div>
                </div>

              </div>
            </div>

            {/* Section 2: Brand Identity details */}
            <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-6 lg:p-8 flex flex-col gap-5 sm:gap-6 shadow-sm">
              <div className="flex items-center gap-3.5 pb-4 border-b border-[#EBECEB]">
                <div className="w-10 h-10 rounded-xl bg-[#F2F4F3] text-[#0E4D41] flex items-center justify-center shrink-0">
                  <Palette className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[#203430]">Brand Identity</h3>
                  <p className="text-xs text-[#63716E] font-medium">Configure layout themes, primary styling colours and tagline statement</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                
                {/* Primary Picker */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-500">Primary Brand Color</label>
                  <div className="flex gap-2.5 items-center">
                    <div 
                      className="w-11 h-11 rounded-xl border border-slate-200 shrink-0 shadow-2xs cursor-pointer transition-transform hover:scale-105" 
                      style={{ backgroundColor: primaryColor }}
                      onClick={() => {
                        const colors = ["#006B5F", "#6366F1", "#3B82F6", "#06B6D4", "#10B981"]
                        const curIdx = colors.indexOf(primaryColor)
                        const nextColor = colors[(curIdx + 1) % colors.length]
                        setPrimaryColor(nextColor)
                      }}
                      title="Click to quickly toggle preset colors"
                    />
                    <input 
                      type="text" 
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="flex-1 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#0E4D41] rounded-xl px-4 py-2.5 text-sm font-semibold font-mono text-slate-800 outline-none transition-all"
                    />
                  </div>
                </div>

                {/* Secondary Picker */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-500">Secondary Brand Accent Color</label>
                  <div className="flex gap-2.5 items-center">
                    <div 
                      className="w-11 h-11 rounded-xl border border-slate-200 shrink-0 shadow-2xs cursor-pointer transition-transform hover:scale-105" 
                      style={{ backgroundColor: secondaryColor }}
                      onClick={() => {
                        const colors = ["#D4E7D8", "#E0E7FF", "#DBEAFE", "#ECFDF5", "#F1F5F9"]
                        const curIdx = colors.indexOf(secondaryColor)
                        const nextColor = colors[(curIdx + 1) % colors.length]
                        setSecondaryColor(nextColor)
                      }}
                      title="Click to toggle preset light gradients"
                    />
                    <input 
                      type="text" 
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="flex-1 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#0E4D41] rounded-xl px-4 py-2.5 text-sm font-semibold font-mono text-slate-800 outline-none transition-all"
                    />
                  </div>
                </div>

                {/* Company Tagline */}
                <div className="sm:col-span-2 flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-500">Tagline / Mission Statement</label>
                  <textarea 
                    rows={2}
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#0E4D41] rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none transition-all resize-none"
                  />
                  <p className="text-[10px] text-slate-400 font-medium">Provides metadata description tags for report summaries and email headings layouts.</p>
                </div>

              </div>
            </div>

            {/* Section 3: Headquarters Location details */}
            <div className="bg-white rounded-2xl border border-[#EBECEB] p-4 sm:p-6 lg:p-8 flex flex-col gap-5 sm:gap-6 shadow-sm">
              <div className="flex items-center gap-3.5 pb-4 border-b border-[#EBECEB]">
                <div className="w-10 h-10 rounded-xl bg-[#F2F4F3] text-[#0E4D41] flex items-center justify-center shrink-0">
                  <MapPin className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[#203430]">Headquarters Location</h3>
                  <p className="text-xs text-[#63716E] font-medium">Physical coordinates for legal invoicing, tax records, and contact rosters</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                
                <div className="sm:col-span-3 flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-500">Street Address</label>
                  <input 
                    type="text" 
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-brand rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none"
                    required
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-500">City</label>
                  <input 
                    type="text" 
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-brand rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none"
                    required
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-500">State / Province</label>
                  <input 
                    type="text" 
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-brand rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none"
                    required
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-500">ZIP / Postal Code</label>
                  <input 
                    type="text" 
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-brand rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none"
                    required
                  />
                </div>

                <div className="sm:col-span-3 flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-500">Country</label>
                  <input 
                    type="text" 
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-brand rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none"
                    required
                  />
                </div>

                <div className="sm:col-span-2 flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-500">Primary Contact Phone</label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input 
                      type="tel" 
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-brand rounded-xl pl-11 pr-4 py-2.5 text-sm font-semibold text-slate-800 outline-none"
                    />
                  </div>
                </div>

                <div className="sm:col-span-1 flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-500">Official Email</label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input 
                      type="email" 
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-brand rounded-xl pl-11 pr-4 py-2.5 text-sm font-semibold text-slate-800 outline-none"
                    />
                  </div>
                </div>

              </div>
            </div>

          </div>

          {/* Social Links & Info side block (Span 4) */}
          <div className="lg:col-span-4 space-y-6 lg:space-y-8">
            
            {/* Section 4: Social Links (Optional) */}
            <div className="bg-white rounded-2xl border border-[#EBECEB] p-4 sm:p-6 shadow-sm flex flex-col gap-4 sm:gap-5">
              <h3 className="font-display text-sm font-bold text-[#203430] flex items-center gap-2 pb-3 border-b border-[#EBECEB]">
                <Globe2 className="h-4.5 w-4.5 text-[#63716E]" />
                <span>Social Links & Handles</span>
              </h3>

              <div className="space-y-4">
                
                {/* LinkedIn Link */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-[#63716E]">LinkedIn URL</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[#0E4D41]">in</span>
                    <input 
                      type="url" 
                      value={linkedin}
                      onChange={(e) => setLinkedin(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#0E4D41] rounded-xl pl-10 pr-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 outline-none"
                    />
                  </div>
                </div>

                {/* Twitter Link */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-[#63716E]">Twitter X URL</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[#203430]">X</span>
                    <input 
                      type="url" 
                      value={twitter}
                      onChange={(e) => setTwitter(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#0E4D41] rounded-xl pl-10 pr-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 outline-none"
                    />
                  </div>
                </div>

                {/* Website Link */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-[#63716E]">Website URL</label>
                  <div className="relative">
                    <Link className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input 
                      type="url" 
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#0E4D41] rounded-xl pl-10 pr-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 outline-none"
                    />
                  </div>
                </div>

              </div>
            </div>

            {/* Quick Stats Bento block */}
            <div className="bg-white border border-[#EBECEB] rounded-2xl p-4 sm:p-6 flex flex-col gap-4 shadow-2xs">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#63716E] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-[#0E4D41]" />
                Integration Status
              </h4>
              <div className="space-y-3.5 text-xs">
                <div className="flex justify-between items-center py-1.5 border-b border-[#EBECEB]">
                  <span className="text-[#63716E] font-semibold">HR API Syncing</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold">ONLINE</span>
                </div>
                <div className="flex justify-between items-center py-1.5 border-b border-[#EBECEB]">
                  <span className="text-[#63716E] font-semibold">SMTP Mail Server</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold">VERIFIED</span>
                </div>
                <div className="flex justify-between items-center py-1.5 border-b border-[#EBECEB]">
                  <span className="text-[#63716E] font-semibold">Subdomain Route</span>
                  <span className="text-[#203430] font-semibold">teamhub.app/tech</span>
                </div>
                <div className="flex justify-between items-center py-1.5">
                  <span className="text-[#63716E] font-semibold">Last backup</span>
                  <span className="text-[#63716E] font-semibold tabular-nums">Today, 03:00 AM</span>
                </div>
              </div>
            </div>

            {/* Section 4: Authorized Developer & Prototype Controls (dev demo mode only) */}
            {!isApiMode && isSystemAdmin && (
              <DeveloperWorkspaceControlsCard
                onChanged={() => {
                  setSuccessToast(true)
                  setTimeout(() => setSuccessToast(false), 3000)
                }}
              />
            )}

          </div>

          {/* Action Sticky Footer Bar */}
          <div className="fixed bottom-0 right-0 left-0 lg:left-64 bg-white/95 backdrop-blur-md border-t border-[#EBECEB] px-4 sm:px-8 py-3 sm:py-4.5 flex justify-end gap-2.5 sm:gap-4 z-40">
            <button 
              type="button" 
              onClick={handleDiscard}
              className="flex-1 sm:flex-none px-4 sm:px-6 py-2 sm:py-2.5 rounded-xl bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] text-xs sm:text-sm font-bold active:scale-95 transition-all cursor-pointer"
            >
              Discard Changes
            </button>
            <button 
              type="submit"
              disabled={isSaving}
              className="flex-1 sm:flex-none px-4 sm:px-8 py-2 sm:py-2.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs sm:text-sm font-bold shadow-sm transition-all cursor-pointer flex items-center justify-center sm:min-w-[130px]"
            >
              {isSaving ? "Saving..." : "Save Changes"}
            </button>
          </div>

        </form>

      </div>

      {/* Upload Logo Modal Overlay */}
      {showUploadLogoModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          {/* Backdrop screen filter click blocker */}
          <div 
            onClick={() => { if (!isUploadingLogo) setShowUploadLogoModal(false); }}
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs transition-opacity"
          />

          {/* Modal Container */}
          <div className="relative bg-white w-full max-w-xl max-h-[92dvh] sm:max-h-[90vh] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden border border-[#EBECEB] flex flex-col font-sans animate-in fade-in zoom-in-95 duration-200 z-10">
            <div className="sm:hidden flex justify-center pt-2 pb-1 bg-white shrink-0">
              <div className="w-9 h-1 rounded-full bg-slate-300" />
            </div>
            {/* Modal Header */}
            <div className="px-3.5 sm:px-6 py-2.5 sm:py-4 border-b border-[#EBECEB] flex justify-between items-center bg-[#F8FAF9] shrink-0">
              <h3 className="font-display text-[15px] sm:text-lg font-bold text-[#203430]">Upload Logo</h3>
              <button 
                type="button"
                disabled={isUploadingLogo}
                onClick={() => setShowUploadLogoModal(false)}
                className="w-8 h-8 rounded-full hover:bg-white text-[#63716E] hover:text-[#203430] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-3.5 sm:p-6 space-y-3.5 sm:space-y-6 overflow-y-auto overflow-x-hidden flex-1 min-h-0">
              {/* Preview Section */}
              <div className="flex flex-col items-center">
                <p className="text-[10px] font-bold text-[#63716E] uppercase tracking-widest mb-2 sm:mb-3 self-start">Current Logo</p>
                <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border border-[#EBECEB] shadow-md p-1 bg-white mb-1.5 sm:mb-2 flex items-center justify-center">
                  {(logoPreviewUrl || logoPreview) ? (
                    <img 
                      src={logoPreviewUrl || logoPreview} 
                      alt="Logo Preview" 
                      className="w-14 h-14 sm:w-20 sm:h-20 object-contain rounded-lg" 
                    />
                  ) : (
                    <Building className="h-8 w-8 text-[#8C9694]" />
                  )}
                </div>
                <p className="text-[11px] sm:text-xs text-[#63716E] font-medium">JPG, PNG or SVG. Max size 2MB.</p>
              </div>

              {/* Drag & Drop Area */}
              <div 
                onDragOver={(e) => { e.preventDefault(); setDragActiveLogo(true); }}
                onDragLeave={() => setDragActiveLogo(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActiveLogo(false);
                  if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                    const file = e.dataTransfer.files[0];
                    setUploadedLogoFile(file);
                    setLogoPreviewUrl(URL.createObjectURL(file));
                  }
                }}
                onClick={() => {
                  document.getElementById("logo-upload-input")?.click();
                }}
                className={`border-2 border-dashed rounded-2xl p-4 sm:p-8 flex flex-col items-center justify-center transition-all cursor-pointer group text-center ${
                  dragActiveLogo 
                    ? "border-[#0E4D41] bg-[#F8FAF9]" 
                    : "border-[#DCE2E0] bg-[#F8FAF9] hover:border-[#0E4D41]"
                }`}
              >
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#F2F4F3] flex items-center justify-center mb-2 sm:mb-3 group-hover:scale-110 transition-transform text-[#0E4D41]">
                  <UploadCloud className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>
                <div>
                  <p className="font-bold text-xs sm:text-sm text-[#203430]">
                    {uploadedLogoFile ? uploadedLogoFile.name : "Drag and drop your logo here"}
                  </p>
                  <p className="text-xs text-[#63716E] font-medium mt-1">
                    {uploadedLogoFile ? `${(uploadedLogoFile.size / 1024).toFixed(1)} KB` : <>or <span className="text-[#0E4D41] font-bold">browse files</span> from your computer</>}
                  </p>
                </div>
                <input 
                  type="file" 
                  id="logo-upload-input" 
                  accept="image/*"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      const file = e.target.files[0];
                      setUploadedLogoFile(file);
                      setLogoPreviewUrl(URL.createObjectURL(file));
                    }
                  }}
                  className="hidden" 
                />
              </div>

              {/* Guidance Note */}
              <div className="bg-[#F8FAF9] border border-[#EBECEB] p-3.5 rounded-xl flex gap-3 text-[#203430]">
                <Info className="h-5 w-5 text-[#63716E] shrink-0 mt-0.5" />
                <p className="text-[11px] sm:text-xs text-[#63716E] font-medium leading-relaxed">
                  Logos help your teammates identify your brand. Please upload a high resolution icon with a clean or transparent background.
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-3.5 sm:px-6 py-2.5 sm:py-4 bg-[#F8FAF9] border-t border-[#EBECEB] flex justify-end gap-2 sm:gap-3 shrink-0">
              <button 
                type="button"
                disabled={isUploadingLogo}
                onClick={() => setShowUploadLogoModal(false)}
                className="h-9 px-4 rounded-xl font-bold text-[#203430] bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button 
                type="button"
                disabled={isUploadingLogo}
                onClick={() => {
                  setIsUploadingLogo(true);
                  setTimeout(() => {
                    setIsUploadingLogo(false);
                    if (logoPreviewUrl) {
                      setLogoPreview(logoPreviewUrl);
                    } else {
                      // fallback random brand logo key
                      setLogoPreview("https://images.unsplash.com/photo-1626785774573-4b799315345d?auto=format&fit=crop&q=80&w=120");
                    }
                    setShowUploadLogoModal(false);
                    setSuccessToast(true);
                    setTimeout(() => setSuccessToast(false), 3000);
                  }, 1200);
                }}
                className="h-9 px-5 bg-[#0E4D41] hover:bg-[#0B3C32] text-white rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
              >
                {isUploadingLogo ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <span>Upload</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <StepUpMfaModal
        isOpen={stepUpOpen}
        onClose={() => {
          setStepUpOpen(false)
          setPendingStepUpAction(null)
        }}
        onVerified={() => {
          const fn = pendingStepUpAction
          setPendingStepUpAction(null)
          if (fn) void fn()
        }}
        actionLabel="updating organization configuration"
      />
    </AppLayout>
  )
}
