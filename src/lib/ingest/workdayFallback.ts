// While Workday is limiting the app's server (429 to every call since mid-November), the companies whose jobs live on
// Workday get no new openings. She asked on Dec 4 for their jobs to come in another way: this searches Google Jobs
// (through SerpApi, the same key as the daily search) for each paused Workday company by name, a few companies per
// refresh, and saves their sales roles through the same filters as every other Google result. The employer's own
// Workday link is kept when Google lists it. No browser imitation and no proxies: Workday itself is not called.
import type { Company, PrismaClient } from "@prisma/client";
import { getJson } from "./http";
import type { FetchLike } from "./types";
import { companyKey } from "../companyMerge";
import { dateTime, date } from "../format";
import { SEARCHES, dailySearchBudget, resultContext, searchJobs, takeResult, type GJResult } from "./googleJobs";

export const STATUS_ID = "workday_fallback";
const STATE_ID = "workday_fallback_state";
/** Each paused company is searched at most this often (18 companies at 9 a day: each about every 2 days). */
export const EVERY_HOURS = 44;
/** Searches per refresh, so one hourly run stays short and the day's searches are spread out. */
export const PER_RUN = 3;
/** Searches per day (Arizona time) at most. */
export const PER_DAY = 9;
/** Searches always left over at the end of the month, on top of the daily Google Jobs searches. */
export const RESERVE = 10;
/** One query per visit, taking turns, so over a week each company is searched for every kind of role she wants. */
export const QUERIES = ["account executive", "sales director", "business development"];
const US = "United States";

type State = { day?: string; used?: number; companies?: Record<string, { at: number; n: number }> };
export type FallbackOutcome = { status: "ok" | "standby" | "no_budget" | "not_configured" | "error"; searched: string[]; searches: number; found: number; relevant: number; created: number; companiesAdded: number; skippedStaffing: number; skippedOnsite: number; spare?: number | null; error?: string };

/** SerpApi's account page (free to call, not counted as a search). */
type Account = { total_searches_left?: number; plan_searches_left?: number; plan_renewal_date?: string | null; error?: string };

/** Searches that can go to Workday companies without running the daily Google searches dry before the plan renews.
 *  null when the account could not be read. */
export function spareSearches(acct: Account | null, now: Date, daily = SEARCHES.length): number | null {
  // While the daily Google searches themselves have to be spread out to last the month, nothing is spare (Dec 9).
  const paced = dailySearchBudget(acct, now);
  if (paced != null && paced < daily) return 0;
  const left = acct?.total_searches_left ?? acct?.plan_searches_left;
  if (left == null || !Number.isFinite(left)) return null;
  const renews = acct?.plan_renewal_date ? new Date(`${acct.plan_renewal_date}T00:00:00Z`) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const days = Math.max(1, Math.ceil((renews.getTime() - now.getTime()) / 86400e3));
  return Math.max(0, left - daily * days - RESERVE);
}

/** A Google result belongs to the company when the employer name matches, or when it links to the company's own Workday site. */
export function sameEmployer(company: Pick<Company, "name" | "atsToken">, j: Pick<GJResult, "company_name" | "apply_options">) {
  if (j.company_name && companyKey(j.company_name) === companyKey(company.name)) return true;
  const tenant = company.atsToken?.split("|")[0]?.toLowerCase();
  return !!tenant && (j.apply_options ?? []).some((o) => new RegExp(`^https?://${tenant}\\.wd\\d+\\.myworkdayjobs\\.com/`, "i").test(o.link));
}

const azDay = (d: Date) => new Date(d.getTime() - 7 * 3600e3).toISOString().slice(0, 10);

async function readState(db: PrismaClient): Promise<State> {
  const row = await db.integrationStatus.findUnique({ where: { id: STATE_ID } });
  try { return JSON.parse(row?.detail ?? "{}") as State; } catch { return {}; }
}
const writeState = (db: PrismaClient, s: State) => {
  const detail = JSON.stringify(s);
  return db.integrationStatus.upsert({ where: { id: STATE_ID }, create: { id: STATE_ID, name: "Workday via Google Jobs (schedule)", status: "connected", detail }, update: { detail, checkedAt: new Date() } });
};
const setStatus = (db: PrismaClient, status: string, detail: string, now: Date) =>
  db.integrationStatus.upsert({ where: { id: STATUS_ID }, create: { id: STATUS_ID, name: "Workday companies via Google Jobs", status, detail, checkedAt: now }, update: { status, detail, checkedAt: now } });

