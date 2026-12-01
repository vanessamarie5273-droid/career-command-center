// Every status books its own dated to-dos (Dec 1: she applied and found Next action blank and no to-do dates).
// One playbook per stage, used by every path that changes a status: Mark Applied, the status menu and board,
// marking jobs applied in bulk, and Outlook emails. Going forward only: applications that moved before this
// shipped are left as they are (she said so, Dec 1).
import type { PrismaClient, Stage } from "@prisma/client";
import { STAGE_LABEL } from "./format";
import { todoKey } from "./pipeline";

const DAY = 86400_000;
const SLACK = 5 * 60_000;

export type PlannedTodo = { title: string; dueAt: Date; step: "prep" | "thanks" | "follow" | "other" };

/**
 * The to-dos a stage books, dated from when the application entered it. Interview stages date prep, the thank-you
 * note and the follow-up around the interview when its date is known, and from the move when it is not.
 */
export function stagePlan(stage: Stage, company: string, enteredAt: Date, interviewAt?: Date | null): PlannedTodo[] {
  const d = (n: number, from = enteredAt) => new Date(from.getTime() + n * DAY);
  const iv = interviewAt && interviewAt.getTime() > enteredAt.getTime() - SLACK ? interviewAt : null;
  const prep = iv ? new Date(Math.max(enteredAt.getTime(), iv.getTime() - DAY)) : d(1);
  const thanks = iv ? d(0, iv) : d(3);
  const follow = iv ? d(5, iv) : d(8);
  const interview = (p: string, t: string, f: string): PlannedTodo[] => [
    { title: p, dueAt: prep, step: "prep" }, { title: t, dueAt: thanks, step: "thanks" }, { title: f, dueAt: follow, step: "follow" },
  ];
  switch (stage) {
    case "APPLIED":
      // The first two say exactly what Mark Applied always booked, so earlier applications match them.
      return [
        { title: `Send the ${company} hiring manager your point of view (Application Kit)`, dueAt: d(2), step: "other" },
        { title: `Follow up on your ${company} application with the recruiter`, dueAt: d(5), step: "other" },
        { title: `Follow up on your ${company} application through a second contact or a referral`, dueAt: d(10), step: "other" },
      ];
    case "RECRUITER_CONTACT":
      return interview(
        `Prep for the ${company} recruiter screen: your why-me, comp range and timeline`,
        `Send the ${company} recruiter a thank-you and confirm the next step`,
        `Follow up with the ${company} recruiter on next steps`,
      );
    case "HIRING_MANAGER":
      return interview(
        `Prep for the ${company} hiring manager interview: their top problem and your 30-60-90 plan`,
        `Send the ${company} hiring manager a thank-you with one insight from the conversation`,
        `Follow up with the ${company} recruiter on next steps after the hiring manager interview`,
      );
    case "INTERVIEWING":
      return interview(
        `Prep for the ${company} interviews: a story with numbers for each interviewer`,
        `Send each ${company} interviewer a thank-you note`,
        `Follow up with the ${company} recruiter on timing and next steps`,
      );
    case "FINAL_INTERVIEW":
      return interview(
        `Prep for the ${company} final interview: business case, 30-60-90 plan and references ready`,
        `Send the ${company} final panel thank-you notes`,
        `Follow up with the ${company} recruiter on the decision timeline`,
      );
    case "OFFER":
      return [
        { title: `Review the ${company} offer against your comp target and set your counter`, dueAt: d(1), step: "other" },
        { title: `Respond to the ${company} offer with your counter or your yes`, dueAt: d(3), step: "other" },
      ];
    default:
      return []; // Ready to Apply, closed and on-hold applications book nothing.
  }
}

/** When the application entered its current stage: the latest recorded move into it, else when she applied or saved it. */
async function enteredAt(db: PrismaClient, app: { id: string; stage: Stage; appliedAt: Date | null; createdAt: Date }) {
  const m = await db.stageChange.findFirst({ where: { applicationId: app.id, to: app.stage }, orderBy: { at: "desc" }, select: { at: true } });
  return m?.at ?? (app.stage === "APPLIED" ? app.appliedAt : null) ?? app.createdAt;
}

