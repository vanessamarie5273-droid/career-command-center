// How the Applications board groups stages (redesign, Nov 28; her lane names Nov 30). Seven open lanes, in the order a search moves; closed
// outcomes sit in a separate view. The stages themselves are unchanged: a lane holds one or more of them, and a card
// keeps its exact stage (an Engagement card still says whether it's the recruiter or the hiring manager).
import { RETIRED_STAGES, STAGE_LABEL } from "./format";

export type StageGroup = { key: string; label: string; stages: string[]; drop: string; hint: string };

export const OPEN_GROUPS: StageGroup[] = [
  // The three retired pre-apply stages read as Ready to Apply everywhere (see STAGE_LABEL), so they live here too.
  { key: "ready", label: "Ready to Apply", stages: ["READY_TO_APPLY", "RESEARCHING", "PRIORITIZED", "RESUME_PREP"], drop: "READY_TO_APPLY", hint: "Saved roles you haven't sent yet" },
  { key: "applied", label: "Applied", stages: ["APPLIED"], drop: "APPLIED", hint: "Sent, no reply recorded yet" },
  { key: "recruiter", label: "Recruiter Interview", stages: ["RECRUITER_CONTACT"], drop: "RECRUITER_CONTACT", hint: "Screening call with the recruiter" },
  { key: "manager", label: "Hiring Manager Interview", stages: ["HIRING_MANAGER"], drop: "HIRING_MANAGER", hint: "Interview with the hiring manager" },
  { key: "interviewing", label: "Interviewing", stages: ["INTERVIEWING"], drop: "INTERVIEWING", hint: "Interview rounds under way" },
  { key: "final", label: "Final Interview", stages: ["FINAL_INTERVIEW"], drop: "FINAL_INTERVIEW", hint: "Final round" },
  { key: "offer", label: "Offer", stages: ["OFFER"], drop: "OFFER", hint: "Offer in hand" },
];

export const CLOSED_GROUPS: StageGroup[] = [
  { key: "accepted", label: "Accepted", stages: ["ACCEPTED"], drop: "ACCEPTED", hint: "Only reachable from Offer" },
  // Withdrawn and On Hold are retired (Nov 30); applications that still carry them sit here with a small label.
  { key: "rejected", label: "Rejected", stages: ["REJECTED", "WITHDRAWN", "ON_HOLD"], drop: "REJECTED", hint: "Closed" },
];

export const CLOSED_VIEW_STAGES = CLOSED_GROUPS.flatMap((g) => g.stages);
/** Cards a lane shows before "Show N more", so one busy stage never makes the board a long scroll. */
export const LANE_CAP = 8;

export const groupOf = (stage: string) => [...OPEN_GROUPS, ...CLOSED_GROUPS].find((g) => g.stages.includes(stage));

/** The stage a card takes when dropped on a lane: unchanged if it's already in that lane, else the lane's first stage. */
export const dropStage = (g: StageGroup, current: string) => (g.stages.includes(current) ? current : g.drop);

/** The exact stage, shown on a card only when it differs from its lane's name (an old Withdrawn or On Hold card under Rejected). */
export const subStage = (stage: string) => (stage === "WITHDRAWN" || stage === "ON_HOLD" ? STAGE_LABEL[stage] : null);

export const stageOptions = (groups: StageGroup[]) => groups.flatMap((g) => g.stages.filter((s) => !["RESEARCHING", "PRIORITIZED", "RESUME_PREP", ...RETIRED_STAGES].includes(s)).map((s) => [s, STAGE_LABEL[s as keyof typeof STAGE_LABEL]] as [string, string]));

/** Board order inside a lane: her priority first (1 is highest), then the most recently applied or saved. */
export function laneOrder<T extends { priority: number | null; appliedAt: Date | string | null; createdAt: Date | string }>(xs: T[]) {
  const t = (x: T) => new Date(x.appliedAt ?? x.createdAt).getTime();
  return [...xs].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99) || t(b) - t(a));
}
