// "All this duplicate stuff needs to stop" (Nov 30): Job and Company Updates listed 289 entries, the same Jobgether,
// Nexthink, Rippling, PermitFlow and Databricks postings "Updated" over and over as their city or pay swapped back and
// forth every refresh. One posting, one entry.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { LEAD_STALE_HOURS, leadSource, upsertPosting } from "@/lib/ingest/run";
import { churnEventIds, collapseChanges, purgeChangeChurn } from "@/lib/changeFeed";
import type { TrackedChange } from "@/lib/briefing";
import { makeCompany, testDb } from "./setup-db";

const T = "Key Account Director, West Region - Supply Chain SaaS";
const CITIES = ["San Francisco Bay Area", "US", "Atlanta", "Dallas", "Los Angeles, CA", "San Diego"];
const titleFor = (c: string) => (c === "US" ? T : `${T} - Remote (${c.replace(", CA", "")})`);
const ch = (over: Partial<TrackedChange>): TrackedChange => ({ kind: "other", title: T, company: "Jobgether", detail: "", at: "2026-11-30T10:00:00.000Z", href: "/jobs/jg", ...over });

/** The six Jobgether rows from her screenshot, newest first: a full SF → US → Atlanta → Dallas → LA → San Diego → SF loop. */
const loop = (day: string, href = "/jobs/jg") => CITIES.map((c, i) => {
  const n = CITIES[(i + 1) % CITIES.length];
  return ch({ href, at: `2026-11-${day}T1${i}:00:00.000Z`, detail: `Title changed: ${titleFor(c)} → ${titleFor(n)}; Location changed: ${c} → ${n}` });
}).reverse();

describe("one entry per posting in Job and Company Updates", () => {
  it("drops a posting whose city went round and came back", () => {
    expect(collapseChanges([...loop("30"), ...loop("29")])).toEqual([]);
  });

  it("shows a real change once, from where it started to where it ended", () => {
    const out = collapseChanges([
      ch({ at: "2026-11-30T12:00:00.000Z", detail: "Location changed: Dallas → Phoenix, AZ" }),
      ch({ at: "2026-11-30T11:00:00.000Z", detail: "Location changed: Atlanta → Dallas" }),
      ch({ at: "2026-11-30T09:00:00.000Z", href: "/jobs/other", company: "Rippling", title: "Senior Manager, Sales Development", detail: "Location changed: San Francisco, CA → New York, NY" }),
    ]);
    expect(out).toHaveLength(2);
    expect(out[0].detail).toBe("Location changed: Atlanta → Phoenix, AZ");
    expect(out[1].company).toBe("Rippling");
  });

  it("keeps a location list with semicolons in one piece, and nets pay taken down and put back", () => {
    const out = collapseChanges([
      ch({ kind: "pay", href: "/jobs/db", company: "Databricks", at: "2026-11-30T12:00:00.000Z", detail: "Pay now published: $272K–$374K; Location changed: Los Angeles, California; San Francisco, California; United States → United States" }),
      ch({ kind: "pay", href: "/jobs/db", company: "Databricks", at: "2026-11-30T11:00:00.000Z", detail: "Pay range removed from the posting; Location changed: United States → Los Angeles, California; San Francisco, California; United States" }),
    ]);
    expect(out).toEqual([]);
  });

  it("keeps new pay, new requirements, a take-down and a repost", () => {
    const out = collapseChanges([
      ch({ href: "/jobs/a", detail: "Pay now published: $150K–$180K; Required qualifications revised" }),
      ch({ href: "/jobs/b", kind: "closed", detail: "Posting removed by the employer", at: "2026-11-30T11:00:00.000Z" }),
      ch({ href: "/jobs/b", detail: "Location changed: Remote → Phoenix, AZ", at: "2026-11-30T09:00:00.000Z" }),
      ch({ href: "/jobs/c", kind: "reposted", detail: "Reposted after being taken down", at: "2026-11-30T08:00:00.000Z" }),
    ]);
    expect(out.map((c) => [c.href, c.kind, c.detail])).toEqual([
      ["/jobs/b", "closed", "Posting removed by the employer"],
      ["/jobs/a", "pay", "Pay now published: $150K–$180K; Required qualifications revised"],
      ["/jobs/c", "reposted", "Reposted after being taken down"],
    ]);
  });
});

