/**
 * Generated from backend/openapi/v1.yaml by scripts/openapi-gen.mjs.
 * Do not edit manually; run `npm run api:gen` after contract updates.
 */

export interface components {
  schemas: {
    AcceptedMessageResponse: {
      "accepted": boolean;
      "message": string;
    };
    AccrueLeaveRequest: {
      "employee_id": string;
      "leave_type": "annual" | "sick" | "personal" | "unpaid";
      "days": number;
      "source_id": string;
      "note"?: string;
    };
    AccrueLeaveResponse: {
      "applied": boolean;
      "employee_id": string;
      "leave_type": string;
      "delta_days": string;
    };
    AcknowledgePolicyRequest: {
      "employee_id"?: string | null;
      "policy_code": string;
      "policy_title": string;
      "policy_version": string;
    };
    AcknowledgePolicyResponse: {
      "acknowledgment_id": string;
      "employee_id": string;
      "policy_code": string;
      "policy_version": string;
      "acknowledged_at": string;
      "already_acknowledged": boolean;
    };
    ActiveConfigRevision: {
      "revision_number": number;
      "effective_date": string | null;
      "settings_payload": components["schemas"]["OrgConfigSettingsPayload"];
    };
    AdminAuditEventItem: {
      "id": string;
      "classification": "admin" | "security";
      "actor_user_id": string | null;
      "actor_membership_id": string | null;
      "effective_capability": string;
      "action": string;
      "resource_type": string;
      "resource_id": string;
      "correlation_id": string;
      "safe_changes": Record<string, unknown>;
      "created_at": string;
    };
    AdminAuditListResponse: {
      "items": (components["schemas"]["AdminAuditEventItem"])[];
      "next_cursor": string | null;
    };
    ApplicationDetailDTO: unknown;
    ApplicationDTO: {
      "id": string;
      "job_opening_id": string;
      "job_code": string;
      "job_title": string;
      "department_name": string;
      "candidate_id": string;
      "full_name": string;
      "email": string;
      "phone": string;
      "location": string;
      "source": string;
      "resume_file_id"?: string | null;
      "notes"?: string;
      "stage": "applied" | "screening" | "interview" | "offer" | "hired" | "rejected" | "withdrawn";
      "offered_salary"?: string | null;
      "offered_currency"?: string | null;
      "offer_job_title": string;
      "offer_department_id"?: string | null;
      "offer_team_id"?: string | null;
      "offer_work_model": string;
      "offer_employment_type": string;
      "onboarded_draft_id"?: string | null;
      "onboarded_employee_id"?: string | null;
      "applied_at": string;
      "version": number;
      "redacted": boolean;
    };
    ApplicationListResponse: {
      "items": (components["schemas"]["ApplicationDTO"])[];
      "summary": {
        "total": number;
        "interviewed": number;
        "hired": number;
        "pending_onboarding": number;
      };
      "next_cursor": string | null;
    };
    AssignGrantRequest: {
      "membership_id": string;
      "role_version_id"?: string | null;
      "capability"?: string | null;
      "scope"?: components["schemas"]["Scope"] | null;
      "effective_from"?: string | null;
      "effective_to"?: string | null;
    };
    AssignGrantResponse: {
      "grant_id": string;
      "membership_version": number;
    };
    AssignShiftRequest: {
      "employee_id": string;
      "shift_version_id": string;
      "effective_from": string;
      "effective_to"?: string | null;
    };
    AttendanceCorrectionCreateResponse: {
      "id": string;
      "attendance_day_id": string;
      "work_date": string;
      "status": string;
      "version": number;
    };
    AttendanceCorrectionDTO: {
      "id": string;
      "employee_id": string;
      "employee_name": string;
      "employee_number": string;
      "is_self": boolean;
      "attendance_day_id": string;
      "work_date": string;
      "requested_check_in_at"?: string | null;
      "requested_check_out_at"?: string | null;
      "reason": string;
      "status": string;
      "decision_note": string;
      "version": number;
      "created_at": string;
      "can_review": boolean;
    };
    AttendanceCorrectionListResponse: {
      "items": (components["schemas"]["AttendanceCorrectionDTO"])[];
      "next_cursor": string | null;
    };
    AttendanceCountsDTO: {
      "total": number;
      "by_status": Record<string, number>;
      "avg_worked_minutes": number;
    };
    AttendanceDayDTO: {
      "id": string;
      "employee_id": string;
      "employee_name": string;
      "employee_number": string;
      "is_self": boolean;
      "work_date": string;
      "timezone": string;
      "first_check_in_at"?: string | null;
      "break_start_at"?: string | null;
      "break_end_at"?: string | null;
      "last_check_out_at"?: string | null;
      "worked_minutes": number;
      "status": string;
      "late_minutes": number;
      "overtime_minutes": number;
      "version": number;
    };
    AttendanceDayListResponse: {
      "items": (components["schemas"]["AttendanceDayDTO"])[];
      "next_cursor": string | null;
      "counts": components["schemas"]["AttendanceCountsDTO"];
    };
    AuthSessionResponse: {
      "user": components["schemas"]["UserSummaryDTO"];
      "memberships": (components["schemas"]["MembershipSummaryDTO"])[];
      "active_org_id": string | null;
      "session_id": string;
      "expires_at": string;
    };
    AuthSessionStatusResponse: {
      "authenticated": boolean;
      "user"?: components["schemas"]["UserSummaryDTO"];
      "memberships"?: (components["schemas"]["MembershipSummaryDTO"])[];
      "active_org_id"?: string | null;
      "session_id"?: string;
    };
    CalendarEventCreateResponse: {
      "id": string;
      "title": string;
      "visibility": string;
      "version": number;
    };
    CalendarEventDTO: {
      "id": string;
      "creator_membership_id": string;
      "team_id": string | null;
      "title": string;
      "event_kind": string;
      "visibility": string;
      "starts_at": string;
      "ends_at": string;
      "timezone": string;
      "location": string;
      "description": string;
      "status": string;
      "version": number;
      "my_rsvp": string;
    };
    CalendarEventListResponse: {
      "items": (components["schemas"]["CalendarEventDTO"])[];
      "next_cursor": string | null;
    };
    CommitImportBatchRequest: {
      "row_keys"?: (string)[] | null;
      "skip_invalid"?: boolean;
    };
    CommitImportBatchResponse: {
      "batch_id": string;
      "status": string;
      "newly_committed": number;
      "already_committed": number;
      "failed": number;
      "skipped_invalid": number;
      "total_committed": number;
      "rows": (Record<string, unknown>)[];
    };
    CompleteUploadRequest: {
      "sha256_hex"?: string | null;
      "trigger_scan"?: boolean;
    };
    CompleteUploadResponse: {
      "file_id": string;
      "status": string;
      "scan_job_id": string | null;
    };
    ConfigRevisionListResponse: {
      "items": (components["schemas"]["ConfigRevisionSummary"])[];
      "next_cursor": string | null;
    };
    ConfigRevisionSummary: {
      "id": string;
      "revision_number": number;
      "status": "draft" | "published" | "superseded";
      "effective_date": string | null;
      "settings_payload": components["schemas"]["OrgConfigSettingsPayload"];
      "version": number;
      "published_at"?: string | null;
      "created_at"?: string;
    };
    ConvertCandidateRequest: {
      "mode"?: "quick_add" | "full_setup";
      "template_version_id"?: string | null;
    };
    ConvertCandidateResponse: {
      "application_id": string;
      "candidate_id": string;
      "draft_id": string;
      "draft_status": string;
      "onboarded_employee_id"?: string | null;
      "created": boolean;
      "payload": Record<string, unknown>;
    };
    CorrectionDecisionRequest: {
      "stage"?: "lead" | "hr" | null;
      "decision": "approve" | "reject";
      "note"?: string;
    };
    CorrectionDecisionResponse: {
      "id": string;
      "status": string;
      "version": number;
    };
    CreateCalendarEventRequest: {
      "title": string;
      "event_kind"?: string;
      "visibility"?: "participants" | "team" | "org";
      "team_id"?: string | null;
      "starts_at": string;
      "ends_at": string;
      "timezone"?: string;
      "location"?: string;
      "description"?: string;
      "participant_membership_ids"?: (string)[];
    };
    CreateCandidateApplicationRequest: {
      "job_opening_id": string;
      "full_name": string;
      "email": string;
      "phone"?: string;
      "location"?: string;
      "source"?: string;
      "resume_file_id"?: string | null;
      "notes"?: string;
    };
    CreateConfigRevisionRequest: {
      "settings_payload": components["schemas"]["OrgConfigSettingsPayload"];
      "effective_date"?: string | null;
    };
    CreateCustomRoleRequest: {
      "slug": string;
      "name": string;
      "parent_template_id"?: string | null;
      "capabilities"?: Record<string, components["schemas"]["Scope"]>;
      "delegation_ceiling"?: Record<string, components["schemas"]["Scope"]>;
    };
    CreateCustomRoleResponse: {
      "template_id": string;
      "version_id": string;
      "slug": string;
      "name": string;
      "capabilities": Record<string, components["schemas"]["Scope"]>;
      "delegation_ceiling": Record<string, components["schemas"]["Scope"]>;
    };
    CreateEmploymentAssignmentRequest: {
      "employment_type": string;
      "job_title": string;
      "department_id"?: string | null;
      "team_id"?: string | null;
      "manager_membership_id"?: string | null;
      "work_model"?: string | null;
      "location"?: string | null;
      "effective_from": string;
      "effective_to"?: string | null;
      "change_reason"?: string;
    };
    CreateEmploymentAssignmentResponse: {
      "assignment_id": string;
      "employee_id": string;
      "effective_from": string;
      "effective_to": string | null;
      "applied_immediately": boolean;
    };
    CreateHolidayRequest: {
      "holiday_date": string;
      "name": string;
      "holiday_kind"?: "public" | "company" | "optional";
      "location_code"?: string;
      "is_paid"?: boolean;
    };
    CreateImportBatchRequest: {
      "file_name": string;
      "template_version_id"?: string | null;
      "shared_config"?: Record<string, unknown>;
      "rows": (components["schemas"]["ImportRowInputDTO"])[];
    };
    CreateInboxThreadRequest: {
      "subject": string;
      "body": string;
      "recipient_membership_ids": (string)[];
    };
    CreateInboxThreadResponse: {
      "id": string;
      "subject": string;
      "message_id": string;
    };
    CreateInterviewRequest: {
      "application_id": string;
      "title": string;
      "interview_kind"?: string;
      "starts_at": string;
      "ends_at": string;
      "timezone"?: string;
      "location"?: string;
      "meeting_link"?: string;
      "notes"?: string;
      "participants"?: ({
        "membership_id": string;
        "role"?: string;
      })[];
    };
    CreateJobOpeningRequest: {
      "code": string;
      "title": string;
      "department_id"?: string | null;
      "department_name"?: string;
      "team_id"?: string | null;
      "work_model"?: string;
      "employment_type"?: string;
      "location"?: string;
      "headcount"?: number;
      "salary_min"?: string | number | null;
      "salary_max"?: string | number | null;
      "currency"?: string;
      "description"?: string;
      "open_immediately"?: boolean;
    };
    CreateLeavePolicyRequest: {
      "leave_type": "annual" | "sick" | "personal" | "unpaid";
      "name": string;
      "annual_allowance_days": number;
      "allow_half_day"?: boolean;
      "requires_hr_final"?: boolean;
    };
    CreateLeaveRequest: {
      "employee_id"?: string | null;
      "leave_type": "annual" | "sick" | "personal" | "unpaid";
      "start_date": string;
      "end_date": string;
      "portion"?: "full_day" | "half_day_am" | "half_day_pm";
      "reason": string;
    };
    CreateReviewAssignmentRequest: {
      "cycle_id": string;
      "subject_employee_id": string;
      "reviewer_membership_id": string;
      "reviewer_stage"?: string;
      "due_on"?: string | null;
    };
    CreateReviewCycleRequest: {
      "name": string;
      "period_kind"?: string;
      "period_label": string;
      "starts_on": string;
      "ends_on": string;
      "activate_immediately"?: boolean;
    };
    CreateShiftRequest: {
      "code": string;
      "name": string;
      "timezone"?: string;
      "start_time": string;
      "end_time": string;
      "crosses_midnight"?: boolean;
      "punch_pattern"?: "two_punch" | "four_punch";
      "grace_minutes"?: number;
      "break_minutes"?: number;
    };
    CreateTaskRequest: {
      "assignee_membership_id"?: string | null;
      "title": string;
      "description"?: string;
      "priority"?: "low" | "medium" | "high" | "urgent";
      "due_date"?: string | null;
    };
    CsrfTokenResponse: {
      "csrf_token": string;
    };
    DashboardSummaryResponse: {
      "attendance_summary"?: Record<string, unknown> | null;
      "leave_summary"?: Record<string, unknown> | null;
      "leave_balances"?: Record<string, unknown> | null;
      "pending_leave_approvals": (components["schemas"]["LeaveRequestDTO"])[];
      "pending_correction_approvals": (components["schemas"]["AttendanceCorrectionDTO"])[];
      "open_tasks": (components["schemas"]["TaskDTO"])[];
      "upcoming_events": (components["schemas"]["CalendarEventDTO"])[];
      "unread_threads": number;
      "unread_notifications": number;
    };
    DirectoryCounts: {
      "total": number;
      "by_status": Record<string, number>;
      "by_department": ({
        "department_id": string | null;
        "department_name": string;
        "count": number;
      })[];
      "by_work_model": Record<string, number>;
    };
    DirectoryEmployeeSummary: {
      "id": string;
      "employee_number": string;
      "full_name": string;
      "preferred_name": string;
      "work_email": string;
      "job_title": string;
      "department_id": string | null;
      "department_name": string;
      "primary_team_id": string | null;
      "primary_team_name": string;
      "work_model": string;
      "employment_type": string;
      "status": string;
      "hire_date": string;
      "location": string;
      "is_self": boolean;
      "version": number;
    };
    DirectoryListResponse: {
      "items": (components["schemas"]["DirectoryEmployeeSummary"])[];
      "next_cursor": string | null;
      "counts": components["schemas"]["DirectoryCounts"];
    };
    DocumentItemDTO: {
      "id": string;
      "employee_id": string | null;
      "title": string;
      "category": string;
      "tag": string;
      "visibility": string;
      "status": string;
      "expires_on": string | null;
      "internal_only": boolean;
      "version": number;
      "created_at": string;
      "file_id": string;
      "original_filename": string;
      "content_type": string;
      "size_bytes": number;
      "scan_status": string;
      "can_download": boolean;
    };
    DocumentListResponse: {
      "items": (components["schemas"]["DocumentItemDTO"])[];
      "next_cursor": string | null;
    };
    DownloadUrlResponse: {
      "document_id": string;
      "download_url": string;
      "expires_at": string;
    };
    EmployeeContactDTO: {
      "personal_email": string;
      "phone": string;
      "alternate_phone": string;
      "residential_address": string;
      "city": string;
      "country": string;
      "emergency_contact_name": string;
      "emergency_contact_phone": string;
      "emergency_contact_relation": string;
      "social_linkedin": string;
      "social_x": string;
      "dob": string | null;
      "gender": string;
      "version": number;
    };
    EmployeeDetailResponse: {
      "id": string;
      "employee_number": string;
      "full_name": string;
      "preferred_name": string;
      "work_email": string;
      "job_title": string;
      "department_id": string | null;
      "department_name": string;
      "primary_team_id": string | null;
      "primary_team_name": string;
      "work_model": string;
      "employment_type": string;
      "status": string;
      "hire_date": string;
      "location": string;
      "avatar_file_id"?: string | null;
      "is_self": boolean;
      "version": number;
      "updated_at": string;
      "projection_tier": string;
      "visible_sections": (string)[];
      "allowed_actions": Record<string, boolean>;
      "contact": components["schemas"]["EmployeeContactDTO"] | null;
      "assignments": Record<string, unknown> | null;
      "hr_compliance": Record<string, unknown> | null;
      "payroll_identity": components["schemas"]["EmployeePayrollIdentityDTO"] | null;
      "admin_identity": Record<string, unknown> | null;
    };
    EmployeePayrollIdentityDTO: {
      "national_id_last4": string;
      "tax_identifier_masked": string;
      "bank_name": string;
      "bank_account_last4": string;
      "payroll_currency": string;
      "base_salary_amount": string | null;
      "pay_frequency": string;
      "version": number;
    };
    ErrorResponse: {
      "code": string;
      "message": string;
      "field_errors": Record<string, (string)[]>;
      "request_id": string;
    };
    HolidayDTO: {
      "id": string;
      "holiday_date": string;
      "name": string;
      "holiday_kind": string;
      "location_code": string;
      "is_paid": boolean;
    };
    HolidayListResponse: {
      "items": (components["schemas"]["HolidayDTO"])[];
      "next_cursor": string | null;
    };
    ImportBatchListResponse: {
      "items": (Record<string, unknown>)[];
      "next_cursor": string | null;
    };
    ImportBatchResponse: {
      "batch_id": string;
      "file_name": string;
      "status": string;
      "total_rows": number;
      "valid_rows": number;
      "invalid_rows": number;
      "committed_rows": number;
      "rows": (Record<string, unknown>)[];
    };
    ImportRowInputDTO: {
      "row_key"?: string;
      "employee_number"?: string;
      "full_name"?: string;
      "work_email"?: string;
      "job_title"?: string;
      "department_name"?: string;
      "team_name"?: string;
      "work_model"?: string;
      "employment_type"?: string;
      "hire_date"?: string;
      "location"?: string;
    };
    InboxMessageDTO: {
      "id": string;
      "sender_membership_id": string;
      "sender_name": string;
      "is_self": boolean;
      "body": string;
      "created_at": string;
    };
    InboxReceiptDTO: {
      "membership_id": string;
      "read_at": string | null;
    };
    InboxThreadDetailResponse: {
      "id": string;
      "subject": string;
      "unread": boolean;
      "read_at": string | null;
      "messages": (components["schemas"]["InboxMessageDTO"])[];
      "receipts": (components["schemas"]["InboxReceiptDTO"])[];
    };
    InboxThreadListResponse: {
      "items": (components["schemas"]["InboxThreadSummaryDTO"])[];
      "next_cursor": string | null;
    };
    InboxThreadSummaryDTO: {
      "id": string;
      "subject": string;
      "last_message_at": string;
      "unread": boolean;
      "read_at"?: string | null;
      "archived": boolean;
      "starred": boolean;
      "latest_snippet": string;
      "message_count": number;
    };
    InitiateUploadRequest: {
      "employee_id"?: string | null;
      "original_filename": string;
      "content_type": string;
      "size_bytes": number;
      "title": string;
      "category"?: string;
      "tag"?: string;
      "visibility"?: string;
      "expires_on"?: string | null;
      "internal_only"?: boolean;
    };
    InitiateUploadResponse: {
      "file_id": string;
      "document_id": string;
      "status": string;
      "upload_url": string;
      "complete_url": string;
      "max_bytes": number;
    };
    InterviewDTO: {
      "id": string;
      "application_id": string;
      "candidate_name"?: string;
      "job_title"?: string;
      "title": string;
      "interview_kind": string;
      "starts_at": string;
      "ends_at": string;
      "timezone": string;
      "location": string;
      "meeting_link"?: string;
      "status": string;
      "notes"?: string;
      "version": number;
      "participants"?: (components["schemas"]["InterviewParticipantDTO"])[];
    };
    InterviewFeedbackRequest: {
      "response_status"?: string | null;
      "feedback"?: string | null;
      "rating"?: number | null;
    };
    InterviewListResponse: {
      "items": (components["schemas"]["InterviewDTO"])[];
      "next_cursor": string | null;
    };
    InterviewParticipantDTO: {
      "membership_id": string;
      "full_name": string;
      "role": string;
      "response_status": string;
      "feedback": string;
      "rating"?: number | null;
    };
    InvitationAcceptPayload: {
      "token": string;
      "full_name": string;
      "password": string;
    };
    JobOpeningDTO: {
      "id": string;
      "code": string;
      "title": string;
      "department_id"?: string | null;
      "department_name"?: string;
      "team_id"?: string | null;
      "work_model": "onsite" | "hybrid" | "remote";
      "employment_type": "full_time" | "part_time" | "contract" | "intern";
      "location"?: string;
      "headcount": number;
      "salary_min"?: string | null;
      "salary_max"?: string | null;
      "currency": string;
      "status": "draft" | "open" | "paused" | "closed";
      "description"?: string;
      "applicant_count"?: number;
      "hired_count"?: number;
      "version": number;
    };
    JobOpeningListResponse: {
      "items": (components["schemas"]["JobOpeningDTO"])[];
      "next_cursor": string | null;
    };
    JobStatusResponse: {
      "id": string;
      "status": string;
      "progress": number;
      "result_url": string;
      "error_code": string;
    };
    LeaveBalanceItemDTO: {
      "leave_type": string;
      "policy_name": string;
      "annual_allowance_days": string;
      "allow_half_day": boolean;
      "accrued_days": string;
      "reserved_days": string;
      "used_days": string;
      "available_days": string;
    };
    LeaveBalancesResponse: {
      "employee_id": string | null;
      "balances": (components["schemas"]["LeaveBalanceItemDTO"])[];
    };
    LeaveCountsDTO: {
      "total": number;
      "pending": number;
      "approved": number;
      "rejected": number;
      "cancelled": number;
      "total_active_days": string;
    };
    LeaveDecisionRequest: {
      "decision": "approve" | "reject" | "cancel";
      "note"?: string;
    };
    LeaveDecisionResponse: {
      "id": string;
      "status": string;
      "version": number;
    };
    LeavePolicyDTO: {
      "id": string;
      "leave_type": string;
      "name": string;
      "version_number": number;
      "annual_allowance_days": string;
      "allow_half_day": boolean;
      "requires_hr_final": boolean;
      "status": string;
    };
    LeavePolicyListResponse: {
      "items": (components["schemas"]["LeavePolicyDTO"])[];
      "next_cursor": string | null;
    };
    LeaveRequestCreateResponse: {
      "id": string;
      "leave_type": string;
      "start_date": string;
      "end_date": string;
      "requested_days": string;
      "status": string;
      "version": number;
    };
    LeaveRequestDTO: {
      "id": string;
      "employee_id": string;
      "employee_name": string;
      "employee_number": string;
      "is_self": boolean;
      "leave_type": string;
      "start_date": string;
      "end_date": string;
      "portion": string;
      "requested_days": string;
      "reason": string;
      "status": string;
      "decision_note": string;
      "version": number;
      "created_at": string;
      "can_review": boolean;
      "can_cancel": boolean;
    };
    LeaveRequestListResponse: {
      "items": (components["schemas"]["LeaveRequestDTO"])[];
      "next_cursor": string | null;
      "counts": components["schemas"]["LeaveCountsDTO"];
    };
    LivenessResponse: {
      "status": string;
    };
    LoginRequest: {
      "email": string;
      "password": string;
      "org_id"?: string | null;
    };
    MembershipSummaryDTO: {
      "membership_id": string;
      "org_id": string;
      "org_slug": string;
      "org_name": string;
      "status": string;
      "is_org_admin": boolean;
    };
    MeResponse: {
      "user": components["schemas"]["UserSummaryDTO"];
      "memberships": (components["schemas"]["MembershipSummaryDTO"])[];
      "active_org_id": string | null;
      "session_id": string;
    };
    MfaEnablePayload: {
      "secret": string;
      "code": string;
    };
    MfaSetupResponse: {
      "secret": string;
      "otpauth_uri": string;
    };
    MfaStatusResponse: {
      "mfa_enabled": boolean;
    };
    MoveStageRequest: {
      "to_stage": "applied" | "screening" | "interview" | "offer" | "hired" | "rejected" | "withdrawn";
      "reason"?: string;
      "offered_salary"?: string | number | null;
      "offered_currency"?: string | null;
      "offer_job_title"?: string | null;
      "offer_department_id"?: string | null;
      "offer_team_id"?: string | null;
      "offer_work_model"?: string | null;
      "offer_employment_type"?: string | null;
    };
    NotificationDTO: {
      "id": string;
      "category": string;
      "title": string;
      "summary": string;
      "action_href": string;
      "unread": boolean;
      "created_at": string;
    };
    NotificationListResponse: {
      "items": (components["schemas"]["NotificationDTO"])[];
      "unread_count": number;
      "next_cursor": string | null;
    };
    NotificationPreferenceDTO: {
      "frequency": "immediate" | "daily" | "weekly";
      "email_leave": boolean;
      "email_attendance": boolean;
      "email_documents": boolean;
      "email_messages": boolean;
      "in_app_enabled": boolean;
      "push_consent": boolean;
      "version": number;
    };
    NotificationReadResponse: {
      "id": string;
      "unread": boolean;
    };
    OnboardingDraftCreateRequest: {
      "mode"?: string;
      "template_version_id"?: string | null;
      "current_step"?: number;
      "payload"?: Record<string, unknown>;
    };
    OnboardingDraftDTO: {
      "id": string;
      "mode": string;
      "template_version_id": string | null;
      "current_step": number;
      "status": string;
      "payload": Record<string, unknown>;
      "submitted_employee_id"?: string | null;
      "version": number;
      "updated_at"?: string;
    };
    OnboardingDraftListResponse: {
      "items": (components["schemas"]["OnboardingDraftDTO"])[];
      "next_cursor": string | null;
    };
    OnboardingDraftPatchRequest: {
      "mode"?: string;
      "current_step"?: number;
      "status"?: string;
      "payload"?: Record<string, unknown>;
    };
    OnboardingDraftSubmitRequest: {
      "send_invite"?: boolean;
    };
    OnboardingDraftSubmitResponse: {
      "employee_id": string;
      "draft_id": string;
      "employee_number": string;
      "work_email": string;
      "invite_id": string | null;
      "status": string;
    };
    OnboardingTemplateListResponse: {
      "items": (Record<string, unknown>)[];
      "next_cursor": string | null;
    };
    OrgConfigSettingsPayload: {
      "display_name": string;
      "timezone": string;
      "attendance_punch_mode": "two_punch" | "four_punch";
      "brand_primary_color": string;
      "brand_accent_color": string;
      "enabled_modules": (string)[];
    };
    OrgContextResponse: {
      "org_id": string;
      "membership_id": string;
      "is_org_admin": boolean;
      "capabilities": Record<string, components["schemas"]["Scope"]>;
      "delegation_ceilings": Record<string, components["schemas"]["Scope"]>;
      "team_ids": (string)[];
      "junior_membership_ids": (string)[];
      "enabled_modules": (string)[];
      "config_revision": components["schemas"]["ActiveConfigRevision"] | null;
    };
    OrgUnitsResponse: {
      "departments": ({
        "id": string;
        "name": string;
        "code": string;
      })[];
      "teams": ({
        "id": string;
        "name": string;
        "department_id": string | null;
      })[];
    };
    PasswordResetConfirmPayload: {
      "token": string;
      "new_password": string;
    };
    PasswordResetRequestPayload: {
      "email": string;
    };
    PublishConfigRevisionRequest: {
      "effective_date": string;
    };
    PublishReviewRequest: {
      "public_summary"?: string;
      "private_calibration_note"?: string;
      "rating_label"?: string;
      "overall_score"?: string | number | null;
    };
    ReadinessResponse: {
      "status": string;
      "checks": Record<string, string>;
    };
    RecipientDTO: {
      "membership_id": string;
      "full_name": string;
      "email": string;
      "is_self": boolean;
    };
    RecipientListResponse: {
      "items": (components["schemas"]["RecipientDTO"])[];
      "next_cursor": string | null;
    };
    RecordPunchRequest: {
      "employee_id"?: string | null;
      "shift_id"?: string | null;
      "kind": "check_in" | "break_start" | "break_end" | "check_out";
      "recorded_at"?: string | null;
      "note"?: string;
    };
    RecordPunchResponse: {
      "id": string;
      "kind": string;
      "recorded_at": string;
      "work_date": string;
      "attendance_day_id": string;
      "worked_minutes": number;
      "status": string;
    };
    ReplyInboxThreadRequest: {
      "body": string;
    };
    ReviewAnswerDTO: {
      "id": string;
      "assignment_id": string;
      "reviewer_stage": string;
      "author_name": string;
      "scores": Record<string, unknown>;
      "shared_comment": string;
      "private_comment"?: string | null;
      "is_draft": boolean;
      "submitted_at"?: string | null;
      "version": number;
    };
    ReviewAssignmentDTO: {
      "id": string;
      "review_id"?: string | null;
      "cycle_id"?: string;
      "cycle_name"?: string;
      "subject_employee_id"?: string;
      "subject_name"?: string;
      "subject_employee_number"?: string;
      "reviewer_membership_id"?: string;
      "reviewer_name"?: string;
      "reviewer_stage"?: string;
      "status": string;
      "due_on"?: string | null;
      "version": number;
    };
    ReviewAssignmentListResponse: {
      "items": (components["schemas"]["ReviewAssignmentDTO"])[];
      "next_cursor": string | null;
    };
    ReviewCycleDTO: {
      "id": string;
      "name": string;
      "period_kind": "monthly" | "quarterly" | "annual";
      "period_label": string;
      "starts_on": string;
      "ends_on": string;
      "status": "draft" | "active" | "closed";
      "version": number;
    };
    ReviewCycleListResponse: {
      "items": (components["schemas"]["ReviewCycleDTO"])[];
      "next_cursor": string | null;
    };
    ReviewDetailDTO: unknown;
    ReviewListResponse: {
      "items": (components["schemas"]["ReviewRecordDTO"])[];
      "summary": {
        "total": number;
        "published_count": number;
        "pending_count": number;
        "avg_score": string;
        "teamwork_avg": string;
        "quality_avg": string;
        "problem_solving_avg": string;
        "time_management_avg": string;
      };
      "next_cursor": string | null;
    };
    ReviewRecordDTO: {
      "id": string;
      "cycle_id"?: string;
      "cycle_name"?: string;
      "period_kind"?: string;
      "period_label"?: string;
      "employee_id"?: string;
      "employee_name"?: string;
      "employee_number"?: string;
      "job_title"?: string;
      "department_name"?: string;
      "is_self"?: boolean;
      "status": "draft" | "submitted" | "published";
      "overall_score"?: string | null;
      "rating_label"?: string;
      "teamwork_score"?: string | null;
      "quality_score"?: string | null;
      "problem_solving_score"?: string | null;
      "time_management_score"?: string | null;
      "public_summary"?: string;
      "private_calibration_note"?: string | null;
      "published_at"?: string | null;
      "version": number;
    };
    RevokeGrantRequest: {
      "kind": "role" | "capability";
    };
    RoleTemplateItem: {
      "template_id": string;
      "slug": string;
      "name": string;
      "is_system": boolean;
      "parent_template_id": string | null;
      "version_id": string;
      "version_number": number;
      "capabilities": Record<string, components["schemas"]["Scope"]>;
      "delegation_ceiling": Record<string, components["schemas"]["Scope"]>;
    };
    RoleTemplateListResponse: {
      "items": (components["schemas"]["RoleTemplateItem"])[];
      "next_cursor": string | null;
    };
    RotateSessionResponse: {
      "session_id": string;
      "rotated": boolean;
    };
    RsvpCalendarEventRequest: {
      "rsvp_status": "accepted" | "declined" | "tentative";
    };
    RsvpResponse: {
      "event_id": string;
      "rsvp_status": string;
    };
    ScanCallbackRequest: {
      "verdict": "clean" | "infected";
      "scanner_engine"?: string;
      "signature_name"?: string;
    };
    ScanCallbackResponse: {
      "file_id": string;
      "status": string;
    };
    Scope: "self" | "assigned_juniors" | "team" | "org";
    SessionInfoDTO: {
      "id": string;
      "active_org_id": string | null;
      "expires_at": string;
      "last_seen_at": string;
      "created_at": string;
      "is_current": boolean;
    };
    SessionListResponse: {
      "items": (components["schemas"]["SessionInfoDTO"])[];
      "next_cursor": string | null;
    };
    ShiftAssignmentResponse: {
      "assignment_id": string;
      "employee_id": string;
      "shift_version_id": string;
      "effective_from": string;
    };
    ShiftDTO: {
      "id": string;
      "code": string;
      "name": string;
      "version_number": number;
      "timezone": string;
      "start_time": string;
      "end_time": string;
      "crosses_midnight": boolean;
      "punch_pattern": string;
      "grace_minutes": number;
      "break_minutes": number;
      "status": string;
    };
    ShiftListResponse: {
      "items": (components["schemas"]["ShiftDTO"])[];
      "next_cursor": string | null;
    };
    StageEventDTO: {
      "id": string;
      "from_stage": string;
      "to_stage": string;
      "actor_membership_id": string;
      "reason": string;
      "created_at": string;
    };
    StepUpPayload: {
      "code": string;
    };
    StepUpResponse: {
      "step_up_verified": boolean;
    };
    SubmitCorrectionRequest: {
      "attendance_day_id"?: string | null;
      "work_date"?: string | null;
      "requested_check_in_at"?: string | null;
      "requested_check_out_at"?: string | null;
      "reason": string;
    };
    SwitchOrgRequest: {
      "org_id": string;
    };
    SwitchOrgResponse: {
      "active_org_id": string;
    };
    TaskCreateResponse: {
      "id": string;
      "title": string;
      "assignee_membership_id": string;
      "status": string;
      "version": number;
    };
    TaskDTO: {
      "id": string;
      "creator_membership_id": string;
      "assignee_membership_id": string;
      "assignee_name": string;
      "team_id": string | null;
      "title": string;
      "description": string;
      "priority": string;
      "status": string;
      "due_date"?: string | null;
      "version": number;
      "created_at": string;
    };
    TaskListResponse: {
      "items": (components["schemas"]["TaskDTO"])[];
      "next_cursor": string | null;
    };
    TaskUpdateResponse: {
      "id": string;
      "version": number;
    };
    TransitionJobOpeningRequest: {
      "action": "open" | "pause" | "close" | "reopen";
      "reason"?: string;
    };
    TransitionReviewCycleRequest: {
      "action": "activate" | "close";
    };
    UpdateConfigRevisionRequest: {
      "settings_payload": components["schemas"]["OrgConfigSettingsPayload"];
      "effective_date"?: string | null;
    };
    UpdateInterviewRequest: {
      "title"?: string;
      "starts_at"?: string;
      "ends_at"?: string;
      "location"?: string;
      "meeting_link"?: string;
      "status"?: string;
      "notes"?: string;
    };
    UpdateJobOpeningRequest: {
      "title"?: string;
      "department_id"?: string | null;
      "department_name"?: string;
      "team_id"?: string | null;
      "work_model"?: string;
      "employment_type"?: string;
      "location"?: string;
      "headcount"?: number;
      "salary_min"?: string | number | null;
      "salary_max"?: string | number | null;
      "description"?: string;
    };
    UpdateNotificationPreferenceRequest: {
      "frequency"?: "immediate" | "daily" | "weekly" | null;
      "email_leave"?: boolean | null;
      "email_attendance"?: boolean | null;
      "email_documents"?: boolean | null;
      "email_messages"?: boolean | null;
      "in_app_enabled"?: boolean | null;
      "push_consent"?: boolean | null;
    };
    UpdateOwnContactRequest: {
      "preferred_name"?: string;
      "personal_email"?: string;
      "phone"?: string;
      "alternate_phone"?: string;
      "residential_address"?: string;
      "city"?: string;
      "country"?: string;
      "emergency_contact_name"?: string;
      "emergency_contact_phone"?: string;
      "emergency_contact_relation"?: string;
      "social_linkedin"?: string;
      "social_x"?: string;
      "dob"?: string | null;
      "gender"?: string;
    };
    UpdateOwnContactResponse: {
      "employee_id": string;
      "version": number;
      "updated": (string)[];
    };
    UpdateTaskRequest: {
      "title"?: string | null;
      "description"?: string | null;
      "priority"?: "low" | "medium" | "high" | "urgent" | null;
      "status"?: "open" | "in_progress" | "completed" | "cancelled" | null;
      "due_date"?: string | null;
    };
    UploadContentResponse: {
      "file_id": string;
      "status": string;
      "sha256_hex": string;
    };
    UpsertReviewAnswerRequest: {
      "assignment_id": string;
      "scores": {
        "teamwork": string | number;
        "quality": string | number;
        "problem_solving": string | number;
        "time_management": string | number;
      };
      "shared_comment"?: string;
      "private_comment"?: string;
      "is_draft"?: boolean;
    };
    UserSummaryDTO: {
      "id": string;
      "email": string;
      "full_name": string;
      "mfa_enabled": boolean;
    };
  };
}

