// One-page interview prep briefing: About You, The Company, The Role, The Money, and the sources behind them.
// Modeled on the ServiceNow "Company Intelligence & Interview Prep" page she sent on Dec 3, 2026.
//
// Claude researches the company with web search (direction, financials, product push, acquisitions, pay reference
// points), then fills a save_briefing tool. Her facts come only from her resume: any figure about her that
// the resume does not hold is dropped before the briefing is saved, and her quota never appears. Company figures
// and pay reference points are kept only with a link the search actually returned.
//
// It runs in the web process (512 MB on Render), so it is queued one at a time like company research, and the
// page polls the saved row until it is done.
import Anthropic from "@anthropic-ai/sdk";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { aiModel, fallbackParams, pauseMessage, webSearchTool, withAi } from "./ai";
import { BRIEF, unsupportedFigures } from "./kit";
import { normUrl, seenUrls } from "./research";

import { MATCH_TAGS, type Briefing, type BriefingState } from "./prepBriefingState";

export { BRIEFING_STALE_MS, MATCH_TAGS, briefingState, type Briefing, type BriefingState, type MatchTag } from "./prepBriefingState";
const MAX_TURNS = 6;

// ---------------------------------------------------------------------------------------------
// Shape. Every field is listed as required; null where the sources say nothing. (Not strict: see BriefingResult.)

const str = { type: "string" } as const;
const nstr = { type: ["string", "null"] } as const;
const obj = (props: Record<string, unknown>, description?: string) => ({ type: "object", additionalProperties: false, required: Object.keys(props), properties: props, ...(description ? { description } : {}) });
const arr = (items: unknown, description: string) => ({ type: "array", items, description });

const SAVE_TOOL: Anthropic.Beta.BetaTool = {
  name: "save_briefing",
  description: "Save the finished one-page interview briefing. Call it exactly once, after your searches. Fill every field; use null where the sources say nothing.",
  input_schema: obj({
    subtitle: { ...str, description: "Company · role title, team or territory · location, e.g. 'ServiceNow · Sr CRM Account Executive, SLED, AZ/CO'" },
    about: obj({
      intro: arr(obj({ label: str, text: str }), "4 rows: Background, Most Recent Role, Core Expertise, Engagement Strategy (the angle she leads with for this company). Each under 70 characters."),
      highlights: arr(obj({ group: { ...str, description: "e.g. Individual Contributor, Sales Leadership" }, items: arr(obj({ value: { ...str, description: "The figure exactly as RESUME writes it, e.g. $8.5M" }, label: { ...str, description: "2-4 words, e.g. Closed Revenue" } }), "2-4 metrics") }), "2 groups of her results, figures only from RESUME"),
      translation: arr(obj({ title: { ...str, description: "Skill the role needs, e.g. Demand Creation" }, quote: { ...str, description: "First person, how she would say it in the interview, under 35 words, tied to this company" }, proof: { ...nstr, description: "Her resume proof with figures, under 20 words; null if RESUME holds none" } }), "4-5 items"),
    }),
    company: obj({
      direction: arr(obj({ title: str, text: { ...str, description: "2-3 short sentences on where the company is heading" }, forYou: { ...str, description: "One sentence: how she uses this in the interview" } }), "3-4 strategic themes from recent sources"),
      stats: arr(obj({ value: { ...str, description: "e.g. $3.99B" }, label: { ...str, description: "What it is, period and change, under 70 characters" }, sourceUrl: str }), "2-4 headline financial or scale figures, each from a source you found"),
      push: obj({ heading: { ...str, description: "The initiative most relevant to this role, e.g. 'The CRM Push'" }, bullets: arr(str, "3-5 short facts") }),
      acquisitions: arr(obj({ name: str, text: { ...str, description: "Price if public, what it adds, under 25 words" } }), "Recent acquisitions or partnerships that matter to this role, 0-4"),
      useIt: arr(str, "3-4 bullets: how to use this company intelligence in the interview"),
    }),
    role: obj({
      match: arr(obj({
        requirement: { ...str, description: "A requirement from the posting, in a few words" },
        source: { type: "string", enum: ["Job listing", "Careers page", "Job Hunt Hub score", "Your prep"] },
        align: { ...str, description: "Where she aligns, from RESUME, one or two sentences" },
        tag: { type: "string", enum: [...MATCH_TAGS] },
      }), "7-10 requirements. Strong = clear resume evidence; Good = partial; Confirm = ask or verify; Add Example = she needs a story the resume lacks; Close Gap = a real gap to address"),
      buyers: arr(obj({ solution: str, buyer: { ...str, description: "Economic buyer title(s)" }, goal: { ...str, description: "The outcome they buy, under 6 words" } }), "4-6 products or areas she would sell and who buys them, from COMPANY, the posting or sources"),
      differentiator: { ...nstr, description: "One line: the competitive differentiator she should lead with" },
      gaps: arr(obj({ title: str, text: { ...str, description: "How to close it, 1-2 sentences" } }), "3-5 gaps and how to close each"),
      recruiterQuestions: arr(obj({ topic: str, question: { ...str, description: "The question and why, 1-2 sentences" } }), "6-8 questions she asks the recruiter"),
    }),
    money: obj({
      publishedPay: { ...str, description: "Pay stated in the posting or on file for this role, or 'None for this posting'" },
      packageGoal: { ...str, description: "One line on what she anchors the package to" },
      references: arr(obj({ value: { ...str, description: "e.g. $139K-$230K" }, label: { ...str, description: "What it is and where from, under 90 characters" }, sourceUrl: str }), "2-4 pay reference points for similar roles at this company or peers (related postings, RepVue, Levels.fyi, Glassdoor), each from a source you found"),
      referenceNote: { ...nstr, description: "One sentence on how far to trust the reference points" },
      negotiate: arr(obj({ title: { ...str, description: "e.g. Base Salary, OTE and Pay Mix, Equity, Sign-On Bonus" }, text: { ...str, description: "What to ask for, 1-2 sentences" }, why: { ...str, description: "Why, one sentence" } }), "6-8 negotiation points"),
      tip: { ...nstr, description: "One closing negotiation tip" },
    }),
    sources: arr(obj({ title: str, url: str }), "The pages you relied on, up to 14"),
  }) as Anthropic.Beta.BetaTool["input_schema"],
};

