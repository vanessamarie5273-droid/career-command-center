import { z } from "zod";
import { aiError, aiNotConfigured, route } from "@/lib/api";
import { prisma } from "@/lib/db";
import { assistantConfigured } from "@/lib/assistant";
import { MOCK_FINISH, PERSONAS, loadInterview, mockTurn, type MockMessage } from "@/lib/interview";
import { parseOutline } from "@/lib/mindmap";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

// The saved row, for the page to poll while a one-page briefing is being written.
export const GET = route<Ctx>("VIEWER", async (_req, { params }) => prisma.interviewPrep.findUniqueOrThrow({ where: { id: (await params).id } }));

// One mock-interview turn: her answer in, the interviewer's feedback and next question out. finish ends with a debrief.
export const POST = route<Ctx>("EDITOR", async (req, { params }) => {
  if (!assistantConfigured()) return aiNotConfigured("Interview prep");
  const b = z.object({ answer: z.string().max(8000).optional(), finish: z.boolean().optional() }).parse(await req.json());
  const prep = await prisma.interviewPrep.findUniqueOrThrow({ where: { id: (await params).id } });
  if (prep.kind !== "mock") return Response.json({ error: "Not a mock interview" }, { status: 400 });
  const said = b.finish ? MOCK_FINISH : b.answer?.trim();
  if (!said) return Response.json({ error: "Type your answer first." }, { status: 400 });
  const { app, title, context } = await loadInterview(prep.applicationId);
  const history = [...((prep.messages ?? []) as MockMessage[]), { role: "user" as const, content: said }];
  try {
    const reply = await mockTurn(z.enum(PERSONAS).parse(prep.persona), app.company.name, title, context, history);
    return prisma.interviewPrep.update({ where: { id: prep.id }, data: { messages: [...history, { role: "assistant", content: reply }] } });
  } catch (e) { return aiError(e); }
});

// Her edits to a saved mind map's outline, saved in place.
export const PATCH = route<Ctx>("EDITOR", async (req, { params }) => {
  const b = z.object({ output: z.string().min(1).max(20000) }).parse(await req.json());
  const prep = await prisma.interviewPrep.findUniqueOrThrow({ where: { id: (await params).id } });
  if (prep.kind !== "mindmap") return Response.json({ error: "Only a mind map can be edited here" }, { status: 400 });
  if (!parseOutline(b.output)?.children.length) return Response.json({ error: "Keep the title on the first line and at least one branch starting with \"- \"." }, { status: 400 });
  return prisma.interviewPrep.update({ where: { id: prep.id }, data: { output: b.output.trim() } });
});
