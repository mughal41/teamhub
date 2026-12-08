import * as React from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import {
  escapeCsvExportCell,
  parseAnyDateToISO,
  parseCsvText,
  validateOnboardingSubmission,
} from "../../../lib/onboardingValidation";
import type { Employee } from "../../../lib/db";
import { createBlankBatchRow, type BatchRowItem } from "./useBatchOnboarding";
import { TeamHubSelect } from "../../ui/TeamHubSelect";
import { cn } from "@/src/lib/utils";

const SAMPLE_CSV_ROWS = [
  [
    "Full Name",
    "Work Email",
    "Department",
    "Job Title",
    "Employment Type",
    "Work Model",
    "Join Date",
    "Salary",
    "Currency",
    "Pay Frequency",
    "Office Location",
  ],
  [
    "Amara Okafor",
    "amara.okafor@teamhub.io",
    "Operations",
    "Site Supervisor",
    "Full-Time",
    "On-Site",
    "2035-07-01",
    "3300",
    "USD",
    "Monthly",
    "Austin, TX",
  ],
  [
    "Liam Chen",
    "liam.chen@teamhub.io",
    "Product Design",
    "Product Designer",
    "Full-Time",
    "Remote",
    "2035-07-07",
    "3450",
    "USD",
    "Monthly",
    "Remote (US)",
  ],
];

type WizardStep = 1 | 2 | 3;

interface ColumnMapState {
  fullName: number;
  workEmail: number;
  department: number;
  jobTitle: number;
  employmentType: number;
  workModel: number;
  joinDate: number;
  salaryAmount: number;
  currency: number;
  payFrequency: number;
  officeLocation: number;
}

const DEFAULT_MAP: ColumnMapState = {
  fullName: 0,
  workEmail: 1,
  department: 2,
  jobTitle: 3,
  employmentType: 4,
  workModel: 5,
  joinDate: 6,
  salaryAmount: 7,
  currency: -1,
  payFrequency: -1,
  officeLocation: -1,
};

const MAPPING_FIELDS: {
  key: keyof ColumnMapState;
  label: string;
  required?: boolean;
}[] = [
  { key: "fullName", label: "Full Name", required: true },
  { key: "workEmail", label: "Work Email", required: true },
  { key: "jobTitle", label: "Job Title", required: true },
  { key: "department", label: "Department" },
  { key: "employmentType", label: "Employment Type" },
  { key: "workModel", label: "Work Model" },
  { key: "joinDate", label: "Joining Date" },
  { key: "salaryAmount", label: "Starting Compensation" },
  { key: "currency", label: "Currency" },
  { key: "payFrequency", label: "Pay Frequency" },
  { key: "officeLocation", label: "Office Location" },
];

