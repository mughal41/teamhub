import * as React from "react";

export type FeatureFlagKey =
  | "legacyOnboardingFallback"
  | "selfServiceInvites"
  | "externalEmailOutbox"
  | "secureDocumentVault"
  | "electronicSignatures"
  | "batchOnboarding"
  | "spreadsheetImport"
  | "onboardingAutomation";

export type FeatureFlagMap = Record<FeatureFlagKey, boolean>;

export const DEV_FLAGS_STORAGE_KEY = "teamhub_dev_flags";
export const FEATURE_FLAGS_EVENT = "teamhub_feature_flags_updated";

export const SYNTHETIC_DATA_NOTICE =
  "Demonstration environment only — records are saved locally in your browser. Please use synthetic names and test details rather than personal data.";

export const DEFAULT_FEATURE_FLAGS: FeatureFlagMap = {
  legacyOnboardingFallback: true,
  selfServiceInvites: false,
  externalEmailOutbox: false,
  secureDocumentVault: false,
  electronicSignatures: false,
  batchOnboarding: true,
  spreadsheetImport: true,
  onboardingAutomation: false,
};

export interface FeatureFlagMetaItem {
  label: string;
  badge: string;
  environment: string;
  dependencies: string;
  description: string;
  devToggleable: boolean;
}

export const FEATURE_FLAG_META: Record<FeatureFlagKey, FeatureFlagMetaItem> = {
  legacyOnboardingFallback: {
    label: "Legacy 3-Step Onboarding Form",
    badge: "Enabled",
    environment: "Standard HR Workspace",
    dependencies: "No external dependencies",
    description:
      "Keeps Switch to Legacy Form accessible alongside Quick Add and Guided Setup.",
    devToggleable: false,
  },
  batchOnboarding: {
    label: "Multi-Employee Batch Onboarding",
    badge: "HR Workspace",
    environment: "Browser Local Workspace",
    dependencies: "Uses local employee directory store",
    description:
      "Enables multi-hire batch onboarding (/employees/batch) and bulk recruitment handoff.",
    devToggleable: true,
  },
  spreadsheetImport: {
    label: "CSV Column Mapper & Importer",
    badge: "HR Workspace",
    environment: "Client-Side Parser",
    dependencies: "Requires Multi-Employee Batch Onboarding",
    description:
      "Enables client-side CSV upload/paste mapping with formula-safe validation.",
    devToggleable: true,
  },
  selfServiceInvites: {
    label: "Employee Self-Service Invite Mode",
    badge: "Early Preview",
    environment: "Simulated Local Preview",
    dependencies: "Email delivery simulated locally until mail transport connects",
    description:
      "Displays Invite Employee mode inside Add New Employee and the Directory launcher.",
    devToggleable: true,
  },
  externalEmailOutbox: {
    label: "Transactional Email Outbox",
    badge: "Integration Needed",
    environment: "Server Mail Service",
    dependencies: "Requires outbound SMTP or transactional mail API",
    description:
      "Live email sending for invites and reminders; simulated locally in preview.",
    devToggleable: false,
  },
  secureDocumentVault: {
    label: "Encrypted Cloud Document Vault & AV Scan",
    badge: "Integration Needed",
    environment: "Cloud Object Storage",
    dependencies: "Requires private bucket storage and malware scanning webhook",
    description:
      "Files in this demo stay as local metadata only and are not uploaded to a remote vault.",
    devToggleable: false,
  },
  electronicSignatures: {
    label: "Legally Binding Electronic Signatures",
    badge: "Integration Needed",
    environment: "E-Signature Provider",
    dependencies: "Requires dedicated e-signature connector",
    description:
      "Current acknowledgements record HR review only; full e-signatures require an external provider.",
    devToggleable: false,
  },
  onboardingAutomation: {
    label: "Automated IT Account Provisioning",
    badge: "Simulated Only",
    environment: "Identity Directory Sync",
    dependencies: "Requires SSO / SCIM provisioning integration",
    description:
      "Automated workstation, SSO, and app provisioning is shown as simulated readiness in this workspace.",
    devToggleable: false,
  },
};

export function readDevFlagOverrides(): Partial<FeatureFlagMap> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(DEV_FLAGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getFeatureFlags(): FeatureFlagMap {
  const overrides = readDevFlagOverrides();
  return {
    ...DEFAULT_FEATURE_FLAGS,
    ...(typeof overrides.batchOnboarding === "boolean"
      ? { batchOnboarding: overrides.batchOnboarding }
      : {}),
    ...(typeof overrides.spreadsheetImport === "boolean"
      ? { spreadsheetImport: overrides.spreadsheetImport }
      : {}),
    ...(typeof overrides.selfServiceInvites === "boolean"
      ? { selfServiceInvites: overrides.selfServiceInvites }
      : {}),
  };
}

export function isFeatureEnabled(key: FeatureFlagKey): boolean {
  return getFeatureFlags()[key];
}

export function setDevFeatureFlag(
  key: Extract<FeatureFlagKey, "batchOnboarding" | "spreadsheetImport" | "selfServiceInvites">,
  enabled: boolean
): FeatureFlagMap {
  const current = readDevFlagOverrides();
  const next: Partial<FeatureFlagMap> = { ...current, [key]: enabled };
  if (key === "batchOnboarding" && !enabled) {
    next.spreadsheetImport = false;
  }
  if (typeof window !== "undefined") {
    localStorage.setItem(DEV_FLAGS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(FEATURE_FLAGS_EVENT));
  }
  return getFeatureFlags();
}

export function resetDevFeatureFlags(): FeatureFlagMap {
  if (typeof window !== "undefined") {
    localStorage.removeItem(DEV_FLAGS_STORAGE_KEY);
    window.dispatchEvent(new Event(FEATURE_FLAGS_EVENT));
  }
  return getFeatureFlags();
}

export function useFeatureFlags(): FeatureFlagMap {
  const [flags, setFlags] = React.useState<FeatureFlagMap>(() => getFeatureFlags());

  React.useEffect(() => {
    const sync = () => setFlags(getFeatureFlags());
    window.addEventListener(FEATURE_FLAGS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(FEATURE_FLAGS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return flags;
}
