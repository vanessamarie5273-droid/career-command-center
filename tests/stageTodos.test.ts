import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { testDb, makeCompany } from "./setup-db";
import { moveStage } from "@/lib/applications";
import { markApplied } from "@/lib/apply";
import { completeNextAction, completeTask } from "@/lib/todos";
import { bookStageTodos, redateForInterview, stagePlan } from "@/lib/stageTodos";

const DAY = 86400_000;

// Dec 1: she applied (Axway) and found Next action blank and no dated to-dos, because only Mark Applied booked any.
describe("every status books its own dated to-dos", () => {
  let db: PrismaClient;
  beforeAll(() => { db = testDb(); });
  afterAll(() => db.$disconnect());

  async function saved(name: string, stage: "READY_TO_APPLY" | "APPLIED" = "READY_TO_APPLY") {
    const c = await makeCompany(db, { name });
    return db.application.create({ data: { companyId: c.id, title: "Strategic Account Executive", stage, stageHistory: { create: { to: stage } } } });
  }
  const open = (id: string) => db.task.findMany({ where: { applicationId: id, done: false }, orderBy: { dueAt: "asc" } });

  it("changing the status to Applied fills Next action and Due and books three dated follow-ups", async () => {
    const app = await saved("Axwayco");
    const before = Date.now();
    const r = await moveStage(db, app.id, "APPLIED", null);
    expect(r.ok).toBe(true);
    const a = await db.application.findUniqueOrThrow({ where: { id: app.id } });
    expect(a.nextAction).toBe("Send the Axwayco hiring manager your point of view (Application Kit)");
    expect(a.nextActionDue!.getTime()).toBeGreaterThanOrEqual(before + 2 * DAY - 1000);
    const tasks = await open(app.id);
    expect(tasks.map((t) => t.title)).toEqual([
      "Send the Axwayco hiring manager your point of view (Application Kit)",
      "Follow up on your Axwayco application with the recruiter",
      "Follow up on your Axwayco application through a second contact or a referral",
    ]);
    expect(tasks.every((t) => t.dueAt && t.source === "system")).toBe(true);
    // The table shows the same thing the detail page does.
    if (r.ok) expect(r.app.nextAction).toBe(a.nextAction);
  });

  it("books once per stage: Mark Applied after the status change adds nothing, and checked-off to-dos stay checked off", async () => {
    const c = await makeCompany(db, { name: "Onceagain" });
    const job = await db.job.create({ data: { companyId: c.id, fingerprint: `st-${Math.random()}`, title: "Enterprise AE", applyUrl: "https://example.com/j/1" } });
    const app = await db.application.create({ data: { companyId: c.id, jobId: job.id, title: job.title, stage: "READY_TO_APPLY", stageHistory: { create: { to: "READY_TO_APPLY" } } } });
    await moveStage(db, app.id, "APPLIED", null);
    await markApplied(db, job.id, null, null);
    expect(await db.task.count({ where: { applicationId: app.id } })).toBe(3);
    const [first] = await open(app.id);
    await completeTask(db, first.id);
    expect(await bookStageTodos(db, app.id)).toEqual([]);
    expect(await db.task.count({ where: { applicationId: app.id } })).toBe(3);
  });

  it("checking off the next action brings up the next dated to-do", async () => {
    const app = await saved("Promoco");
    await moveStage(db, app.id, "APPLIED", null);
    await completeNextAction(db, app.id);
    const a = await db.application.findUniqueOrThrow({ where: { id: app.id } });
    expect(a.nextAction).toBe("Follow up on your Promoco application with the recruiter");
    expect(a.nextActionDue).not.toBeNull();
  });

  it("each interview stage retires the last stage's to-dos and books prep, a thank-you and a follow-up", async () => {
    const app = await saved("Stageco");
    await moveStage(db, app.id, "APPLIED", null);
    await moveStage(db, app.id, "HIRING_MANAGER", null);
    const titles = (await open(app.id)).map((t) => t.title);
    expect(titles).toEqual([
      "Prep for the Stageco hiring manager interview: their top problem and your 30-60-90 plan",
      "Send the Stageco hiring manager a thank-you with one insight from the conversation",
      "Follow up with the Stageco recruiter on next steps after the hiring manager interview",
    ]);
    expect((await db.application.findUniqueOrThrow({ where: { id: app.id } })).nextAction).toBe(titles[0]);
    await moveStage(db, app.id, "REJECTED", null);
    expect(await open(app.id)).toHaveLength(0);
    expect((await db.application.findUniqueOrThrow({ where: { id: app.id } })).nextAction).toBeNull();
  });

  it("keeps her own next action and her own to-dos", async () => {
    const app = await saved("Mineco");
    await db.application.update({ where: { id: app.id }, data: { nextAction: "Call Dana for a referral", nextActionDue: new Date(Date.now() + DAY) } });
    await db.task.create({ data: { applicationId: app.id, title: "Ask Dana for a referral", dueAt: new Date(), source: "manual" } });
    await moveStage(db, app.id, "APPLIED", null, { keepTodos: true });
    await bookStageTodos(db, app.id);
    const a = await db.application.findUniqueOrThrow({ where: { id: app.id } });
    expect(a.nextAction).toBe("Call Dana for a referral");
    expect((await open(app.id)).map((t) => t.source).sort()).toEqual(["manual", "system", "system", "system"]);
  });

  it("dates interview to-dos around the interview, and moves them when the date is set later", async () => {
    const entered = new Date("2026-12-01T16:00:00Z");
    const iv = new Date("2026-12-08T17:00:00Z");
    const [prep, thanks, follow] = stagePlan("RECRUITER_CONTACT", "Dateco", entered, iv);
    expect(prep.dueAt.toISOString()).toBe("2026-12-07T17:00:00.000Z");
    expect(thanks.dueAt.toISOString()).toBe("2026-12-08T17:00:00.000Z");
    expect(follow.dueAt.toISOString()).toBe("2026-12-13T17:00:00.000Z");

    const app = await saved("Dateco", "APPLIED");
    await moveStage(db, app.id, "RECRUITER_CONTACT", null);
    const when = new Date(Date.now() + 6 * DAY);
    await db.application.update({ where: { id: app.id }, data: { interviewAt: when } });
    expect(await redateForInterview(db, app.id)).toBe(3);
    const [p, t, f] = await open(app.id);
    expect(p.dueAt!.getTime()).toBe(when.getTime() - DAY);
    expect(t.dueAt!.getTime()).toBe(when.getTime());
    expect(f.dueAt!.getTime()).toBe(when.getTime() + 5 * DAY);
    expect((await db.application.findUniqueOrThrow({ where: { id: app.id } })).nextActionDue!.getTime()).toBe(when.getTime() - DAY);
  });

  it("books nothing before she applies", async () => {
    const app = await saved("Laterco", "APPLIED");
    await moveStage(db, app.id, "READY_TO_APPLY", null);
    expect(await open(app.id)).toHaveLength(0);
  });
});