export function SpreadsheetImportModal({
  isOpen,
  existingEmployees = [],
  onClose,
  onImportRows,
}: {
  isOpen: boolean;
  existingEmployees?: Employee[];
  onClose: () => void;
  onImportRows: (rows: BatchRowItem[]) => void;
}) {
  const [step, setStep] = React.useState<WizardStep>(1);
  const [rawCsv, setRawCsv] = React.useState("");
  const [isDragging, setIsDragging] = React.useState(false);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [columnMap, setColumnMap] = React.useState<ColumnMapState>(DEFAULT_MAP);

  const parsed = React.useMemo(() => parseCsvText(rawCsv), [rawCsv]);

  React.useEffect(() => {
    if (!isOpen) {
      setStep(1);
      setFileError(null);
      setIsDragging(false);
    }
  }, [isOpen]);

  React.useEffect(() => {
    if (parsed.headers.length === 0) return;
    const findIdx = (patterns: RegExp[], fallback: number) => {
      const idx = parsed.headers.findIndex((h) => patterns.some((p) => p.test(h)));
      return idx >= 0 ? idx : fallback;
    };
    setColumnMap({
      fullName: findIdx([/name/i], 0),
      workEmail: findIdx([/email|mail/i], 1),
      department: findIdx([/dept|department/i], 2 < parsed.headers.length ? 2 : -1),
      jobTitle: findIdx([/role|title|job/i], 3 < parsed.headers.length ? 3 : -1),
      employmentType: findIdx([/type|employment/i], 4 < parsed.headers.length ? 4 : -1),
      workModel: findIdx([/model|remote|hybrid/i], 5 < parsed.headers.length ? 5 : -1),
      joinDate: findIdx([/join|start|date/i], 6 < parsed.headers.length ? 6 : -1),
      salaryAmount: findIdx([/salary|comp|pay/i], 7 < parsed.headers.length ? 7 : -1),
      currency: findIdx([/curr|currency/i], -1),
      payFrequency: findIdx([/freq|frequency/i], -1),
      officeLocation: findIdx([/office|location|city/i], -1),
    });
  }, [parsed.headers]);

  React.useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const mappedPreview = React.useMemo(() => {
    if (parsed.rows.length === 0) return [];
    const getCell = (cells: string[], idx: number) =>
      idx >= 0 && idx < cells.length ? cells[idx].trim() : "";

    const draftRows = parsed.rows.map((cells) => {
      const dept = getCell(cells, columnMap.department) || "Operations";
      const role = getCell(cells, columnMap.jobTitle);
      const empType = getCell(cells, columnMap.employmentType);
      const workModel = getCell(cells, columnMap.workModel);
      const joinISO = parseAnyDateToISO(getCell(cells, columnMap.joinDate));
      const sal = getCell(cells, columnMap.salaryAmount);
      const curr = getCell(cells, columnMap.currency);
      const freq = getCell(cells, columnMap.payFrequency);
      const loc = getCell(cells, columnMap.officeLocation);

      const normalizedFreq =
        freq === "Bi-Weekly" || freq === "Hourly" || freq === "Monthly"
          ? freq
          : undefined;

      return createBlankBatchRow({
        fullName: getCell(cells, columnMap.fullName),
        workEmail: getCell(cells, columnMap.workEmail),
        department: dept,
        jobTitle: role,
        ...(empType ? { employmentType: empType } : {}),
        ...(workModel ? { workModel } : {}),
        ...(joinISO ? { joinDateISO: joinISO } : {}),
        ...(curr ? { currency: curr.toUpperCase() } : {}),
        ...(normalizedFreq ? { payFrequency: normalizedFreq } : {}),
        ...(loc ? { officeLocation: loc } : {}),
        ...(sal
          ? {
              salaryAmount: sal,
              manualOverrides: {
                salary: true,
                ...(empType ? { type: true } : {}),
                ...(workModel ? { model: true } : {}),
              },
            }
          : {}),
      });
    });

    const seenEmails = new Map<string, string>();
    draftRows.forEach((r) => {
      const em = r.workEmail.trim().toLowerCase();
      if (em && !seenEmails.has(em)) seenEmails.set(em, r.rowId);
    });

    return draftRows.map((row) => {
      const validation = validateOnboardingSubmission({
        mode: "quick_add",
        fullName: row.fullName,
        workEmail: row.workEmail,
        department: row.department,
        jobTitle: row.jobTitle,
        employmentType: row.employmentType,
        workModel: row.workModel,
        joinDateISO: row.joinDateISO,
        currency: row.currency,
        payFrequency: row.payFrequency,
        salaryAmount: row.salaryAmount,
        employees: existingEmployees,
      });

      const errors = [...validation.errors];
      const em = row.workEmail.trim().toLowerCase();
      if (em && seenEmails.get(em) !== row.rowId) {
        errors.push({
          field: "workEmail",
          label: "Work Email",
          message: "Duplicate email within this CSV file.",
          severity: "error",
        });
      }
      return {
        row,
        errors,
        isReady: errors.length === 0,
      };
    });
  }, [columnMap, existingEmployees, parsed.rows]);

  const neutralizedCount = React.useMemo(() => {
    let count = 0;
    [parsed.headers, ...parsed.rows].forEach((r) =>
      r.forEach((cell) => {
        if (/^'[=+\-@\t\r]/.test(cell)) count++;
      })
    );
    return count;
  }, [parsed.headers, parsed.rows]);

  if (!isOpen) return null;

  const loadCsvFile = (file: File) => {
    setFileError(null);
    if (!file.name.toLowerCase().endsWith(".csv") && !file.type.includes("csv") && file.type !== "text/plain") {
      setFileError("Select a valid .csv file to import.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setFileError("CSV file exceeds the 3 MB browser preview limit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setRawCsv(String(reader.result || ""));
    };
    reader.readAsText(file);
  };

  const handleDownloadTemplate = () => {
    const csv = SAMPLE_CSV_ROWS.map((row) =>
      row.map(escapeCsvExportCell).join(",")
    ).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "teamhub-onboarding-template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadCsvFile(file);
    e.target.value = "";
  };

  const handleConfirmImport = () => {
    if (mappedPreview.length === 0) return;
    onImportRows(mappedPreview.map((item) => item.row));
    setRawCsv("");
    setStep(1);
    onClose();
  };

  const readyPreviewCount = mappedPreview.filter((m) => m.isReady).length;
  const attentionPreviewCount = mappedPreview.length - readyPreviewCount;

  const colSelectOptions = [
    { value: "-1", label: "Skip / Use Preset Default" },
    ...parsed.headers.map((h, i) => ({
      value: String(i),
      label: h || `Column ${i + 1}`,
      subtitle: parsed.rows[0]?.[i] ? `e.g. "${parsed.rows[0][i]}"` : undefined,
    })),
  ];

  const wizardSteps: { id: WizardStep; label: string }[] = [
    { id: 1, label: "1. Upload or Paste" },
    { id: 2, label: "2. Map Columns" },
    { id: 3, label: "3. Review & Import" },
  ];

  return (
    <div className="animate-backdrop-in fixed inset-0 z-[1300] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="fixed inset-0" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="csv-import-title"
        className="animate-modal-in relative z-10 w-full max-w-3xl bg-white rounded-2xl border border-[#EBECEB] shadow-2xl overflow-hidden text-left"
      >
        <div className="px-5 py-4 border-b border-[#EBECEB] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                <FileSpreadsheet className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 id="csv-import-title" className="text-sm font-bold text-[#203430]">
                  Import Employees from CSV
                </h2>
                <p className="text-[11px] text-[#63716E]">
                  Upload or paste spreadsheet rows, verify column mapping, and review readiness before adding.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close CSV importer"
              className="p-2 rounded-lg text-[#63716E] hover:bg-[#F7F9F8] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="CSV import steps"
            className="grid grid-cols-3 gap-2 pt-1"
          >
            {wizardSteps.map((ws) => {
              const isCurrent = step === ws.id;
              const disabled = ws.id > 1 && parsed.rows.length === 0;
              return (
                <button
                  key={ws.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  disabled={disabled}
                  onClick={() => !disabled && setStep(ws.id)}
                  className={cn(
                    "h-8 px-3 rounded-lg border text-xs font-semibold transition-colors text-left truncate",
                    isCurrent
                      ? "border-[#0E4D41] bg-[#E4F2D3]/65 text-[#0E4D41]"
                      : disabled
                        ? "border-[#EBECEB] bg-[#FAFBFB] text-[#9AA6A3] cursor-not-allowed"
                        : "border-[#DCE2E0] bg-white text-[#203430] hover:bg-[#F7F9F8] cursor-pointer"
                  )}
                >
                  {ws.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[68vh] overflow-y-auto">
          {step === 1 && (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) loadCsvFile(file);
                }}
                className={cn(
                  "rounded-xl border border-dashed p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors",
                  isDragging
                    ? "border-[#0E4D41] bg-[#E4F2D3]/45"
                    : "border-[#DCE2E0] bg-[#FAFBFB]"
                )}
              >
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-white border border-[#DCE2E0] text-[#0E4D41] flex items-center justify-center shrink-0">
                    <Upload className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#203430]">
                      Drop a .csv file here or paste rows below
                    </p>
                    <p className="text-[11px] text-[#63716E]">
                      Include a header line so columns map automatically.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] inline-flex items-center cursor-pointer">
                    <span>Upload .CSV</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Sample CSV
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRawCsv(SAMPLE_CSV_ROWS.map((r) => r.join(",")).join("\n"))
                    }
                    className="h-8 px-3 rounded-lg border border-[#0E4D41]/30 bg-[#F8FCF3] hover:bg-[#E4F2D3] text-xs font-semibold text-[#0E4D41] cursor-pointer"
                  >
                    Load Example
                  </button>
                </div>
              </div>

              {fileError && (
                <div className="rounded-lg border border-[#CBD5E1] bg-[#F7F9F8] px-3 py-2 text-xs text-[#334155]">
                  {fileError}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="csv-raw-input"
                  className="text-xs font-semibold text-[#203430] block"
                >
                  Spreadsheet CSV Content
                </label>
                <textarea
                  id="csv-raw-input"
                  rows={6}
                  value={rawCsv}
                  onChange={(e) => setRawCsv(e.target.value)}
                  placeholder="Full Name, Work Email, Department, Job Title, Employment Type, Work Model, Join Date, Salary..."
                  className="w-full p-3 rounded-xl border border-[#DCE2E0] text-xs font-mono focus:outline-none focus:border-[#0E4D41]"
                />
              </div>

              <div className="rounded-xl border border-[#DCE2E0] bg-[#FAFBFB] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11.5px] text-[#63716E]">
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#0E4D41] shrink-0" />
                  Processed locally in your browser with automatic spreadsheet formula protection.
                </span>
                {parsed.rows.length > 0 && (
                  <span className="font-bold text-[#0E4D41] tabular-nums shrink-0">
                    {parsed.headers.length} cols · {parsed.rows.length} row
                    {parsed.rows.length === 1 ? "" : "s"} detected
                  </span>
                )}
              </div>
            </>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#203430]">
                    Match Spreadsheet Columns to TeamHub Fields
                  </p>
                  <p className="text-[11px] text-[#63716E]">
                    Auto-detected from your header row. Adjust any mapping or skip optional fields.
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#0E4D41] tabular-nums">
                  {parsed.rows.length} row{parsed.rows.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {MAPPING_FIELDS.map((field) => {
                  const selectedColIdx = columnMap[field.key];
                  const sampleVal =
                    selectedColIdx >= 0 ? parsed.rows[0]?.[selectedColIdx] : "";
                  return (
                    <div
                      key={field.key}
                      className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-[#203430]">
                          {field.label}
                          {field.required ? " *" : ""}
                        </label>
                      </div>
                      <TeamHubSelect
                        size="xs"
                        minMenuWidth={200}
                        ariaLabel={`${field.label} CSV column`}
                        value={String(selectedColIdx)}
                        options={
                          field.required
                            ? parsed.headers.map((h, i) => ({
                                value: String(i),
                                label: h || `Column ${i + 1}`,
                                subtitle: parsed.rows[0]?.[i]
                                  ? `e.g. "${parsed.rows[0][i]}"`
                                  : undefined,
                              }))
                            : colSelectOptions
                        }
                        onChange={(val) =>
                          setColumnMap((prev) => ({
                            ...prev,
                            [field.key]: Number(val),
                          }))
                        }
                      />
                      <p className="text-[10.5px] text-[#63716E] truncate">
                        {selectedColIdx < 0
                          ? "Uses organization / role default"
                          : `Sample: ${sampleVal || "—"}`}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] px-3.5 py-2.5">
                  <span className="text-[#63716E] block text-[11px]">Parsed Rows</span>
                  <span className="text-base font-bold text-[#203430] tabular-nums">
                    {mappedPreview.length}
                  </span>
                </div>
                <div className="rounded-xl border border-[#DCE2E0] bg-[#F8FCF3] px-3.5 py-2.5">
                  <span className="text-[#0E4D41] block text-[11px]">Ready to Commit</span>
                  <span className="text-base font-bold text-[#0E4D41] tabular-nums">
                    {readyPreviewCount}
                  </span>
                </div>
                <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] px-3.5 py-2.5">
                  <span className="text-[#63716E] block text-[11px]">Needs Attention in Batch</span>
                  <span
                    className={cn(
                      "text-base font-bold tabular-nums",
                      attentionPreviewCount > 0 ? "text-[#475569]" : "text-[#203430]"
                    )}
                  >
                    {attentionPreviewCount}
                  </span>
                </div>
              </div>

              {neutralizedCount > 0 && (
                <div className="rounded-xl border border-[#DCE2E0] bg-[#FAFBFB] px-3.5 py-2 text-[11.5px] text-[#203430] flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#0E4D41] shrink-0" />
                  <span>
                    Neutralized {neutralizedCount} spreadsheet formula prefix
                    {neutralizedCount === 1 ? "" : "es"} (=, +, -, @) for safe import.
                  </span>
                </div>
              )}

              <div className="border border-[#EBECEB] rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[580px]">
                  <thead>
                    <tr className="bg-[#FAFBFB] border-b border-[#EBECEB] text-[10.5px] font-bold uppercase tracking-wider text-[#63716E]">
                      <th className="px-3 py-2.5">Employee</th>
                      <th className="px-3 py-2.5">Work Email</th>
                      <th className="px-3 py-2.5">Role &amp; Dept</th>
                      <th className="px-3 py-2.5">Comp</th>
                      <th className="px-3 py-2.5">Readiness</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBECEB]">
                    {mappedPreview.map(({ row, errors, isReady }) => (
                      <tr key={row.rowId} className="bg-white">
                        <td className="px-3 py-2 font-semibold text-[#203430]">
                          {row.fullName || <span className="text-[#475569]">Missing name</span>}
                        </td>
                        <td className="px-3 py-2 text-[#63716E]">{row.workEmail || "—"}</td>
                        <td className="px-3 py-2 text-[#203430]">
                          {row.jobTitle || "—"} · {row.department}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-[#203430]">
                          {row.salaryAmount
                            ? `${row.currency} ${Number(row.salaryAmount || 0).toLocaleString()}`
                            : "—"}
                        </td>
                        <td className="px-3 py-2">
                          {isReady ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E4D41]">
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#35BFA3]" />
                              Ready
                            </span>
                          ) : (
                            <span
                              title={errors.map((e) => e.message).join("; ")}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#475569]"
                            >
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                              {errors[0]?.label || "Needs attention"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex items-center justify-between gap-2">
          <div>
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((step - 1) as WizardStep)}
                className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] cursor-pointer"
            >
              Cancel
            </button>

            {step < 3 ? (
              <button
                type="button"
                disabled={parsed.rows.length === 0}
                onClick={() => setStep((step + 1) as WizardStep)}
                className="h-9 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{step === 1 ? "Next: Map Columns" : "Next: Review & Import"}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={mappedPreview.length === 0}
                onClick={handleConfirmImport}
                className="h-9 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer tabular-nums"
              >
                Import {mappedPreview.length} Row{mappedPreview.length === 1 ? "" : "s"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
