import { z } from "zod";
import { aiError, aiNotConfigured, route } from "@/lib/api";
import { prisma } from "@/lib/db";
import { assistantConfigured } from "@/lib/assistant";
import { MOCK_OPENER, PERSONAS, loadBriefing, loadInterview, mockTurn, writeFollowup, writeMindMap, writePrep, type MockMessage } from "@/lib/interview";
import { queueBriefing, type BriefingState } from "@/lib/prepBriefing";

export const maxDuration = 300;

// Starts a prep sheet, a mind map, a mock interview (returns the first question), a follow-up email from her notes,
// or the one-page briefing (researched in the background; the page polls GET /api/interview/[id]).
export const POST = route("EDITOR", async (req, _c, u) => {
  if (!assistantConfigured()) return aiNotConfigured("Interview prep");
  const b = z.object({ applicationId: z.string(), kind: z.enum(["prep", "mindmap", "mock", "followup", "briefing"]), persona: z.enum(PERSONAS), notes: z.string().max(20000).optional(), herOte: z.string().max(120).optional() }).parse(await req.json());
  if (b.kind === "followup" && !b.notes?.trim()) return Response.json({ error: "Paste your notes from the interview first." }, { status: 400 });
  const { app, resumeText, title, context } = await loadInterview(b.applicationId);
  if (resumeText.trim().split(/\s+/).length < 100) return Response.json({ error: "Upload a text-based resume to the Resume Library first. Prep only uses facts from it." }, { status: 400 });

  if (b.kind === "briefing") {
    // Her previous target OTE, if she typed it, is the only pay figure about her the briefing may state.
    const herOte = b.herOte?.trim() || null;
    const running: BriefingState = { status: "running", startedAt: new Date().toISOString() };
    const prep = await prisma.interviewPrep.create({ data: { applicationId: app.id, kind: "briefing", persona: "all", input: herOte, output: JSON.stringify(running) } });
    void queueBriefing(prisma, prep.id, () => loadBriefing(app.id, herOte));
    await prisma.auditLog.create({ data: { userId: u.sub, entity: "InterviewPrep", entityId: prep.id, action: "create", changes: { kind: b.kind } } });
    return prep;
  }

  try {
    let data: { output?: string; messages?: MockMessage[]; input?: string };
    if (b.kind === "prep") data = { output: await writePrep(b.persona, context) };
    else if (b.kind === "mindmap") data = { output: await writeMindMap(b.persona, app.company.name, title, resumeText, context) };
    else if (b.kind === "followup") data = { input: b.notes, output: await writeFollowup(b.persona, b.notes!, context) };
    else {
      const history: MockMessage[] = [{ role: "user", content: MOCK_OPENER }];
      data = { messages: [...history, { role: "assistant", content: await mockTurn(b.persona, app.company.name, title, context, history) }] };
    }
    const prep = await prisma.interviewPrep.create({ data: { applicationId: app.id, kind: b.kind, persona: b.persona, ...data } });
    if (b.kind === "followup") await prisma.activity.create({ data: { applicationId: app.id, kind: "interview", body: `Interview debrief (${b.persona.replace("_", " ")}):\n${b.notes}` } });
    await prisma.auditLog.create({ data: { userId: u.sub, entity: "InterviewPrep", entityId: prep.id, action: "create", changes: { kind: b.kind, persona: b.persona } } });
    return prep;
  } catch (e) { return aiError(e); }
});
