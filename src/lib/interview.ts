// Interview prep by buying-committee persona: prep sheets, mock interviews with scored feedback, and follow-up emails.
// Built on the Application Kit's context, so answers use only facts from her resume and stated profile.
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "./db";
import { BRIEF, SYSTEM, kitContext, unsupportedFigures, writeOver, type KitInput } from "./kit";
import { parseOutline, pruneMap, toOutline, type MapNode } from "./mindmap";
import { MOCK_FINISH, MOCK_OPENER, PERSONAS, PERSONA_LABEL, type MockMessage, type Persona } from "./personas";
import { briefingContext, payOnFile } from "./prepBriefing";

export { MOCK_FINISH, MOCK_OPENER, PERSONAS, PERSONA_LABEL, type MockMessage, type Persona };

export const PERSONA_FOCUS: Record<Persona, string> = {
  recruiter: "clear fit, low risk, easy to advance: role match, compensation range, timing, motivation for leaving, red flags",
  hiring_manager: "ramp speed, pipeline, quota attainment, coachability: how she builds pipeline, forecasts, runs deals and takes coaching",
  executive: "strategic impact, revenue growth, competitive position: how she would move the number and the market",
  peer: "collaboration, credibility, shared wins: how she works with SEs, partners, marketing and other reps",
  hr: "culture fit, stability, decision safety: tenure, how she handles conflict and setbacks, why this company",
};

export const MOCK_QUESTIONS = 6;

/** Kit context plus what the application record knows about this process. */
export function interviewContext(input: KitInput, app: { stage: string; recruiterName: string | null; hiringManagerName: string | null; interviewNotes: string | null; pov: string | null }) {
  return [
    kitContext(input),
    `PROCESS SO FAR: stage ${app.stage.toLowerCase().replace(/_/g, " ")}.${app.recruiterName ? ` Recruiter: ${app.recruiterName}.` : ""}${app.hiringManagerName ? ` Hiring manager: ${app.hiringManagerName}.` : ""}`,
    app.interviewNotes ? `HER INTERVIEW NOTES:\n${app.interviewNotes.slice(0, 8000)}` : "",
    app.pov ? `HER POINT OF VIEW FOR THIS ROLE (from her Application Kit):\n${app.pov.slice(0, 6000)}` : "",
  ].filter(Boolean).join("\n\n");
}

const prepTask = (p: Persona) => `Write an interview prep sheet for her conversation with the ${PERSONA_LABEL[p].toLowerCase()}, who cares about ${PERSONA_FOCUS[p]}.
Sections:
WHAT THEY NEED FROM THIS CONVERSATION: two sentences.
THE ONE THING TO LAND: one sentence she should make sure they remember.
LIKELY QUESTIONS: eight questions this person is likely to ask, drawn from the posting and their role. Under each, a drafted answer of 60 to 110 words in her voice that answers What do you need? Why am I built for it? Why does it matter now? Use only her facts; where she needs a story the resume does not hold, write "[Your example: ...]" describing what kind of story fits.
QUESTIONS TO ASK THEM: four sharp questions that show she has started doing the job and that set up the next conversation.
WATCH-OUTS: two or three places where her background could read as a risk to this person, and the reframe for each.`;

const followupTask = (p: Persona, notes: string) => `She just finished an interview with the ${PERSONA_LABEL[p].toLowerCase()}. Her notes:
"""
${notes.slice(0, 12000)}
"""
Write the follow-up email she sends today, under 180 words. Start with "Subject:" on its own line. Recap the one priority they named, in their words from her notes. Add one specific insight or idea that moves that priority forward, using only her facts and the context. Ask for the next step by name (a meeting with a specific person, or the next stage), and if natural, ask who else she should speak with. Confident, warm, no gratitude-heavy opener: one short line of thanks at most. Sign "Kindest Regards," and her name.
Then, after a line with "---", write NEXT STEPS: three bullets on what she should do before the next conversation.`;

