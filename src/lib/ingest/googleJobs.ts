// Google Jobs search, read through SerpApi (Google has no public jobs API). It finds sales roles at employers
// that are not on the company list yet. Each result is matched to a company (or a new one is added), staffing
// agencies are skipped, and the employer's own apply link is preferred over job-site links.
// After a successful search it waits 20 hours, so the daily search budget holds even though the refresh also runs hourly.
import type { Company, PrismaClient } from "@prisma/client";
import { getJson } from "./http";
import type { FetchLike, RawPosting } from "./types";
import { classifyTitle, isRelevantFamily } from "../roles";
import { offLimitsReason } from "../offLimits";
import { parseLocation } from "../normalize";
import { upsertPosting } from "./run";
import { companyKey } from "../companyMerge";
import { aggregatorReason } from "../aggregators";
import { titleKey, urlKey } from "../dedupe";

export const GOOGLE_JOBS = "GOOGLE_JOBS";
export const JOB_SITE_CATEGORY = "Found on Google Jobs";
const STATUS_ID = "google_jobs";
const MIN_HOURS_BETWEEN = 20;
/** Google-only roles that stop showing up in searches are closed after this many days. */
const STALE_DAYS = 14;

const PHX = "Phoenix, Arizona, United States";
const US = "United States";
/** One Google search each per day: 13 searches, about 390 a month. Phoenix searches, then remote ones nationwide (Nov 28). */
export const SEARCHES: { q: string; location: string }[] = [
  { q: "enterprise account executive", location: PHX },
  { q: "strategic account executive", location: PHX },
  { q: "business development director", location: PHX },
  { q: "sales development manager", location: PHX },
  { q: "regional sales director software", location: PHX },
  { q: "enterprise account executive remote", location: US },
  { q: "strategic account executive remote", location: US },
  { q: "public sector account executive remote", location: US },
  { q: "ERP account executive remote", location: US },
  { q: "business development director remote", location: US },
  { q: "sales development director remote", location: US },
  { q: "sales development manager remote", location: US },
  { q: "inside sales manager remote", location: US },
];

/** SerpApi's account page (free to call, not counted as a search). */
export type SerpAccount = { total_searches_left?: number; plan_searches_left?: number; plan_renewal_date?: string | null; error?: string };
export const serpAccount = (f: FetchLike, key: string) => getJson<SerpAccount>(f, `https://serpapi.com/account.json?api_key=${encodeURIComponent(key)}`).catch(() => null);
/** Searches always left over at the end of the month. */
export const SEARCH_RESERVE = 10;
export const searchesLeft = (acct: SerpAccount | null) => { const n = acct?.total_searches_left ?? acct?.plan_searches_left; return n != null && Number.isFinite(n) ? n : null; };
/** Whole days until the plan's searches renew (the 1st of next month when SerpApi gives no date). */
export function daysToRenewal(acct: SerpAccount | null, now: Date) {
  const renews = acct?.plan_renewal_date ? new Date(`${acct.plan_renewal_date}T00:00:00Z`) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return Math.max(1, Math.ceil((renews.getTime() - now.getTime()) / 86400e3));
}
/** How many searches a day the searches left can pay for until the plan renews; null when the account could not be read. */
export function dailySearchBudget(acct: SerpAccount | null, now: Date): number | null {
  const left = searchesLeft(acct);
  if (left == null) return null;
  return Math.max(0, Math.floor((left - SEARCH_RESERVE) / daysToRenewal(acct, now)));
}
/** Today's searches: all of them, or `n` of them taking turns by day, so every search still runs every few days. */
export function todaysSearches(n: number | null, now: Date) {
  if (n == null || n >= SEARCHES.length) return SEARCHES;
  if (n <= 0) return [];
  const day = Math.floor((now.getTime() - 7 * 3600e3) / 86400e3); // the Arizona date
  const start = (day * n) % SEARCHES.length;
  return Array.from({ length: n }, (_, i) => SEARCHES[(start + i) % SEARCHES.length]);
}

