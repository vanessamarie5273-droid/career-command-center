import { describe, expect, it, vi } from "vitest";

const create = vi.fn(async (_req: unknown) => ({ stop_reason: "end_turn", content: [{ type: "text", text: OUTLINE }] }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { beta = { messages: { create } }; } }));
vi.mock("@/lib/db", async () => ({ prisma: (await import("./setup-db")).testDb() }));

import { nodeKeys, parseOutline, pruneMap, toMermaid, toOutline } from "@/lib/mindmap";
import { cleanMindMap, writeMindMap } from "@/lib/interview";

const OUTLINE = `Acme Enterprise AE Interview Prep
- Professional Introduction
  - Background: 9 years at SAP in sales and leadership
  - Most Recent Role: Senior Account Executive
- Performance Highlights
  - Individual Contributor
    - Closed Revenue: $8.5M
    - Annualized Attainment: 145.7%
    - Annual Quota: $2M
    - Win Rate: 62%
  - Sales Leadership
    - Invented Figure: $99M
- Why Acme
  - Why Acme
    - Problem: "fragmented" [manual] handoffs
- Closing Statement
  - Core Strength: Demand creation and contract execution`;

const RESUME = "SAP, 9 years. Closed $8.5M in revenue. 145.7% annualized attainment.";

describe("interview mind map", () => {
  it("parses the outline into a tree and writes it back unchanged", () => {
    const t = parseOutline(OUTLINE)!;
    expect(t.label).toBe("Acme Enterprise AE Interview Prep");
    expect(t.children.map((c) => c.label)).toEqual(["Professional Introduction", "Performance Highlights", "Why Acme", "Closing Statement"]);
    expect(t.children[1].children[0].children[1].label).toBe("Annualized Attainment: 145.7%");
    expect(toOutline(t)).toBe(OUTLINE);
  });

  it("copes with markdown bullets, tabs and a missing root line", () => {
    const t = parseOutline("* **Intro**\n\t* Background: SAP\n* Close")!;
    expect(t.label).toBe("Interview prep");
    expect(t.children.map((c) => c.label)).toEqual(["Intro", "Close"]);
    expect(t.children[0].children[0].label).toBe("Background: SAP");
  });

  it("turns the map into Mermaid code that opens to the right", () => {
    const m = toMermaid(parseOutline(OUTLINE)!);
    expect(m.split("\n")[0]).toBe("flowchart LR");
    expect(m).toContain('n0["Acme Enterprise AE Interview Prep"]');
    expect(m).toContain("n0 --- n1");
    expect(m).toContain('Problem: #quot;fragmented#quot; (manual) handoffs');
    expect(m).toMatch(/classDef d0 fill:#5D36FF/);
  });

  it("keeps only resume figures in her highlights, never quota, and drops a branch left empty", () => {
    const { root, dropped } = cleanMindMap(parseOutline(OUTLINE)!, RESUME, `${RESUME} Posting: 62% of reps.`);
    const out = toOutline(root);
    expect(out).toContain("Closed Revenue: $8.5M");
    expect(out).toContain("Annualized Attainment: 145.7%");
    expect(out).not.toContain("Quota");
    expect(out).not.toContain("62%"); // in the posting, but not her resume
    expect(out).not.toContain("Sales Leadership");
    expect(dropped).toEqual(expect.arrayContaining(["Annual Quota: $2M", "Win Rate: 62%", "Invented Figure: $99M", "Sales Leadership"]));
    expect(out).toContain("Background: 9 years at SAP");
  });

  it("prunes nothing when told to keep everything, and lists every node key", () => {
    const t = parseOutline(OUTLINE)!;
    expect(toOutline(pruneMap(t, () => false).root)).toBe(OUTLINE);
    expect(nodeKeys(t)).toContain("0.1.0.3");
  });

  it("asks the model for the persona's branches and saves a cleaned outline", async () => {
    const out = await writeMindMap("recruiter", "Acme", "Enterprise AE", RESUME, `CONTEXT ${RESUME}`);
    const req = create.mock.calls.at(-1)![0] as unknown as { messages: { content: string }[]; system: { text: string }[] };
    expect(req.messages[0].content).toContain("Recruiter Questions");
    expect(req.messages[0].content).toContain("Compensation Expectations");
    expect(req.messages[0].content).toContain("never mention quota");
    expect(req.system[1].text).toContain("CONTEXT");
    expect(out.split("\n")[0]).toBe("Acme Enterprise AE Interview Prep");
    expect(out).not.toContain("$99M");
  });

  it("leaves compensation out of the hiring manager's map", async () => {
    await writeMindMap("hiring_manager", "Acme", "Enterprise AE", RESUME, "CONTEXT");
    const req = create.mock.calls.at(-1)![0] as unknown as { messages: { content: string }[] };
    expect(req.messages[0].content).toContain("First 90 Days");
    expect(req.messages[0].content).not.toContain("Compensation Expectations");
  });
});