const mockInstructions = (p: Persona, company: string, title: string) => `You are the ${PERSONA_LABEL[p].toLowerCase()} at ${company}, interviewing Vanessa for ${title}. You care about ${PERSONA_FOCUS[p]}. Be realistic: probe vague answers, ask for numbers, and push on risks in her background the way a real interviewer at this company would.

How the session runs:
- Ask one question at a time. Ask ${MOCK_QUESTIONS} questions in total, drawn from the posting and your role.
- After each of her answers, reply in this exact shape, then stop:
FEEDBACK
Results x/5 · Numbers x/5 · Stakes x/5 · Brevity x/5
What landed: one sentence.
Tighten: one sentence on the biggest fix.
Stronger version: her answer rewritten in under 110 words, using ONLY facts from RESUME and what she said. Never invent figures or stories; if a number would help and she has none, write [your number].
NEXT QUESTION
(your next question, or "That's my last question." after question ${MOCK_QUESTIONS})
- When she asks to end, or after her answer to question ${MOCK_QUESTIONS}, give OVERALL DEBRIEF instead: would you advance her and why, her two strongest moments, the two answers to rework, and the one question she should prepare for next round.
- Stay in role as the interviewer for questions. Plain text only, no markdown.

Her standard, which is what you score against:
${BRIEF}

Scoring: Results = outcomes, not activities. Numbers = specific, verifiable figures from her record. Stakes = ties her answer to this company's problem and why it matters now. Brevity = under about 90 seconds spoken, no filler.`;

// What the persona-specific branches hold. Compensation only comes up with the recruiter and HR.
const MAP_PERSONA_BRANCHES: Record<Persona, string> = {
  recruiter: `- Recruiter Questions: five or six questions she asks the recruiter (growth strategy for the role, territory, how the role is measured and ramped, compensation structure, what the hiring manager values most), each "Topic: question in a few words".
- Compensation Expectations: "Posted Range: ..." only if the posting states one, then "My Number: [Your number]" and "Package Goal: ..." one line on anchoring to total compensation and scope. Never state a figure that is not in the posting.`,
  hiring_manager: `- Hiring Manager Questions: five questions she asks about pipeline, territory, forecast, ramp and what great looks like at 90 days, each "Topic: question in a few words".
- First 90 Days: three children (First 30 Days, Days 31-60, Days 61-90), each with two short actions. No revenue promises.`,
  executive: `- Executive Questions: four questions on strategy, market position and where the number comes from, each "Topic: question in a few words".
- Strategic Impact: three children on how she would move revenue and competitive position, from her facts.`,
  peer: `- Peer Questions: four questions on how deals are worked together (SEs, partners, marketing, other reps), each "Topic: question in a few words".
- Shared Wins: three children on how she has worked across teams, from her facts.`,
  hr: `- HR Questions: four questions on team, culture, stability and how success is reviewed, each "Topic: question in a few words".
- Compensation Expectations: "Posted Range: ..." only if the posting states one, then "My Number: [Your number]" and "Package Goal: ..." one line on anchoring to total compensation and scope. Never state a figure that is not in the posting.`,
};

const mindMapTask = (p: Persona, company: string, title: string) => `Build an interview prep mind map for her conversation with the ${PERSONA_LABEL[p].toLowerCase()} for ${title} at ${company}. This person cares about ${PERSONA_FOCUS[p]}.

OUTPUT FORMAT (strict): an indented outline and nothing else. First line is the root: "${company} ${title} Interview Prep" (shorten the title if it is long). Every other line starts with "- " and is indented two spaces per level under its parent. At most three levels below the root. Each line is one short node, under 70 characters, written "Label: detail" where a detail helps. No sentences, no markdown, no blank lines.

BRANCHES, in this order:
- Professional Introduction: four children: Background, Most Recent Role, Core Expertise, and the angle she leads with for this company.
- Performance Highlights: two or three children grouping her results (for example Individual Contributor, Sales Leadership), each with up to four "Metric: figure" children. Copy every figure exactly as RESUME writes it. Never use a number that is not in RESUME, never round or combine, and never mention quota.
- Why ${company}: two children (Why ${company}, Why This Role), each with "Problem: ..." and "Solution: ..." or "Focus: ..." and "Outcome: ..." children inferred from the posting and company context.
- Portfolio & Economic Buyers: four to six children, "Product or area: buyer title (the outcome they buy)", only products, areas and buyers that COMPANY or JOB POSTING names.
- Experience Translation: four or five children mapping what she has done to what this role needs, "Skill: how it applies here".
${MAP_PERSONA_BRANCHES[p]}
- Closing Statement: two children: "Core Strength: ..." and "Closing Question: ..." (the question that asks for the next step or surfaces any concern about her background).`;

/** Her figures only: a node under Performance Highlights may only use numbers in her resume; anywhere else, numbers in the
 * resume, posting or company context. Nothing about quota with a figure, ever. */
export function cleanMindMap(root: MapNode, resumeText: string, context: string) {
  return pruneMap(root, (n, path) => {
    if (/\bquota\b/i.test(n.label) && /\d/.test(n.label)) return true;
    const hers = path.some((a) => /performance|highlight|track record|results/i.test(a.label)) || /performance|highlight/i.test(n.label);
    return unsupportedFigures(n.label, hers ? resumeText : context).length > 0;
  });
}

