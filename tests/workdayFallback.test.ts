import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { runWorkdayFallback, sameEmployer, spareSearches, PER_RUN, RESERVE } from "@/lib/ingest/workdayFallback";
import { SEARCHES } from "@/lib/ingest/googleJobs";
import { runIngestion, upsertPosting, workdayStillLimited } from "@/lib/ingest/run";
import { resetRateLimits, setPause } from "@/lib/ingest/http";
import { testDb, makeCompany } from "./setup-db";

const NOW = new Date("2026-12-04T17:00:00Z");
const result = (over: Record<string, unknown>) => ({
  job_id: Math.random().toString(36).slice(2), title: "Enterprise Account Executive", location: "Phoenix, AZ", via: "LinkedIn",
  description: "Own enterprise accounts selling to CFOs.", detected_extensions: { posted_at: "2 days ago" },
  apply_options: [{ title: "LinkedIn", link: "https://www.linkedin.com/jobs/view/4200000001" }], ...over,
});
const account = (left: number, renews = "2026-12-20") => ({ total_searches_left: left, plan_searches_left: left, plan_renewal_date: renews });

/** A SerpApi stand-in that records the searches made. */
function serp(results: Record<string, unknown[]>, acct: unknown = account(900)) {
  const queries: string[] = [];
  const f = async (url: string) => {
    if (url.includes("account.json")) return Response.json(acct);
    const q = new URL(url).searchParams.get("q") ?? "";
    queries.push(q);
    const hit = Object.entries(results).find(([name]) => q.startsWith(name));
    return Response.json({ jobs_results: hit?.[1] ?? [] });
  };
  return { f, queries };
}

describe("Workday fallback helpers", () => {
  it("keeps the daily Google searches covered until the plan renews", () => {
    // 16 days to renewal: 13 daily searches a day are kept back.
    expect(spareSearches(account(400), NOW)).toBe(400 - SEARCHES.length * 16 - RESERVE);
    expect(spareSearches(account(100), NOW)).toBe(0);
    expect(spareSearches(null, NOW)).toBeNull();
  });
  it("matches a result to the company by name or by a link to its own Workday site", () => {
    const c = { name: "Microchip Technology", atsToken: "microchiphr|wd5|External" };
    expect(sameEmployer(c, { company_name: "Microchip Technology Inc." })).toBe(true);
    expect(sameEmployer(c, { company_name: "MCHP Careers", apply_options: [{ link: "https://microchiphr.wd5.myworkdayjobs.com/External/job/Chandler-AZ/AE_R1" }] })).toBe(true);
    expect(sameEmployer({ name: "Intel", atsToken: "intel|wd1|External" }, { company_name: "Intelex Technologies" })).toBe(false);
    expect(sameEmployer({ name: "Intel", atsToken: "intel|wd1|External" }, { company_name: "Acme", apply_options: [{ link: "https://intelex.wd1.myworkdayjobs.com/x" }] })).toBe(false);
  });
  it("counts Workday as limited while its pause lasts, and not once it answers", () => {
    resetRateLimits();
    expect(workdayStillLimited()).toBe(false);
    setPause("myworkdayjobs.com", { since: NOW.getTime() - 86400e3, strikes: 3, until: Date.now() + 3600e3 });
    expect(workdayStillLimited()).toBe(true);
    resetRateLimits();
  });
});

