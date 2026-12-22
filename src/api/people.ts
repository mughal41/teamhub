import { apiRequest, ApiError } from "./client";
import type { components } from "./generated";

export type DirectoryListResponse = components["schemas"]["DirectoryListResponse"];
export type DirectoryEmployeeSummary = components["schemas"]["DirectoryEmployeeSummary"];
export type EmployeeDetailResponse = components["schemas"]["EmployeeDetailResponse"];
export type OrgUnitsResponse = components["schemas"]["OrgUnitsResponse"];
export type UpdateOwnContactRequest = components["schemas"]["UpdateOwnContactRequest"];
export type CreateEmploymentAssignmentRequest =
  components["schemas"]["CreateEmploymentAssignmentRequest"];
export type AcknowledgePolicyRequest = components["schemas"]["AcknowledgePolicyRequest"];
export type InitiateUploadRequest = components["schemas"]["InitiateUploadRequest"];
export type InitiateUploadResponse = components["schemas"]["InitiateUploadResponse"];
export type CompleteUploadResponse = components["schemas"]["CompleteUploadResponse"];
export type DocumentListResponse = components["schemas"]["DocumentListResponse"];
export type DocumentItemDTO = components["schemas"]["DocumentItemDTO"];
export type DownloadUrlResponse = components["schemas"]["DownloadUrlResponse"];
export type OnboardingTemplateListResponse =
  components["schemas"]["OnboardingTemplateListResponse"];
export type OnboardingDraftListResponse = components["schemas"]["OnboardingDraftListResponse"];
export type OnboardingDraftDTO = components["schemas"]["OnboardingDraftDTO"];
export type OnboardingDraftSubmitResponse =
  components["schemas"]["OnboardingDraftSubmitResponse"];
export type ImportRowInputDTO = components["schemas"]["ImportRowInputDTO"];
export type CreateImportBatchRequest = components["schemas"]["CreateImportBatchRequest"];
export type ImportBatchResponse = components["schemas"]["ImportBatchResponse"];
export type ImportBatchListResponse = components["schemas"]["ImportBatchListResponse"];
export type CommitImportBatchResponse = components["schemas"]["CommitImportBatchResponse"];
export type SessionsResponse = components["schemas"]["SessionListResponse"];
export type MfaSetupResponse = components["schemas"]["MfaSetupResponse"];

function readCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const encoded = `${encodeURIComponent(name)}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(encoded)) {
      return decodeURIComponent(trimmed.slice(encoded.length));
    }
  }
  return "";
}

async function getCsrfHeader(): Promise<string> {
  const existing = readCookie("teamhub_csrf");
  if (existing) return existing;
  const res = await apiRequest<components["schemas"]["CsrfTokenResponse"]>("/auth/csrf");
  return res.csrf_token;
}

export async function fetchOrgUnits(orgId: string): Promise<OrgUnitsResponse> {
  return apiRequest<OrgUnitsResponse>(`/orgs/${orgId}/org-units`);
}

export async function fetchDirectory(
  orgId: string,
  filters: {
    search?: string;
    status?: string;
    departmentId?: string;
    workModel?: string;
    cursor?: string | null;
    limit?: number;
  }
): Promise<DirectoryListResponse> {
  const params = new URLSearchParams();
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  if (filters.status && filters.status !== "All") params.set("status", filters.status);
  if (filters.departmentId && filters.departmentId !== "All") {
    params.set("department_id", filters.departmentId);
  }
  if (filters.workModel && filters.workModel !== "All") {
    params.set("work_model", filters.workModel);
  }
  if (filters.cursor) params.set("cursor", filters.cursor);
  if (filters.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  return apiRequest<DirectoryListResponse>(`/orgs/${orgId}/employees${qs ? `?${qs}` : ""}`);
}

export async function fetchEmployeeDetail(
  orgId: string,
  employeeId: string
): Promise<EmployeeDetailResponse> {
  return apiRequest<EmployeeDetailResponse>(`/orgs/${orgId}/employees/${employeeId}`);
}

export async function fetchMyProfile(orgId: string): Promise<EmployeeDetailResponse> {
  return apiRequest<EmployeeDetailResponse>(`/orgs/${orgId}/me/profile`);
}

export async function updateOwnContact(
  orgId: string,
  version: number,
  body: UpdateOwnContactRequest
): Promise<components["schemas"]["UpdateOwnContactResponse"]> {
  return apiRequest<
    components["schemas"]["UpdateOwnContactResponse"],
    UpdateOwnContactRequest
  >(`/orgs/${orgId}/me/profile/contact`, {
    method: "PATCH",
    ifMatch: String(version),
    body,
  });
}

export async function createEmploymentAssignment(
  orgId: string,
  employeeId: string,
  body: CreateEmploymentAssignmentRequest
): Promise<components["schemas"]["CreateEmploymentAssignmentResponse"]> {
  return apiRequest<
    components["schemas"]["CreateEmploymentAssignmentResponse"],
    CreateEmploymentAssignmentRequest
  >(`/orgs/${orgId}/employees/${employeeId}/assignments`, {
    method: "POST",
    body,
  });
}

export async function acknowledgePolicy(
  orgId: string,
  body: AcknowledgePolicyRequest
): Promise<components["schemas"]["AcknowledgePolicyResponse"]> {
  return apiRequest<
    components["schemas"]["AcknowledgePolicyResponse"],
    AcknowledgePolicyRequest
  >(`/orgs/${orgId}/policies/acknowledgments`, {
    method: "POST",
    body,
  });
}

export async function fetchDocuments(
  orgId: string,
  employeeId?: string | null
): Promise<DocumentListResponse> {
  const qs = employeeId ? `?employee_id=${encodeURIComponent(employeeId)}` : "";
  return apiRequest<DocumentListResponse>(`/orgs/${orgId}/documents${qs}`);
}

export async function uploadPrivateDocument(
  orgId: string,
  file: File,
  meta: Omit<InitiateUploadRequest, "original_filename" | "content_type" | "size_bytes">
): Promise<{ fileId: string; documentId: string; scanJobId: string | null }> {
  const contentType = file.type || "application/pdf";
  const init = await apiRequest<InitiateUploadResponse, InitiateUploadRequest>(
    `/orgs/${orgId}/files/uploads`,
    {
      method: "POST",
      body: {
        ...meta,
        original_filename: file.name,
        content_type: contentType,
        size_bytes: file.size,
      },
    }
  );

  const csrfToken = await getCsrfHeader();
  const putResp = await fetch(init.upload_url, {
    method: "PUT",
    credentials: "include",
    headers: {
      "X-CSRFToken": csrfToken,
      "Content-Type": contentType,
    },
    body: file,
  });
  if (!putResp.ok) {
    let errBody = {
      code: "upload_failed",
      message: "Upload failed.",
      field_errors: {},
      request_id: "",
    };
    try {
      errBody = await putResp.json();
    } catch {
      // Ignore parse failure
    }
    throw new ApiError(putResp.status, errBody);
  }

  const complete = await apiRequest<CompleteUploadResponse>(
    `/orgs/${orgId}/files/uploads/${init.file_id}/complete`,
    {
      method: "POST",
      body: { trigger_scan: true },
    }
  );
  return {
    fileId: init.file_id,
    documentId: init.document_id,
    scanJobId: complete.scan_job_id,
  };
}

export async function issueDocumentDownload(
  orgId: string,
  documentId: string
): Promise<DownloadUrlResponse> {
  return apiRequest<DownloadUrlResponse>(`/orgs/${orgId}/documents/${documentId}/download`);
}

export async function deleteDocument(orgId: string, documentId: string): Promise<void> {
  return apiRequest<void>(`/orgs/${orgId}/documents/${documentId}`, {
    method: "DELETE",
  });
}

export async function fetchOnboardingTemplates(
  orgId: string
): Promise<OnboardingTemplateListResponse> {
  return apiRequest<OnboardingTemplateListResponse>(`/orgs/${orgId}/onboarding/templates`);
}

export async function fetchOnboardingDrafts(
  orgId: string
): Promise<OnboardingDraftListResponse> {
  return apiRequest<OnboardingDraftListResponse>(`/orgs/${orgId}/onboarding/drafts`);
}

export async function createOnboardingDraft(
  orgId: string,
  body: components["schemas"]["OnboardingDraftCreateRequest"]
): Promise<OnboardingDraftDTO> {
  return apiRequest<
    OnboardingDraftDTO,
    components["schemas"]["OnboardingDraftCreateRequest"]
  >(`/orgs/${orgId}/onboarding/drafts`, {
    method: "POST",
    body,
  });
}

export async function updateOnboardingDraft(
  orgId: string,
  draftId: string,
  version: number,
  body: components["schemas"]["OnboardingDraftPatchRequest"]
): Promise<OnboardingDraftDTO> {
  return apiRequest<
    OnboardingDraftDTO,
    components["schemas"]["OnboardingDraftPatchRequest"]
  >(`/orgs/${orgId}/onboarding/drafts/${draftId}`, {
    method: "PATCH",
    ifMatch: String(version),
    body,
  });
}

export async function abandonOnboardingDraft(
  orgId: string,
  draftId: string,
  version: number
): Promise<void> {
  return apiRequest<void>(`/orgs/${orgId}/onboarding/drafts/${draftId}`, {
    method: "DELETE",
    ifMatch: String(version),
  });
}

export async function submitOnboardingDraft(
  orgId: string,
  draftId: string,
  idempotencyKey: string,
  sendInvite: boolean
): Promise<OnboardingDraftSubmitResponse> {
  return apiRequest<
    OnboardingDraftSubmitResponse,
    components["schemas"]["OnboardingDraftSubmitRequest"]
  >(`/orgs/${orgId}/onboarding/drafts/${draftId}/submit`, {
    method: "POST",
    idempotencyKey,
    body: { send_invite: sendInvite },
  });
}

export async function fetchImportBatches(orgId: string): Promise<ImportBatchListResponse> {
  return apiRequest<ImportBatchListResponse>(`/orgs/${orgId}/onboarding/imports`);
}

export async function fetchImportBatch(
  orgId: string,
  batchId: string
): Promise<ImportBatchResponse> {
  return apiRequest<ImportBatchResponse>(`/orgs/${orgId}/onboarding/imports/${batchId}`);
}

export async function createImportPreview(
  orgId: string,
  body: CreateImportBatchRequest
): Promise<ImportBatchResponse> {
  return apiRequest<ImportBatchResponse, CreateImportBatchRequest>(
    `/orgs/${orgId}/onboarding/imports`,
    {
      method: "POST",
      body,
    }
  );
}

export async function commitImportBatch(
  orgId: string,
  batchId: string,
  idempotencyKey: string,
  options: { rowKeys?: string[] | null; skipInvalid?: boolean }
): Promise<CommitImportBatchResponse> {
  return apiRequest<
    CommitImportBatchResponse,
    components["schemas"]["CommitImportBatchRequest"]
  >(`/orgs/${orgId}/onboarding/imports/${batchId}/commit`, {
    method: "POST",
    idempotencyKey,
    body: {
      row_keys: options.rowKeys ?? null,
      skip_invalid: options.skipInvalid ?? true,
    },
  });
}
