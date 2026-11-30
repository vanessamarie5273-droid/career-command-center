import { describe, expect, it } from "vitest";
import { STAGES } from "@/lib/format";
import { CLOSED_GROUPS, dropStage, groupOf, laneOrder, OPEN_GROUPS, subStage } from "@/lib/stageGroups";

// Nov 28 redesign, Nov 30 lane names: the board shows seven lanes; closed outcomes sit in their own view.
describe("Applications board stage groups", () => {
  it("puts every stage in exactly one lane", () => {
    const all = [...OPEN_GROUPS, ...CLOSED_GROUPS].flatMap((g) => g.stages);
    for (const [k] of STAGES) expect(all.filter((s) => s === k)).toHaveLength(1);
    for (const old of ["RESEARCHING", "PRIORITIZED", "RESUME_PREP"]) expect(groupOf(old)?.label).toBe("Ready to Apply");
    expect(OPEN_GROUPS.map((g) => g.label)).toEqual(["Ready to Apply", "Applied", "Recruiter Interview", "Hiring Manager Interview", "Interviewing", "Final Interview", "Offer"]);
  });

  it("keeps a card's exact stage when it's dropped on the lane it's already in", () => {
    const rejected = CLOSED_GROUPS.find((g) => g.key === "rejected")!;
    expect(dropStage(rejected, "WITHDRAWN")).toBe("WITHDRAWN");
    expect(dropStage(rejected, "APPLIED")).toBe("REJECTED");
    expect(subStage("WITHDRAWN")).toBe("Withdrawn");
    expect(subStage("INTERVIEWING")).toBeNull();
    expect(CLOSED_GROUPS.map((g) => g.label)).toEqual(["Accepted", "Rejected"]);
  });

  it("orders a lane by her priority, then most recent", () => {
    const d = (s: string) => new Date(s);
    const xs = [
      { id: "old", priority: null, appliedAt: d("2026-11-01"), createdAt: d("2026-11-01") },
      { id: "new", priority: null, appliedAt: d("2026-11-20"), createdAt: d("2026-11-20") },
      { id: "p1", priority: 1, appliedAt: d("2026-10-01"), createdAt: d("2026-10-01") },
    ];
    expect(laneOrder(xs).map((x) => x.id)).toEqual(["p1", "new", "old"]);
  });
});
