import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  getCollection,
  saveCollection,
  initialEmployees,
  initialPayStructures,
  generateInitialsAvatarDataUri,
  type Employee,
  type PayStructure,
} from "../lib/db";
import { Card } from "../components/ui/LayoutAddons";
import {
  Check,
  ChevronDown,
  Upload,
  ShieldAlert,
  ArrowLeft,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { useAuth } from "../context/AuthContext";
import { logAudit } from "../lib/audit";
import { logAuditEvent } from "../lib/auditLog";
import { SYNTHETIC_DATA_NOTICE } from "../lib/featureFlags";
import {
  SUPPORTED_COUNTRIES,
  buildDefaultChecklist,
  getOperationalDateConfig,
} from "../lib/onboardingPresets";
import {
  allocateNextEmployeeId,
  findDuplicateWorkEmail,
  formatISOToTeamHubDisplay,
  parseAnyDateToISO,
  parseNumericMoney,
} from "../lib/onboardingValidation";
import {
  computeLifecycleFromOnboarding,
  type DocumentRecordMeta,
} from "../lib/onboardingLifecycle";
import { TeamHubSelect } from "../components/ui/TeamHubSelect";

interface LegacyDocMeta {
  name: string;
  size: string;
  localDemoOnly?: boolean;
}

export function LegacyAddEmployeeWizard({
  onSwitchToModern,
}: {
  onSwitchToModern: () => void;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const [searchParams] = useSearchParams();
  const draftId = searchParams.get("id");
  const [step, setStep] = React.useState(1);

  const [employees] = React.useState<Employee[]>(() =>
    getCollection<Employee[]>("db_employees", initialEmployees)
  );
  const opDates = React.useMemo(() => getOperationalDateConfig(), []);

  // Toast & confirmation states (no window.alert)
  const [alertText, setAlertText] = React.useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submitLockRef = React.useRef(false);

  const showToast = (msg: string) => {
    setAlertText(msg);
    setTimeout(() => setAlertText(null), 3200);
  };

  // D1 Rule #1: Empty initial states + placeholder hints (no Niko Pradana / Barclays UK / AB123456C pre-fills)
  const [empName, setEmpName] = React.useState("");
  const [empBirthDate, setEmpBirthDate] = React.useState("");
  const [empGender, setEmpGender] = React.useState("Prefer not to say");
  const [empEmail, setEmpEmail] = React.useState("");
  const [empPhone, setEmpPhone] = React.useState("");
  const [empAddress, setEmpAddress] = React.useState("");
  const [empEmergencyName, setEmpEmergencyName] = React.useState("");
  const [empEmergencyPhone, setEmpEmergencyPhone] = React.useState("");

  const [empPhoneCountry, setEmpPhoneCountry] = React.useState("+1");
  const [empEmergencyPhoneCountry, setEmpEmergencyPhoneCountry] = React.useState("+1");
  const [showPhoneDropdown, setShowPhoneDropdown] = React.useState(false);
  const [showEmergencyDropdown, setShowEmergencyDropdown] = React.useState(false);
  const [errorsZone, setErrorsZone] = React.useState<Record<string, string>>({});

  // D1 Rule #2: Sequential unique ID
  const [assignedId] = React.useState(() => draftId || allocateNextEmployeeId(employees));

  // Step 2 Form States
  const [empJoinDate, setEmpJoinDate] = React.useState(
    formatISOToTeamHubDisplay(opDates.defaultJoinDateISO)
  );
  const [empRole, setEmpRole] = React.useState("IT Support Specialist");
  const [empDept, setEmpDept] = React.useState("Operations");
  const [empType, setEmpType] = React.useState("Full-Time");
  const [empModel, setEmpModel] = React.useState("On-Site");
  const [empSalary, setEmpSalary] = React.useState("");
  const [empBankName, setEmpBankName] = React.useState("");
  const [empBankAccount, setEmpBankAccount] = React.useState("");
  const [empTaxId, setEmpTaxId] = React.useState("");

  // Step 3 Form States
  const [allowanceTrans, setAllowanceTrans] = React.useState(true);
  const [allowanceMeal, setAllowanceMeal] = React.useState(true);
  const [allowanceInternet, setAllowanceInternet] = React.useState(false);

  const [benefitHealth, setBenefitHealth] = React.useState(true);
  const [benefitLife, setBenefitLife] = React.useState(true);
  const [benefitDevice, setBenefitDevice] = React.useState(true);
  const [benefitTraining, setBenefitTraining] = React.useState(true);
  const [benefitTuition, setBenefitTuition] = React.useState(false);
  const [benefitFitness, setBenefitFitness] = React.useState(true);
  const [benefitMental, setBenefitMental] = React.useState(false);

  const [uploadedDocs, setUploadedDocs] = React.useState<Record<string, LegacyDocMeta>>({});
  const [deferVerification, setDeferVerification] = React.useState(false);
  const [empActive, setEmpActive] = React.useState(true);
  const [empSendEmail, setEmpSendEmail] = React.useState(false);

  React.useEffect(() => {
    if (draftId) {
      const currentList = getCollection<Employee[]>("db_employees", []);
      const draftEmp = currentList.find((e) => e.id === draftId);
      if (draftEmp) {
        if (draftEmp.name) setEmpName(draftEmp.name);
        if (draftEmp.birthDate) setEmpBirthDate(draftEmp.birthDate);
        if (draftEmp.gender) setEmpGender(draftEmp.gender);
        if (draftEmp.email) setEmpEmail(draftEmp.email);
        if (draftEmp.phone) setEmpPhone(draftEmp.phone);
        if (draftEmp.address) setEmpAddress(draftEmp.address);
        if (draftEmp.emergencyName) setEmpEmergencyName(draftEmp.emergencyName);
        if (draftEmp.emergencyPhone) setEmpEmergencyPhone(draftEmp.emergencyPhone);
        if (draftEmp.phoneCountry) setEmpPhoneCountry(draftEmp.phoneCountry);
        if (draftEmp.emergencyPhoneCountry)
          setEmpEmergencyPhoneCountry(draftEmp.emergencyPhoneCountry);
        if (draftEmp.joinDate) setEmpJoinDate(draftEmp.joinDate);
        if (draftEmp.role) setEmpRole(draftEmp.role);
        if (draftEmp.dept) setEmpDept(draftEmp.dept);
        if (draftEmp.type) setEmpType(draftEmp.type);
        if (draftEmp.model) setEmpModel(draftEmp.model);
        if (draftEmp.salary) setEmpSalary(draftEmp.salary);
        if (draftEmp.empActive !== undefined) setEmpActive(draftEmp.empActive);
        if (draftEmp.empSendEmail !== undefined) setEmpSendEmail(draftEmp.empSendEmail);
        showToast("Legacy draft loaded. Verify fields before submitting.");
      }
    }
  }, [draftId]);

  const handlePhoneInputChange = (
    value: string,
    setPhoneVal: React.Dispatch<React.SetStateAction<string>>,
    setCountryCode: React.Dispatch<React.SetStateAction<string>>
  ) => {
    const trimmed = value.trim();
    if (trimmed.startsWith("+")) {
      const sorted = [...SUPPORTED_COUNTRIES].sort((a, b) => b.code.length - a.code.length);
      for (const c of sorted) {
        if (trimmed.startsWith(c.code)) {
          setCountryCode(c.code);
          setPhoneVal(trimmed.slice(c.code.length).trim());
          return;
        }
      }
    }
    setPhoneVal(value);
  };

  const validateStep = (currentStep: number): boolean => {
    const newErrors: Record<string, string> = {};
    if (currentStep === 1) {
      if (!empName.trim() || empName.trim().length < 2) {
        newErrors.empName = "Full Name is required (at least 2 characters)";
      }
      if (!empBirthDate.trim()) {
        newErrors.empBirthDate = "Date of Birth is required";
      }
      if (!empEmail.trim()) {
        newErrors.empEmail = "Email Address is required";
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empEmail.trim())) {
        newErrors.empEmail = "Email format is invalid (for example, name@company.com)";
      } else {
        const dup = findDuplicateWorkEmail(
          empEmail,
          getCollection<Employee[]>("db_employees", initialEmployees),
          draftId
        );
        if (dup) {
          newErrors.empEmail = `Work email already belongs to ${dup.name} (${dup.id})`;
        }
      }
      if (!empPhone.trim() || empPhone.replace(/\D/g, "").length < 6) {
        newErrors.empPhone = "Phone Number must contain at least 6 digits";
      }
      if (!empAddress.trim()) {
        newErrors.empAddress = "Mailing address is required";
      }
      if (empEmergencyPhone.trim() && empEmergencyPhone.replace(/\D/g, "").length < 6) {
        newErrors.empEmergencyPhone = "Emergency phone must contain at least 6 digits";
      }
    }

    if (currentStep === 2) {
      if (!empJoinDate.trim()) {
        newErrors.empJoinDate = "Join date is required";
      }
      if (parseNumericMoney(empSalary) <= 0) {
        newErrors.empSalary = "Enter a positive monthly salary";
      }
      if (empBankAccount.trim() && !/^[0-9\s-]+$/.test(empBankAccount.trim())) {
        newErrors.empBankAccount = "Bank Account number must contain digits only";
      }
    }

    if (currentStep === 3) {
      if (!uploadedDocs["id"] && !deferVerification) {
        newErrors.docs =
          "Select a Government ID file or check 'Defer pre-activation compliance check' below.";
      }
    }

    setErrorsZone(newErrors);
    if (Object.keys(newErrors).length > 0) {
      showToast(Object.values(newErrors)[0]);
      return false;
    }
    return true;
  };

  const steps = [
    { id: 1, label: "Personal & Contact Information" },
    { id: 2, label: "Employment & Payroll Details" },
    { id: 3, label: "Allowances, Benefits & Documents" },
  ];

  const handleFileUpload = (docId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const sizeKb = Math.max(1, Math.round(file.size / 1024));
      const sizeLabel =
        file.size >= 1024 * 1024 ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : `${sizeKb} KB`;
      setUploadedDocs((prev) => ({
        ...prev,
        [docId]: { name: file.name, size: sizeLabel, localDemoOnly: true },
      }));
      setErrorsZone((prev) => {
        const next = { ...prev };
        delete next.docs;
        return next;
      });
      showToast(`Selected locally (demo metadata only): ${file.name}`);
    }
  };

  const handleRemoveDoc = (docId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setUploadedDocs((prev) => {
      const copy = { ...prev };
      delete copy[docId];
      return copy;
    });
  };

  const allBenefitsSelected =
    benefitHealth &&
    benefitLife &&
    benefitDevice &&
    benefitTraining &&
    benefitTuition &&
    benefitFitness &&
    benefitMental;

  const handleSelectAllBenefits = () => {
    const target = !allBenefitsSelected;
    setBenefitHealth(target);
    setBenefitLife(target);
    setBenefitDevice(target);
    setBenefitTraining(target);
    setBenefitTuition(target);
    setBenefitFitness(target);
    setBenefitMental(target);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep(step)) return;
    if (step < 3) {
      setStep((s) => s + 1);
      return;
    }

    // D1 Rule #4: Double-submit lock
    if (submitLockRef.current || isSubmitting) return;
    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      const currentList = getCollection<Employee[]>("db_employees", initialEmployees);
      const targetId = draftId || allocateNextEmployeeId(currentList);
      const joinISO = parseAnyDateToISO(empJoinDate) || opDates.defaultJoinDateISO;
      const salaryNum = parseNumericMoney(empSalary);

      const bankDigits = empBankAccount.replace(/\D/g, "");
      const maskedBank = bankDigits.length >= 4 ? `•••• ${bankDigits.slice(-4)}` : empBankAccount ? "••••" : undefined;
      const maskedTax = empTaxId.trim() ? "•••••••" : undefined;

      const checklist = buildDefaultChecklist({
        employmentType: empType,
        officeLocation: empModel === "Remote" ? "Remote" : "Austin, TX",
        joinDateISO: joinISO,
        bankConfigured: Boolean(empBankName.trim() && empBankAccount.trim()),
        workEmailProvided: Boolean(empEmail.trim()),
      });

      const docRecords: Record<string, DocumentRecordMeta> = {};
      Object.entries(uploadedDocs).forEach(([slotId, meta]) => {
        docRecords[slotId] = {
          slotId,
          label: slotId.toUpperCase(),
          name: meta.name,
          size: meta.size,
          state: "Selected Locally",
          tier: slotId === "id" ? "required_before_activation" : "optional",
          localDemoOnly: true,
          updatedAt: new Date().toISOString(),
        };
      });

      const lifecycle = computeLifecycleFromOnboarding({
        joinDateISO: joinISO,
        operationalDateISO: opDates.operationalTodayISO,
        empActive,
        baseSalary: salaryNum,
        bankMissingHold: !empBankAccount.trim(),
        inviteRequested: empSendEmail,
        checklist,
        uploadedDocs: docRecords,
        hasWorkEmail: Boolean(empEmail.trim()),
      });

      const newEmp: Employee = {
        id: targetId,
        name: empName.trim(),
        birthDate: empBirthDate,
        gender: empGender,
        email: empEmail.trim(),
        phone: `${empPhoneCountry} ${empPhone.trim()}`,
        address: empAddress.trim(),
        location: empModel === "Remote" ? "Remote" : empAddress.trim(),
        emergencyName: empEmergencyName.trim() || undefined,
        emergencyPhone: empEmergencyPhone.trim()
          ? `${empEmergencyPhoneCountry} ${empEmergencyPhone.trim()}`
          : undefined,
        phoneCountry: empPhoneCountry,
        emergencyPhoneCountry: empEmergencyPhoneCountry,
        joinDate: formatISOToTeamHubDisplay(joinISO),
        joinDateISO: joinISO,
        role: empRole,
        dept: empDept,
        type: empType,
        model: empModel,
        status: lifecycle.recordStatus,
        avatar: generateInitialsAvatarDataUri(empName.trim()),
        salary: `$${salaryNum.toLocaleString()}`,
        currency: "USD",
        payFrequency: "Monthly",
        bankName: empBankName.trim() || undefined,
        bankAccount: maskedBank,
        taxId: maskedTax,
        allowanceTrans,
        allowanceMeal,
        allowanceInternet,
        benefitHealth,
        benefitLife,
        benefitDevice,
        benefitTraining,
        benefitTuition,
        benefitFitness,
        benefitMental,
        uploadedDocs: docRecords,
        onboardingChecklist: checklist,
        lifecycle,
        onboardingSource: "legacy",
        empActive,
        empSendEmail,
      };

      const index = currentList.findIndex((item) => item.id === targetId);
      const updatedList =
        index !== -1
          ? currentList.map((item, idx) => (idx === index ? newEmp : item))
          : [newEmp, ...currentList];

      saveCollection("db_employees", updatedList);

      const structures = getCollection<PayStructure[]>("db_pay_structures", initialPayStructures);
      const overrides = getCollection<any[]>("db_comp_overrides", []);
      if (salaryNum > 0) {
        saveCollection("db_comp_overrides", [
          ...overrides.filter((o) => o.employeeId !== targetId),
          {
            employeeId: targetId,
            structureId: structures[0]?.id || "STRUC-001",
            baseSalaryOverride: salaryNum,
            componentOverrides: [],
          },
        ]);
        logAudit({
          module: "Compensation",
          action: "Set starting salary (new hire)",
          target: `${targetId} · ${newEmp.name}`,
          amount: salaryNum,
        });
      }

      logAuditEvent({
        actor: user?.name || "HR Manager",
        actorRole: user?.roleLabel || "HR Manager",
        category: "employees",
        action: "Onboarded Employee (Legacy Form)",
        target: `${targetId} · ${newEmp.name}`,
        details: `Created record via legacy fallback with status "${lifecycle.recordStatus}".`,
        severity: "info",
      });

      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new Event("db_updated"));
      navigate(`/employees/${targetId}`);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#EBECEB] rounded-2xl px-4 py-3">
        <div className="flex items-center gap-2.5 text-xs text-[#63716E]">
          <ShieldAlert className="h-4 w-4 text-[#0E4D41] shrink-0" />
          <span>{SYNTHETIC_DATA_NOTICE}</span>
        </div>
        <button
          type="button"
          onClick={onSwitchToModern}
          className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Return to Onboarding 2.1
        </button>
      </div>

      <Card className="flex flex-col lg:flex-row border border-[#EBECEB] shadow-2xs rounded-[16px] overflow-hidden bg-white">
        <div className="w-full lg:w-[272px] p-4 sm:p-6 lg:p-8 shrink-0 border-b lg:border-b-0 lg:border-r border-[#E5E6E6]">
          <h2 className="text-[16px] sm:text-[18px] font-bold text-[#203430]">
            Legacy Employee Form
          </h2>
          <p className="text-[11px] text-[#63716E] mt-1.5 mb-6 leading-relaxed font-medium">
            Classic 3-step entry with safety validation and masked sensitive previews.
          </p>

          <div className="grid grid-cols-3 gap-2 lg:hidden">
            {steps.map((s) => (
              <div
                key={s.id}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-bold",
                  step === s.id
                    ? "bg-[#F7F9F8] border-[#0E4D41] text-[#0E4D41]"
                    : step > s.id
                      ? "bg-[#E4F2D3]/45 border-[#0E4D41]/25 text-[#0E4D41]"
                      : "bg-[#F7F7F7] border-[#EBECEB] text-[#63716E]"
                )}
              >
                <span className="h-4 w-4 rounded-full bg-[#0E4D41] text-white flex items-center justify-center text-[9px] shrink-0">
                  {step > s.id ? <Check className="h-2.5 w-2.5" /> : s.id}
                </span>
                <span className="truncate">{s.label.split(" ")[0]}</span>
              </div>
            ))}
          </div>

          <div className="hidden lg:block space-y-0">
            {steps.map((s, idx) => (
              <div key={s.id} className="relative flex gap-4">
                {idx < steps.length - 1 && (
                  <div
                    className={cn(
                      "absolute left-[9px] top-6 w-[1px] h-full",
                      step > s.id ? "bg-[#0E4D41]" : "bg-[#E5E6E6]"
                    )}
                  />
                )}
                <div className="flex flex-col items-center">
                  <div
                    className={cn(
                      "flex h-[18px] w-[18px] items-center justify-center rounded-full border z-10",
                      step === s.id
                        ? "border-[#0E4D41] bg-white"
                        : step > s.id
                          ? "border-[#0E4D41] bg-[#0E4D41]"
                          : "border-[#E5E6E6] bg-white"
                    )}
                  >
                    {step > s.id ? (
                      <Check className="h-3 w-3 text-white" strokeWidth={3} />
                    ) : step === s.id ? (
                      <div className="h-2 w-2 rounded-full bg-[#0E4D41]" />
                    ) : null}
                  </div>
                </div>
                <div className="pb-10">
                  <h4
                    className={cn(
                      "text-[14px] font-semibold leading-tight",
                      step === s.id ? "text-[#203430]" : "text-[#63716E]"
                    )}
                  >
                    {s.label}
                  </h4>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex-1 p-4 sm:p-8 lg:p-12">
          <form onSubmit={handleSubmit} className="max-w-[680px]">
            <div className="mb-6">
              <span className="text-[11px] font-medium text-[#63716E] tabular-nums">
                Step {step}/3
              </span>
              <h2 className="font-display text-[20px] sm:text-[22px] font-bold text-[#203430] mt-2">
                {steps[step - 1].label}
              </h2>
            </div>
            <div className="h-[1px] bg-[#E5E6E6] w-full mb-6" />

            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={prefersReducedMotion ? false : { opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, x: -12 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                className="space-y-6"
              >
                {step === 1 && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="leg-name" className="text-[11px] font-bold text-[#63716E]">
                          Full Name *
                        </label>
                        <input
                          id="leg-name"
                          type="text"
                          value={empName}
                          onChange={(e) => setEmpName(e.target.value)}
                          placeholder="e.g. Elena Rostova"
                          className="w-full h-10 px-3 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] text-[13px] text-[#203430] outline-none focus:border-[#0E4D41]"
                        />
                        {errorsZone.empName && (
                          <p className="text-[11px] text-amber-700 font-semibold">
                            {errorsZone.empName}
                          </p>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="leg-dob" className="text-[11px] font-bold text-[#63716E]">
                          Date of Birth *
                        </label>
                        <input
                          id="leg-dob"
                          type="text"
                          value={empBirthDate}
                          onChange={(e) => setEmpBirthDate(e.target.value)}
                          placeholder="e.g. 14 May 1994"
                          className="w-full h-10 px-3 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] text-[13px] text-[#203430] outline-none focus:border-[#0E4D41]"
                        />
                        {errorsZone.empBirthDate && (
                          <p className="text-[11px] text-amber-700 font-semibold">
                            {errorsZone.empBirthDate}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-[#63716E] block">Gender</span>
                      <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2.5">
                        {["Male", "Female", "Prefer not to say"].map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setEmpGender(g)}
                            className={cn(
                              "flex-1 h-10 px-4 rounded-[8px] border text-[12px] font-medium flex items-center justify-between cursor-pointer",
                              g === empGender
                                ? "bg-[#F8FCF3] border-[#0E4D41] text-[#0E4D41] font-semibold"
                                : "bg-[#F7F7F7] border-[#DCE2E0] text-[#203430]"
                            )}
                          >
                            <span>{g}</span>
                            {g === empGender && <Check className="h-3.5 w-3.5" />}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="leg-email" className="text-[11px] font-bold text-[#63716E]">
                          Work Email Address *
                        </label>
                        <input
                          id="leg-email"
                          type="email"
                          value={empEmail}
                          onChange={(e) => setEmpEmail(e.target.value)}
                          placeholder="e.g. elena.rostova@teamhub.io"
                          className="w-full h-10 px-3 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] text-[13px] text-[#203430] outline-none focus:border-[#0E4D41]"
                        />
                        {errorsZone.empEmail && (
                          <p className="text-[11px] text-amber-700 font-semibold">
                            {errorsZone.empEmail}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="leg-phone" className="text-[11px] font-bold text-[#63716E]">
                          Phone Number *
                        </label>
                        <div className="relative flex items-center h-10 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] px-3 gap-2">
                          <button
                            type="button"
                            onClick={() => setShowPhoneDropdown(!showPhoneDropdown)}
                            className="flex items-center gap-1 border-r border-[#E5E6E6] pr-2 shrink-0 cursor-pointer bg-transparent border-y-0 border-l-0"
                          >
                            <span className="text-base">
                              {SUPPORTED_COUNTRIES.find((c) => c.code === empPhoneCountry)
                                ?.flagEmoji || "🇺🇸"}
                            </span>
                            <span className="text-xs font-bold">{empPhoneCountry}</span>
                            <ChevronDown className="h-3 w-3" />
                          </button>
                          <input
                            id="leg-phone"
                            type="text"
                            value={empPhone}
                            onChange={(e) =>
                              handlePhoneInputChange(
                                e.target.value,
                                setEmpPhone,
                                setEmpPhoneCountry
                              )
                            }
                            placeholder="555 234 5678"
                            className="w-full h-full bg-transparent text-[13px] outline-none"
                          />
                          {showPhoneDropdown && (
                            <div className="absolute left-0 top-[42px] z-50 w-60 max-h-52 overflow-y-auto bg-white border border-[#EBECEB] rounded-xl shadow-xl py-1">
                              {SUPPORTED_COUNTRIES.map((c) => (
                                <button
                                  key={c.iso}
                                  type="button"
                                  onClick={() => {
                                    setEmpPhoneCountry(c.code);
                                    setShowPhoneDropdown(false);
                                  }}
                                  className="w-full flex items-center justify-between px-3 py-2 text-xs hover:bg-[#F7F9F8] cursor-pointer"
                                >
                                  <span>
                                    {c.flagEmoji} {c.name}
                                  </span>
                                  <span className="font-bold text-[#63716E]">{c.code}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        {errorsZone.empPhone && (
                          <p className="text-[11px] text-amber-700 font-semibold">
                            {errorsZone.empPhone}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="leg-addr" className="text-[11px] font-bold text-[#63716E]">
                        Mailing Address *
                      </label>
                      <input
                        id="leg-addr"
                        type="text"
                        value={empAddress}
                        onChange={(e) => setEmpAddress(e.target.value)}
                        placeholder="e.g. 400 Congress Ave, Austin, TX"
                        className="w-full h-10 px-3 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] text-[13px] text-[#203430] outline-none focus:border-[#0E4D41]"
                      />
                      {errorsZone.empAddress && (
                        <p className="text-[11px] text-amber-700 font-semibold">
                          {errorsZone.empAddress}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="leg-em-name" className="text-[11px] font-bold text-[#63716E]">
                          Emergency Contact Name (Optional)
                        </label>
                        <input
                          id="leg-em-name"
                          type="text"
                          value={empEmergencyName}
                          onChange={(e) => setEmpEmergencyName(e.target.value)}
                          placeholder="Full name"
                          className="w-full h-10 px-3 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] text-[13px] outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="leg-em-phone" className="text-[11px] font-bold text-[#63716E]">
                          Emergency Contact Phone (Optional)
                        </label>
                        <div className="relative flex items-center h-10 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] px-3 gap-2">
                          <button
                            type="button"
                            onClick={() => setShowEmergencyDropdown(!showEmergencyDropdown)}
                            className="flex items-center gap-1 border-r border-[#E5E6E6] pr-2 shrink-0 cursor-pointer bg-transparent border-y-0 border-l-0"
                          >
                            <span className="text-base">
                              {SUPPORTED_COUNTRIES.find((c) => c.code === empEmergencyPhoneCountry)
                                ?.flagEmoji || "🇺🇸"}
                            </span>
                            <span className="text-xs font-bold">{empEmergencyPhoneCountry}</span>
                            <ChevronDown className="h-3 w-3" />
                          </button>
                          <input
                            id="leg-em-phone"
                            type="text"
                            value={empEmergencyPhone}
                            onChange={(e) =>
                              handlePhoneInputChange(
                                e.target.value,
                                setEmpEmergencyPhone,
                                setEmpEmergencyPhoneCountry
                              )
                            }
                            placeholder="Optional phone"
                            className="w-full h-full bg-transparent text-[13px] outline-none"
                          />
                          {showEmergencyDropdown && (
                            <div className="absolute left-0 top-[42px] z-50 w-60 max-h-52 overflow-y-auto bg-white border border-[#EBECEB] rounded-xl shadow-xl py-1">
                              {SUPPORTED_COUNTRIES.map((c) => (
                                <button
                                  key={c.iso}
                                  type="button"
                                  onClick={() => {
                                    setEmpEmergencyPhoneCountry(c.code);
                                    setShowEmergencyDropdown(false);
                                  }}
                                  className="w-full flex items-center justify-between px-3 py-2 text-xs hover:bg-[#F7F9F8] cursor-pointer"
                                >
                                  <span>
                                    {c.flagEmoji} {c.name}
                                  </span>
                                  <span className="font-bold text-[#63716E]">{c.code}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {step === 2 && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-[#63716E]">
                          Employee ID (Sequential)
                        </label>
                        <input
                          type="text"
                          value={assignedId}
                          disabled
                          className="w-full h-10 px-3 bg-[#E5E6E6] rounded-[8px] text-[13px] font-bold text-[#203430] tabular-nums"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="leg-join" className="text-[11px] font-bold text-[#63716E]">
                          Join Date *
                        </label>
                        <input
                          id="leg-join"
                          type="text"
                          value={empJoinDate}
                          onChange={(e) => setEmpJoinDate(e.target.value)}
                          className="w-full h-10 px-3 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] text-[13px] text-[#203430]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-[#63716E] block">Job Title</label>
                        <TeamHubSelect
                          size="md"
                          ariaLabel="Job Title"
                          value={empRole}
                          options={[
                            { value: "IT Support Specialist", label: "IT Support Specialist" },
                            { value: "Software Engineer", label: "Software Engineer" },
                            { value: "Product Designer", label: "Product Designer" },
                            { value: "HR Officer", label: "HR Officer" },
                            { value: "Site Supervisor", label: "Site Supervisor" },
                          ]}
                          onChange={setEmpRole}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-[#63716E] block">Department</label>
                        <TeamHubSelect
                          size="md"
                          ariaLabel="Department"
                          value={empDept}
                          options={[
                            { value: "Operations", label: "Operations" },
                            { value: "Product Design", label: "Product Design" },
                            { value: "Human Resources", label: "Human Resources" },
                            { value: "Marketing", label: "Marketing" },
                            { value: "Customer Service", label: "Customer Service" },
                            { value: "R&D", label: "R&D" },
                          ]}
                          onChange={setEmpDept}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-[#63716E] block">
                          Employment Type
                        </label>
                        <TeamHubSelect
                          size="md"
                          ariaLabel="Employment Type"
                          value={empType}
                          options={[
                            { value: "Full-Time", label: "Full-Time" },
                            { value: "Part-Time", label: "Part-Time" },
                            { value: "Contract", label: "Contract" },
                            { value: "Internship", label: "Internship" },
                          ]}
                          onChange={setEmpType}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-[#63716E] block">Work Model</span>
                      <div className="grid grid-cols-1 sm:flex gap-2.5">
                        {["On-Site", "Hybrid", "Remote"].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setEmpModel(m)}
                            className={cn(
                              "flex-1 h-10 px-4 rounded-[8px] border text-[12px] flex items-center justify-between cursor-pointer",
                              m === empModel
                                ? "bg-[#F8FCF3] border-[#0E4D41] text-[#0E4D41] font-semibold"
                                : "bg-[#F7F7F7] border-[#DCE2E0] text-[#203430]"
                            )}
                          >
                            <span>{m}</span>
                            {m === empModel && <Check className="h-3.5 w-3.5" />}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="leg-sal" className="text-[11px] font-bold text-[#63716E]">
                        Monthly Starting Salary (USD) *
                      </label>
                      <input
                        id="leg-sal"
                        type="text"
                        value={empSalary}
                        onChange={(e) => setEmpSalary(e.target.value)}
                        placeholder="e.g. 2800"
                        className="w-full h-10 px-3 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] text-[13px] tabular-nums"
                      />
                      {errorsZone.empSalary && (
                        <p className="text-[11px] text-amber-700 font-semibold">
                          {errorsZone.empSalary}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-[#63716E]">
                          Bank Name (Optional, synthetic)
                        </label>
                        <input
                          type="text"
                          value={empBankName}
                          onChange={(e) => setEmpBankName(e.target.value)}
                          placeholder="Bank institution"
                          className="w-full h-10 px-3 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] text-[13px]"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-[#63716E]">
                          Account Number (Masked on save)
                        </label>
                        <input
                          type="text"
                          value={empBankAccount}
                          onChange={(e) => setEmpBankAccount(e.target.value)}
                          placeholder="Digits only"
                          className="w-full h-10 px-3 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] text-[13px]"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-[#63716E]">
                          Tax ID (Masked on save)
                        </label>
                        <input
                          type="text"
                          value={empTaxId}
                          onChange={(e) => setEmpTaxId(e.target.value)}
                          placeholder="Optional identifier"
                          className="w-full h-10 px-3 bg-[#F7F7F7] border border-[#DCE2E0] rounded-[8px] text-[13px]"
                        />
                      </div>
                    </div>
                  </>
                )}

                {step === 3 && (
                  <>
                    <div className="space-y-3">
                      <h3 className="text-[14px] font-bold text-[#203430]">Allowances</h3>
                      {[
                        {
                          l: "Transportation",
                          active: allowanceTrans,
                          act: () => setAllowanceTrans(!allowanceTrans),
                        },
                        { l: "Meal", active: allowanceMeal, act: () => setAllowanceMeal(!allowanceMeal) },
                        {
                          l: "Internet (Remote & Hybrid)",
                          active: allowanceInternet,
                          act: () => setAllowanceInternet(!allowanceInternet),
                        },
                      ].map((a) => (
                        <label key={a.l} className="flex items-center gap-3 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={a.active}
                            onChange={a.act}
                            className="accent-[#0E4D41] h-4 w-4"
                          />
                          <span className="text-[13px] text-[#203430]">{a.l}</span>
                        </label>
                      ))}
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-[14px] font-bold text-[#203430]">Benefits</h3>
                        <button
                          type="button"
                          onClick={handleSelectAllBenefits}
                          className="text-xs font-semibold text-[#0E4D41] hover:underline cursor-pointer"
                        >
                          {allBenefitsSelected ? "Deselect All" : "Select All"}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {[
                          { l: "Health Insurance", v: benefitHealth, fn: () => setBenefitHealth(!benefitHealth) },
                          { l: "Life Insurance", v: benefitLife, fn: () => setBenefitLife(!benefitLife) },
                          { l: "Company Device", v: benefitDevice, fn: () => setBenefitDevice(!benefitDevice) },
                          { l: "Training Program", v: benefitTraining, fn: () => setBenefitTraining(!benefitTraining) },
                          { l: "Tuition Support", v: benefitTuition, fn: () => setBenefitTuition(!benefitTuition) },
                          { l: "Fitness Membership", v: benefitFitness, fn: () => setBenefitFitness(!benefitFitness) },
                          { l: "Mental Health Support", v: benefitMental, fn: () => setBenefitMental(!benefitMental) },
                        ].map((b) => (
                          <label key={b.l} className="flex items-center gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={b.v}
                              onChange={b.fn}
                              className="accent-[#0E4D41] h-4 w-4"
                            />
                            <span className="text-[13px] text-[#203430]">{b.l}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <h3 className="text-[14px] font-bold text-[#203430]">
                        Compliance Documents (Metadata Demo Only)
                      </h3>
                      {errorsZone.docs && (
                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs font-semibold text-amber-800">
                          {errorsZone.docs}
                        </div>
                      )}
                      {[
                        { id: "id", l: "Government ID / Eligibility *" },
                        { id: "contract", l: "Employment Agreement (Optional)" },
                        { id: "cv", l: "CV & Credentials (Optional)" },
                      ].map((doc) => {
                        const file = uploadedDocs[doc.id];
                        return (
                          <div key={doc.id} className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <span className="text-xs font-bold text-[#63716E] sm:w-44 shrink-0">
                              {doc.l}
                            </span>
                            <input
                              type="file"
                              id={`leg-file-${doc.id}`}
                              className="hidden"
                              onChange={(e) => handleFileUpload(doc.id, e)}
                            />
                            <div
                              onClick={() => document.getElementById(`leg-file-${doc.id}`)?.click()}
                              className="flex-1 min-h-[52px] border border-dashed border-[#DCE2E0] rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 cursor-pointer bg-[#F7F7F7] hover:bg-[#F8FCF3]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Upload className="h-4 w-4 text-[#0E4D41] shrink-0" />
                                <div className="min-w-0">
                                  {file ? (
                                    <>
                                      <p className="text-xs font-bold text-[#0E4D41] truncate">
                                        {file.name}
                                      </p>
                                      <p className="text-[10px] text-[#63716E]">
                                        Selected Locally (Demo Metadata Only) · {file.size}
                                      </p>
                                    </>
                                  ) : (
                                    <p className="text-xs text-[#63716E]">
                                      Click to select demonstration metadata file
                                    </p>
                                  )}
                                </div>
                              </div>
                              {file && (
                                <button
                                  type="button"
                                  onClick={(e) => handleRemoveDoc(doc.id, e)}
                                  className="text-xs font-semibold text-[#203430] border border-[#DCE2E0] bg-white px-2.5 py-1 rounded-lg cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      <label className="flex items-center gap-2.5 pt-2 cursor-pointer text-xs text-[#203430]">
                        <input
                          type="checkbox"
                          checked={deferVerification}
                          onChange={(e) => setDeferVerification(e.target.checked)}
                          className="accent-[#0E4D41] h-4 w-4"
                        />
                        <span>
                          Defer pre-activation document verification (saves profile as Scheduled /
                          Compliance Restricted until verified)
                        </span>
                      </label>
                    </div>
                  </>
                )}
              </motion.div>
            </AnimatePresence>

            <div className="mt-10 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {confirmDiscard ? (
                  <div className="flex items-center gap-2 bg-[#F7F7F7] border border-[#DCE2E0] rounded-lg px-3 py-1.5 text-xs">
                    <span className="font-semibold text-[#203430]">Discard?</span>
                    <button
                      type="button"
                      onClick={() => navigate("/employees")}
                      className="font-bold text-[#0E4D41] hover:underline cursor-pointer"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDiscard(false)}
                      className="text-[#63716E] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(true)}
                    className="text-xs font-bold text-[#63716E] hover:text-[#203430] cursor-pointer"
                  >
                    Discard
                  </button>
                )}
              </div>

              <div className="flex gap-3">
                {step > 1 && (
                  <button
                    type="button"
                    onClick={() => setStep((s) => s - 1)}
                    className="h-10 px-5 bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold rounded-[8px] cursor-pointer"
                  >
                    Previous
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-10 px-6 bg-[#0E4D41] hover:bg-[#0B3C32] disabled:opacity-50 text-white text-xs font-semibold rounded-[8px] cursor-pointer"
                >
                  {step === 3 ? (isSubmitting ? "Saving..." : "Submit") : "Next"}
                </button>
              </div>
            </div>
          </form>
        </div>
      </Card>

      {alertText && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 bg-[#203430] text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-lg"
        >
          {alertText}
        </div>
      )}
    </div>
  );
}
