import type { Application, Company, Job } from "@prisma/client";

/**
 * Applications table rows, filters and sorting (Dec 1: she wanted the date applied in view and every column filterable).
 * Pure functions so the client table and the tests share one definition of "overdue", "last 7 days" and so on.
 */

export type AppSource = Application & { company: Company; job: Job | null; resume: { name: string } | null; stageHistory?: { at: Date }[] };

export type AppTableRow = {
  id: string; title: string; company: string; logo: string | null; priority: number | null; stage: string;
  applied: boolean; appliedAt: string | null; inStageSince: string; lastActivity: string;
  nextAction: string | null; due: string | null; interviewAt: string | null; resume: string | null; posting: string | null;
};

export const toTableRow = (a: AppSource): AppTableRow => ({
  id: a.id, title: a.title, company: a.company.name, logo: a.company.logoUrl, priority: a.priority, stage: a.stage,
  applied: a.applied, appliedAt: a.appliedAt?.toISOString() ?? null,
  inStageSince: (a.stageHistory?.[0]?.at ?? a.appliedAt ?? a.createdAt).toISOString(), lastActivity: a.updatedAt.toISOString(),
  nextAction: a.nextAction, due: a.nextActionDue?.toISOString() ?? null, interviewAt: a.interviewAt?.toISOString() ?? null,
  resume: a.resume?.name ?? null, posting: a.job?.applyUrl ?? null,
});

export type DateFilter = { preset: string; from: string; to: string };
export type TableFilters = {
  text: string; stage: string; applied: DateFilter; aging: string; next: string; due: DateFilter; interview: string; resume: string; posting: string;
};
export const NO_FILTERS: TableFilters = {
  text: "", stage: "", applied: { preset: "", from: "", to: "" }, aging: "", next: "", due: { preset: "", from: "", to: "" }, interview: "", resume: "", posting: "",
};

export const APPLIED_PRESETS: [string, string][] = [["", "Any date"], ["7", "Last 7 days"], ["14", "Last 14 days"], ["30", "Last 30 days"], ["older30", "Over 30 days ago"], ["none", "Not applied"], ["custom", "Date range…"]];
export const DUE_PRESETS: [string, string][] = [["", "Any due date"], ["overdue", "Overdue"], ["today", "Due today"], ["week", "Next 7 days"], ["set", "Has a due date"], ["none", "No due date"], ["custom", "Date range…"]];
export const AGING_PRESETS: [string, string][] = [["", "Any"], ["0-7", "0–7 days"], ["8-14", "8–14 days"], ["15-30", "15–30 days"], ["31-", "Over 30 days"]];
export const NEXT_PRESETS: [string, string][] = [["", "Any"], ["none", "No next step"], ["set", "Has a next step"]];
export const INTERVIEW_PRESETS: [string, string][] = [["", "Any"], ["upcoming", "Upcoming"], ["past", "Past"], ["none", "None set"]];
export const POSTING_PRESETS: [string, string][] = [["", "Any"], ["set", "Has posting"], ["none", "No posting"]];

const DAY = 86400_000;
/** Calendar day in Phoenix, where she lives, as YYYY-MM-DD (en-CA formats that way). */
export const phoenixDay = (d: Date | string | number) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
/** Due dates are saved as a bare date (midnight UTC), so their day is the UTC one. */
export const dueDay = (iso: string) => iso.slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysSince = (iso: string, now: number) => Math.max(0, Math.floor((now - Date.parse(iso)) / DAY));
export const isOverdue = (due: string | null, now: number) => !!due && dueDay(due) < phoenixDay(now);

function inRange(day: string | null, f: DateFilter, today: string, kind: "applied" | "due"): boolean {
  if (!f.preset) return true;
  if (f.preset === "none") return !day;
  if (!day) return false;
  if (f.preset === "set") return true;
  if (f.preset === "custom") return (!f.from || day >= f.from) && (!f.to || day <= f.to);
  if (kind === "applied") {
    if (f.preset === "older30") return day < addDays(today, -30);
    return day >= addDays(today, -(Number(f.preset) - 1)) && day <= today;
  }
  if (f.preset === "overdue") return day < today;
  if (f.preset === "today") return day === today;
  if (f.preset === "week") return day >= today && day <= addDays(today, 6);
  return true;
}

export function matches(r: AppTableRow, f: TableFilters, now: number): boolean {
  const today = phoenixDay(now);
  const text = f.text.trim().toLowerCase();
  if (text && !`${r.title} ${r.company}`.toLowerCase().includes(text)) return false;
  if (f.stage && r.stage !== f.stage) return false;
  if (!inRange(r.appliedAt ? phoenixDay(r.appliedAt) : null, f.applied, today, "applied")) return false;
  if (f.aging) {
    const [lo, hi] = f.aging.split("-").map((x) => (x === "" ? Infinity : Number(x)));
    const d = daysSince(r.inStageSince, now);
    if (d < lo || d > hi) return false;
  }
  const hasNext = !!r.nextAction?.trim();
  if ((f.next === "set" && !hasNext) || (f.next === "none" && hasNext)) return false;
  if (!inRange(r.due ? dueDay(r.due) : null, f.due, today, "due")) return false;
  if (f.interview) {
    const t = r.interviewAt ? Date.parse(r.interviewAt) : null;
    if (f.interview === "none" ? t != null : t == null || (f.interview === "upcoming" ? t < now : t >= now)) return false;
  }
  if (f.resume && (f.resume === "none" ? !!r.resume : r.resume !== f.resume)) return false;
  if ((f.posting === "set" && !r.posting) || (f.posting === "none" && r.posting)) return false;
  return true;
}

export const activeFilterCount = (f: TableFilters) =>
  [f.text.trim(), f.stage, f.applied.preset, f.aging, f.next, f.due.preset, f.interview, f.resume, f.posting].filter(Boolean).length;

export type SortKey = "" | "role" | "company" | "stage" | "applied" | "aging" | "next" | "due" | "interview" | "resume";
export type Sort = { key: SortKey; dir: "asc" | "desc" };

/** Sorts a copy; an empty key keeps the board order. Blanks always sink to the bottom, whichever way the column sorts. */
export function sortRows(rows: AppTableRow[], s: Sort, stageOrder: string[], now: number): AppTableRow[] {
  if (!s.key) return rows;
  const val = (r: AppTableRow): string | number | null => {
    switch (s.key) {
      case "role": return r.title.toLowerCase();
      case "company": return r.company.toLowerCase();
      case "stage": { const i = stageOrder.indexOf(r.stage); return i < 0 ? 999 : i; }
      case "applied": return r.appliedAt ? Date.parse(r.appliedAt) : null;
      case "aging": return daysSince(r.inStageSince, now);
      case "next": return r.nextAction?.trim().toLowerCase() || null;
      case "due": return r.due ? Date.parse(r.due) : null;
      case "interview": return r.interviewAt ? Date.parse(r.interviewAt) : null;
      case "resume": return r.resume?.toLowerCase() ?? null;
    }
    return null;
  };
  const m = s.dir === "asc" ? 1 : -1;
  return rows.map((r, i) => ({ r, i, v: val(r) })).sort((a, b) => {
    if (a.v == null || b.v == null) return a.v == null && b.v == null ? a.i - b.i : a.v == null ? 1 : -1;
    return a.v < b.v ? -m : a.v > b.v ? m : a.i - b.i;
  }).map((x) => x.r);
}