/** Writes the map, keeps only supported nodes, and returns the saved outline text. */
export async function writeMindMap(persona: Persona, company: string, title: string, resumeText: string, context: string) {
  const text = await writeOver(new Anthropic(), SYSTEM, context, [{ role: "user", content: mindMapTask(persona, company, title) }], "medium", "mind map");
  const tree = parseOutline(text);
  if (!tree || !tree.children.length) throw new Error("The mind map came back empty. Try again.");
  return toOutline(cleanMindMap(tree, resumeText, context).root);
}

export async function writePrep(persona: Persona, context: string) {
  return writeOver(new Anthropic(), SYSTEM, context, [{ role: "user", content: prepTask(persona) }], "high", "prep sheet");
}

export async function writeFollowup(persona: Persona, notes: string, context: string) {
  return writeOver(new Anthropic(), SYSTEM, context, [{ role: "user", content: followupTask(persona, notes) }], "medium", "follow-up email");
}

/** Next interviewer turn. The history starts with MOCK_OPENER and alternates; the caller appends her answer before calling. */
export async function mockTurn(persona: Persona, company: string, title: string, context: string, history: MockMessage[]) {
  return writeOver(new Anthropic(), mockInstructions(persona, company, title), context, history, "medium", "interview turn");
}

/** Everything an interview call needs for one application: its company, job, best resume text and latest kit. */
export async function loadInterview(applicationId: string) {
  const a = await prisma.application.findUniqueOrThrow({ where: { id: applicationId }, include: { company: { include: { news: { orderBy: { createdAt: "desc" }, take: 5 } } }, job: { include: { kits: { orderBy: { createdAt: "desc" }, take: 1 } } }, resume: { select: { text: true } } } });
  const kit = a.job?.kits[0];
  const kitResume = kit?.resumeDocId ? await prisma.document.findUnique({ where: { id: kit.resumeDocId }, select: { text: true } }) : null;
  const original = await prisma.document.findFirst({ where: { kind: "resume", isTailored: false }, orderBy: { createdAt: "desc" }, select: { text: true } });
  const resumeText = a.resume?.text || kitResume?.text || original?.text || "";
  const c = a.company;
  const input: KitInput = {
    resumeText,
    job: { title: a.job?.title ?? a.title, location: a.job?.location ?? null, descriptionText: a.job?.descriptionText ?? a.jdSnapshot, requiredQuals: a.job?.requiredQuals ?? null, preferredQuals: a.job?.preferredQuals ?? null },
    company: { name: c.name, category: c.category, maturity: c.maturity, description: c.description, keyProducts: c.keyProducts, customers: c.customers, buyerPersonas: c.buyerPersonas, risks: c.risks, news: c.news.map((n) => n.headline) },
  };
  const pov = (kit?.parts as Record<string, string> | undefined)?.pov ?? null;
  return { app: a, resumeText, title: input.job.title, context: interviewContext(input, { stage: a.stage, recruiterName: a.recruiterName, hiringManagerName: a.hiringManagerName, interviewNotes: a.interviewNotes, pov }) };
}

/** What the one-page briefing is written from: the interview context plus pay on file, her OTE, financials, news and the fit score. */
export async function loadBriefing(applicationId: string, herOte: string | null) {
  const { app, resumeText, title, context } = await loadInterview(applicationId);
  const c = app.company, j = app.job;
  const publishedPay = payOnFile(j, app);
  const reasons = Array.isArray(j?.scoreReasons) ? (j!.scoreReasons as { delta?: string; text?: string }[]).filter((r) => r?.text).map((r) => `${r.delta ?? ""} ${r.text}`.trim()) : [];
  const financials = [c.revenue && `Revenue: ${c.revenue}`, c.revenueGrowth && `Growth: ${c.revenueGrowth}`, c.fundingSummary && `Funding: ${c.fundingSummary}`, c.valuation && `Valuation: ${c.valuation}`, c.financialSourceUrl && `Source: ${c.financialSourceUrl}`].filter(Boolean).join(" · ");
  const full = briefingContext([
    context,
    j?.score != null ? `JOB HUNT HUB FIT SCORE: ${j.score}/100${reasons.length ? `\n${reasons.map((r) => `- ${r}`).join("\n")}` : ""}` : "",
  ].filter(Boolean).join("\n\n"), { pay: publishedPay, herOte, financials: financials || null, news: c.news.map((n) => ({ headline: n.headline, url: n.url })), today: new Date().toISOString().slice(0, 10) });
  return { company: c.name, title, context: full, resumeText, herOte, publishedPay };
}