// The tool is not strict: Anthropic compiles a strict schema into a grammar, and this one is too big for it
// ("The compiled grammar is too large", Dec 4 2026). So the answer is checked here instead, leniently: a missing
// or malformed field becomes empty, a bad item is dropped, and an unknown tag becomes Confirm. Only a briefing
// with nothing in it fails (see writeBriefing).
const S = z.string().trim().transform((v) => v.slice(0, 2000)).catch("");
const N = z.string().trim().nullable().transform((v) => (v ? v.slice(0, 2000) : null)).catch(null);
/** A list that keeps the items that parse and drops the rest. */
const list = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z.array(z.unknown()).catch([]).transform((xs) => xs.flatMap((x) => { const r = item.safeParse(x); return r.success ? [r.data as z.output<T>] : []; }).slice(0, max));
const Url = z.object({ title: S, url: z.string().trim() });
export const BriefingResult = z.object({
  subtitle: S,
  about: z.object({
    intro: list(z.object({ label: S, text: S }), 8),
    highlights: list(z.object({ group: S, items: list(z.object({ value: S, label: S }), 8) }), 4),
    translation: list(z.object({ title: S, quote: S, proof: N }), 8),
  }).catch({ intro: [], highlights: [], translation: [] }),
  company: z.object({
    direction: list(z.object({ title: S, text: S, forYou: S }), 6),
    stats: list(z.object({ value: S, label: S, sourceUrl: z.string() }), 6),
    push: z.object({ heading: S, bullets: list(S, 8) }).catch({ heading: "", bullets: [] }),
    acquisitions: list(z.object({ name: S, text: S }), 6),
    useIt: list(S, 6),
  }).catch({ direction: [], stats: [], push: { heading: "", bullets: [] }, acquisitions: [], useIt: [] }),
  role: z.object({
    match: list(z.object({ requirement: S, source: S, align: S, tag: z.enum(MATCH_TAGS).catch("Confirm") }), 12),
    buyers: list(z.object({ solution: S, buyer: S, goal: S }), 8),
    differentiator: N,
    gaps: list(z.object({ title: S, text: S }), 6),
    recruiterQuestions: list(z.object({ topic: S, question: S }), 10),
  }).catch({ match: [], buyers: [], differentiator: null, gaps: [], recruiterQuestions: [] }),
  money: z.object({
    publishedPay: S,
    packageGoal: S,
    references: list(z.object({ value: S, label: S, sourceUrl: z.string() }), 6),
    referenceNote: N,
    negotiate: list(z.object({ title: S, text: S, why: S }), 10),
    tip: N,
  }).catch({ publishedPay: "", packageGoal: "", references: [], referenceNote: null, negotiate: [], tip: null }),
  sources: list(Url, 24),
});
export type BriefingResult = z.infer<typeof BriefingResult>;

// ---------------------------------------------------------------------------------------------
// The call

