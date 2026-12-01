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

/**
 * Lane body and card tints that match each lane's header (Nov 30: "TOO MUCH WHITE" on the board). The lane body carries
 * a clear tint of its header colour and every card a lighter one, so no column reads as white.
 */
export const LANE_TINT: Record<string, { body: string; card: string }> = {
  ready: { body: "bg-[#ddd5ff] border-[#c9bdff]", card: "bg-[#f3f0ff] border-[#cfc4ff]" },
  applied: { body: "bg-[#e2dcff] border-[#cdc3ff]", card: "bg-[#f4f1ff] border-[#d3caff]" },
  recruiter: { body: "bg-[#e7dbfe] border-[#d3c1fb]", card: "bg-[#f6f0ff] border-[#d9c9fb]" },
  manager: { body: "bg-[#ecdafc] border-[#dbc0f6]", card: "bg-[#f8f0fe] border-[#dfc8f7]" },
  interviewing: { body: "bg-[#efd8fb] border-[#e0bff4]", card: "bg-[#faf0fe] border-[#e3c6f5]" },
  final: { body: "bg-[#f6d6f6] border-[#ebbbeb]", card: "bg-[#fdf0fd] border-[#eec5ee]" },
  offer: { body: "bg-[#cdeedd] border-[#a9e0c4]", card: "bg-[#effaf4] border-[#b4e4cb]" },
  accepted: { body: "bg-[#c8ecd9] border-[#a3dcbf]", card: "bg-[#eef9f3] border-[#afe0c6]" },
  rejected: { body: "bg-[#fbd9df] border-[#f5bcc7]", card: "bg-[#fff1f3] border-[#f6c7d0]" },
  closed: { body: "bg-[#dde1ea] border-[#c6ccd8]", card: "bg-[#f3f4f8] border-[#cfd4de]" },
};
