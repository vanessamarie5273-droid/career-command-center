import { describe, expect, it } from "vitest";
import { STAGES } from "@/lib/format";
import { CLOSED_GROUPS, dropStage, groupOf, laneOrder, OPEN_GROUPS, subStage } from "@/lib/stageGroups";

// Nov 28 redesign: the board shows six grouped lanes; closed outcomes sit in their own view.
describe("Applications board stage groups", () => {
  it("puts every stage in exactly one lane", () => {
    const all = [...OPEN_GROUPS, ...CLOSED_GROUPS].flatMap((g) => g.stages);
    for (const [k] of STAGES) expect(all.filter((s) => s === k)).toHaveLength(1);
    for (const old of ["RESEARCHING", "PRIORITIZED", "RESUME_PREP"]) expect(groupOf(old)?.label).toBe("Ready to Apply");
    expect(OPEN_GROUPS.map((g) => g.label)).toEqual(["Ready to Apply", "Applied", "Engagement", "Interviewing", "Final Stage", "Offer"]);
  });

  it("keeps a card's exact stage when it's dropped on the lane it's already in", () => {
    const engagement = OPEN_GROUPS.find((g) => g.key === "engagement")!;
    expect(dropStage(engagement, "HIRING_MANAGER")).toBe("HIRING_MANAGER");
    expect(dropStage(engagement, "APPLIED")).toBe("RECRUITER_CONTACT");
    expect(subStage("HIRING_MANAGER")).toBe("Hiring Manager");
    expect(subStage("INTERVIEWING")).toBeNull();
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
