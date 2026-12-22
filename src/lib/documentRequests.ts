import { getCollection, saveCollection } from "./db";
import { formatDate } from "./dates";
import { logAudit } from "./audit";
import { notify, notifyEmployee } from "./notify";

export const DOCUMENT_REQUESTS_KEY = "db_document_requests_v1";
const DOC_REQ_SEED_FLAG = "db_doc_reqs_seeded_v1";

export type RequestedDocumentType =
  | "Employment Verification Letter"
  | "Salary Certificate"
  | "Bank / Loan Reference Letter"
  | "Tax Deduction Statement"
  | "Experience / Service Letter"
  | "Custom Official Document";

export type DocumentRequestStatus =
  | "Pending HR"
  | "Pending Finance"
  | "Issued"
  | "Rejected";

export interface DocumentRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeRole: string;
  documentType: RequestedDocumentType;
  purpose: string;
  urgency: "Standard" | "Urgent";
  submittedOn: string;
  status: DocumentRequestStatus;
  requiresFinanceSignOff: boolean;
  hrReviewedBy?: string;
  hrReviewedOn?: string;
  hrComment?: string;
  finalReviewedBy?: string;
  finalReviewedOn?: string;
  finalComment?: string;
  issuedDocumentName?: string;
}

export const DOCUMENT_REQUEST_TYPES: RequestedDocumentType[] = [
  "Employment Verification Letter",
  "Salary Certificate",
  "Bank / Loan Reference Letter",
  "Tax Deduction Statement",
  "Experience / Service Letter",
  "Custom Official Document",
];

const SEED_DOC_REQUESTS: DocumentRequest[] = [
  {
    id: "DOC-401",
    employeeId: "EMP-0178",
    employeeName: "Ethan Ray",
    employeeRole: "UI Designer",
    documentType: "Salary Certificate",
    purpose: "Required for apartment lease verification in Seattle.",
    urgency: "Standard",
    submittedOn: "17 Jun 2035",
    status: "Pending HR",
    requiresFinanceSignOff: true,
  },
  {
    id: "DOC-402",
    employeeId: "EMP-0291",
    employeeName: "Daniel Cheung",
    employeeRole: "Compliance Specialist",
    documentType: "Bank / Loan Reference Letter",
    purpose: "External mortgage verification with regional bank.",
    urgency: "Urgent",
    submittedOn: "15 Jun 2035",
    status: "Pending Finance",
    requiresFinanceSignOff: true,
    hrReviewedBy: "Olivia Mason",
    hrReviewedOn: "16 Jun 2035",
    hrComment: "Employment confirmed — forwarding to Finance for salary attestation.",
  },
  {
    id: "DOC-403",
    employeeId: "EMP-0178",
    employeeName: "Ethan Ray",
    employeeRole: "UI Designer",
    documentType: "Employment Verification Letter",
    purpose: "Visa renewal supporting documentation.",
    urgency: "Standard",
    submittedOn: "08 Jun 2035",
    status: "Issued",
    requiresFinanceSignOff: false,
    hrReviewedBy: "Olivia Mason",
    hrReviewedOn: "10 Jun 2035",
    finalReviewedBy: "Olivia Mason",
    finalReviewedOn: "10 Jun 2035",
    finalComment: "Signed digital verification letter issued.",
    issuedDocumentName: "Employment_Verification_Ethan_Ray_2035.pdf",
  },
];

function ensureSeeds() {
  if (typeof window === "undefined") return;
  if (localStorage.getItem(DOC_REQ_SEED_FLAG)) return;
  localStorage.setItem(DOCUMENT_REQUESTS_KEY, JSON.stringify(SEED_DOC_REQUESTS));
  localStorage.setItem(DOC_REQ_SEED_FLAG, "true");
}

export function getDocumentRequests(): DocumentRequest[] {
  ensureSeeds();
  return getCollection<DocumentRequest[]>(DOCUMENT_REQUESTS_KEY, []);
}

export function submitDocumentRequest(input: {
  employeeId: string;
  employeeName: string;
  employeeRole: string;
  documentType: RequestedDocumentType;
  purpose: string;
  urgency: "Standard" | "Urgent";
}): DocumentRequest {
  const list = getDocumentRequests();
  const nextNum =
    list.reduce((m, r) => Math.max(m, parseInt(r.id.replace(/\D/g, ""), 10) || 0), 400) + 1;
  const needsFinance =
    input.documentType === "Salary Certificate" ||
    input.documentType === "Tax Deduction Statement" ||
    input.documentType === "Bank / Loan Reference Letter";
  const req: DocumentRequest = {
    id: `DOC-${nextNum}`,
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    employeeRole: input.employeeRole,
    documentType: input.documentType,
    purpose: input.purpose.trim(),
    urgency: input.urgency,
    submittedOn: formatDate(new Date()),
    status: "Pending HR",
    requiresFinanceSignOff: needsFinance,
  };
  saveCollection(DOCUMENT_REQUESTS_KEY, [req, ...list]);
  logAudit({
    module: "Documents",
    action: "Requested official document",
    target: `${req.id} · ${req.employeeName} (${req.documentType})`,
    note: req.purpose,
  });
  notify({
    title: "New document request",
    description: `${req.employeeName} applied for ${req.documentType}.`,
    link: "/settings/personal-documents",
    actionText: "Review",
    category: "requests",
    recipientRole: "hr_manager",
  });
  return req;
}

