// Assisted apply: she submits on the employer's form herself; the app records it and books the next two moves.
import type { PrismaClient } from "@prisma/client";
import { ensureApplication, moveStage } from "./applications";
import { bookStageTodos, stagePlan } from "./stageTodos";

/**
 * The same week she applies she reaches the hiring manager; five days on she follows up with the recruiter, and
 * at ten days she goes around through a second contact. Same plan as any other move to Applied.
 */
export function followUps(company: string, now = new Date()) {
  return stagePlan("APPLIED", company, now);
}

/** Marks the job applied with the kit's resume and letter, and books the Applied to-dos once. */
export async function markApplied(db: PrismaClient, jobId: string, kitId: string | null, userId: string | null, now = new Date()) {
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, include: { company: true } });
  const ensured = await ensureApplication(db, jobId, userId, "APPLIED");
  const { created } = ensured;
  let app = ensured.app;
  if (app.stage !== "APPLIED" && !app.applied) {
    const r = await moveStage(db, app.id, "APPLIED", userId, { keepTodos: true });
    if (!r.ok) throw new Error(r.error);
    app = r.app;
  }
  const kit = kitId ? await db.kit.findUnique({ where: { id: kitId } }) : null;
  const updated = await db.application.update({
    where: { id: app.id },
    data: {
      applied: true, appliedAt: created || !app.appliedAt ? now : app.appliedAt,
      // The kit she applied with wins over anything attached earlier.
      resumeId: kit?.resumeDocId ?? app.resumeId ?? undefined, coverLetterId: kit?.letterDocId ?? app.coverLetterId ?? undefined,
    },
  });
  // Books Applied's to-dos dated from when she applied, and fills an empty Next action; once per visit to Applied.
  const booked = await bookStageTodos(db, app.id, { anchor: now });
  return booked.length ? db.application.findUniqueOrThrow({ where: { id: app.id } }) : updated;
}