const SYSTEM = `You prepare Vanessa for a job interview with a one-page "Company Intelligence & Interview Prep" briefing. She is a senior enterprise sales executive who runs her job search like a strategic deal: the company is the account, the hiring team is the buying committee.

FACT RULES (absolute):
- Anything about her (employers, titles, dates, figures, scope, awards) comes only from RESUME in the context. Copy every figure exactly as RESUME writes it. Never invent, round, combine or extrapolate a number about her. If RESUME has no evidence for a requirement, say so and tag it Add Example or Close Gap.
- Never mention her quota or a quota figure. Asking the recruiter about the role's quota is fine, without a number.
- Facts about the company come from the context or from pages you find with web search. Every figure in stats and references needs the URL of the page that states it. Never guess a figure, customer, acquisition or person.
- If her previous target OTE is in the context, you may use it in The Money. Otherwise never state one.

HER STANDARD:
${BRIEF}

STYLE: built to skim. Short sentences, plain words, concrete nouns. No filler, no marketing adjectives, no markdown.`;

const TASK = (company: string, title: string) => `Research ${company} and build her one-page briefing for the ${title} interview.

Search for: the company's current strategy and product direction (last 12 months: keynotes, earnings, press releases), its latest financial results and guidance, the product area this role sells and how the company is pushing it, recent acquisitions, and pay reference points for this or similar roles (the company's own postings that publish pay ranges, RepVue, Levels.fyi, Glassdoor). Use up to 10 searches. Then call save_briefing once.

What each column must do:
1. About You: who she is in four rows, her results grouped as Individual Contributor and Sales Leadership, and Experience Translation: what the role needs, how she would say it, and the resume proof.
2. The Company: where ${company} is heading, the figures that show it, the push behind this role, acquisitions, and how to use it in the interview.
3. The Role: requirement-by-requirement match with an honest tag, the products she would sell and their economic buyers, how to close each gap, and the questions she asks the recruiter.
4. The Money: what the role pays (posted or on file), reference points with sources, and what to negotiate, each with why.`;

type Create = (p: Anthropic.Beta.MessageCreateParamsNonStreaming) => Promise<Anthropic.Beta.BetaMessage>;
export type BriefingDeps = { create?: Create };

export async function runBriefing(company: string, title: string, context: string, deps: BriefingDeps = {}): Promise<{ result: BriefingResult; seen: Set<string> }> {
  const create: Create = deps.create ?? ((p) => new Anthropic().beta.messages.create(p));
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: TASK(company, title) }];
  const all: unknown[] = [];
  const model = await aiModel();
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const res = await withAi(() => create({
      model, max_tokens: 20000, output_config: { effort: "medium" },
      system: [{ type: "text", text: SYSTEM }, { type: "text", text: context, cache_control: { type: "ephemeral" } }],
      messages,
      tools: [webSearchTool(model, 10), SAVE_TOOL],
      tool_choice: { type: "auto" },
      ...fallbackParams(model),
    }));
    all.push(...res.content);
    if (res.stop_reason === "refusal") throw new Error("The model declined to write this briefing.");
    const save = res.content.find((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use" && b.name === SAVE_TOOL.name);
    if (save) return { result: BriefingResult.parse(save.input), seen: seenUrls(all) };
    messages.push({ role: "assistant", content: res.content });
    if (res.stop_reason !== "pause_turn") messages.push({ role: "user", content: "Call save_briefing now with what you found." });
  }
  throw new Error("The briefing didn't finish. Try again in a minute.");
}

// ---------------------------------------------------------------------------------------------
// Cleaning: her figures from her resume only, no quota, company figures only with a link the search returned.

const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
/** A sentence that puts a figure on a quota (hers or anyone's). */
/** A sentence that speaks about her or her record. */
const ABOUT_HER = /\b(you|your|yours|she|her|hers|vanessa|sap)\b/i;
const quotaFigure = (s: string) => /\bquota\b/i.test(s) && /\$\s?\d|\d\s?(?:k|m|million)\b/i.test(s);

export type CleanSources = { resumeText: string; context: string; herOte: string | null; seen: Set<string> };

/**
 * Keeps only what the rules allow. `hers` text may only use figures in her resume (and her stated OTE);
 * other text may also use figures in the posting/company context and the sourced figures kept on the page.
 * Returns the briefing and how many items were taken out.
 */
