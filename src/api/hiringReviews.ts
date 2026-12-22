import { apiRequest } from "./client";
import type { components } from "./generated";

export type JobOpeningDTO = components["schemas"]["JobOpeningDTO"];
export type JobOpeningListResponse = components["schemas"]["JobOpeningListResponse"];
export type CreateJobOpeningRequest = components["schemas"]["CreateJobOpeningRequest"];
export type UpdateJobOpeningRequest = components["schemas"]["UpdateJobOpeningRequest"];
export type TransitionJobOpeningRequest = components["schemas"]["TransitionJobOpeningRequest"];

export type ApplicationDTO = components["schemas"]["ApplicationDTO"];
export type ApplicationListResponse = components["schemas"]["ApplicationListResponse"];
export type StageEventDTO = components["schemas"]["StageEventDTO"];
export type ApplicationDetailResponse = ApplicationDTO & {
  stage_events?: StageEventDTO[];
};
export type CreateCandidateApplicationRequest =
  components["schemas"]["CreateCandidateApplicationRequest"];
export type MoveStageRequest = components["schemas"]["MoveStageRequest"];
export type ConvertCandidateRequest = components["schemas"]["ConvertCandidateRequest"];
export type ConvertCandidateResponse = components["schemas"]["ConvertCandidateResponse"];

export type InterviewDTO = components["schemas"]["InterviewDTO"];
export type InterviewListResponse = components["schemas"]["InterviewListResponse"];
export type InterviewParticipantDTO = components["schemas"]["InterviewParticipantDTO"];
export type CreateInterviewRequest = components["schemas"]["CreateInterviewRequest"];
export type UpdateInterviewRequest = components["schemas"]["UpdateInterviewRequest"];
export type InterviewFeedbackRequest = components["schemas"]["InterviewFeedbackRequest"];

export type ReviewCycleDTO = components["schemas"]["ReviewCycleDTO"];
export type ReviewCycleListResponse = components["schemas"]["ReviewCycleListResponse"];
export type CreateReviewCycleRequest = components["schemas"]["CreateReviewCycleRequest"];
export type TransitionReviewCycleRequest = components["schemas"]["TransitionReviewCycleRequest"];

export type ReviewAssignmentDTO = components["schemas"]["ReviewAssignmentDTO"];
export type ReviewAssignmentListResponse = components["schemas"]["ReviewAssignmentListResponse"];
export type CreateReviewAssignmentRequest = components["schemas"]["CreateReviewAssignmentRequest"];

export type ReviewRecordDTO = components["schemas"]["ReviewRecordDTO"];
export type ReviewListResponse = components["schemas"]["ReviewListResponse"];
export type ReviewAnswerDTO = components["schemas"]["ReviewAnswerDTO"];
export type ReviewDetailResponse = ReviewRecordDTO & {
  cycle_status?: string;
  answers?: ReviewAnswerDTO[];
};
export type UpsertReviewAnswerRequest = components["schemas"]["UpsertReviewAnswerRequest"];
export type PublishReviewRequest = components["schemas"]["PublishReviewRequest"];

export async function fetchJobOpenings(
  orgId: string,
  filters: { status?: string; search?: string } = {}
): Promise<JobOpeningListResponse> {
  const sp = new URLSearchParams();
  if (filters.status) sp.set("status", filters.status);
  if (filters.search) sp.set("search", filters.search);
  const qs = sp.toString();
  return apiRequest<JobOpeningListResponse>(
    `/orgs/${orgId}/recruitment/jobs${qs ? `?${qs}` : ""}`
  );
}

export async function createJobOpening(
  orgId: string,
  body: CreateJobOpeningRequest
): Promise<JobOpeningDTO> {
  return apiRequest<JobOpeningDTO, CreateJobOpeningRequest>(
    `/orgs/${orgId}/recruitment/jobs`,
    { method: "POST", body }
  );
}