/**
 * Runs at the end of a scheduled refresh. `workdayLimited` says Workday is still limiting the app (it did not answer
 * this refresh). When it answers again, the fallback stands by and the Workday boards take over.
 */
export async function runWorkdayFallback(db: PrismaClient, opts: { workdayLimited: boolean; fetchImpl?: FetchLike; now?: Date; apiKey?: string }): Promise<FallbackOutcome> {
  const out: FallbackOutcome = { status: "ok", searched: [], searches: 0, found: 0, relevant: 0, created: 0, companiesAdded: 0, skippedStaffing: 0, skippedOnsite: 0 };
  const now = opts.now ?? new Date();
  const key = opts.apiKey ?? process.env.SERPAPI_API_KEY;
  if (!key) return { ...out, status: "not_configured" };
  const paused = opts.workdayLimited ? await db.company.findMany({ where: { atsProvider: "WORKDAY", atsStatus: "paused" }, orderBy: { name: "asc" } }) : [];
  if (!paused.length) {
    await setStatus(db, "standby", "Not needed: Workday job boards are answering the app.", now);
    return { ...out, status: "standby" };
  }
  const f = opts.fetchImpl ?? fetch;
  const state = await readState(db);
  const today = azDay(now);
  const usedToday = state.day === today ? state.used ?? 0 : 0;
  const seen = state.companies ?? {};
  const due = paused
    .filter((c) => !seen[c.id] || now.getTime() - seen[c.id].at >= EVERY_HOURS * 3600e3)
    .sort((a, b) => (seen[a.id]?.at ?? 0) - (seen[b.id]?.at ?? 0));
  const lastRound = () => {
    const times = paused.map((c) => seen[c.id]?.at).filter((t): t is number => !!t);
    return times.length ? ` Last search ${dateTime(new Date(Math.max(...times)))}.` : "";
  };
  if (!due.length || usedToday >= PER_DAY) {
    // Nothing due this hour: keep the last result line, only refresh when it was written.
    const prev = await db.integrationStatus.findUnique({ where: { id: STATUS_ID } });
    if (!prev || prev.status === "standby") await setStatus(db, "connected", `Searching Google Jobs for the ${paused.length} paused Workday companies, a few each refresh.${lastRound()}`, now);
    return out;
  }

  try {
    const acct = await getJson<Account>(f, `https://serpapi.com/account.json?api_key=${encodeURIComponent(key)}`).catch(() => null);
    const spare = spareSearches(acct, now);
    out.spare = spare;
    // Without the account page (an outage), the daily and per-run caps still hold.
    const allowed = Math.min(PER_RUN, PER_DAY - usedToday, spare ?? PER_RUN);
    if (allowed <= 0) {
      const left = acct?.total_searches_left ?? acct?.plan_searches_left ?? 0;
      await setStatus(db, "degraded", `No spare Google searches this month: ${left} left, all kept for the daily Google Jobs searches${acct?.plan_renewal_date ? ` until the plan renews on ${date(new Date(`${acct.plan_renewal_date}T12:00:00Z`))}` : ""}. The ${paused.length} paused Workday companies keep their saved openings. A bigger SerpApi plan would cover them.`, now);
      return { ...out, status: "no_budget" };
    }
    const ctx = await resultContext(db, now);
    for (const c of due.slice(0, allowed)) {
      const visit = seen[c.id]?.n ?? 0;
      const q = `${c.name} ${QUERIES[visit % QUERIES.length]}`;
      const r = await searchJobs(f, key, q, US);
      out.searches++;
      out.searched.push(c.name);
      seen[c.id] = { at: now.getTime(), n: visit + 1 };
      for (const j of r.jobs_results ?? []) await takeResult(db, j, ctx, out, (x) => (sameEmployer(c, x) ? c : null));
    }
    await writeState(db, { day: today, used: usedToday + out.searches, companies: seen });
    const detail = `Workday is limiting the app, so the ${paused.length} paused Workday companies are searched on Google Jobs instead, each about every 2 days. Last refresh: ${out.searched.join(", ")}; ${out.relevant} sales role${out.relevant === 1 ? "" : "s"} that fit, ${out.created} new.${spare != null ? ` ${Math.max(0, spare - out.searches)} spare Google searches left this month.` : ""}`;
    await setStatus(db, "connected", detail, now);
    return out;
  } catch (e) {
    const msg = ((e as Error).message || String(e)).replace(key, "***").slice(0, 300);
    if (out.searches) await writeState(db, { day: today, used: usedToday + out.searches, companies: seen });
    await setStatus(db, "error", `Google Jobs search for paused Workday companies failed: ${msg}`, now);
    return { ...out, status: "error", error: msg };
  }
}
