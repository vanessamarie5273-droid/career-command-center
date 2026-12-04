import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";

vi.mock("@/lib/db", async () => ({ prisma: (await import("./setup-db")).testDb() }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), requireUser: async () => ({ sub: "u1", role: "ADMIN" }) }));

import { BriefingResult, briefingState, cleanBriefing, payOnFile, runBriefing, writeBriefing, type BriefingResult as R } from "@/lib/prepBriefing";
import { prisma } from "@/lib/db";
import { makeCompany } from "./setup-db";
import { normUrl } from "@/lib/research";

const RESUME = "Senior Industry Account Executive, SAP. Closed $8.5M in new and expansion revenue. Led the team to $15.6M in closed revenue and $80.6M in pipeline from 576 qualified opportunities. 25% increase in pipeline creation, 30% increase in conversion. 9+ years.";
const IR = "https://investors.acme.example/q3-2026";
const PAY = "https://www.repvue.com/companies/acme";
const seen = new Set([IR, PAY].map(normUrl)); // as seenUrls() collects them

const raw = (over: Partial<R> = {}): R => BriefingResult.parse({
  subtitle: "Acme · Enterprise AE, SLED · Phoenix",
  about: {
    intro: [{ label: "Background", text: "9 years at SAP in sales and leadership" }, { label: "Quota", text: "Carried a $2M quota." }],
    highlights: [
      { group: "Individual Contributor", items: [{ value: "$8.5M", label: "Closed Revenue" }, { value: "145.7%", label: "Annualized Attainment" }, { value: "$2M", label: "Annual Quota" }] },
      { group: "Sales Leadership", items: [{ value: "$80.6M", label: "Qualified Pipeline" }, { value: "$15.6M", label: "Closed Revenue Contribution" }] },
    ],
    translation: [
      { title: "Demand Creation", quote: "I build pipeline before anyone asks.", proof: "$28M self-generated pipeline." },
      { title: "Team Orchestration", quote: "I run the deal like a quarterback.", proof: "$80.6M qualified pipeline, $15.6M closed revenue." },
    ],
  },
  company: {
    direction: [{ title: "Agentic AI", text: "Acme wants to be the control layer for AI agents. Revenue grew 21%.", forYou: "Sell trust and control." }],
    stats: [{ value: "$3.99B", label: "Q3 2026 subscription revenue, up 21%", sourceUrl: IR }, { value: "$99B", label: "Invented market size", sourceUrl: "https://nowhere.example/x" }],
    push: { heading: "The CRM Push", bullets: ["CRM is the fastest-growing workflow."] },
    acquisitions: [{ name: "Moveworks", text: "$2.85B, AI search." }],
    useIt: ["Lead with outcomes for the CRO and COO."],
  },
  role: {
    match: [
      { requirement: "Hitting quota", source: "Job listing", align: "$8.5M closed revenue at 145.7% annualized attainment.", tag: "Strong" },
      { requirement: "Enterprise sales", source: "Job listing", align: "9+ years at SAP selling enterprise transformation.", tag: "Strong" },
      { requirement: "10+ years", source: "Job listing", align: "The posting asks for 10+ years.", tag: "Close Gap" },
    ],
    buyers: [{ solution: "Sales CRM", buyer: "CRO and VP Sales", goal: "Accelerate revenue growth" }],
    differentiator: "Connecting customer engagement with fulfillment.",
    gaps: [{ title: "Years of experience", text: "Lead with results, not tenure." }],
    recruiterQuestions: [{ topic: "Performance", question: "What is the annual quota and ramp? My last quota was $2M." }],
  },
  money: {
    publishedPay: "None for this posting",
    packageGoal: "Commensurate with scope and revenue ownership",
    references: [{ value: "~$315K", label: "Median Enterprise AE OTE on RepVue", sourceUrl: PAY }, { value: "$500K", label: "Made up", sourceUrl: "https://nowhere.example/y" }],
    referenceNote: "Self-reported figures.",
    negotiate: [{ title: "OTE and Pay Mix", text: "OTE at or above your prior $280K target.", why: "Market medians reported near $315K OTE give you room to ask." }],
    tip: "Let the recruiter state the band first.",
  },
  sources: [{ title: "Q3 results", url: IR }, { title: "Invented", url: "https://nowhere.example/z" }],
  ...over,
});

const ctx = "JOB POSTING: Enterprise AE at Acme. Requires 10+ years of software sales.";