export function forwardDocumentRequestToFinance(
  id: string,
  reviewer: string,
  comment: string
): DocumentRequest | null {
  const list = getDocumentRequests();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const updated: DocumentRequest = {
    ...list[idx],
    status: "Pending Finance",
    requiresFinanceSignOff: true,
    hrReviewedBy: reviewer,
    hrReviewedOn: formatDate(new Date()),
    hrComment: comment.trim() || "Verified by HR — forwarded to Finance for sign-off.",
  };
  list[idx] = updated;
  saveCollection(DOCUMENT_REQUESTS_KEY, list);
  logAudit({
    module: "Documents",
    action: "Forwarded document request to Finance",
    target: `${updated.id} · ${updated.employeeName}`,
    note: updated.hrComment,
  });
  notify({
    title: `Document request ${updated.id} forwarded`,
    description: `${updated.documentType} for ${updated.employeeName} awaits Finance sign-off.`,
    link: "/settings/personal-documents",
    actionText: "Issue / Review",
    category: "requests",
    recipientRole: "finance_manager",
  });
  return updated;
}

export function issueDocumentRequest(
  id: string,
  issuer: string,
  comment: string
): DocumentRequest | null {
  const list = getDocumentRequests();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const req = list[idx];
  const safeName = `${req.documentType.replace(/[^A-Za-z0-9]+/g, "_")}_${req.employeeName.replace(/[^A-Za-z0-9]+/g, "_")}.pdf`;
  const today = formatDate(new Date());
  const updated: DocumentRequest = {
    ...req,
    status: "Issued",
    hrReviewedBy: req.hrReviewedBy || issuer,
    hrReviewedOn: req.hrReviewedOn || today,
    finalReviewedBy: issuer,
    finalReviewedOn: today,
    finalComment: comment.trim() || "Verified and issued digitally.",
    issuedDocumentName: safeName,
  };
  list[idx] = updated;
  saveCollection(DOCUMENT_REQUESTS_KEY, list);

  // Also add issued document to personal documents store so employee sees it ready to download
  try {
    const rawDocs = localStorage.getItem("db_personal_documents");
    const docs = rawDocs ? JSON.parse(rawDocs) : [];
    if (Array.isArray(docs)) {
      const issuedEntry = {
        id: `doc-issued-${req.id}`,
        name: safeName,
        type:
          req.documentType.includes("Tax") || req.documentType.includes("Salary")
            ? "Tax & Financial"
            : "Contracts",
        tag: "Issued HR Doc",
        date: today,
        status: "Verified",
        sizeMB: 12,
      };
      localStorage.setItem(
        "db_personal_documents",
        JSON.stringify([issuedEntry, ...docs.filter((d: any) => d.id !== issuedEntry.id)])
      );
    }
  } catch {
    // ignore storage errors
  }

  logAudit({
    module: "Documents",
    action: "Issued requested document",
    target: `${updated.id} · ${updated.employeeName}`,
    note: safeName,
  });
  notifyEmployee(updated.employeeId, {
    title: `${updated.documentType} is ready`,
    description: `${updated.id} has been approved and issued by ${issuer}.`,
    link: "/settings/personal-documents",
    actionText: "Open Documents",
    category: "requests",
  });
  return updated;
}

export function rejectDocumentRequest(
  id: string,
  reviewer: string,
  comment: string
): DocumentRequest | null {
  const list = getDocumentRequests();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const updated: DocumentRequest = {
    ...list[idx],
    status: "Rejected",
    finalReviewedBy: reviewer,
    finalReviewedOn: formatDate(new Date()),
    finalComment: comment.trim(),
  };
  list[idx] = updated;
  saveCollection(DOCUMENT_REQUESTS_KEY, list);
  logAudit({
    module: "Documents",
    action: "Rejected document request",
    target: `${updated.id} · ${updated.employeeName}`,
    note: comment,
  });
  notifyEmployee(updated.employeeId, {
    title: `Document request ${updated.id} rejected`,
    description: comment,
    link: "/settings/personal-documents",
    category: "requests",
  });
  return updated;
}