export function cleanBriefing(r: BriefingResult, src: CleanSources, meta: { company: string; title: string; publishedPay: string | null; now?: Date }): Briefing {
  let removed = 0;
  const sourced = (u: string) => /^https?:\/\/\S+$/i.test(u) && src.seen.has(normUrl(u));
  const herSrc = `${src.resumeText}\n${src.herOte ?? ""}`;

  // Figures backed by a source link can be quoted anywhere else on the page.
  const stats = r.company.stats.filter((s) => sourced(s.sourceUrl) || (unsupportedFigures(s.value, src.context).length === 0 && /\d/.test(s.value)) || (removed++, false));
  const references = r.money.references.filter((x) => sourced(x.sourceUrl) || (removed++, false));
  const pageSrc = [herSrc, src.context, ...stats.map((s) => `${s.value} ${s.label}`), ...references.map((x) => `${x.value} ${x.label}`)].join("\n");

  /** Drops the sentences that break the rules; null when nothing is left. */
  const keep = (t: string | null, base: string, market = false): string | null => {
    if (!t) return t;
    // In the company column a sentence about the market may carry figures from the pages the search read (an
    // acquisition price, a growth rate), which can't be matched word for word. A sentence about her never can.
    const ok = sentences(t).filter((s) => !quotaFigure(s) && ((market && !ABOUT_HER.test(s)) || unsupportedFigures(s, base).length === 0));
    if (ok.length < sentences(t).length) removed++;
    return ok.length ? ok.join(" ") : null;
  };
  const her = (t: string | null) => keep(t, herSrc);
  const page = (t: string | null) => keep(t, pageSrc);
  const market = (t: string | null) => keep(t, pageSrc, true);
  const list = <T,>(xs: T[], f: (x: T) => T | null) => xs.flatMap((x) => { const y = f(x); if (!y) { removed++; return []; } return [y]; });

  const about = {
    intro: list(r.about.intro, (x) => { const text = her(x.text); return text ? { ...x, text } : null; }),
    highlights: r.about.highlights.map((g) => ({ ...g, items: list(g.items, (i) => (/\bquota\b/i.test(i.label) || unsupportedFigures(`${i.value} ${i.label}`, src.resumeText).length || !/\d/.test(i.value) ? null : i)) })).filter((g) => g.items.length),
    // A quote with an unsupported figure loses only that sentence; a proof the resume doesn't hold becomes "add your example".
    translation: list(r.about.translation, (x) => { const quote = her(x.quote); return quote ? { ...x, quote, proof: her(x.proof) } : null; }),
  };
  const company = {
    direction: list(r.company.direction, (x) => { const text = market(x.text); return text ? { ...x, text, forYou: page(x.forYou) ?? "" } : null; }),
    stats,
    push: { heading: r.company.push.heading, bullets: list(r.company.push.bullets, (b) => market(b)) },
    acquisitions: list(r.company.acquisitions, (x) => { const text = market(x.text); return text ? { ...x, text } : null; }),
    useIt: list(r.company.useIt, (b) => page(b)),
  };
  const role = {
    match: list(r.role.match, (x) => {
      const align = keep(x.align, `${herSrc}\n${src.context}`); // may quote the posting's numbers ("10+ years")
      return align ? { ...x, align } : { ...x, align: "Nothing in your resume shows this yet. Bring a specific example.", tag: x.tag === "Strong" || x.tag === "Good" ? "Add Example" as const : x.tag };
    }),
    buyers: r.role.buyers,
    differentiator: page(r.role.differentiator),
    gaps: list(r.role.gaps, (x) => { const text = page(x.text); return text ? { ...x, text } : null; }),
    recruiterQuestions: list(r.role.recruiterQuestions, (x) => { const question = page(x.question); return question ? { ...x, question } : null; }),
  };
  const posted = meta.publishedPay ?? (unsupportedFigures(r.money.publishedPay, src.context).length ? "None for this posting" : r.money.publishedPay);
  const money = {
    pay: [
      { label: "Published Pay", value: posted || "None for this posting" },
      { label: "Previous Target OTE", value: src.herOte?.trim() || "[Your number]" },
      { label: "Package Goal", value: page(r.money.packageGoal) ?? "Commensurate with scope and revenue ownership" },
    ],
    references,
    referenceNote: page(r.money.referenceNote),
    negotiate: list(r.money.negotiate, (x) => { const text = page(x.text); return text ? { ...x, text, why: page(x.why) ?? "" } : null; }),
    tip: page(r.money.tip),
  };

  // Sources: the pages the search returned, plus any cited figure's page, once each.
  const seenOnce = new Set<string>();
  const sources = [...r.sources, ...stats.map((s) => ({ title: s.label, url: s.sourceUrl })), ...references.map((x) => ({ title: x.label, url: x.sourceUrl }))]
    .filter((s) => sourced(s.url) && !seenOnce.has(normUrl(s.url)) && seenOnce.add(normUrl(s.url)))
    .slice(0, 16).map((s) => ({ title: s.title.slice(0, 120) || s.url, url: s.url }));

  return { subtitle: r.subtitle, companyName: meta.company, title: meta.title, writtenAt: (meta.now ?? new Date()).toISOString(), about, company, role, money, sources, removed };
}