export async function updateJobOpening(
  orgId: string,
  jobId: string,
  version: number,
  body: UpdateJobOpeningRequest
): Promise<JobOpeningDTO> {
  return apiRequest<JobOpeningDTO, UpdateJobOpeningRequest>(
    `/orgs/${orgId}/recruitment/jobs/${jobId}`,
    { method: "PATCH", body, ifMatch: String(version) }
  );
}

export async function transitionJobOpening(
  orgId: string,
  jobId: string,
  version: number,
  body: TransitionJobOpeningRequest
): Promise<JobOpeningDTO> {
  return apiRequest<JobOpeningDTO, TransitionJobOpeningRequest>(
    `/orgs/${orgId}/recruitment/jobs/${jobId}/transitions`,
    { method: "POST", body, ifMatch: String(version) }
  );
}

export async function fetchApplications(
  orgId: string,
  filters: { jobOpeningId?: string; stage?: string; search?: string } = {}
): Promise<ApplicationListResponse> {
  const sp = new URLSearchParams();
  if (filters.jobOpeningId) sp.set("job_opening_id", filters.jobOpeningId);
  if (filters.stage) sp.set("stage", filters.stage);
  if (filters.search) sp.set("search", filters.search);
  const qs = sp.toString();
  return apiRequest<ApplicationListResponse>(
    `/orgs/${orgId}/recruitment/applications${qs ? `?${qs}` : ""}`
  );
}

export async function fetchApplicationDetail(
  orgId: string,
  applicationId: string
): Promise<ApplicationDetailResponse> {
  return apiRequest<ApplicationDetailResponse>(
    `/orgs/${orgId}/recruitment/applications/${applicationId}`
  );
}

export async function createCandidateApplication(
  orgId: string,
  body: CreateCandidateApplicationRequest
): Promise<ApplicationDTO> {
  return apiRequest<ApplicationDTO, CreateCandidateApplicationRequest>(
    `/orgs/${orgId}/recruitment/applications`,
    { method: "POST", body }
  );
}

export async function moveApplicationStage(
  orgId: string,
  applicationId: string,
  version: number,
  body: MoveStageRequest
): Promise<ApplicationDTO> {
  return apiRequest<ApplicationDTO, MoveStageRequest>(
    `/orgs/${orgId}/recruitment/applications/${applicationId}/stage`,
    { method: "POST", body, ifMatch: String(version) }
  );
}

export async function convertCandidateToOnboarding(
  orgId: string,
  applicationId: string,
  idempotencyKey: string,
  body: ConvertCandidateRequest = {}
): Promise<ConvertCandidateResponse> {
  return apiRequest<ConvertCandidateResponse, ConvertCandidateRequest>(
    `/orgs/${orgId}/recruitment/applications/${applicationId}/convert-onboarding`,
    { method: "POST", body, idempotencyKey }
  );
}

export async function fetchInterviews(
  orgId: string,
  filters: { applicationId?: string } = {}
): Promise<InterviewListResponse> {
  const sp = new URLSearchParams();
  if (filters.applicationId) sp.set("application_id", filters.applicationId);
  const qs = sp.toString();
  return apiRequest<InterviewListResponse>(
    `/orgs/${orgId}/recruitment/interviews${qs ? `?${qs}` : ""}`
  );
}

export async function scheduleInterview(
  orgId: string,
  body: CreateInterviewRequest
): Promise<InterviewDTO> {
  return apiRequest<InterviewDTO, CreateInterviewRequest>(
    `/orgs/${orgId}/recruitment/interviews`,
    { method: "POST", body }
  );
}

export async function updateInterview(
  orgId: string,
  interviewId: string,
  version: number,
  body: UpdateInterviewRequest
): Promise<InterviewDTO> {
  return apiRequest<InterviewDTO, UpdateInterviewRequest>(
    `/orgs/${orgId}/recruitment/interviews/${interviewId}`,
    { method: "PATCH", body, ifMatch: String(version) }
  );
}