/**
 * She lives in the Phoenix area: a Google result that is fully on-site in another state is not pulled (Nov 28).
 * Remote, hybrid (office days are often optional) and Arizona roles are kept; so is a location that names no state.
 */
export function onsiteElsewhere(location: string | null, remote: boolean, description = "") {
  const loc = parseLocation(location, { remoteFlag: remote });
  // Google often lists a hybrid role by its city alone and says "hybrid" only in the description.
  if (loc.isRemote || loc.arrangement === "Hybrid" || /\bhybrid\b/i.test(description) || loc.azMetro || loc.states.includes("AZ")) return false;
  return loc.states.length > 0;
}

type GJ = {
  error?: string;
  jobs_results?: {
    job_id?: string; title: string; company_name?: string; location?: string; via?: string; share_link?: string; thumbnail?: string; description?: string;
    detected_extensions?: { posted_at?: string; work_from_home?: boolean; schedule_type?: string };
    apply_options?: { title?: string; link: string }[];
  }[];
};

const JOB_SITES = /linkedin|indeed|ziprecruiter|glassdoor|monster|simplyhired|dice|builtin|built in|talent\.com|jooble|lensa|adzuna|careerbuilder|snagajob|wellfound|jobright|teal|ladders|salary\.com|bebee|jobilize|learn4good|recruit\.net|google/i;
const STAFFING = /\b(staffing|recruit(ing|ment|ers)?|robert half|insight global|teksystems|randstad|kforce|jobot|aerotek|adecco|manpower|kelly services|apex systems|motion recruitment|cybercoders|hays|search (group|partners)|executive search|headhunt|confidential|anonymous|stealth)\b/i;

/** The employer's own posting when Google lists it, otherwise the first apply link. */
export function bestApplyLink(options: { title?: string; link: string }[] = [], fallback?: string) {
  const own = options.find((o) => !JOB_SITES.test(`${o.title ?? ""} ${o.link}`));
  return own?.link ?? options[0]?.link ?? fallback ?? null;
}

/** "3 days ago", "21 hours ago", "1 month ago", "30+ days ago" → a date. */
export function postedDate(text: string | undefined, now = new Date()) {
  const m = text?.match(/(\d+)\+?\s*(minute|hour|day|week|month)s?\s+ago/i);
  if (!m) return null;
  const unit = { minute: 60e3, hour: 3600e3, day: 86400e3, week: 7 * 86400e3, month: 30 * 86400e3 }[m[2].toLowerCase() as "day"];
  return new Date(now.getTime() - Number(m[1]) * unit);
}

export const normalizeCompanyName = (n: string) =>
  n.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\b(inc|llc|ltd|corp|corporation|co|company|the|plc|holdings|group|technologies|technology)\b/g, " ").replace(/\s+/g, " ").trim();

const slugify = (n: string) => n.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function googleJobsConfigured() {
  return !!process.env.SERPAPI_API_KEY;
}

export type JobSiteOutcome = { status: "ok" | "skipped" | "not_configured" | "error"; searches: number; found: number; relevant: number; created: number; companiesAdded: number; skippedStaffing: number; skippedOnsite: number; closed: number; error?: string };

export type GJResult = NonNullable<GJ["jobs_results"]>[number];