// ---------------------------------------------------------------------------------------------
// Context and the background queue

const money = (n: number | null | undefined) => (n ? `$${Math.round(n / 1000)}K` : null);
const range = (a: number | null | undefined, b: number | null | undefined) => (a && b && a !== b ? `${money(a)}-${money(b)}` : money(a ?? b));

/** Pay on file for this role: the posting's range, or what she entered on the application. */
export function payOnFile(job: { salaryMin: number | null; salaryMax: number | null; oteMin: number | null; oteMax: number | null } | null, app: { baseSalary: number | null; ote: number | null }) {
  const parts = [
    range(job?.salaryMin, job?.salaryMax) && `${range(job?.salaryMin, job?.salaryMax)} base (posted)`,
    range(job?.oteMin, job?.oteMax) && `${range(job?.oteMin, job?.oteMax)} OTE (posted)`,
    !job?.salaryMin && !job?.salaryMax && app.baseSalary ? `${money(app.baseSalary)} base (on file)` : null,
    !job?.oteMin && !job?.oteMax && app.ote ? `${money(app.ote)} OTE (on file)` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

export function briefingContext(base: string, extra: { pay: string | null; herOte: string | null; financials: string | null; news: { headline: string; url: string | null }[]; today: string }) {
  return [
    `TODAY: ${extra.today}`,
    base,
    `PAY ON FILE FOR THIS ROLE: ${extra.pay ?? "none published"}`,
    extra.herOte ? `HER PREVIOUS TARGET OTE (she entered it): ${extra.herOte}` : "HER PREVIOUS TARGET OTE: not given. Do not state one.",
    extra.financials ? `COMPANY FINANCIALS ON FILE: ${extra.financials}` : "",
    extra.news.length ? `NEWS ON FILE:\n${extra.news.map((n) => `- ${n.headline}${n.url ? ` (${n.url})` : ""}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

const INCOMPLETE = "The briefing came back incomplete. Try again.";
/** The short reason inside an Anthropic error, without the JSON around it. */
const apiReason = (e: InstanceType<typeof Anthropic.APIError>) => ((e.error as { error?: { message?: string } } | undefined)?.error?.message ?? e.message).slice(0, 200);

let chain: Promise<unknown> = Promise.resolve();

/** Writes one briefing into its saved row (already marked running). Never throws: a failure is saved on the row. */
export async function writeBriefing(db: PrismaClient, prepId: string, load: () => Promise<{ company: string; title: string; context: string; resumeText: string; herOte: string | null; publishedPay: string | null }>, deps: BriefingDeps = {}) {
  try {
    const l = await load();
    const { result, seen } = await runBriefing(l.company, l.title, l.context, deps);
    const briefing = cleanBriefing(result, { resumeText: l.resumeText, context: l.context, herOte: l.herOte, seen }, { company: l.company, title: l.title, publishedPay: l.publishedPay });
    if (!briefing.role.match.length && !briefing.about.intro.length && !briefing.company.direction.length) throw new Error(INCOMPLETE);
    await db.interviewPrep.update({ where: { id: prepId }, data: { output: JSON.stringify({ status: "done", briefing } satisfies BriefingState) } });
  } catch (e) {
    const error = pauseMessage(e)
      ?? (e instanceof Anthropic.RateLimitError ? "Anthropic is rate-limiting requests. Try again in a minute."
      : e instanceof z.ZodError ? INCOMPLETE
      // Anthropic's own errors arrive as raw JSON; say it in plain words and keep its short reason.
      : e instanceof Anthropic.APIError ? `Anthropic couldn't write the briefing (error ${e.status ?? "unknown"}). Try again in a minute. If it happens again, share this: ${apiReason(e)}`
      : (e as Error).message || "The briefing failed");
    console.error(`briefing ${prepId}:`, error);
    await db.interviewPrep.update({ where: { id: prepId }, data: { output: JSON.stringify({ status: "error", error: error.slice(0, 500) } satisfies BriefingState) } }).catch(() => null);
  }
}

/** Queues a briefing (one at a time, so the 512 MB web server never runs several) and returns at once. */
export function queueBriefing(db: PrismaClient, prepId: string, load: Parameters<typeof writeBriefing>[2], deps: BriefingDeps = {}) {
  const job = chain.then(() => writeBriefing(db, prepId, load, deps));
  chain = job;
  return job;
}
