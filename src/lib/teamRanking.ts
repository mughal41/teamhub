import { AttendanceRecord, Employee } from "./db";

export interface RankedTeamMember {
  id: string;
  name: string;
  role: string;
  dept: string;
  model: string;
  avatar: string;
  score: number;
  quarterScore: number;
  rating: string;
  streakDays: number;
  slaPct: number;
  tasksDone: string;
  highlight: string;
  todayStatus: string;
  checkIn: string;
  checkOut: string;
  kudosCount: number;
  isSelf?: boolean;
}

const MEMBER_METRICS: Record<
  string,
  {
    score: number;
    quarterScore: number;
    rating: string;
    streakDays: number;
    slaPct: number;
    tasksDone: string;
    highlight: string;
    kudosBase: number;
  }
> = {
  "Daniel Cheung": {
    score: 95,
    quarterScore: 94,
    rating: "4.9",
    streakDays: 14,
    slaPct: 99,
    tasksDone: "16/16",
    highlight: "Zero SLA breaches & top compliance quality",
    kudosBase: 12,
  },
  "Mia Torres": {
    score: 93,
    quarterScore: 91,
    rating: "4.8",
    streakDays: 12,
    slaPct: 97,
    tasksDone: "14/15",
    highlight: "Fastest cross-team ticket turnaround",
    kudosBase: 9,
  },
  "Sara Kim": {
    score: 94,
    quarterScore: 93,
    rating: "4.9",
    streakDays: 11,
    slaPct: 98,
    tasksDone: "15/15",
    highlight: "Lead review turnaround < 2 hrs",
    kudosBase: 11,
  },
  "Ethan Ray": {
    score: 90,
    quarterScore: 89,
    rating: "4.7",
    streakDays: 9,
    slaPct: 95,
    tasksDone: "12/13",
    highlight: "Design system v2 & sprint UI handoff",
    kudosBase: 8,
  },
  "Kelvin Yu": {
    score: 88,
    quarterScore: 87,
    rating: "4.6",
    streakDays: 10,
    slaPct: 94,
    tasksDone: "11/12",
    highlight: "Consistent onboarding session delivery",
    kudosBase: 6,
  },
  "Jacob Yuen": {
    score: 79,
    quarterScore: 82,
    rating: "4.2",
    streakDays: 3,
    slaPct: 86,
    tasksDone: "8/11",
    highlight: "Field coverage active · follow-up needed today",
    kudosBase: 4,
  },
};

export function buildRankedMembers(
  names: string[],
  employees: Employee[],
  attendance: AttendanceRecord[],
  kudosOverrides: Record<string, number>,
  selfName?: string
): RankedTeamMember[] {
  const uniqueNames = Array.from(new Set(names));

  return uniqueNames
    .map((name, idx) => {
      const emp = employees.find(
        (e) => e.name.toLowerCase() === name.toLowerCase()
      );
      const att = attendance.find(
        (a) => a.name.toLowerCase() === name.toLowerCase()
      );
      const metrics = MEMBER_METRICS[name] ?? {
        score: 85 - idx * 2,
        quarterScore: 84 - idx * 2,
        rating: "4.5",
        streakDays: 6,
        slaPct: 92,
        tasksDone: "9/10",
        highlight: "Steady weekly sprint delivery",
        kudosBase: 3,
      };

      const status = att?.status || emp?.status || "Active";
      // Subtle live adjustment if clocked in on-time today
      const liveDelta =
        status === "On-Time" ? 1 : status === "Absent" ? -2 : 0;

      return {
        id: emp?.id || att?.id || `EMP-T${idx + 1}`,
        name,
        role: emp?.role || att?.role || "Team Member",
        dept: emp?.dept || att?.dept || "Operations",
        model: emp?.model || att?.model || "Hybrid",
        avatar:
          emp?.avatar ||
          att?.avatar ||
          "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        score: Math.min(99, Math.max(60, metrics.score + liveDelta)),
        quarterScore: metrics.quarterScore,
        rating: metrics.rating,
        streakDays: metrics.streakDays,
        slaPct: metrics.slaPct,
        tasksDone: metrics.tasksDone,
        highlight: metrics.highlight,
        todayStatus: status,
        checkIn: att?.in || "—",
        checkOut: att?.out || "—",
        kudosCount: metrics.kudosBase + (kudosOverrides[name] || 0),
        isSelf: Boolean(
          selfName && name.toLowerCase() === selfName.toLowerCase()
        ),
      };
    })
    .sort((a, b) => b.score - a.score);
}
