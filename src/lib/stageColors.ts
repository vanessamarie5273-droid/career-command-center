// One colour per stage lane (Nov 30: she wanted the board lanes and the Command Center pipeline boxes filled with colour
// so each stage stands out). Deep enough for white text; purple to magenta as a search moves forward, green for good
// news, rose for rejected. Full class names so Tailwind keeps them.
export const LANE_FILL: Record<string, string> = {
  ready: "bg-gradient-to-br from-[#4a26ef] to-[#5D36FF]",
  applied: "bg-gradient-to-br from-[#5D36FF] to-[#7458FF]",
  recruiter: "bg-gradient-to-br from-[#6c3df5] to-[#8b47f0]",
  manager: "bg-gradient-to-br from-[#7a35e8] to-[#9a2fe0]",
  interviewing: "bg-gradient-to-br from-[#7458FF] to-[#A100C2]",
  final: "bg-gradient-to-br from-[#8a12d6] to-[#B10FB8]",
  offer: "bg-gradient-to-br from-emerald-600 to-emerald-500",
  accepted: "bg-gradient-to-br from-emerald-700 to-emerald-500",
  rejected: "bg-gradient-to-br from-rose-600 to-rose-500",
  closed: "bg-gradient-to-br from-slate-600 to-slate-500",
};

/** The same colours keyed by stage, for the Command Center pipeline boxes. */
export const STAGE_FILL: Record<string, string> = {
  READY_TO_APPLY: LANE_FILL.ready, APPLIED: LANE_FILL.applied, RECRUITER_CONTACT: LANE_FILL.recruiter, HIRING_MANAGER: LANE_FILL.manager,
  INTERVIEWING: LANE_FILL.interviewing, FINAL_INTERVIEW: LANE_FILL.final, OFFER: LANE_FILL.offer,
};