export async function submitInterviewFeedback(
  orgId: string,
  interviewId: string,
  body: InterviewFeedbackRequest
): Promise<InterviewDTO> {
  return apiRequest<InterviewDTO, InterviewFeedbackRequest>(
    `/orgs/${orgId}/recruitment/interviews/${interviewId}/feedback`,
    { method: "POST", body }
  );
}

export async function fetchReviewCycles(orgId: string): Promise<ReviewCycleListResponse> {
  return apiRequest<ReviewCycleListResponse>(`/orgs/${orgId}/performance/cycles`);
}

export async function createReviewCycle(
  orgId: string,
  body: CreateReviewCycleRequest
): Promise<ReviewCycleDTO> {
  return apiRequest<ReviewCycleDTO, CreateReviewCycleRequest>(
    `/orgs/${orgId}/performance/cycles`,
    { method: "POST", body }
  );
}

export async function transitionReviewCycle(
  orgId: string,
  cycleId: string,
  version: number,
  body: TransitionReviewCycleRequest
): Promise<ReviewCycleDTO> {
  return apiRequest<ReviewCycleDTO, TransitionReviewCycleRequest>(
    `/orgs/${orgId}/performance/cycles/${cycleId}/transition`,
    { method: "POST", body, ifMatch: String(version) }
  );
}

export async function fetchReviewAssignments(
  orgId: string,
  filters: { cycleId?: string } = {}
): Promise<ReviewAssignmentListResponse> {
  const sp = new URLSearchParams();
  if (filters.cycleId) sp.set("cycle_id", filters.cycleId);
  const qs = sp.toString();
  return apiRequest<ReviewAssignmentListResponse>(
    `/orgs/${orgId}/performance/assignments${qs ? `?${qs}` : ""}`
  );
}

export async function assignReviewer(
  orgId: string,
  body: CreateReviewAssignmentRequest
): Promise<ReviewAssignmentDTO> {
  return apiRequest<ReviewAssignmentDTO, CreateReviewAssignmentRequest>(
    `/orgs/${orgId}/performance/assignments`,
    { method: "POST", body }
  );
}

export async function revokeReviewAssignment(
  orgId: string,
  assignmentId: string,
  version: number
): Promise<ReviewAssignmentDTO> {
  return apiRequest<ReviewAssignmentDTO, Record<string, never>>(
    `/orgs/${orgId}/performance/assignments/${assignmentId}/revoke`,
    { method: "POST", body: {}, ifMatch: String(version) }
  );
}

export async function fetchPerformanceReviews(
  orgId: string,
  filters: { cycleId?: string; status?: string; search?: string } = {}
): Promise<ReviewListResponse> {
  const sp = new URLSearchParams();
  if (filters.cycleId) sp.set("cycle_id", filters.cycleId);
  if (filters.status) sp.set("status", filters.status);
  if (filters.search) sp.set("search", filters.search);
  const qs = sp.toString();
  return apiRequest<ReviewListResponse>(
    `/orgs/${orgId}/performance/reviews${qs ? `?${qs}` : ""}`
  );
}

export async function fetchPerformanceReviewDetail(
  orgId: string,
  reviewId: string
): Promise<ReviewDetailResponse> {
  return apiRequest<ReviewDetailResponse>(
    `/orgs/${orgId}/performance/reviews/${reviewId}`
  );
}

export async function upsertReviewAnswer(
  orgId: string,
  reviewId: string,
  body: UpsertReviewAnswerRequest
): Promise<ReviewAnswerDTO> {
  return apiRequest<ReviewAnswerDTO, UpsertReviewAnswerRequest>(
    `/orgs/${orgId}/performance/reviews/${reviewId}/answers`,
    { method: "POST", body }
  );
}

export async function publishPerformanceReview(
  orgId: string,
  reviewId: string,
  version: number,
  body: PublishReviewRequest
): Promise<ReviewRecordDTO> {
  return apiRequest<ReviewRecordDTO, PublishReviewRequest>(
    `/orgs/${orgId}/performance/reviews/${reviewId}/publish`,
    { method: "POST", body, ifMatch: String(version) }
  );
}
