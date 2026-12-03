// What a saved one-page briefing looks like, and how to read its state. No server imports, so the browser can use it.
import type { BriefingResult } from "./prepBriefing";

export const BRIEFING_STALE_MS = 15 * 60_000;
export const MATCH_TAGS = ["Strong", "Good", "Confirm", "Add Example", "Close Gap"] as const;
export type MatchTag = (typeof MATCH_TAGS)[number];

/** What is saved and drawn: the cleaned result plus her pay rows, the role and when it was written. */
export type Briefing = Omit<BriefingResult, "money"> & {
  companyName: string;
  title: string;
  writtenAt: string;
  money: Omit<BriefingResult["money"], "publishedPay" | "packageGoal"> & { pay: { label: string; value: string }[] };
  removed: number;
};

export type BriefingState =
  | { status: "running"; startedAt: string }
  | { status: "error"; error: string }
  | { status: "done"; briefing: Briefing };

/** The saved row's state. A run left "running" by a restart counts as failed. */
export function briefingState(output: string | null, now = Date.now()): BriefingState {
  try {
    const s = JSON.parse(output ?? "") as BriefingState;
    if (s.status === "running" && now - new Date(s.startedAt).getTime() > BRIEFING_STALE_MS) return { status: "error", error: "The briefing didn't finish. Try again." };
    if (s.status === "running" || s.status === "error" || s.status === "done") return s;
  } catch { /* not JSON */ }
  return { status: "error", error: "This briefing could not be read. Write a new one." };
}