describe("one-page briefing: what survives the fact rules", () => {
  const b = cleanBriefing(raw(), { resumeText: RESUME, context: ctx, herOte: null, seen }, { company: "Acme", title: "Enterprise AE", publishedPay: null });

  it("keeps only resume figures in her highlights, and never her quota", () => {
    expect(b.about.highlights.flatMap((g) => g.items.map((i) => i.value))).toEqual(["$8.5M", "$80.6M", "$15.6M"]);
    expect(JSON.stringify(b)).not.toMatch(/\$2M/);
    expect(b.about.intro.map((r) => r.label)).toEqual(["Background"]);
  });

  it("turns a proof the resume doesn't hold into 'add your example'", () => {
    expect(b.about.translation[0]).toMatchObject({ title: "Demand Creation", proof: null });
    expect(b.about.translation[1].proof).toContain("$80.6M");
  });

  it("downgrades a match whose evidence isn't in the resume, and lets the posting's numbers through", () => {
    expect(b.role.match[0]).toMatchObject({ tag: "Add Example" });
    expect(b.role.match[0].align).toMatch(/Bring a specific example/);
    expect(b.role.match[1].tag).toBe("Strong");
    expect(b.role.match[2].align).toContain("10+");
  });

  it("keeps company and pay figures only with a link the search returned", () => {
    expect(b.company.stats.map((s) => s.value)).toEqual(["$3.99B"]);
    expect(b.money.references.map((s) => s.value)).toEqual(["~$315K"]);
    expect(b.sources.map((s) => s.url)).toEqual([IR, PAY]);
  });

  it("shows [Your number] for her OTE unless she typed one, and never states a prior OTE she didn't give", () => {
    expect(b.money.pay).toEqual([
      { label: "Published Pay", value: "None for this posting" },
      { label: "Previous Target OTE", value: "[Your number]" },
      { label: "Package Goal", value: "Commensurate with scope and revenue ownership" },
    ]);
    expect(b.money.negotiate).toHaveLength(0); // "your prior $280K target" with no OTE given
    const withOte = cleanBriefing(raw(), { resumeText: RESUME, context: ctx, herOte: "Approximately $280K", seen }, { company: "Acme", title: "Enterprise AE", publishedPay: "$139K-$230K base (posted)" });
    expect(withOte.money.pay[0].value).toBe("$139K-$230K base (posted)");
    expect(withOte.money.pay[1].value).toBe("Approximately $280K");
    expect(withOte.money.negotiate[0].text).toContain("$280K");
    expect(withOte.money.negotiate[0].why).toContain("$315K"); // a sourced reference figure can be quoted elsewhere
  });

  it("lets market facts in the company column carry their own figures, but not claims about her", () => {
    const r = raw();
    r.company.acquisitions = [{ name: "Armis", text: "About $7.75B in cash. Pairs with your $28M pipeline." }];
    const c = cleanBriefing(r, { resumeText: RESUME, context: ctx, herOte: null, seen }, { company: "Acme", title: "Enterprise AE", publishedPay: null });
    expect(c.company.acquisitions[0].text).toBe("About $7.75B in cash.");
  });

  it("drops a sentence that puts a figure on her quota but keeps the rest", () => {
    expect(b.role.recruiterQuestions[0].question).toBe("What is the annual quota and ramp?");
  });

  it("reads pay on file from the posting first, then the application", () => {
    expect(payOnFile({ salaryMin: 139000, salaryMax: 230000, oteMin: null, oteMax: null }, { baseSalary: 150000, ote: null })).toBe("$139K-$230K base (posted)");
    expect(payOnFile(null, { baseSalary: null, ote: 300000 })).toBe("$300K OTE (on file)");
    expect(payOnFile(null, { baseSalary: null, ote: null })).toBeNull();
  });
});

