// Dec 9: she asked to check every feed. Her Settings page showed: Google Jobs had 154 SerpApi searches left on Dec 8 with
// the plan renewing Jan 2 (13 a day would run dry around Dec 20); 18 Workday boards paused since Nov 22 with openings
// frozen since Nov 15; xAI, Abnormal and Cedar's boards gone with their roles still open; ServiceNow's board answering
// with no openings while ServiceNow lists hundreds.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { dailySearchBudget, todaysSearches, SEARCHES, runGoogleJobs } from "@/lib/ingest/googleJobs";
import { closeUnverified, ingestCompany, UNVERIFIED_DAYS } from "@/lib/ingest/run";
import { resetRateLimits } from "@/lib/ingest/http";
import { makeCompany, testDb } from "./setup-db";

const NOW = new Date("2026-12-09T13:00:00Z");
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

describe("Google searches paced to her SerpApi plan", () => {
  it("runs all 13 when the plan covers them, fewer when it does not", () => {
    expect(dailySearchBudget({ total_searches_left: 4000, plan_renewal_date: "2027-01-02" }, NOW)).toBeGreaterThanOrEqual(SEARCHES.length);
    const tight = dailySearchBudget({ total_searches_left: 154, plan_renewal_date: "2027-01-02" }, NOW)!;
    expect(tight).toBe(Math.floor((154 - 10) / 24));
    expect(dailySearchBudget(null, NOW)).toBeNull();
    expect(todaysSearches(null, NOW)).toHaveLength(SEARCHES.length);
    expect(todaysSearches(0, NOW)).toHaveLength(0);
  });

  it("takes turns, so every search still runs within a few days", () => {
    const seen = new Set<string>();
    for (let d = 0; d < 3; d++) for (const s of todaysSearches(6, new Date(NOW.getTime() + d * 86400e3))) seen.add(`${s.q}|${s.location}`);
    expect(seen.size).toBe(SEARCHES.length);
  });

  describe("with a database", () => {
    let db: PrismaClient;
    beforeAll(() => { db = testDb(); });
    afterAll(() => db.$disconnect());
    beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE "Company", "IntegrationStatus" CASCADE`); });

    it("searches only today's share and says so in Settings", async () => {
      let searches = 0;
      const f = async (url: string) => url.includes("account.json") ? json({ total_searches_left: 154, plan_renewal_date: "2027-01-02" }) : (searches++, json({ jobs_results: [] }));
      const r = await runGoogleJobs(db, { fetchImpl: f, now: NOW, apiKey: "k", force: true });
      expect(r.searches).toBe(6);
      expect(searches).toBe(6);
      const st = await db.integrationStatus.findUniqueOrThrow({ where: { id: "google_jobs" } });
      expect(st.detail).toMatch(/^Running 6 of the 13 searches a day/);
      expect(st.detail).toMatch(/Jan 2, 2027/);
    });

    it("stops searching, without an error, when nothing is left", async () => {
      let searches = 0;
      const f = async (url: string) => url.includes("account.json") ? json({ total_searches_left: 8 }) : (searches++, json({ jobs_results: [] }));
      const r = await runGoogleJobs(db, { fetchImpl: f, now: NOW, apiKey: "k", force: true });
      expect(r.status).toBe("skipped");
      expect(searches).toBe(0);
      expect((await db.integrationStatus.findUniqueOrThrow({ where: { id: "google_jobs" } })).status).toBe("degraded");
    });
  });
});

describe("openings no feed can confirm", () => {
  let db: PrismaClient;
  beforeAll(() => { db = testDb(); });
  afterAll(() => db.$disconnect());
  beforeEach(async () => { resetRateLimits(); await db.$executeRawUnsafe(`TRUNCATE "Company", "Alert", "IntegrationStatus", "IngestionRun" CASCADE`); });

  const role = async (companyId: string, lastSeen: Date, over: Record<string, unknown> = {}) => db.job.create({
    data: { companyId, fingerprint: `u-${Math.random()}`, title: "Enterprise Account Executive", applyUrl: "https://example.com/j", category: "MAIN", ...over,
      sources: { create: { provider: "WORKDAY", externalId: `x-${Math.random()}`, url: "https://example.com/j", firstSeenAt: lastSeen, lastSeenAt: lastSeen } } },
  });

  it(`close after ${UNVERIFIED_DAYS} days unseen, except ones she saved or applied to`, async () => {
    const c = await makeCompany(db, { atsProvider: "WORKDAY", atsStatus: "paused" });
    const frozen = await role(c.id, new Date("2026-11-15T12:00:00Z"));
    const recent = await role(c.id, new Date("2026-12-01T12:00:00Z"));
    const saved = await role(c.id, new Date("2026-11-15T12:00:00Z"));
    await db.application.create({ data: { jobId: saved.id, companyId: c.id, title: "Enterprise Account Executive" } });
    expect(await closeUnverified(db, NOW)).toBe(1);
    const status = async (id: string) => (await db.job.findUniqueOrThrow({ where: { id } })).status;
    expect(await status(frozen.id)).toBe("CLOSED");
    expect(await status(recent.id)).toBe("OPEN");
    expect(await status(saved.id)).toBe("OPEN");
    expect((await db.jobEvent.findFirstOrThrow({ where: { jobId: frozen.id } })).detail).toMatch(/Not confirmed by any job feed since Nov 15/);
  });

  it("a board that listed dozens of openings and now lists none is reported, and its roles are kept", async () => {
    const c = await makeCompany(db, { atsProvider: "GREENHOUSE", atsToken: "movedco", atsStatus: "ok", totalOpenings: 300 });
    const kept = await db.job.create({ data: { companyId: c.id, fingerprint: `m-${Math.random()}`, title: "Enterprise Account Executive", applyUrl: "https://example.com/j", category: "MAIN", sources: { create: { provider: "GREENHOUSE", externalId: "movedco:1", url: "https://example.com/j", firstSeenAt: NOW, lastSeenAt: NOW } } } });
    const o = await ingestCompany(db, c, async () => json({ jobs: [], meta: { total: 0 } }), new Date());
    expect(o.status).toBe("error");
    expect(o.error).toMatch(/answered with no openings, after listing 300/);
    expect((await db.job.findUniqueOrThrow({ where: { id: kept.id } })).status).toBe("OPEN");
  });
});
