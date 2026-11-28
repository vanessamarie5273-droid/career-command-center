// How the Applications board groups stages (redesign, Nov 28). Six open lanes, in the order a search moves; closed
// outcomes sit in a separate view. The stages themselves are unchanged: a lane holds one or more of them, and a card
// keeps its exact stage (an Engagement card still says whether it's the recruiter or the hiring manager).
import { STAGE_LABEL } from "./format";

export type StageGroup = { key: string; label: string; stages: string[]; drop: string; hint: string };

export const OPEN_GROUPS: StageGroup[] = [
  // The three retired pre-apply stages read as Ready to Apply everywhere (see STAGE_LABEL), so they live here too.
  { key: "ready", label: "Ready to Apply", stages: ["READY_TO_APPLY", "RESEARCHING", "PRIORITIZED", "RESUME_PREP"], drop: "READY_TO_APPLY", hint: "Saved roles you haven't sent yet" },
  { key: "applied", label: "Applied", stages: ["APPLIED"], drop: "APPLIED", hint: "Sent, no reply recorded yet" },
  { key: "engagement", label: "Engagement", stages: ["RECRUITER_CONTACT", "HIRING_MANAGER"], drop: "RECRUITER_CONTACT", hint: "A recruiter or the hiring manager is in touch" },
  { key: "interviewing", label: "Interviewing", stages: ["INTERVIEWING"], drop: "INTERVIEWING", hint: "Interview rounds under way" },
  { key: "final", label: "Final Stage", stages: ["FINAL_INTERVIEW"], drop: "FINAL_INTERVIEW", hint: "Final round" },
  { key: "offer", label: "Offer", stages: ["OFFER"], drop: "OFFER", hint: "Offer in hand" },
];

export const CLOSED_GROUPS: StageGroup[] = [
  { key: "accepted", label: "Accepted", stages: ["ACCEPTED"], drop: "ACCEPTED", hint: "Only reachable from Offer" },
  { key: "rejected", label: "Rejected", stages: ["REJECTED"], drop: "REJECTED", hint: "Closed by the company" },
  { key: "withdrawn", label: "Withdrawn", stages: ["WITHDRAWN"], drop: "WITHDRAWN", hint: "Closed by you" },
  { key: "hold", label: "On Hold", stages: ["ON_HOLD"], drop: "ON_HOLD", hint: "Paused" },
];

export const CLOSED_VIEW_STAGES = CLOSED_GROUPS.flatMap((g) => g.stages);
/** Cards a lane shows before "Show N more", so one busy stage never makes the board a long scroll. */
export const LANE_CAP = 8;

export const groupOf = (stage: string) => [...OPEN_GROUPS, ...CLOSED_GROUPS].find((g) => g.stages.includes(stage));

/** The stage a card takes when dropped on a lane: unchanged if it's already in that lane, else the lane's first stage. */
export const dropStage = (g: StageGroup, current: string) => (g.stages.includes(current) ? current : g.drop);

/** The exact stage, shown on a card only when its lane holds more than one (Engagement: Recruiter or Hiring Manager). */
export const subStage = (stage: string) => {
  const g = groupOf(stage);
  return g && g.key === "engagement" ? (stage === "HIRING_MANAGER" ? "Hiring Manager" : "Recruiter") : null;
};

export const stageOptions = (groups: StageGroup[]) => groups.flatMap((g) => g.stages.filter((s) => !["RESEARCHING", "PRIORITIZED", "RESUME_PREP"].includes(s)).map((s) => [s, STAGE_LABEL[s as keyof typeof STAGE_LABEL]] as [string, string]));

/** Board order inside a lane: her priority first (1 is highest), then the most recently applied or saved. */
export function laneOrder<T extends { priority: number | null; appliedAt: Date | string | null; createdAt: Date | string }>(xs: T[]) {
  const t = (x: T) => new Date(x.appliedAt ?? x.createdAt).getTime();
  return [...xs].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99) || t(b) - t(a));
}
