// Until Dec 1 every refresh logged a "verified" event for every posting it saw again, with nothing new to say. The job's
// lastVerifiedAt already records the sighting, so those rows are removed on deploy, in batches the small database can
// take without holding up the app.
import type { PrismaClient } from "@prisma/client";

export async function pruneSightingEvents(db: PrismaClient, batch = 20_000) {
  let removed = 0;
  for (;;) {
    const n = await db.$executeRaw`DELETE FROM "JobEvent" WHERE id IN (SELECT id FROM "JobEvent" WHERE kind = 'verified' AND detail IS NULL LIMIT ${batch})`;
    removed += n;
    if (n < batch) break;
  }
  return removed;
}
