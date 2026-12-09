import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { testDb, makeCompany } from "./setup-db";
import { capApplies, jobWhere } from "@/lib/jobFilters";
import { instantAlertJobs, alertEmail } from "@/lib/instantAlerts";
import { scoreJob } from "@/lib/scoring";
import { WATCHLIST, WATCHLIST_SLUGS, TOP_TEN } from "@/data/watchlist";
import { SEED_COMPANIES } from "@/data/companies";
import { candidates } from "@/lib/ingest/providers";
import { classifyTitle } from "@/lib/roles";

// Dec 9: she kept seeing the same openings week over week and asked to watch high-growth AI companies daily for
// senior remote sales roles. Most open roles at those companies were posted more than 30 days ago, so the main
// feed's age limit hid them; the Growth Watchlist tab lists them, and a new one alerts her whatever its score.
describe("growth watchlist", () => {
  it("every watchlist company is in the company list, with a board to read", () => {
    const slugs = new Set(SEED_COMPANIES.map((c) => c.slug));
    for (const s of WATCHLIST_SLUGS) expect(slugs, s).toContain(s);
    for (const s of TOP_TEN) expect(WATCHLIST[s], s).toBeDefined();
    const glean = SEED_COMPANIES.find((c) => c.slug === "glean")!;
    expect(candidates(glean.slug, glean.name, glean.hints ?? [])[0]).toEqual({ provider: "GREENHOUSE", token: "gleanwork" });
    const zip = SEED_COMPANIES.find((c) => c.slug === "zip")!;
    expect(zip.growth).toBeGreaterThan(0);
  });

  it("pre-sales architects and sales program managers at these companies stay out (not her roles)", () => {
    for (const t of ["Enterprise Architect (Pre-Sales)", "Senior Sales Programs Manager", "Solution Consultant (Pre-Sales) - Chicago"]) expect(classifyTitle(t).family, t).toBe("NOT_RELEVANT");
    expect(classifyTitle("Strategic Account Executive - West Coast").family).toBe("STRATEGIC_AE");
  });

  it("the tab shows every match with no 3-per-company limit", () => {
    expect(capApplies({ view: "watch" })).toBe(false);
    expect(capApplies({})).toBe(true);
  });

  it("a role past the 30-day limit keeps its real score, so the watchlist can rank it", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    const base = { title: "Enterprise Account Executive", location: "Remote - US", isRemote: true, company: { marketPositionScore: 80, equityUpsideScore: 80, compCompetitiveness: 80, growthScore: 85 } };
    const fresh = scoreJob({ ...base, postedAt: new Date("2026-12-01T00:00:00Z") }, now);
    const old = scoreJob({ ...base, postedAt: new Date("2026-08-01T00:00:00Z") }, now);
    expect(old.category).toBe("EXCLUDED");
    expect(old.excludedReason).toMatch(/over the 30-day limit$/);
    expect(old.score).toBeGreaterThan(40);
    const east = scoreJob({ ...base, title: "Enterprise Account Executive, Southeast", postedAt: new Date("2026-08-01T00:00:00Z") }, now);
    expect(east.excludedReason).toMatch(/East Coast/);
    expect(east.score).toBeLessThanOrEqual(40);
    expect(fresh.category).toBe("MAIN");
  });

  describe("with a database", () => {
    let db: PrismaClient;
    beforeAll(async () => {
      db = testDb();
      if (!(await db.user.count())) await db.user.create({ data: { email: "v@example.com", passwordHash: "x" } });
    });
    afterAll(() => db.$disconnect());

    const role = (companyId: string, title: string, over: Record<string, unknown> = {}) =>
      db.job.create({ data: { companyId, fingerprint: `w-${Math.random()}`, title, applyUrl: "https://example.com/j", score: 70, tier: "TIER2", category: "MAIN", postedAt: new Date(), location: "Remote - US", isRemote: true, ...over } });

    it("lists remote and Phoenix roles at watchlist companies, including ones still listed after 30 days", async () => {
      const zip = await makeCompany(db, { slug: "zip", name: "Zip" });
      const other = await makeCompany(db, { name: "Not watched" });
      const remote = await role(zip.id, "Strategic Account Executive - West Coast");
      const aged = await role(zip.id, "Enterprise Account Executive - Central", { category: "EXCLUDED", excludedReason: "Posted 39 days ago, over the 30-day limit", postedAt: new Date(Date.now() - 39 * 86400_000) });
      const phx = await role(zip.id, "Regional Sales Director", { location: "Phoenix, AZ", isRemote: false });
      const sf = await role(zip.id, "Commercial Account Executive", { location: "San Francisco, CA", isRemote: false, category: "RELOCATION" });
      const east = await role(zip.id, "Enterprise Account Executive - Southeast", { category: "EXCLUDED", excludedReason: "Tied to the East Coast (Southeast)" });
      const notWatched = await role(other.id, "Enterprise Account Executive");
      const ids = (await db.job.findMany({ where: jobWhere({ view: "watch" }), select: { id: true } })).map((j) => j.id);
      for (const j of [remote, aged, phx]) expect(ids).toContain(j.id);
      for (const j of [sf, east, notWatched]) expect(ids).not.toContain(j.id);
      // Your Feed is unchanged: the aged role stays out of it.
      const feed = (await db.job.findMany({ where: jobWhere({}), select: { id: true } })).map((j) => j.id);
      expect(feed).not.toContain(aged.id);
      expect(feed).toContain(notWatched.id);
    });

    it("emails a new watchlist role even under her alert threshold", async () => {
      const levelpath = await makeCompany(db, { slug: "levelpath", name: "Levelpath" });
      const other = await makeCompany(db, { name: "Elsewhere" });
      const watched = await role(levelpath.id, "Enterprise Account Executive (Remote)", { score: 66 });
      const unwatched = await role(other.id, "Enterprise Account Executive (Remote)", { score: 66 });
      const ids = (await instantAlertJobs(db, 80)).map((j) => j.id);
      expect(ids).toContain(watched.id);
      expect(ids).not.toContain(unwatched.id);
      const full = await db.job.findUniqueOrThrow({ where: { id: watched.id }, include: { company: true } });
      const { subject, html } = alertEmail([full], "https://app.example.com");
      expect(subject).toBe("Growth Watchlist: Enterprise Account Executive (Remote) at Levelpath (66-point match)");
      expect(html).toContain("Growth Watchlist");
    });
  });
});