describe("a refresh no longer swaps one opening between its postings", () => {
  let db: PrismaClient;
  beforeAll(() => { db = testDb(); });
  afterAll(() => db.$disconnect());
  beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE "Company", "IntegrationStatus", "IngestionRun", "Briefing" CASCADE`); });
  const day1 = new Date("2026-11-29T15:00:00Z");

  it("takes the title and city from one lead posting, however the board orders them", async () => {
    const c = await makeCompany(db, { name: "Jobgether", atsProvider: "LEVER", atsToken: "jobgether" });
    const post = (city: string) => ({ provider: "LEVER" as const, externalId: `jg:${city}`, title: titleFor(city), location: city, applyUrl: `https://jobs.lever.co/jobgether/${encodeURIComponent(city)}`, descriptionText: "Supply chain SaaS." });
    await upsertPosting(db, c, post(CITIES[0]), day1);
    const job = (await db.job.findFirst({ where: { companyId: c.id } }))!;
    // The other five cities were folded into this job as copies of the same req.
    for (const city of CITIES.slice(1)) await db.jobSource.create({ data: { jobId: job.id, provider: "LEVER" as const, externalId: `jg:${city}`, url: post(city).applyUrl, firstSeenAt: day1, lastSeenAt: day1 } });
    for (let h = 1; h <= 3; h++) {
      const now = new Date(day1.getTime() + h * 3600_000);
      const order = h % 2 ? CITIES : [...CITIES].reverse();
      for (const city of order) await upsertPosting(db, c, post(city), now);
    }
    expect(await db.jobEvent.count({ where: { jobId: job.id, kind: "updated" } })).toBe(0);
    const after = (await db.job.findUnique({ where: { id: job.id }, include: { sources: true } }))!;
    expect(after.location).toBe(CITIES[0]);
    expect(after.sources.every((s) => s.lastSeenAt.getTime() === day1.getTime() + 3 * 3600_000)).toBe(true);
  });

  it("hands the lead to another posting once the lead stops showing up", () => {
    const now = new Date("2026-11-30T15:00:00Z");
    const s = (externalId: string, first: number, lastHoursAgo: number, provider = "LEVER") => ({ provider, externalId, firstSeenAt: new Date(first), lastSeenAt: new Date(now.getTime() - lastHoursAgo * 3600_000) });
    const a = s("a", 1, 1), b = s("b", 2, 1), g = s("g", 0, 1, "GOOGLE_JOBS");
    expect(leadSource([b, g, a], now)).toBe(a);
    const gone = s("a", 1, LEAD_STALE_HOURS + 1);
    expect(leadSource([b, gone], now)).toBe(b);
  });

  it("still records a real change from the lead posting", async () => {
    const c = await makeCompany(db, { name: "Nexthink" });
    const p = { provider: "GREENHOUSE" as const, externalId: "nx:1", title: "Enterprise Account Executive", location: "Remote, Denver, CO, United States", applyUrl: "https://x/1" };
    await upsertPosting(db, c, p, day1);
    expect(await upsertPosting(db, c, { ...p, location: "Remote, Phoenix, AZ, United States" }, new Date(day1.getTime() + 3600_000))).toBe("updated");
    expect((await db.jobEvent.findFirst({ where: { kind: "updated" } }))?.detail).toContain("Location changed: Remote, Denver, CO, United States → Remote, Phoenix, AZ, United States");
  });

  it("purges the back-and-forth entries already saved, keeps real ones, and tidies saved briefings", async () => {
    const c = await makeCompany(db, { name: "Nexthink" });
    const mk = (title: string) => db.job.create({ data: { companyId: c.id, fingerprint: `fp-${title}`, title, applyUrl: "https://x" } });
    const rot = await mk("Enterprise Account Executive"), real = await mk("Strategic AE");
    const ring = ["Remote, San Francisco, CA", "Remote, Denver, CO", "Remote, Phoenix, AZ"];
    let t = day1.getTime();
    for (let k = 0; k < 2; k++) for (let i = 0; i < ring.length; i++) await db.jobEvent.create({ data: { jobId: rot.id, kind: "updated", detail: `Location changed: ${ring[i]} → ${ring[(i + 1) % ring.length]}`, at: new Date((t += 60_000)) } });
    await db.jobEvent.create({ data: { jobId: real.id, kind: "updated", detail: "Location changed: Austin, TX → Phoenix, AZ", at: new Date((t += 60_000)) } });
    await db.jobEvent.create({ data: { jobId: real.id, kind: "updated", detail: "Pay now published: $150K–$180K", at: new Date((t += 60_000)) } });
    await db.briefing.create({ data: { content: { v2: { changes: [...loop("30"), ...loop("29")], news: [] } } } });

    const r = await purgeChangeChurn(db);
    expect(r).toEqual({ events: 6, briefings: 1 });
    expect(await db.jobEvent.count({ where: { jobId: rot.id } })).toBe(0);
    expect(await db.jobEvent.count({ where: { jobId: real.id } })).toBe(2);
    const b = await db.briefing.findFirst();
    expect((b!.content as { v2: { changes: unknown[] } }).v2.changes).toEqual([]);
    expect(await purgeChangeChurn(db)).toEqual({ events: 0, briefings: 0 }); // runs on every deploy: nothing left to do
  });

  it("marks only events whose every change is part of a loop", () => {
    expect(churnEventIds([
      { id: "1", jobId: "j", detail: "Location changed: A → B" },
      { id: "2", jobId: "j", detail: "Location changed: B → A; Required qualifications revised" },
      { id: "3", jobId: "j", detail: "Location changed: A → B" },
    ])).toEqual(["1", "3"]);
  });
});
