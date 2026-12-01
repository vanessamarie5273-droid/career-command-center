// "Discover tab is not working" / "huge delays clicking on each of the tabs" (Dec 1). Every hourly refresh logged a
// "verified" event for every posting it saw again, so the events table grew by tens of thousands of rows a day on a
// small database, and job lookups by id read whole tables. A plain sighting now only moves lastVerifiedAt.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { upsertPosting } from "@/lib/ingest/run";
import { pruneSightingEvents } from "@/lib/eventPrune";
import { makeCompany, testDb } from "./setup-db";

let db: PrismaClient;
beforeAll(() => { db = testDb(); });
afterAll(async () => { await db.$disconnect(); });
beforeEach(async () => { await db.jobEvent.deleteMany(); await db.jobSource.deleteMany(); await db.job.deleteMany(); await db.company.deleteMany(); });

const day1 = new Date("2026-11-30T15:00:00.000Z");
const later = (h: number) => new Date(day1.getTime() + h * 3600_000);

describe("seeing a posting again", () => {
  it("logs no event when nothing changed, and still records the sighting", async () => {
    const c = await makeCompany(db);
    const p = { provider: "GREENHOUSE" as const, externalId: "s:1", title: "Enterprise Account Executive", location: "Phoenix, AZ", applyUrl: "https://x/1", descriptionText: "Sell." };
    await upsertPosting(db, c, p, day1);
    for (let h = 1; h <= 5; h++) expect(await upsertPosting(db, c, p, later(h))).toBe("verified");
    const job = (await db.job.findFirst({ include: { events: true } }))!;
    expect(job.events.map((e) => e.kind)).toEqual(["discovered"]);
    expect(job.lastVerifiedAt.toISOString()).toBe(later(5).toISOString());
  });

  it("still logs a real change", async () => {
    const c = await makeCompany(db);
    const p = { provider: "GREENHOUSE" as const, externalId: "s:2", title: "Enterprise Account Executive", location: "Phoenix, AZ", applyUrl: "https://x/2" };
    await upsertPosting(db, c, p, day1);
    expect(await upsertPosting(db, c, { ...p, location: "Remote, US" }, later(1))).toBe("updated");
    expect(await db.jobEvent.count({ where: { kind: "updated" } })).toBe(1);
  });
});

describe("old sighting events", () => {
  it("are removed on deploy; events that say something stay", async () => {
    const c = await makeCompany(db);
    const job = await db.job.create({ data: { companyId: c.id, fingerprint: "fp-prune", title: "AE", applyUrl: "https://x/3" } });
    await db.jobEvent.createMany({ data: [
      ...Array.from({ length: 7 }, () => ({ jobId: job.id, kind: "verified" })),
      { jobId: job.id, kind: "verified", detail: "Merged duplicate from LEVER" },
      { jobId: job.id, kind: "updated", detail: "Location changed: A → B" },
    ] });
    expect(await pruneSightingEvents(db, 3)).toBe(7);
    expect((await db.jobEvent.findMany({ orderBy: { kind: "asc" } })).map((e) => e.kind)).toEqual(["updated", "verified"]);
  });
});