/** The note that marks a stage's to-dos as booked, so checking them off or deleting them never brings them back. */
const MARK = "Booked the to-dos for ";

/** True when this stage's to-dos were already booked since the application entered it. */
async function alreadyBooked(db: PrismaClient, appId: string, since: Date) {
  const [tasks, note] = await Promise.all([
    db.task.count({ where: { applicationId: appId, source: "system", contactId: null, createdAt: { gte: since } } }),
    db.activity.count({ where: { applicationId: appId, kind: "note", body: { startsWith: MARK }, at: { gte: since } } }),
  ]);
  return tasks + note > 0;
}

/**
 * Books the current stage's to-dos once per visit to the stage, skipping any she already has open, and fills in
 * Next action and Due with the first of them when they are empty. `anchor` dates the plan (defaults to when the
 * application entered the stage).
 */
export async function bookStageTodos(db: PrismaClient, appId: string, opts: { anchor?: Date } = {}) {
  const app = await db.application.findUniqueOrThrow({ where: { id: appId }, include: { company: { select: { name: true } } } });
  const since = await enteredAt(db, app);
  if (await alreadyBooked(db, app.id, since)) return [];
  const plan = stagePlan(app.stage, app.company.name, opts.anchor ?? since, app.interviewAt);
  if (!plan.length) return [];
  const open = await db.task.findMany({ where: { applicationId: app.id, done: false }, select: { title: true } });
  const have = new Set(open.map((t) => todoKey(t.title)));
  const fresh = plan.filter((p) => !have.has(todoKey(p.title)));
  if (fresh.length) await db.task.createMany({ data: fresh.map((p) => ({ applicationId: app.id, title: p.title, dueAt: p.dueAt, source: "system" })) });
  const first = [...plan].sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0];
  if (!app.nextAction && !app.nextActionDue) await db.application.update({ where: { id: app.id }, data: { nextAction: first.title, nextActionDue: first.dueAt } });
  await db.activity.create({ data: { applicationId: app.id, kind: "note", body: `${MARK}${STAGE_LABEL[app.stage] ?? app.stage}: ${plan.map((p) => p.title).join("; ")}` } });
  return plan;
}

/**
 * When Next action is empty, brings up the next open dated to-do so the application always shows its current
 * step. Runs after a to-do is checked off.
 */
export async function promoteNextAction(db: PrismaClient, appId: string) {
  const app = await db.application.findUnique({ where: { id: appId }, select: { nextAction: true, nextActionDue: true } });
  if (!app || app.nextAction || app.nextActionDue) return null;
  const t = await db.task.findFirst({ where: { applicationId: appId, done: false, dueAt: { not: null } }, orderBy: { dueAt: "asc" } });
  if (!t) return null;
  await db.application.update({ where: { id: appId }, data: { nextAction: t.title, nextActionDue: t.dueAt } });
  return t;
}

/**
 * When she sets or changes the interview date, moves the current stage's prep, thank-you and follow-up to-dos
 * around it. Only the app's own open to-dos for the stage move; ones she wrote stay where she put them.
 */
export async function redateForInterview(db: PrismaClient, appId: string) {
  const app = await db.application.findUniqueOrThrow({ where: { id: appId }, include: { company: { select: { name: true } } } });
  if (!app.interviewAt) return 0;
  const since = await enteredAt(db, app);
  const plan = stagePlan(app.stage, app.company.name, since, app.interviewAt).filter((p) => p.step !== "other");
  if (!plan.length) return 0;
  const byKey = new Map(plan.map((p) => [todoKey(p.title), p]));
  const open = await db.task.findMany({ where: { applicationId: appId, done: false, source: "system", contactId: null }, select: { id: true, title: true } });
  let moved = 0;
  for (const t of open) {
    const p = byKey.get(todoKey(t.title));
    if (!p) continue;
    await db.task.update({ where: { id: t.id }, data: { dueAt: p.dueAt } });
    moved++;
  }
  // Next action follows when it is one of these to-dos.
  const p = app.nextAction ? byKey.get(todoKey(app.nextAction)) : undefined;
  if (p) await db.application.update({ where: { id: appId }, data: { nextActionDue: p.dueAt } });
  return moved;
}
