// Seeds the company universe and profile. Idempotent: existing companies keep user edits;
// only empty fields are filled from the seed.
import { PrismaClient } from "@prisma/client";
import { mergeDuplicateCompanies } from "../src/lib/companyMerge";
import { mergeDuplicateJobs } from "../src/lib/jobMerge";
import { purgeChangeChurn } from "../src/lib/changeFeed";
import { pruneSightingEvents } from "../src/lib/eventPrune";
import { removeAggregatorCompanies } from "../src/lib/aggregators";
import { SEED_COMPANIES } from "../src/data/companies";
import { PROFILE } from "../src/lib/profile";
import { offLimitsReason, removeOffLimitsCompanies } from "../src/lib/offLimits";

const db = new PrismaClient();

function careersFor(c: (typeof SEED_COMPANIES)[number]) {
  if (c.careers) return c.careers;
  const gh = c.hints?.find((h) => h.startsWith("greenhouse:"));
  if (gh) return `https://job-boards.greenhouse.io/${gh.slice(11)}`;
  const ash = c.hints?.find((h) => h.startsWith("ashby:"));
  if (ash) return `https://jobs.ashbyhq.com/${encodeURIComponent(ash.slice(6))}`;
  const lv = c.hints?.find((h) => h.startsWith("lever:"));
  if (lv) return `https://jobs.lever.co/${lv.slice(6)}`;
  return `${c.website.replace(/\/$/, "")}/careers`;
}

