"""Migration models for shifts, holidays, punches, attendance, corrections, and leave."""

from __future__ import annotations

import uuid

from django.db import models


class ShiftVersion(models.Model):
    """Versioned shift template supporting local wall-clock times, IANA zones, and overnight."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    code = models.CharField(max_length=64)
    name = models.CharField(max_length=120)
    version_number = models.IntegerField(default=1)
    timezone = models.CharField(max_length=64, default="UTC")
    start_time = models.TimeField()
    end_time = models.TimeField()
    crosses_midnight = models.BooleanField(default=False)
    punch_pattern = models.CharField(max_length=16, default="two_punch")
    grace_minutes = models.IntegerField(default=10)
    break_minutes = models.IntegerField(default=0)
    status = models.CharField(max_length=16, default="active")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "time_shift_version"


class ShiftAssignment(models.Model):
    """Effective-dated shift assignment for an employee."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    shift_version_id = models.UUIDField()
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    created_by_membership_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "time_shift_assignment"


class HolidayCalendar(models.Model):
    """Organization-scoped holiday calendar dates."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    holiday_date = models.DateField()
    name = models.CharField(max_length=160)
    holiday_kind = models.CharField(max_length=32, default="public")
    location_code = models.CharField(max_length=64, blank=True, default="")
    is_paid = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "time_holiday_calendar"


class PunchEvent(models.Model):
    """Append-only durable punch ledger entry."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    shift_version_id = models.UUIDField()
    attendance_day_id = models.UUIDField()
    work_date = models.DateField()
    kind = models.CharField(max_length=24)
    recorded_at = models.DateTimeField()
    timezone = models.CharField(max_length=64, default="UTC")
    source = models.CharField(max_length=24, default="web")
    note = models.CharField(max_length=255, blank=True, default="")
    created_by_membership_id = models.UUIDField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "time_punch_event"


class AttendanceDay(models.Model):
    """Materialized attendance summary unique per (org_id, employee_id, work_date)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    work_date = models.DateField()
    shift_version_id = models.UUIDField(null=True, blank=True)
    timezone = models.CharField(max_length=64, default="UTC")
    first_check_in_at = models.DateTimeField(null=True, blank=True)
    break_start_at = models.DateTimeField(null=True, blank=True)
    break_end_at = models.DateTimeField(null=True, blank=True)
    last_check_out_at = models.DateTimeField(null=True, blank=True)
    worked_minutes = models.IntegerField(default=0)
    status = models.CharField(max_length=24, default="present")
    late_minutes = models.IntegerField(default=0)
    overtime_minutes = models.IntegerField(default=0)
    version = models.IntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "time_attendance_day"


class AttendanceCorrection(models.Model):
    """Correction request with team lead and optional HR review lineage."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    requester_membership_id = models.UUIDField()
    attendance_day_id = models.UUIDField()
    work_date = models.DateField()
    requested_check_in_at = models.DateTimeField(null=True, blank=True)
    requested_check_out_at = models.DateTimeField(null=True, blank=True)
    reason = models.TextField()
    status = models.CharField(max_length=24, default="pending_lead")
    lead_reviewer_membership_id = models.UUIDField(null=True, blank=True)
    lead_reviewed_at = models.DateTimeField(null=True, blank=True)
    hr_reviewer_membership_id = models.UUIDField(null=True, blank=True)
    hr_reviewed_at = models.DateTimeField(null=True, blank=True)
    decision_note = models.TextField(blank=True, default="")
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "time_attendance_correction"


class LeavePolicyVersion(models.Model):
    """Versioned leave policy defining allowance, carry-over, and accrual rules."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    leave_type = models.CharField(max_length=40)
    name = models.CharField(max_length=120)
    version_number = models.IntegerField(default=1)
    annual_allowance_days = models.DecimalField(max_digits=8, decimal_places=2)
    allow_half_day = models.BooleanField(default=True)
    requires_hr_final = models.BooleanField(default=False)
    status = models.CharField(max_length=16, default="active")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "time_leave_policy_version"


class LeaveRequest(models.Model):
    """Scoped leave request tied to pinned LeavePolicyVersion and balance reservations."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    requester_membership_id = models.UUIDField()
    leave_policy_version_id = models.UUIDField()
    leave_type = models.CharField(max_length=40)
    start_date = models.DateField()
    end_date = models.DateField()
    portion = models.CharField(max_length=16, default="full_day")
    requested_days = models.DecimalField(max_digits=8, decimal_places=2)
    reason = models.TextField(blank=True, default="")
    status = models.CharField(max_length=24, default="pending")
    reviewer_membership_id = models.UUIDField(null=True, blank=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    decision_note = models.TextField(blank=True, default="")
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "time_leave_request"


class LeaveLedgerEntry(models.Model):
    """Append-only leave accrual, reservation, deduction, and reversal ledger."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    leave_type = models.CharField(max_length=40)
    entry_kind = models.CharField(max_length=24)
    delta_days = models.DecimalField(max_digits=8, decimal_places=2)
    source_type = models.CharField(max_length=32)
    source_id = models.CharField(max_length=120)
    note = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "time_leave_ledger_entry"