export interface paths {
    "/auth/csrf": {
      get: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["CsrfTokenResponse"];
        };
      };
    };
    "/auth/invitations/accept": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: components["schemas"]["InvitationAcceptPayload"];
        responses: {
          "201": components["schemas"]["AuthSessionResponse"];
        };
      };
    };
    "/auth/login": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: components["schemas"]["LoginRequest"];
        responses: {
          "200": components["schemas"]["AuthSessionResponse"];
        };
      };
    };
    "/auth/logout": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "204": void;
        };
      };
    };
    "/auth/mfa/disable": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["MfaStatusResponse"];
        };
      };
    };
    "/auth/mfa/enable": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: components["schemas"]["MfaEnablePayload"];
        responses: {
          "200": components["schemas"]["MfaStatusResponse"];
        };
      };
    };
    "/auth/mfa/setup": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["MfaSetupResponse"];
        };
      };
    };
    "/auth/password-reset-requests": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: components["schemas"]["PasswordResetRequestPayload"];
        responses: {
          "202": components["schemas"]["AcceptedMessageResponse"];
        };
      };
    };
    "/auth/password-resets": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: components["schemas"]["PasswordResetConfirmPayload"];
        responses: {
          "204": void;
        };
      };
    };
    "/auth/session": {
      get: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["AuthSessionStatusResponse"];
        };
      };
    };
    "/auth/sessions": {
      get: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["SessionListResponse"];
        };
      };
    };
    "/auth/sessions/{session_id}/revoke": {
      post: {
        pathParams: { session_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "204": void;
        };
      };
    };
    "/auth/sessions/revoke-all": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "204": void;
        };
      };
    };
    "/auth/sessions/rotate": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["RotateSessionResponse"];
        };
      };
    };
    "/auth/step-up": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: components["schemas"]["StepUpPayload"];
        responses: {
          "200": components["schemas"]["StepUpResponse"];
        };
      };
    };
    "/auth/switch-org": {
      post: {
        pathParams: never;
        queryParams: never;
        requestBody: components["schemas"]["SwitchOrgRequest"];
        responses: {
          "200": components["schemas"]["SwitchOrgResponse"];
        };
      };
    };
    "/health/live": {
      get: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["LivenessResponse"];
        };
      };
    };
    "/health/ready": {
      get: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["ReadinessResponse"];
        };
      };
    };
    "/me": {
      get: {
        pathParams: never;
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["MeResponse"];
        };
      };
    };
    "/orgs/{org_id}/attendance/corrections": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["AttendanceCorrectionListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["SubmitCorrectionRequest"];
        responses: {
          "201": components["schemas"]["AttendanceCorrectionCreateResponse"];
        };
      };
    };
    "/orgs/{org_id}/attendance/corrections/{corr_id}/decisions": {
      post: {
        pathParams: { org_id: string; corr_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CorrectionDecisionRequest"];
        responses: {
          "200": components["schemas"]["CorrectionDecisionResponse"];
        };
      };
    };
    "/orgs/{org_id}/attendance/days": {
      get: {
        pathParams: { org_id: string };
        queryParams: { from?: string; to?: string; status?: string; q?: string; limit?: number };
        requestBody: never;
        responses: {
          "200": components["schemas"]["AttendanceDayListResponse"];
        };
      };
    };
    "/orgs/{org_id}/attendance/punches": {
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["RecordPunchRequest"];
        responses: {
          "200": components["schemas"]["RecordPunchResponse"];
          "201": components["schemas"]["RecordPunchResponse"];
        };
      };
    };
    "/orgs/{org_id}/audit/events": {
      get: {
        pathParams: { org_id: string };
        queryParams: { limit?: number; cursor?: string };
        requestBody: never;
        responses: {
          "200": components["schemas"]["AdminAuditListResponse"];
        };
      };
    };
    "/orgs/{org_id}/calendar/events": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["CalendarEventListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateCalendarEventRequest"];
        responses: {
          "201": components["schemas"]["CalendarEventCreateResponse"];
        };
      };
    };
    "/orgs/{org_id}/calendar/events/{event_id}/rsvp": {
      post: {
        pathParams: { org_id: string; event_id: string };
        queryParams: never;
        requestBody: components["schemas"]["RsvpCalendarEventRequest"];
        responses: {
          "200": components["schemas"]["RsvpResponse"];
        };
      };
    };
    "/orgs/{org_id}/context": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["OrgContextResponse"];
        };
      };
    };
    "/orgs/{org_id}/dashboard": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["DashboardSummaryResponse"];
        };
      };
    };
    "/orgs/{org_id}/documents": {
      get: {
        pathParams: { org_id: string };
        queryParams: { employee_id?: string };
        requestBody: never;
        responses: {
          "200": components["schemas"]["DocumentListResponse"];
        };
      };
    };
    "/orgs/{org_id}/documents/{document_id}": {
      delete: {
        pathParams: { org_id: string; document_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "204": void;
        };
      };
    };
    "/orgs/{org_id}/documents/{document_id}/content": {
      get: {
        pathParams: { org_id: string; document_id: string };
        queryParams: { token: string };
        requestBody: never;
        responses: {
          "200": void;
        };
      };
    };
    "/orgs/{org_id}/documents/{document_id}/download": {
      get: {
        pathParams: { org_id: string; document_id: string };
        queryParams: { ttl?: number };
        requestBody: never;
        responses: {
          "200": components["schemas"]["DownloadUrlResponse"];
        };
      };
    };
    "/orgs/{org_id}/employees": {
      get: {
        pathParams: { org_id: string };
        queryParams: { search?: string; status?: string; department_id?: string; team_id?: string; work_model?: string; limit?: number; cursor?: string };
        requestBody: never;
        responses: {
          "200": components["schemas"]["DirectoryListResponse"];
        };
      };
    };
    "/orgs/{org_id}/employees/{employee_id}": {
      get: {
        pathParams: { org_id: string; employee_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["EmployeeDetailResponse"];
        };
      };
    };
    "/orgs/{org_id}/employees/{employee_id}/assignments": {
      post: {
        pathParams: { org_id: string; employee_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateEmploymentAssignmentRequest"];
        responses: {
          "201": components["schemas"]["CreateEmploymentAssignmentResponse"];
        };
      };
    };
    "/orgs/{org_id}/files/uploads": {
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["InitiateUploadRequest"];
        responses: {
          "201": components["schemas"]["InitiateUploadResponse"];
        };
      };
    };
    "/orgs/{org_id}/files/uploads/{file_id}/complete": {
      post: {
        pathParams: { org_id: string; file_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CompleteUploadRequest"];
        responses: {
          "202": components["schemas"]["CompleteUploadResponse"];
        };
      };
    };
    "/orgs/{org_id}/files/uploads/{file_id}/content": {
      put: {
        pathParams: { org_id: string; file_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["UploadContentResponse"];
        };
      };
    };
    "/orgs/{org_id}/files/uploads/{file_id}/scan-result": {
      post: {
        pathParams: { org_id: string; file_id: string };
        queryParams: never;
        requestBody: components["schemas"]["ScanCallbackRequest"];
        responses: {
          "200": components["schemas"]["ScanCallbackResponse"];
        };
      };
    };
    "/orgs/{org_id}/inbox/threads": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["InboxThreadListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateInboxThreadRequest"];
        responses: {
          "201": components["schemas"]["CreateInboxThreadResponse"];
        };
      };
    };
    "/orgs/{org_id}/inbox/threads/{thread_id}": {
      get: {
        pathParams: { org_id: string; thread_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["InboxThreadDetailResponse"];
        };
      };
      post: {
        pathParams: { org_id: string; thread_id: string };
        queryParams: never;
        requestBody: components["schemas"]["ReplyInboxThreadRequest"];
        responses: {
          "201": components["schemas"]["InboxThreadDetailResponse"];
        };
      };
    };
    "/orgs/{org_id}/inbox/threads/{thread_id}/read": {
      post: {
        pathParams: { org_id: string; thread_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["InboxThreadDetailResponse"];
        };
      };
    };
    "/orgs/{org_id}/jobs/{job_id}": {
      get: {
        pathParams: { org_id: string; job_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["JobStatusResponse"];
        };
      };
    };
    "/orgs/{org_id}/leave/accruals": {
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["AccrueLeaveRequest"];
        responses: {
          "200": components["schemas"]["AccrueLeaveResponse"];
          "201": components["schemas"]["AccrueLeaveResponse"];
        };
      };
    };
    "/orgs/{org_id}/leave/balances": {
      get: {
        pathParams: { org_id: string };
        queryParams: { employee_id?: string };
        requestBody: never;
        responses: {
          "200": components["schemas"]["LeaveBalancesResponse"];
        };
      };
    };
    "/orgs/{org_id}/leave/policies": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["LeavePolicyListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateLeavePolicyRequest"];
        responses: {
          "201": components["schemas"]["LeavePolicyDTO"];
        };
      };
    };
    "/orgs/{org_id}/leave/requests": {
      get: {
        pathParams: { org_id: string };
        queryParams: { status?: string; q?: string; limit?: number };
        requestBody: never;
        responses: {
          "200": components["schemas"]["LeaveRequestListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateLeaveRequest"];
        responses: {
          "200": components["schemas"]["LeaveRequestCreateResponse"];
          "201": components["schemas"]["LeaveRequestCreateResponse"];
        };
      };
    };
    "/orgs/{org_id}/leave/requests/{req_id}/decisions": {
      post: {
        pathParams: { org_id: string; req_id: string };
        queryParams: never;
        requestBody: components["schemas"]["LeaveDecisionRequest"];
        responses: {
          "200": components["schemas"]["LeaveDecisionResponse"];
        };
      };
    };
    "/orgs/{org_id}/me/profile": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["EmployeeDetailResponse"];
        };
      };
    };
    "/orgs/{org_id}/me/profile/contact": {
      patch: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["UpdateOwnContactRequest"];
        responses: {
          "200": components["schemas"]["UpdateOwnContactResponse"];
        };
      };
    };
    "/orgs/{org_id}/notification-preferences": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["NotificationPreferenceDTO"];
        };
      };
      patch: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["UpdateNotificationPreferenceRequest"];
        responses: {
          "200": components["schemas"]["NotificationPreferenceDTO"];
        };
      };
    };
    "/orgs/{org_id}/notifications": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["NotificationListResponse"];
        };
      };
    };
    "/orgs/{org_id}/notifications/{notif_id}/read": {
      post: {
        pathParams: { org_id: string; notif_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["NotificationReadResponse"];
        };
      };
    };
    "/orgs/{org_id}/onboarding/drafts": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["OnboardingDraftListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["OnboardingDraftCreateRequest"];
        responses: {
          "201": components["schemas"]["OnboardingDraftDTO"];
        };
      };
    };
    "/orgs/{org_id}/onboarding/drafts/{draft_id}": {
      get: {
        pathParams: { org_id: string; draft_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["OnboardingDraftDTO"];
        };
      };
      patch: {
        pathParams: { org_id: string; draft_id: string };
        queryParams: never;
        requestBody: components["schemas"]["OnboardingDraftPatchRequest"];
        responses: {
          "200": components["schemas"]["OnboardingDraftDTO"];
        };
      };
      delete: {
        pathParams: { org_id: string; draft_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "204": void;
        };
      };
    };
    "/orgs/{org_id}/onboarding/drafts/{draft_id}/submit": {
      post: {
        pathParams: { org_id: string; draft_id: string };
        queryParams: never;
        requestBody: components["schemas"]["OnboardingDraftSubmitRequest"];
        responses: {
          "201": components["schemas"]["OnboardingDraftSubmitResponse"];
        };
      };
    };
    "/orgs/{org_id}/onboarding/imports": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["ImportBatchListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateImportBatchRequest"];
        responses: {
          "201": components["schemas"]["ImportBatchResponse"];
        };
      };
    };
    "/orgs/{org_id}/onboarding/imports/{batch_id}": {
      get: {
        pathParams: { org_id: string; batch_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["ImportBatchResponse"];
        };
      };
    };
    "/orgs/{org_id}/onboarding/imports/{batch_id}/commit": {
      post: {
        pathParams: { org_id: string; batch_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CommitImportBatchRequest"];
        responses: {
          "200": components["schemas"]["CommitImportBatchResponse"];
        };
      };
    };
    "/orgs/{org_id}/onboarding/templates": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["OnboardingTemplateListResponse"];
        };
      };
    };
    "/orgs/{org_id}/org-units": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["OrgUnitsResponse"];
        };
      };
    };
    "/orgs/{org_id}/performance/assignments": {
      get: {
        pathParams: { org_id: string };
        queryParams: { cycle_id?: string };
        requestBody: never;
        responses: {
          "200": components["schemas"]["ReviewAssignmentListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateReviewAssignmentRequest"];
        responses: {
          "201": components["schemas"]["ReviewAssignmentDTO"];
        };
      };
    };
    "/orgs/{org_id}/performance/assignments/{assignment_id}/revoke": {
      post: {
        pathParams: { org_id: string; assignment_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["ReviewAssignmentDTO"];
        };
      };
    };
    "/orgs/{org_id}/performance/cycles": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["ReviewCycleListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateReviewCycleRequest"];
        responses: {
          "201": components["schemas"]["ReviewCycleDTO"];
        };
      };
    };
    "/orgs/{org_id}/performance/cycles/{cycle_id}/transition": {
      post: {
        pathParams: { org_id: string; cycle_id: string };
        queryParams: never;
        requestBody: components["schemas"]["TransitionReviewCycleRequest"];
        responses: {
          "200": components["schemas"]["ReviewCycleDTO"];
        };
      };
    };
    "/orgs/{org_id}/performance/reviews": {
      get: {
        pathParams: { org_id: string };
        queryParams: { cycle_id?: string; status?: string; q?: string };
        requestBody: never;
        responses: {
          "200": components["schemas"]["ReviewListResponse"];
        };
      };
    };
    "/orgs/{org_id}/performance/reviews/{review_id}": {
      get: {
        pathParams: { org_id: string; review_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["ReviewDetailDTO"];
        };
      };
    };
    "/orgs/{org_id}/performance/reviews/{review_id}/answers": {
      post: {
        pathParams: { org_id: string; review_id: string };
        queryParams: never;
        requestBody: components["schemas"]["UpsertReviewAnswerRequest"];
        responses: {
          "200": Record<string, unknown>;
        };
      };
    };
    "/orgs/{org_id}/performance/reviews/{review_id}/publish": {
      post: {
        pathParams: { org_id: string; review_id: string };
        queryParams: never;
        requestBody: components["schemas"]["PublishReviewRequest"];
        responses: {
          "200": components["schemas"]["ReviewRecordDTO"];
        };
      };
    };
    "/orgs/{org_id}/policies/acknowledgments": {
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["AcknowledgePolicyRequest"];
        responses: {
          "201": components["schemas"]["AcknowledgePolicyResponse"];
        };
      };
    };
    "/orgs/{org_id}/recipients": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["RecipientListResponse"];
        };
      };
    };
    "/orgs/{org_id}/recruitment/applications": {
      get: {
        pathParams: { org_id: string };
        queryParams: { job_opening_id?: string; stage?: string; q?: string };
        requestBody: never;
        responses: {
          "200": components["schemas"]["ApplicationListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateCandidateApplicationRequest"];
        responses: {
          "201": components["schemas"]["ApplicationDTO"];
        };
      };
    };
    "/orgs/{org_id}/recruitment/applications/{application_id}": {
      get: {
        pathParams: { org_id: string; application_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["ApplicationDetailDTO"];
        };
      };
    };
    "/orgs/{org_id}/recruitment/applications/{application_id}/convert-onboarding": {
      post: {
        pathParams: { org_id: string; application_id: string };
        queryParams: never;
        requestBody: components["schemas"]["ConvertCandidateRequest"];
        responses: {
          "200": components["schemas"]["ConvertCandidateResponse"];
          "201": components["schemas"]["ConvertCandidateResponse"];
        };
      };
    };
    "/orgs/{org_id}/recruitment/applications/{application_id}/stage": {
      post: {
        pathParams: { org_id: string; application_id: string };
        queryParams: never;
        requestBody: components["schemas"]["MoveStageRequest"];
        responses: {
          "200": components["schemas"]["ApplicationDTO"];
        };
      };
    };
    "/orgs/{org_id}/recruitment/candidates/{candidate_id}/resume": {
      get: {
        pathParams: { org_id: string; candidate_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": void;
        };
      };
    };
    "/orgs/{org_id}/recruitment/interviews": {
      get: {
        pathParams: { org_id: string };
        queryParams: { application_id?: string };
        requestBody: never;
        responses: {
          "200": components["schemas"]["InterviewListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateInterviewRequest"];
        responses: {
          "201": components["schemas"]["InterviewDTO"];
        };
      };
    };
    "/orgs/{org_id}/recruitment/interviews/{interview_id}": {
      patch: {
        pathParams: { org_id: string; interview_id: string };
        queryParams: never;
        requestBody: components["schemas"]["UpdateInterviewRequest"];
        responses: {
          "200": components["schemas"]["InterviewDTO"];
        };
      };
    };
    "/orgs/{org_id}/recruitment/interviews/{interview_id}/feedback": {
      post: {
        pathParams: { org_id: string; interview_id: string };
        queryParams: never;
        requestBody: components["schemas"]["InterviewFeedbackRequest"];
        responses: {
          "200": Record<string, unknown>;
        };
      };
    };
    "/orgs/{org_id}/recruitment/jobs": {
      get: {
        pathParams: { org_id: string };
        queryParams: { status?: string };
        requestBody: never;
        responses: {
          "200": components["schemas"]["JobOpeningListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateJobOpeningRequest"];
        responses: {
          "201": components["schemas"]["JobOpeningDTO"];
        };
      };
    };
    "/orgs/{org_id}/recruitment/jobs/{job_id}": {
      get: {
        pathParams: { org_id: string; job_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["JobOpeningDTO"];
        };
      };
      patch: {
        pathParams: { org_id: string; job_id: string };
        queryParams: never;
        requestBody: components["schemas"]["UpdateJobOpeningRequest"];
        responses: {
          "200": components["schemas"]["JobOpeningDTO"];
        };
      };
    };
    "/orgs/{org_id}/recruitment/jobs/{job_id}/transitions": {
      post: {
        pathParams: { org_id: string; job_id: string };
        queryParams: never;
        requestBody: components["schemas"]["TransitionJobOpeningRequest"];
        responses: {
          "200": components["schemas"]["JobOpeningDTO"];
        };
      };
    };
    "/orgs/{org_id}/settings/config-revisions": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["ConfigRevisionListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateConfigRevisionRequest"];
        responses: {
          "201": components["schemas"]["ConfigRevisionSummary"];
        };
      };
    };
    "/orgs/{org_id}/settings/config-revisions/{rev_id}": {
      patch: {
        pathParams: { org_id: string; rev_id: string };
        queryParams: never;
        requestBody: components["schemas"]["UpdateConfigRevisionRequest"];
        responses: {
          "200": components["schemas"]["ConfigRevisionSummary"];
        };
      };
    };
    "/orgs/{org_id}/settings/config-revisions/{rev_id}/publish": {
      post: {
        pathParams: { org_id: string; rev_id: string };
        queryParams: never;
        requestBody: components["schemas"]["PublishConfigRevisionRequest"];
        responses: {
          "200": components["schemas"]["ConfigRevisionSummary"];
        };
      };
    };
    "/orgs/{org_id}/settings/grants": {
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["AssignGrantRequest"];
        responses: {
          "201": components["schemas"]["AssignGrantResponse"];
        };
      };
    };
    "/orgs/{org_id}/settings/grants/{grant_id}/revoke": {
      post: {
        pathParams: { org_id: string; grant_id: string };
        queryParams: never;
        requestBody: components["schemas"]["RevokeGrantRequest"];
        responses: {
          "204": void;
        };
      };
    };
    "/orgs/{org_id}/settings/roles": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["RoleTemplateListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateCustomRoleRequest"];
        responses: {
          "201": components["schemas"]["CreateCustomRoleResponse"];
        };
      };
    };
    "/orgs/{org_id}/tasks": {
      get: {
        pathParams: { org_id: string };
        queryParams: { status?: string };
        requestBody: never;
        responses: {
          "200": components["schemas"]["TaskListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateTaskRequest"];
        responses: {
          "201": components["schemas"]["TaskCreateResponse"];
        };
      };
    };
    "/orgs/{org_id}/tasks/{task_id}": {
      patch: {
        pathParams: { org_id: string; task_id: string };
        queryParams: never;
        requestBody: components["schemas"]["UpdateTaskRequest"];
        responses: {
          "200": components["schemas"]["TaskUpdateResponse"];
        };
      };
    };
    "/orgs/{org_id}/time/holidays": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["HolidayListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateHolidayRequest"];
        responses: {
          "201": components["schemas"]["HolidayDTO"];
        };
      };
    };
    "/orgs/{org_id}/time/shifts": {
      get: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: never;
        responses: {
          "200": components["schemas"]["ShiftListResponse"];
        };
      };
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["CreateShiftRequest"];
        responses: {
          "201": components["schemas"]["ShiftDTO"];
        };
      };
    };
    "/orgs/{org_id}/time/shifts/assign": {
      post: {
        pathParams: { org_id: string };
        queryParams: never;
        requestBody: components["schemas"]["AssignShiftRequest"];
        responses: {
          "201": components["schemas"]["ShiftAssignmentResponse"];
        };
      };
    };
    "/orgs/{org_id}/workflows/{req_id}/decisions": {
      post: {
        pathParams: { org_id: string; req_id: string };
        queryParams: never;
        requestBody: components["schemas"]["LeaveDecisionRequest"];
        responses: {
          "200": components["schemas"]["LeaveDecisionResponse"];
        };
      };
    };
}