describe("Workday fallback search (Dec 4)", () => {
  let db: PrismaClient;
  beforeAll(() => { db = testDb(); });
  afterAll(() => db.$disconnect());

  it("searches paused Workday companies on Google Jobs and saves only their sales roles that fit", async () => {
    const chip = await makeCompany(db, { name: "Chipco Technology", slug: "chipco-wd", atsProvider: "WORKDAY", atsToken: "chipcohr|wd5|External", atsStatus: "paused" });
    const net = await makeCompany(db, { name: "Netco", slug: "netco-wd", atsProvider: "WORKDAY", atsToken: "netco|wd1|Careers", atsStatus: "paused" });
    await makeCompany(db, { name: "Liveco", slug: "liveco-wd", atsProvider: "WORKDAY", atsToken: "liveco|wd1|Careers", atsStatus: "ok" });
    const { f, queries } = serp({
      "Chipco Technology": [
        result({ company_name: "Chipco Technology Inc.", title: "Strategic Account Executive", apply_options: [{ title: "LinkedIn", link: "https://www.linkedin.com/jobs/view/1" }, { title: "Chipco Careers", link: "https://chipcohr.wd5.myworkdayjobs.com/External/job/Chandler-AZ/Strategic-AE_R100" }] }),
        result({ company_name: "Chipco Technology", title: "Field Applications Engineer" }),
        result({ company_name: "Chipco Technology", title: "Enterprise Account Executive", location: "Boston, MA" }),
        result({ company_name: "Robert Half", title: "Enterprise Account Executive" }),
        result({ company_name: "Other Semis", title: "Enterprise Account Executive" }),
      ],
      Netco: [result({ company_name: "Netco", title: "Director, Business Development", location: "Anywhere", detected_extensions: { work_from_home: true } })],
    });
    const r = await runWorkdayFallback(db, { workdayLimited: true, fetchImpl: f, now: NOW, apiKey: "k" });
    expect(r).toMatchObject({ status: "ok", searches: 2, relevant: 2, created: 2, companiesAdded: 0 });
    expect(queries.sort()).toEqual(["Chipco Technology account executive", "Netco account executive"]);

    const jobs = await db.job.findMany({ where: { companyId: chip.id }, include: { sources: true } });
    expect(jobs.map((j) => j.title)).toEqual(["Strategic Account Executive"]);
    expect(jobs[0].applyUrl).toBe("https://chipcohr.wd5.myworkdayjobs.com/External/job/Chandler-AZ/Strategic-AE_R100");
    expect(jobs[0].sources.map((s) => s.provider)).toEqual(["GOOGLE_JOBS"]);
    expect(jobs[0].postedAt?.toISOString()).toBe("2026-12-02T17:00:00.000Z");
    expect(await db.job.count({ where: { companyId: net.id, isRemote: true } })).toBe(1);
    expect(await db.company.count({ where: { name: { in: ["Other Semis", "Robert Half"] } } })).toBe(0);
    const st = await db.integrationStatus.findUniqueOrThrow({ where: { id: "workday_fallback" } });
    expect(st.status).toBe("connected");
    expect(st.detail).toContain("Chipco Technology");

    // An hour later nothing is due: no searches are spent.
    const again = serp({});
    expect((await runWorkdayFallback(db, { workdayLimited: true, fetchImpl: again.f, now: new Date(NOW.getTime() + 3600e3), apiKey: "k" })).searches).toBe(0);
    expect(again.queries).toEqual([]);

    // Two days later each company is searched again, for the next kind of role.
    const later = serp({});
    await runWorkdayFallback(db, { workdayLimited: true, fetchImpl: later.f, now: new Date(NOW.getTime() + 48 * 3600e3), apiKey: "k" });
    expect(later.queries.sort()).toEqual(["Chipco Technology sales director", "Netco sales director"]);
    await db.company.updateMany({ where: { slug: { in: ["chipco-wd", "netco-wd"] } }, data: { atsStatus: "ok" } });
  });

  it("adds a sighting, not a second job, when Workday already gave the app that role", async () => {
    const c = await makeCompany(db, { name: "Boardco", slug: "boardco-wd", atsProvider: "WORKDAY", atsToken: "boardco|wd1|Ext", atsStatus: "paused" });
    await upsertPosting(db, c, { provider: "WORKDAY", externalId: "boardco:R7", title: "Enterprise Account Executive", location: "Phoenix, AZ", applyUrl: "https://boardco.wd1.myworkdayjobs.com/Ext/job/Phoenix-AZ/EAE_R7", descriptionText: "Full description from Workday." }, new Date(NOW.getTime() - 7 * 86400e3));
    const { f } = serp({ Boardco: [result({ company_name: "Boardco", apply_options: [{ title: "Boardco", link: "https://boardco.wd1.myworkdayjobs.com/Ext/job/Phoenix-AZ/EAE_R7" }] })] });
    await runWorkdayFallback(db, { workdayLimited: true, fetchImpl: f, now: NOW, apiKey: "k" });
    const jobs = await db.job.findMany({ where: { companyId: c.id }, include: { sources: true } });
    expect(jobs).toHaveLength(1);
    expect(jobs[0].descriptionText).toBe("Full description from Workday.");
    expect(jobs[0].sources.map((s) => s.provider).sort()).toEqual(["GOOGLE_JOBS", "WORKDAY"]);
    await db.company.update({ where: { id: c.id }, data: { atsStatus: "ok" } });
  });

  it("spends at most a few searches per refresh", async () => {
    await db.integrationStatus.deleteMany({ where: { id: { startsWith: "workday_fallback" } } });
    for (let i = 0; i < 5; i++) await makeCompany(db, { name: `Manyco ${i}`, slug: `manyco-${i}`, atsProvider: "WORKDAY", atsToken: `manyco${i}|wd1|X`, atsStatus: "paused" });
    const { f, queries } = serp({});
    await runWorkdayFallback(db, { workdayLimited: true, fetchImpl: f, now: NOW, apiKey: "k" });
    expect(queries).toHaveLength(PER_RUN);
    await db.company.updateMany({ where: { slug: { startsWith: "manyco-" } }, data: { atsStatus: "ok" } });
  });

  it("leaves the daily Google searches their budget", async () => {
    await db.integrationStatus.deleteMany({ where: { id: { startsWith: "workday_fallback" } } });
    const c = await makeCompany(db, { name: "Tightco", slug: "tightco-wd", atsProvider: "WORKDAY", atsToken: "tightco|wd1|X", atsStatus: "paused" });
    const { f, queries } = serp({}, account(150));
    const r = await runWorkdayFallback(db, { workdayLimited: true, fetchImpl: f, now: NOW, apiKey: "k" });
    expect(r.status).toBe("no_budget");
    expect(queries).toEqual([]);
    const st = await db.integrationStatus.findUniqueOrThrow({ where: { id: "workday_fallback" } });
    expect(st.status).toBe("degraded");
    expect(st.detail).toContain("150 left");
    await db.company.update({ where: { id: c.id }, data: { atsStatus: "ok" } });
  });

  it("stands by when Workday answers, and does nothing without a key", async () => {
    const c = await makeCompany(db, { name: "Waitco", slug: "waitco-wd", atsProvider: "WORKDAY", atsToken: "waitco|wd1|X", atsStatus: "paused" });
    const { f, queries } = serp({});
    expect((await runWorkdayFallback(db, { workdayLimited: false, fetchImpl: f, now: NOW, apiKey: "k" })).status).toBe("standby");
    expect((await runWorkdayFallback(db, { workdayLimited: true, fetchImpl: f, now: NOW, apiKey: "" })).status).toBe("not_configured");
    expect(queries).toEqual([]);
    await db.company.update({ where: { id: c.id }, data: { atsStatus: "ok" } });
  });

  it("reports a failed search without showing the key", async () => {
    await db.integrationStatus.deleteMany({ where: { id: { startsWith: "workday_fallback" } } });
    const c = await makeCompany(db, { name: "Failco", slug: "failco-wd", atsProvider: "WORKDAY", atsToken: "failco|wd1|X", atsStatus: "paused" });
    const f = async (url: string) => (url.includes("account.json") ? Response.json(account(900)) : Response.json({ error: "Invalid API key: secret-9" }));
    const r = await runWorkdayFallback(db, { workdayLimited: true, fetchImpl: f, now: NOW, apiKey: "secret-9" });
    expect(r.status).toBe("error");
    expect(r.error).not.toContain("secret-9");
    await db.company.update({ where: { id: c.id }, data: { atsStatus: "ok" } });
  });
  it("runs in the hourly refresh while Workday is paused, without calling Workday", async () => {
    await db.$executeRawUnsafe(`TRUNCATE "Company", "Alert", "IntegrationStatus", "IngestionRun" CASCADE`);
    resetRateLimits();
    await db.integrationStatus.create({ data: { id: "ratelimit:myworkdayjobs.com", name: "Workday rate limit", status: "paused", detail: JSON.stringify({ until: Date.now() + 3600e3, since: Date.parse("2026-11-22T15:00:00Z"), strikes: 9 }) } });
    const c = await makeCompany(db, { name: "Pausedco", slug: "pausedco", atsProvider: "WORKDAY", atsToken: "pausedco|wd5|External", atsStatus: "paused", lastIngestedAt: new Date("2026-11-21T18:00:00Z") });
    const urls: string[] = [];
    const f = async (url: string) => {
      urls.push(url);
      if (url.includes("account.json")) return Response.json(account(4000));
      const q = new URL(url).searchParams.get("q") ?? "";
      return Response.json({ jobs_results: q.startsWith("Pausedco") ? [result({ company_name: "Pausedco", title: "Regional Sales Director", location: "Remote", detected_extensions: { work_from_home: true, posted_at: "1 day ago" } })] : [] });
    };
    process.env.SERPAPI_API_KEY = "k";
    try {
      const r = await runIngestion(db, { trigger: "hourly", fetchImpl: f });
      expect(r.workdayFallback).toMatchObject({ status: "ok", searches: 1, created: 1 });
    } finally { delete process.env.SERPAPI_API_KEY; }
    expect(urls.some((u) => u.includes("myworkdayjobs.com"))).toBe(false);
    expect(await db.job.count({ where: { companyId: c.id, status: "OPEN" } })).toBe(1);
    const after = await db.company.findUniqueOrThrow({ where: { id: c.id } });
    expect(after.atsStatus).toBe("paused");
    expect(after.atsError).toContain("Meanwhile its sales openings are looked up on Google Jobs.");
    const wd = await db.integrationStatus.findUniqueOrThrow({ where: { id: "workday" } });
    expect(wd.detail).toContain("Saved openings are kept and new ones are looked up on Google Jobs meanwhile");
    resetRateLimits();
  });
});
