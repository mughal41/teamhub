export type ScheduleKind = "meeting" | "birthday" | "holiday" | "international";

export interface ScheduleEventItem {
  id?: string;
  day: number;
  month?: number; // 0-indexed (5 = June)
  time: string;
  title: string;
  category: string;
  location: string;
  users: string[];
  extra?: string;
  kind?: ScheduleKind;
}

const BASE_COMPANY_MILESTONES: (ScheduleEventItem & { personName?: string })[] = [
  {
    id: "mile-prod-day",
    day: 20,
    month: 5,
    time: "All Day",
    title: "World Productivity Day",
    category: "International Day",
    location: "Global Recognition",
    kind: "international",
    users: [],
  },
  {
    id: "mile-mia-bday",
    day: 22,
    month: 5,
    time: "All Day",
    title: "Mia Torres's Birthday",
    personName: "Mia Torres",
    category: "Employee Birthday",
    location: "Human Resources",
    kind: "birthday",
    users: [
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
  {
    id: "mile-sara-bday",
    day: 26,
    month: 5,
    time: "All Day",
    title: "Sara Kim's Birthday",
    personName: "Sara Kim",
    category: "Employee Birthday",
    location: "Team Lead · Customer Service",
    kind: "birthday",
    users: [
      "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
  {
    id: "mile-founders",
    day: 28,
    month: 5,
    time: "Paid Off",
    title: "Founders Day — Public Holiday",
    category: "Public Holiday",
    location: "Company-Wide Closed",
    kind: "holiday",
    users: [],
  },
  {
    id: "mile-olivia-bday",
    day: 29,
    month: 5,
    time: "All Day",
    title: "Olivia Mason's Birthday",
    personName: "Olivia Mason",
    category: "Employee Birthday",
    location: "Executive Marketing · HR Ops",
    kind: "birthday",
    users: [
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
  {
    id: "mile-july4",
    day: 4,
    month: 6,
    time: "Paid Off",
    title: "Independence Day — Public Holiday",
    category: "Public Holiday",
    location: "National Holiday",
    kind: "holiday",
    users: [],
  },
  {
    id: "mile-ethan-bday",
    day: 4,
    month: 6,
    time: "All Day",
    title: "Ethan Ray's Birthday",
    personName: "Ethan Ray",
    category: "Employee Birthday",
    location: "Product Design",
    kind: "birthday",
    users: [
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
  {
    id: "mile-daniel-bday",
    day: 12,
    month: 6,
    time: "All Day",
    title: "Daniel Cheung's Birthday",
    personName: "Daniel Cheung",
    category: "Employee Birthday",
    location: "Operations",
    kind: "birthday",
    users: [
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
  {
    id: "mile-farah-bday",
    day: 18,
    month: 6,
    time: "All Day",
    title: "Farah Nabila's Birthday",
    personName: "Farah Nabila",
    category: "Employee Birthday",
    location: "Finance & Payroll",
    kind: "birthday",
    users: [
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
  {
    id: "mile-lina-bday",
    day: 24,
    month: 6,
    time: "All Day",
    title: "Lina Armand's Birthday",
    personName: "Lina Armand",
    category: "Employee Birthday",
    location: "R&D · System Admin",
    kind: "birthday",
    users: [
      "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
  {
    id: "mile-labor",
    day: 1,
    month: 8,
    time: "Paid Off",
    title: "Labor Day — Public Holiday",
    category: "Public Holiday",
    location: "National Holiday",
    kind: "holiday",
    users: [],
  },
  {
    id: "mile-mental",
    day: 10,
    month: 9,
    time: "All Day",
    title: "World Mental Health Day",
    category: "International Day",
    location: "Wellness & Benefits",
    kind: "international",
    users: [],
  },
  {
    id: "mile-mens",
    day: 19,
    month: 10,
    time: "All Day",
    title: "International Men's Day",
    category: "International Day",
    location: "Workplace Culture",
    kind: "international",
    users: [],
  },
  {
    id: "mile-xmas",
    day: 25,
    month: 11,
    time: "Paid Off",
    title: "Christmas Day — Public Holiday",
    category: "Public Holiday",
    location: "Global Holiday",
    kind: "holiday",
    users: [],
  },
  {
    id: "mile-women",
    day: 8,
    month: 2,
    time: "All Day",
    title: "International Women's Day",
    category: "International Day",
    location: "Global Recognition",
    kind: "international",
    users: [],
  },
  {
    id: "mile-design",
    day: 27,
    month: 3,
    time: "All Day",
    title: "World Design Day",
    category: "International Day",
    location: "Product Design Team",
    kind: "international",
    users: [],
  },
];

export function getCompanyUpcomingMilestones(currentUserName?: string): ScheduleEventItem[] {
  const normalizedUser = (currentUserName || "").trim().toLowerCase();
  return BASE_COMPANY_MILESTONES.map(({ personName, ...item }) => {
    const isSelf = Boolean(
      personName && normalizedUser && personName.toLowerCase() === normalizedUser
    );
    return {
      ...item,
      title: isSelf ? `${item.title} (You!)` : item.title,
    };
  });
}

export function sortUpcomingScheduleEvents(
  events: ScheduleEventItem[],
  referenceMonth = 5,
  referenceDay = 19
): (ScheduleEventItem & { month: number; sortOrder: number })[] {
  const currentScore = referenceMonth * 100 + referenceDay;
  return [...events]
    .map((ev) => {
      const m = ev.month ?? 5;
      const d = Number(ev.day) || 1;
      const score = m * 100 + d;
      const sortOrder = score >= currentScore ? score : score + 1200;
      return { ...ev, day: d, month: m, sortOrder };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}
