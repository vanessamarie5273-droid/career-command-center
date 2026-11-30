export const money = (n: number | null | undefined) => (n == null ? "—" : n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : `$${Math.round(n / 1000)}K`);
export const range = (a?: number | null, b?: number | null) => (a == null && b == null ? null : a != null && b != null && a !== b ? `${money(a)}–${money(b)}` : money(a ?? b));
export const date = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Phoenix" }) : "—");
export const dateTime = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Phoenix" }) : "—");
export function ago(d: Date | string | null | undefined) {
  if (!d) return "—";
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

// Stages she works with. Researching, Prioritized and Resume in Preparation were folded into Ready to Apply (2026-10-29).
export const STAGES = [
  ["READY_TO_APPLY", "Ready to Apply"],
  ["APPLIED", "Applied"], ["RECRUITER_CONTACT", "Recruiter Interview"], ["HIRING_MANAGER", "Hiring Manager Interview"], ["INTERVIEWING", "Interviewing"],
  ["FINAL_INTERVIEW", "Final Interview"], ["OFFER", "Offer"], ["ACCEPTED", "Accepted"], ["REJECTED", "Rejected"], ["WITHDRAWN", "Withdrawn"], ["ON_HOLD", "On Hold"],
] as const;
export type StageKey = (typeof STAGES)[number][0];
/** Stages she no longer picks (Nov 30): Withdrawn and On Hold. Old applications keep them and show under Rejected. */
export const RETIRED_STAGES = ["WITHDRAWN", "ON_HOLD"];
/** Stage dropdown choices: every current stage, plus the application's own retired stage so the dropdown still shows it. */
export const stageChoices = (current?: string) => STAGES.filter(([k]) => !RETIRED_STAGES.includes(k) || k === current).map(([k, l]) => [k, l] as [string, string]);
export const STAGE_LABEL = { RESEARCHING: "Ready to Apply", PRIORITIZED: "Ready to Apply", RESUME_PREP: "Ready to Apply", ...Object.fromEntries(STAGES) } as Record<StageKey | "RESEARCHING" | "PRIORITIZED" | "RESUME_PREP", string>;
/**
 * One colour per kind of status, used for every status pill (redesign, Nov 28): purple = in progress, green = good news,
 * amber = needs you soon, red = overdue or rejected, gray = closed or parked. Classes live in globals.css.
 */
export type Tone = "progress" | "good" | "due" | "bad" | "closed";
export const STAGE_TONE: Record<string, Tone> = {
  RESEARCHING: "due", PRIORITIZED: "due", RESUME_PREP: "due", READY_TO_APPLY: "due",
  APPLIED: "progress", RECRUITER_CONTACT: "progress", HIRING_MANAGER: "progress", INTERVIEWING: "progress", FINAL_INTERVIEW: "progress",
  OFFER: "good", ACCEPTED: "good", REJECTED: "bad", WITHDRAWN: "closed", ON_HOLD: "closed",
};
export const TIER_LABEL: Record<string, string> = { TIER1: "Tier 1 · Pursue Immediately", TIER2: "Tier 2 · Strategic Target", TIER3: "Tier 3 · Monitor" };

// Headings and labels in Title Case (2026-11-02): every word capitalized except short joining words
// in the middle; words that already carry capitals (AI, LinkedIn, OTE) are left as written.
const SMALL = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "per", "the", "to", "vs", "via"]);
export function titleCase(s: string) {
  const words = s.split(" ");
  return words.map((w, i) => w.split("-").map((part, j) => {
    const lead = part.match(/^[(“"']*/)?.[0] ?? "";
    const core = part.slice(lead.length);
    if (!core || /[A-Z]/.test(core.slice(1)) || /^[^a-z]/.test(core)) return part;
    if (i > 0 && i < words.length - 1 && j === 0 && SMALL.has(core.toLowerCase())) return part;
    return lead + core.charAt(0).toUpperCase() + core.slice(1);
  }).join("-")).join(" ");
}
