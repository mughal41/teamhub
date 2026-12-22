import * as React from "react";
import { 
  ArrowLeft, 
  ChevronRight, 
  Award, 
  TrendingUp, 
  Calendar, 
  Users, 
  CheckCircle2, 
  MapPin, 
  Info,
  Layers,
  Sparkles,
  MessageSquare,
  Bookmark
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../context/AuthContext";
import { fetchPerformanceReviewDetail } from "../../api/hiringReviews";
import { queryKeys } from "../../api/queryKeys";

interface EmployeePerformanceProfileProps {
  employee: {
    name: string;
    id: string;
    role: string;
    subRole: string;
    avatar: string;
    score?: number | null;
    teamwork?: number | null;
    quality?: number | null;
    problem?: number | null;
    time?: number | null;
    profileReviewId?: string;
    reviewId?: string;
    location?: string;
  };
  onBack: () => void;
}

export function EmployeePerformanceProfile({ employee, onBack }: EmployeePerformanceProfileProps) {
  const { user, activeOrgId, isApiMode } = useAuth();
  const orgId = activeOrgId ?? "";
  const actorId = user?.id ?? "";
  const targetReviewId = employee.profileReviewId || employee.reviewId || "";

  const detailQuery = useQuery({
    queryKey: queryKeys.performanceReviewDetail(orgId, actorId, targetReviewId),
    queryFn: () => fetchPerformanceReviewDetail(orgId, targetReviewId),
    enabled: Boolean(isApiMode && orgId && actorId && targetReviewId),
  });

  const detail = detailQuery.data;
  const numericScore =
    detail?.overall_score !== undefined && detail?.overall_score !== null
      ? Number(detail.overall_score)
      : Number(employee.score ?? 0);
  const teamworkVal =
    detail?.teamwork_score !== undefined && detail?.teamwork_score !== null
      ? Number(detail.teamwork_score)
      : Number(employee.teamwork ?? 0);
  const qualityVal =
    detail?.quality_score !== undefined && detail?.quality_score !== null
      ? Number(detail.quality_score)
      : Number(employee.quality ?? 0);
  const problemVal =
    detail?.problem_solving_score !== undefined && detail?.problem_solving_score !== null
      ? Number(detail.problem_solving_score)
      : Number(employee.problem ?? 0);
  const timeVal =
    detail?.time_management_score !== undefined && detail?.time_management_score !== null
      ? Number(detail.time_management_score)
      : Number(employee.time ?? 0);

  // Dynamically compute rating out of 5 based on their 100 pt score scale
  const overallRating = (numericScore / 20).toFixed(1);
  const percentileText = numericScore >= 90 ? "Top 5%" : numericScore >= 80 ? "Top 15%" : "Top 30%";
  const statusBadge =
    detail?.rating_label ||
    (numericScore >= 90 ? "Exceeds Expectations" : numericScore >= 80 ? "Meets All Expectations" : "Fully Achieving");
  const cycleDisplay = detail?.cycle_name || "H1 2026";
  const locationDisplay = employee.location || "Remote / HQ";

  return (
    <div className="space-y-5 sm:space-y-6 animate-fadeIn p-0 sm:p-4 max-w-7xl mx-auto" id="previous-reports-screen">
      {/* Breadcrumb Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#63716E]">
        <span className="hover:text-[#0E4D41] transition-colors cursor-pointer" onClick={onBack}>Dashboard</span>
        <ChevronRight className="h-3 w-3 shrink-0" />
        <span className="hover:text-[#0E4D41] transition-colors cursor-pointer" onClick={onBack}>Performance</span>
        <ChevronRight className="h-3 w-3 shrink-0" />
        <span className="text-[#0E4D41] font-bold">{employee.name}</span>
      </div>

      {/* Profile Header Card */}
      <section className="bg-white border border-[#E5E6E6] rounded-2xl p-4 sm:p-8 flex flex-col md:flex-row gap-5 sm:gap-6 items-start shadow-sm relative overflow-hidden">
        <div className="relative shrink-0 mx-auto md:mx-0">
          <img 
            alt={employee.name} 
            className="w-24 h-24 rounded-2xl object-cover border-2 border-slate-100 shadow-md bg-brand" 
            src={employee.avatar} 
          />
          <div className="absolute -bottom-2 -right-2 bg-[#0E4D41] text-white w-8 h-8 rounded-xl flex items-center justify-center border-4 border-white shadow-sm">
            <CheckCircle2 className="h-4.5 w-4.5 fill-current" />
          </div>
        </div>

        <div className="flex-1 space-y-4 text-center md:text-left w-full">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 mb-1.5">
                <h2 className="font-display text-xl sm:text-3xl font-bold text-[#203430] tracking-tight">{employee.name}</h2>
                <span className="px-3 py-1 bg-[#E4F2D3] text-[#0E4D41] text-[10px] sm:text-[11px] font-bold uppercase tracking-wider rounded-full border border-[#0E4D41]/10">
                  {statusBadge}
                </span>
              </div>
              <p className="text-[#63716E] text-sm font-medium">{employee.role} • {employee.id}</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-6 pt-3 lg:pt-0 border-t border-slate-50 lg:border-t-0 text-left">
              <div>
                <p className="text-[10px] text-[#63716E] font-semibold uppercase tracking-widest mb-1">Department</p>
                <p className="text-[13px] font-bold text-[#203430]">{employee.subRole}</p>
              </div>
              <div>
                <p className="text-[10px] text-[#63716E] font-semibold uppercase tracking-widest mb-1">Location</p>
                <p className="text-[13px] font-bold text-[#203430] whitespace-nowrap">{locationDisplay}</p>
              </div>
              <div>
                <p className="text-[10px] text-[#63716E] font-semibold uppercase tracking-widest mb-1">Cycle</p>
                <p className="text-[13px] font-bold text-[#203430]">{cycleDisplay}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Grid: Snapshot on Left, Competencies on Right */}
      <div className="grid grid-cols-12 gap-6">
        {/* Left Hand: Performance Snapshot (KPIs) */}
        <div className="col-span-12 lg:col-span-4 bg-white border border-[#E5E6E6] rounded-2xl p-4 sm:p-6 space-y-5 sm:space-y-6 flex flex-col shadow-sm">
          <h3 className="font-display text-sm font-bold text-[#203430] flex items-center gap-2 border-b border-slate-50 pb-3">
            <TrendingUp className="text-[#0E4D41] h-5 w-5" />
            Performance Snapshot
          </h3>
          
          <div className="flex-grow space-y-4">
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex flex-col">
              <p className="text-[10px] text-[#63716E] font-semibold uppercase tracking-wide mb-1.5">Overall Rating</p>
              <div className="flex items-baseline gap-1 tabular-nums">
                <span className="font-display text-4xl font-bold text-[#203430]">{overallRating}</span>
                <span className="text-[#63716E] text-sm">/ 5.0</span>
              </div>
              <p className="text-[#0E4D41] font-semibold text-xs mt-2 flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4" />
                +2.4% from last quarter
              </p>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex flex-col">
              <p className="text-[10px] text-[#63716E] font-semibold uppercase tracking-wide mb-1.5">Percentile Rank</p>
              <span className="font-display text-3xl font-bold text-[#0E4D41] tabular-nums">{percentileText}</span>
              <p className="text-[#63716E] text-xs mt-1.5 font-medium">Relative to {employee.subRole} average</p>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center gap-4">
              <div className="w-11 h-11 bg-white border border-[#EBECEB] text-[#0E4D41] rounded-xl flex flex-col items-center justify-center font-bold shrink-0">
                <span className="text-[9px] font-bold leading-none uppercase">SEP</span>
                <span className="text-sm font-bold leading-none mt-1 tabular-nums">14</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#203430] truncate">Annual Appraisal</p>
                <p className="text-[11px] text-[#63716E] font-medium mt-0.5 tabular-nums">24 days remaining</p>
              </div>
            </div>
          </div>

          <button 
            type="button"
            onClick={onBack}
            className="w-full bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#203430] rounded-xl py-3 font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </button>
        </div>

        {/* Right Hand: Competency Matrix (Expanded full row width layout) */}
        <div className="col-span-12 lg:col-span-8 bg-white border border-[#E5E6E6] rounded-2xl p-4 sm:p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-50 pb-4 mb-6">
            <h3 className="font-display text-sm font-bold text-[#203430] flex items-center gap-2">
              <Layers className="text-[#0E4D41] h-5 w-5" />
              Core Competency Matrix
            </h3>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-[#0E4D41]" />
                <span className="text-[#63716E] font-medium">{employee.name}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-3 bg-[#63716E] rounded-full" />
                <span className="text-[#63716E] font-medium">Team Avg</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
            {/* Competency 1 */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-bold items-baseline">
                <span className="text-[#203430] uppercase tracking-wide text-[10px]">Technical Expertise</span>
                <span className="text-[#0E4D41] font-bold tabular-nums">{qualityVal} <span className="text-[#63716E] font-normal">/ 5.0</span></span>
              </div>
              <div className="relative h-2 bg-slate-100 rounded-full w-full overflow-visible">
                <div className="h-full bg-[#0E4D41] rounded-full" style={{ width: `${qualityVal * 20}%` }} />
                <div 
                  className="absolute top-1/2 -translate-y-1/2 w-[2px] h-4 bg-[#63716E] z-10 hover:scale-x-150 transition-transform" 
                  style={{ left: "82%" }} 
                  title="Team Avg: 4.1" 
                />
              </div>
            </div>

            {/* Competency 2 */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-bold items-baseline">
                <span className="text-[#203430] uppercase tracking-wide text-[10px]">Strategic Leadership</span>
                <span className="text-[#0E4D41] font-bold tabular-nums">{((problemVal + qualityVal) / 2).toFixed(1)} <span className="text-[#63716E] font-normal">/ 5.0</span></span>
              </div>
              <div className="relative h-2 bg-slate-100 rounded-full w-full overflow-visible">
                <div className="h-full bg-[#0E4D41] rounded-full" style={{ width: `${((problemVal + qualityVal) / 2) * 20}%` }} />
                <div 
                  className="absolute top-1/2 -translate-y-1/2 w-[2px] h-4 bg-[#63716E] z-10" 
                  style={{ left: "78%" }} 
                  title="Team Avg: 3.9" 
                />
              </div>
            </div>

            {/* Competency 3 */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-bold items-baseline">
                <span className="text-[#203430] uppercase tracking-wide text-[10px]">Stakeholder Management</span>
                <span className="text-[#0E4D41] font-bold tabular-nums">{teamworkVal} <span className="text-[#63716E] font-normal">/ 5.0</span></span>
              </div>
              <div className="relative h-2 bg-slate-100 rounded-full w-full overflow-visible">
                <div className="h-full bg-[#0E4D41] rounded-full" style={{ width: `${teamworkVal * 20}%` }} />
                <div 
                  className="absolute top-1/2 -translate-y-1/2 w-[2px] h-4 bg-[#63716E] z-10" 
                  style={{ left: "85%" }} 
                  title="Team Avg: 4.2" 
                />
              </div>
            </div>

            {/* Competency 4 */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-bold items-baseline">
                <span className="text-[#203430] uppercase tracking-wide text-[10px]">Analytical Thinking</span>
                <span className="text-[#0E4D41] font-bold tabular-nums">{problemVal} <span className="text-[#63716E] font-normal">/ 5.0</span></span>
              </div>
              <div className="relative h-2 bg-slate-100 rounded-full w-full overflow-visible">
                <div className="h-full bg-[#0E4D41] rounded-full" style={{ width: `${problemVal * 20}%` }} />
                <div 
                  className="absolute top-1/2 -translate-y-1/2 w-[2px] h-4 bg-[#63716E] z-10" 
                  style={{ left: "88%" }} 
                  title="Team Avg: 4.4" 
                />
              </div>
            </div>

            {/* Competency 5 */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-bold items-baseline">
                <span className="text-[#203430] uppercase tracking-wide text-[10px]">Adaptability</span>
                <span className="text-[#0E4D41] font-bold tabular-nums">{timeVal} <span className="text-[#63716E] font-normal">/ 5.0</span></span>
              </div>
              <div className="relative h-2 bg-slate-100 rounded-full w-full overflow-visible">
                <div className="h-full bg-[#0E4D41] rounded-full" style={{ width: `${timeVal * 20}%` }} />
                <div 
                  className="absolute top-1/2 -translate-y-1/2 w-[2px] h-4 bg-[#63716E] z-10" 
                  style={{ left: "80%" }} 
                  title="Team Avg: 4.0" 
                />
              </div>
            </div>

            {/* Competency 6 */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-bold items-baseline">
                <span className="text-[#203430] uppercase tracking-wide text-[10px]">Project Execution</span>
                <span className="text-[#0E4D41] font-bold tabular-nums">{((qualityVal + timeVal) / 2).toFixed(1)} <span className="text-[#63716E] font-normal">/ 5.0</span></span>
              </div>
              <div className="relative h-2 bg-slate-100 rounded-full w-full overflow-visible">
                <div className="h-full bg-[#0E4D41] rounded-full" style={{ width: `${((qualityVal + timeVal) / 2) * 20}%` }} />
                <div 
                  className="absolute top-1/2 -translate-y-1/2 w-[2px] h-4 bg-[#63716E] z-10" 
                  style={{ left: "84%" }} 
                  title="Team Avg: 4.2" 
                />
              </div>
            </div>
          </div>

          {/* Expert Quote Summary */}
          <div className="mt-8 p-4 bg-[#F7F9F8] rounded-xl border border-[#EBECEB] flex items-start gap-3">
            <Info className="h-5 w-5 text-[#0E4D41] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-[#203430] leading-relaxed">
              <span className="font-bold text-[#0E4D41]">Analyst Insight:</span>{" "}
              {detail?.public_summary
                ? detail.public_summary
                : `${employee.name}'s performance remains significantly above the peer benchmark in cross-functional coordination. Strategic expansion of direct responsibilities is recommended.`}
            </p>
          </div>
        </div>
      </div>

      {/* Full Rows: 360-Degree Feedback Summary */}
      <section className="bg-white border border-[#E5E6E6] rounded-2xl p-4 sm:p-6 shadow-sm space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-50 pb-3">
          <h3 className="font-display text-sm font-bold text-[#203430] flex items-center gap-2">
            <Users className="text-[#0E4D41] h-5 w-5" />
            360-Degree Feedback Summary
          </h3>
          <span className="text-xs font-bold text-[#0E4D41] hover:underline cursor-pointer">View Detailed Feedbacks</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-slate-50/75 p-4 rounded-xl border border-slate-100 text-center">
            <p className="text-[10px] text-[#63716E] font-semibold uppercase tracking-widest mb-1">Peers Feedback</p>
            <p className="font-display text-2xl font-bold text-[#203430] tabular-nums">4.8 <span className="text-xs font-medium text-[#63716E]">/ 5</span></p>
            <span className="inline-flex mt-1 text-[10px] items-center gap-1 font-bold text-[#0E4D41]">"Highly Reliable"</span>
          </div>

          <div className="bg-slate-50/75 p-4 rounded-xl border border-slate-100 text-center">
            <p className="text-[10px] text-[#63716E] font-semibold uppercase tracking-widest mb-1">Manager Rating</p>
            <p className="font-display text-2xl font-bold text-[#203430] tabular-nums">4.9 <span className="text-xs font-medium text-[#63716E]">/ 5</span></p>
            <span className="inline-flex mt-1 text-[10px] items-center gap-1 font-bold text-[#0E4D41]">"Strategic Asset"</span>
          </div>

          <div className="bg-slate-50/75 p-4 rounded-xl border border-slate-100 text-center">
            <p className="text-[10px] text-[#63716E] font-semibold uppercase tracking-widest mb-1">Direct Reports</p>
            <p className="font-display text-2xl font-bold text-[#203430] tabular-nums">4.6 <span className="text-xs font-medium text-[#63716E]">/ 5</span></p>
            <span className="inline-flex mt-1 text-[10px] items-center gap-1 font-bold text-[#0E4D41]">"Strong Mentor"</span>
          </div>
        </div>

        {/* Detailed peer feedbacks columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          {isApiMode ? (
            (detail?.answers ?? []).length === 0 ? (
              <div className="col-span-full bg-slate-50/40 p-4 rounded-xl border border-slate-100 text-xs text-[#63716E]">
                {detailQuery.isLoading
                  ? "Loading scoped performance feedback..."
                  : "No released feedback comments for this review record."}
              </div>
            ) : (
              (detail?.answers ?? []).map((ans, idx) => (
                <div
                  key={ans.id}
                  className={`bg-slate-50/40 p-4 rounded-xl border border-slate-100/70 border-l-4 ${
                    idx % 2 === 0 ? "border-l-[#0E4D41]" : "border-l-[#A4ACAB]"
                  }`}
                >
                  <div className="flex items-center gap-3 mb-2.5">
                    <div className="w-8 h-8 rounded-full bg-[#E5E6E6] text-[#203430] font-bold text-xs flex items-center justify-center shadow-sm">
                      {ans.author_name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#203430]">{ans.author_name}</p>
                      <p className="text-[10px] text-[#63716E] font-medium leading-none mt-1 capitalize">
                        {ans.reviewer_stage} Reviewer
                      </p>
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-[#63716E] italic leading-relaxed">
                    "{ans.shared_comment || detail?.public_summary || "Scorecard submitted."}"
                  </p>
                </div>
              ))
            )
          ) : (
            <>
              <div className="bg-slate-50/40 p-4 rounded-xl border border-slate-100/70 border-l-4 border-l-[#0E4D41]">
                <div className="flex items-center gap-3 mb-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#E4F2D3] text-[#0E4D41] font-bold text-xs flex items-center justify-center shadow-sm">
                    MT
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#203430]">Marcus Thorne</p>
                    <p className="text-[10px] text-[#63716E] font-medium leading-none mt-1">Marketing Director</p>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-[#63716E] italic leading-relaxed">
                  "{employee.name} consistently delivers excellent product outputs ahead of standard sprint cycles. Her user-centered execution was a key driver of our Q2 accomplishments."
                </p>
              </div>

              <div className="bg-slate-50/40 p-4 rounded-xl border border-slate-100/70 border-l-4 border-l-[#A4ACAB]">
                <div className="flex items-center gap-3 mb-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#E5E6E6] text-[#203430] font-bold text-xs flex items-center justify-center shadow-sm">
                    AL
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#203430]">Aria Lee</p>
                    <p className="text-[10px] text-[#63716E] font-medium leading-none mt-1">Content Strategist</p>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-[#63716E] italic leading-relaxed">
                  "An extremely helpful colleague who always takes the extra minute to advise team members. Her systematic design workflows dramatically upgraded our velocity."
                </p>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