describe("writing a briefing", () => {
  const search = { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: IR, title: "Q3", encrypted_content: "x" }, { type: "web_search_result", url: PAY, title: "RepVue", encrypted_content: "y" }] };
  const save = (input: unknown) => ({ type: "tool_use", id: "t1", name: "save_briefing", input });

  it("searches, then saves; a paused turn is resumed", async () => {
    const calls: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
    const replies = [
      { stop_reason: "pause_turn", content: [search] },
      { stop_reason: "tool_use", content: [save(raw())] },
    ];
    const create = vi.fn(async (p: Anthropic.Beta.MessageCreateParamsNonStreaming) => { calls.push(structuredClone(p)); return replies.shift() as unknown as Anthropic.Beta.BetaMessage; });
    const { result, seen: urls } = await runBriefing("Acme", "Enterprise AE", ctx, { create });
    expect(result.subtitle).toContain("Acme");
    expect(urls.has(normUrl(PAY))).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[0].tools?.map((t) => (t as { name?: string }).name)).toEqual(["web_search", "save_briefing"]);
    expect(JSON.stringify(calls[0].system)).toContain("Never mention her quota");
  });

  it("saves the finished briefing on the row, or the reason it failed", async () => {
    const c = await makeCompany(prisma, { name: "Acme" });
    const app = await prisma.application.create({ data: { companyId: c.id, title: "Enterprise AE" } });
    const prep = await prisma.interviewPrep.create({ data: { applicationId: app.id, kind: "briefing", persona: "all", output: JSON.stringify({ status: "running", startedAt: new Date().toISOString() }) } });
    const load = async () => ({ company: "Acme", title: "Enterprise AE", context: ctx, resumeText: RESUME, herOte: null, publishedPay: null });
    const create = vi.fn(async () => ({ stop_reason: "tool_use", content: [search, save(raw())] }) as unknown as Anthropic.Beta.BetaMessage);
    await writeBriefing(prisma, prep.id, load, { create });
    const done = briefingState((await prisma.interviewPrep.findUniqueOrThrow({ where: { id: prep.id } })).output);
    expect(done.status).toBe("done");
    if (done.status === "done") expect(done.briefing.company.stats).toHaveLength(1);

    const broken = vi.fn(async () => ({ stop_reason: "tool_use", content: [save({ subtitle: "x" })] }) as unknown as Anthropic.Beta.BetaMessage);
    await writeBriefing(prisma, prep.id, load, { create: broken });
    expect(briefingState((await prisma.interviewPrep.findUniqueOrThrow({ where: { id: prep.id } })).output)).toEqual({ status: "error", error: "The briefing came back incomplete. Try again." });
  });

  it("sends the answer format without strict mode, which Anthropic can't compile at this size (Dec 4)", async () => {
    const calls: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
    const create = vi.fn(async (p: Anthropic.Beta.MessageCreateParamsNonStreaming) => { calls.push(p); return { stop_reason: "tool_use", content: [search, save(raw())] } as unknown as Anthropic.Beta.BetaMessage; });
    await runBriefing("Acme", "Enterprise AE", ctx, { create });
    const tool = calls[0].tools?.find((t) => (t as { name?: string }).name === "save_briefing") as { strict?: boolean };
    expect(tool.strict).toBeUndefined();
  });

  it("keeps what parses when the answer is loose: drops bad items, fills missing fields, fixes unknown tags", () => {
    const r = BriefingResult.parse({
      subtitle: "Acme · AE",
      about: { intro: [{ label: "Background", text: "9+ years at SAP" }, "not an object"], highlights: "oops" },
      role: { match: [{ requirement: "Enterprise sales", source: "Job listing", align: "9+ years at SAP.", tag: "Excellent" }] },
      money: { negotiate: [{ title: "Equity", text: "Ask for RSUs." }] },
    });
    expect(r.about.intro).toHaveLength(1);
    expect(r.about.highlights).toEqual([]);
    expect(r.about.translation).toEqual([]);
    expect(r.role.match[0].tag).toBe("Confirm");
    expect(r.company.push).toEqual({ heading: "", bullets: [] });
    expect(r.money.negotiate[0]).toEqual({ title: "Equity", text: "Ask for RSUs.", why: "" });
    expect(r.sources).toEqual([]);
  });

  it("explains an Anthropic error in plain words instead of raw JSON", async () => {
    const c = await makeCompany(prisma, { name: "Acme" });
    const app = await prisma.application.create({ data: { companyId: c.id, title: "Enterprise AE" } });
    const prep = await prisma.interviewPrep.create({ data: { applicationId: app.id, kind: "briefing", persona: "all", output: JSON.stringify({ status: "running", startedAt: new Date().toISOString() }) } });
    const { default: Sdk } = await import("@anthropic-ai/sdk");
    const err = new Sdk.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "The compiled grammar is too large." } }, "400 {...}", new Headers());
    await writeBriefing(prisma, prep.id, async () => ({ company: "Acme", title: "Enterprise AE", context: ctx, resumeText: RESUME, herOte: null, publishedPay: null }), { create: async () => { throw err; } });
    const s = briefingState((await prisma.interviewPrep.findUniqueOrThrow({ where: { id: prep.id } })).output);
    expect(s).toEqual({ status: "error", error: "Anthropic couldn't write the briefing (error 400). Try again in a minute. If it happens again, share this: The compiled grammar is too large." });
  });

  it("treats a run left running by a restart as failed", () => {
    const old = JSON.stringify({ status: "running", startedAt: new Date(Date.now() - 20 * 60_000).toISOString() });
    expect(briefingState(old).status).toBe("error");
    expect(briefingState(null).status).toBe("error");
  });
});