/** One Google Jobs search through SerpApi. "No results" is an empty list, not an error. */
export async function searchJobs(f: FetchLike, key: string, q: string, location: string) {
  const url = `https://serpapi.com/search.json?engine=google_jobs&q=${encodeURIComponent(q)}&location=${encodeURIComponent(location)}&hl=en&gl=us&api_key=${encodeURIComponent(key)}`;
  const r = await getJson<GJ>(f, url);
  if (r.error && !/hasn't returned any results/i.test(r.error)) throw new Error(`SerpApi: ${r.error}`);
  return r;
}

/** What every search in one refresh shares: the company list (it grows as employers are added) and the results already taken. */
export type ResultContext = { companies: Company[]; byName: Map<string, Company>; seen: Set<string>; now: Date };
export async function resultContext(db: PrismaClient, now: Date): Promise<ResultContext> {
  const companies = await db.company.findMany();
  return { companies, byName: new Map(companies.map((c) => [companyKey(c.name), c])), seen: new Set<string>(), now };
}

type Tally = Pick<JobSiteOutcome, "found" | "relevant" | "created" | "companiesAdded" | "skippedStaffing" | "skippedOnsite">;

/** Saves one Google Jobs result if it is a sales role she would take: not a staffing agency or job board, not a food
 *  company, in the U.S., and not fully on-site outside Arizona. With `only`, a result from any other employer is
 *  passed over (the per-company searches for paused Workday boards); without it, a new employer is added. */
export async function takeResult(db: PrismaClient, j: GJResult, ctx: ResultContext, out: Tally, only?: (j: GJResult) => Company | null): Promise<"created" | "updated" | "verified" | null> {
  out.found++;
  if (!j.company_name) return null;
  // Google gives the same posting a different job_id in each search (the Phoenix and the remote search both
  // list many roles), so a result is known by employer, title and link instead.
  const link = bestApplyLink(j.apply_options, j.share_link);
  const id = `gj:${companyKey(j.company_name)}|${titleKey(j.title, j.location)}|${link && !/google\./.test(link) ? urlKey(link) : (j.location ?? "").toLowerCase()}`;
  if (ctx.seen.has(id)) return null;
  ctx.seen.add(id);
  const target = only ? only(j) : undefined;
  if (only && !target) return null;
  if (STAFFING.test(j.company_name)) { out.skippedStaffing++; return null; }
  if (offLimitsReason({ name: j.company_name })) return null;
  if (!isRelevantFamily(classifyTitle(j.title).family)) return null;
  const remote = !!j.detected_extensions?.work_from_home || /remote|anywhere/i.test(j.location ?? "");
  const location = remote && !/remote/i.test(j.location ?? "") ? `Remote, ${j.location || "United States"}` : j.location || null;
  if (!parseLocation(location, { remoteFlag: remote }).isUS) return null;
  if (onsiteElsewhere(location, remote, j.description)) { out.skippedOnsite++; return null; }
  // A job board named as the employer (Jobgether, Ladders, "Lead @ Sierra") is a repost, not a company (Nov 18).
  if (aggregatorReason(j.company_name)) { out.skippedStaffing++; return null; }
  if (!link) return null;
  out.relevant++;

  let company: Company | undefined = target ?? ctx.byName.get(companyKey(j.company_name));
  if (!company) {
    const base = slugify(j.company_name) || "company";
    const slug = ctx.companies.some((c) => c.slug === base) ? `${base}-${Math.random().toString(36).slice(2, 6)}` : base;
    company = await db.company.create({ data: { slug, name: j.company_name.trim(), category: JOB_SITE_CATEGORY, logoUrl: j.thumbnail ?? null, linkedinUrl: `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(j.company_name)}`, addedBy: "job-site", profileSource: "Found on Google Jobs; not yet researched" } });
    ctx.companies.push(company);
    ctx.byName.set(companyKey(company.name), company);
    out.companiesAdded++;
  }
  const posting: RawPosting = {
    provider: GOOGLE_JOBS, externalId: id.slice(0, 500), title: j.title.trim(), location, isRemote: remote,
    descriptionText: j.description ?? null, applyUrl: link, postedAt: postedDate(j.detected_extensions?.posted_at, ctx.now),
  };
  const r = await upsertPosting(db, company, posting, ctx.now);
  if (r === "created") out.created++;
  return r;
}

export async function runGoogleJobs(db: PrismaClient, opts: { fetchImpl?: FetchLike; now?: Date; force?: boolean; apiKey?: string } = {}): Promise<JobSiteOutcome> {
  const out: JobSiteOutcome = { status: "ok", searches: 0, found: 0, relevant: 0, created: 0, companiesAdded: 0, skippedStaffing: 0, skippedOnsite: 0, closed: 0 };
  const key = opts.apiKey ?? process.env.SERPAPI_API_KEY;
  const now = opts.now ?? new Date();
  const prev = await db.integrationStatus.findUnique({ where: { id: STATUS_ID } });
  if (!key) {
    // A service without the key must not overwrite the status written by one that has it.
    if (!prev) await db.integrationStatus.create({ data: { id: STATUS_ID, name: "Google Jobs", status: "not_configured", detail: "Set SERPAPI_API_KEY to search Google Jobs" } });
    return { ...out, status: "not_configured" };
  }
  if (!opts.force && prev?.status === "connected" && prev.checkedAt && now.getTime() - prev.checkedAt.getTime() < MIN_HOURS_BETWEEN * 3600e3) return { ...out, status: "skipped" };
  const f = opts.fetchImpl ?? fetch;

  try {
    // Her SerpApi plan may not cover all 13 searches every day (the free plan is 250 a month). Rather than run dry mid-month
    // and stop finding Google roles for weeks (154 left on Dec 8 with the plan renewing Jan 2), the searches are spread out
    // so they last until the plan renews (Dec 9).
    const acct = await serpAccount(f, key);
    const budget = dailySearchBudget(acct, now);
    const today = todaysSearches(budget, now);
    const renewal = acct?.plan_renewal_date ? ` on ${new Date(`${acct.plan_renewal_date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}` : "";
    const pacing = today.length < SEARCHES.length ? `Running ${today.length} of the ${SEARCHES.length} searches a day, taking turns, so the ${searchesLeft(acct)} searches left last until the plan renews${renewal}; a bigger SerpApi plan runs all ${SEARCHES.length} daily. ` : "";
    if (!today.length) {
      const detail = `No Google searches left until the plan renews${renewal} (${searchesLeft(acct)} left, ${SEARCH_RESERVE} kept in reserve). Roles already found stay. A bigger SerpApi plan would resume the daily searches.`;
      await db.integrationStatus.upsert({ where: { id: STATUS_ID }, create: { id: STATUS_ID, name: "Google Jobs", status: "degraded", detail, checkedAt: now }, update: { status: "degraded", detail, checkedAt: now } });
      return { ...out, status: "skipped" };
    }
    const ctx = await resultContext(db, now);
    for (const s of today) {
      const r = await searchJobs(f, key, s.q, s.location);
      out.searches++;
      for (const j of r.jobs_results ?? []) await takeResult(db, j, ctx, out);
    }
    // Searches show a sample, so a role missing once is not gone; close Google-only roles unseen for two weeks.
    const stale = await db.job.findMany({ where: { status: "OPEN", manual: false, sources: { every: { provider: GOOGLE_JOBS, lastSeenAt: { lt: new Date(now.getTime() - STALE_DAYS * 86400e3) } }, some: {} } }, select: { id: true } });
    for (const j of stale) {
      await db.job.update({ where: { id: j.id }, data: { status: "CLOSED", closedAt: now } });
      await db.jobEvent.create({ data: { jobId: j.id, kind: "closed", detail: `Not seen in Google Jobs for ${STALE_DAYS} days`, at: now } });
    }
    out.closed = stale.length;
    const detail = `${pacing}${out.searches} searches, ${out.relevant} sales roles, ${out.created} new, ${out.companiesAdded} companies added, ${out.skippedStaffing} job-board and staffing-agency posts skipped, ${out.skippedOnsite} on-site roles in other states skipped`;
    await db.integrationStatus.upsert({ where: { id: STATUS_ID }, create: { id: STATUS_ID, name: "Google Jobs", status: "connected", detail, checkedAt: now }, update: { status: "connected", detail, checkedAt: now } });
    return out;
  } catch (e) {
    const msg = ((e as Error).message || String(e)).replace(key, "***").slice(0, 400);
    await db.integrationStatus.upsert({ where: { id: STATUS_ID }, create: { id: STATUS_ID, name: "Google Jobs", status: "error", detail: msg, checkedAt: now }, update: { status: "error", detail: msg, checkedAt: now } });
    return { ...out, status: "error", error: msg };
  }
}