export async function seed(client = db) {
  let created = 0;
  for (const c of SEED_COMPANIES) {
    if (offLimitsReason(c)) continue;
    const host = new URL(c.website).hostname.replace(/^www\./, "");
    const data = {
      name: c.name, website: c.website, careersUrl: careersFor(c),
      logoUrl: `https://www.google.com/s2/favicons?domain=${host}&sz=128`,
      linkedinUrl: `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(c.name)}`,
      category: c.category, headquarters: c.hq, ownership: c.ownership, ticker: c.ticker ?? null, maturity: c.maturity,
      description: c.description, keyProducts: c.products, buyerPersonas: c.buyers,
      profileFactType: "AI_ASSESSMENT" as const, profileSource: "AI-compiled from model knowledge (mid-2026); not yet verified",
      marketPositionScore: c.mp, equityUpsideScore: c.eq, compCompetitiveness: c.cc, growthScore: c.growth ?? null, growthThesis: c.thesis ?? null,
      risks: c.risks ?? null, atsHints: c.hints ?? [], addedBy: c.seed ? "seed:vanessa" : "seed:research",
    };
    const existing = await client.company.findUnique({ where: { slug: c.slug } });
    if (!existing) {
      await client.company.create({ data: { slug: c.slug, ...data, leaders: c.ceo ? { create: { name: c.ceo, title: "Chief Executive Officer", factType: "AI_ASSESSMENT", linkedinUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${c.ceo} ${c.name}`)}` } } : undefined } });
      created++;
    } else {
      const fill: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(data)) if ((existing as unknown as Record<string, unknown>)[k] == null || (Array.isArray(v) && !((existing as unknown as Record<string, unknown[]>)[k]?.length))) fill[k] = v;
      // New feed hints reach companies that have no working board yet; a board found or set by hand is kept.
      const hints = c.hints ?? [];
      const hintsChanged = hints.length > 0 && JSON.stringify(existing.atsHints) !== JSON.stringify(hints);
      // A board that came from an earlier seed hint follows the hint when it changes (Mistral AI moved from Lever to Ashby).
      const fromOldHint = existing.atsProvider !== "NONE" && existing.atsHints.some((h) => h.toLowerCase() === `${existing.atsProvider.toLowerCase()}:${(existing.atsToken ?? "").toLowerCase()}`);
      // So does a board that no longer exists (Cedar's Ashby board answered 404 from Nov 20; its board is now "Cedar").
      const deadBoard = existing.atsProvider !== "NONE" && existing.atsStatus === "error" && /^404 /.test(existing.atsError ?? "");
      if (hintsChanged && (existing.atsProvider === "NONE" || fromOldHint || deadBoard)) {
        Object.assign(fill, { atsHints: hints, atsStatus: "pending", atsError: null, atsCheckedAt: null });
        if (fromOldHint || deadBoard) {
          Object.assign(fill, { atsProvider: "NONE", atsToken: null });
          if (existing.careersUrl === careersFor({ ...c, hints: existing.atsHints, careers: undefined })) fill.careersUrl = careersFor(c);
        }
      }
      if (Object.keys(fill).length) await client.company.update({ where: { id: existing.id }, data: fill });
    }
  }
  // The same employer stored twice under different spellings becomes one account (Nov 13).
  const merged = await mergeDuplicateCompanies(client);
  // Lookups that a rate limit or server error cut short were saved as "no public board" before Nov 13; look again.
  const relook = await client.company.updateMany({ where: { atsStatus: "not_found", atsProvider: "NONE", atsError: { contains: "HTTP " } }, data: { atsStatus: "pending", atsCheckedAt: null } });
  for (const m of merged) console.log(`Merged duplicate companies into ${m.kept}: ${m.removed.join(", ")}`);
  // Copies of one opening (Google Jobs and the employer's board, two spellings of one employer) become one job.
  console.log("Merging duplicate job copies...");
  const jobMerge = await mergeDuplicateJobs(client);
  if (jobMerge.removed) console.log(`Merged ${jobMerge.removed} duplicate job copies into ${jobMerge.groups} jobs`);
  if (jobMerge.refingerprinted) console.log(`Updated the match key of ${jobMerge.refingerprinted} jobs`);
  // Plain "seen again" events, one per posting per refresh until Dec 1: lastVerifiedAt holds that already.
  const sightings = await pruneSightingEvents(client);
  if (sightings) console.log(`Removed ${sightings} "seen again" job events`);
  // Back-and-forth "Updated" entries from postings that rotate cities or pay (Nov 30): removed, one entry per posting.
  const churn = await purgeChangeChurn(client);
  if (churn.events || churn.briefings) console.log(`Removed ${churn.events} back-and-forth job updates; tidied ${churn.briefings} briefings`);
  if (relook.count) console.log(`Looking again for the job boards of ${relook.count} companies whose last lookup was cut short`);
  // Job boards that Google Jobs listed as employers (Jobgether, Ladders, ClearanceJobs) are not companies (Nov 18).
  const boards = await removeAggregatorCompanies(client);
  if (boards.removed.length) console.log(`Removed job boards stored as companies: ${boards.removed.join(", ")}`);
  // Nov 19 to 21 the refresh posted "N job feeds failed to refresh" every hour for the same Workday pause. Alerts now
  // come once per problem; the hourly repeats are marked read so they stop filling the alert count (nothing is deleted).
  const repeats = await client.alert.updateMany({ where: { kind: "integration_error", read: false, title: { endsWith: "failed to refresh" } }, data: { read: true } });
  if (repeats.count) console.log(`Marked ${repeats.count} repeated feed-failure alerts as read`);
  await client.profile.upsert({
    where: { id: "me" },
    create: { id: "me", summary: PROFILE.summary, targetRoles: PROFILE.targetRoles, keywords: Object.values(PROFILE.strengths).flat(), homeBase: PROFILE.homeBase, preferences: { remoteUS: true, southwest: true, hybridPhoenix: true, relocationSeparate: true, excludeClearance: true } },
    update: {},
  });
  for (const id of ["email", "anthropic", "linkedin", "storage"]) {
    await client.integrationStatus.upsert({ where: { id }, update: {}, create: { id, name: id, status: "not_configured", detail: "Not yet checked" } });
  }
  // Runs on every deploy, so companies she ruled out (food and restaurant, Nov 12) leave the live site too.
  const offLimits = await removeOffLimitsCompanies(client);
  return { total: SEED_COMPANIES.length, created, offLimits };
}

if (process.argv[1]?.endsWith("seed.ts")) {
  seed().then((r) => { console.log(`Seeded companies: ${r.created} new of ${r.total}`); if (r.offLimits.removed.length) console.log(`Removed food/restaurant companies: ${r.offLimits.removed.join(", ")}`); if (r.offLimits.kept.length) console.log(`Kept (has applications): ${r.offLimits.kept.join(", ")}`); return db.$disconnect(); }).catch((e) => { console.error(e); process.exit(1); });
}
