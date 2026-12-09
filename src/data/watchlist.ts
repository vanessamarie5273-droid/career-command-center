// Growth watchlist (Dec 9 2026): the high-growth AI companies Vanessa wants watched every day for senior remote
// sales openings, in her own tiers. Her focus is the intersection of AI with enterprise finance, procurement and
// operational execution, where nine years at SAP is an advantage rather than a résumé line.
//
// Discover's "Growth Watchlist" tab lists every open role at these companies that fits her location rules, with
// no 3-per-company limit and including roles posted more than 30 days ago that the employer still lists.
// A new role at one of them sends an instant alert even when its match score is under her alert threshold.

export type WatchTier = 1 | 2 | 3;

/** Company slug (as in src/data/companies.ts) → her tier. Her top 10, in her order, are in TOP_TEN. */
export const WATCHLIST: Record<string, WatchTier> = {
  // Tier 1: documented commercial momentum and a credible connection to her background.
  databricks: 1, sierra: 1, glean: 1, palantir: 1, anthropic: 1, ramp: 1,
  // Tier 2: emerging companies where her SAP expertise could command a premium.
  rillet: 2, omnea: 2, "oro-labs": 2, zip: 2, arkestro: 2, levelpath: 2, campfire: 2, appzen: 2, didero: 2,
  // Tier 3: strategic companies worth investigating.
  celonis: 3, cognite: 3, servicenow: 3, openai: 3, writer: 3, temporal: 3, workato: 3, perplexity: 3, abridge: 3,
  commure: 3, harvey: 3, decagon: 3, vanta: 3, anaplan: 3, permitflow: 3, opengov: 3, axon: 3,
};

export const TOP_TEN = ["databricks", "anthropic", "rillet", "sierra", "glean", "palantir", "omnea", "oro-labs", "servicenow", "arkestro"];

export const WATCHLIST_SLUGS = Object.keys(WATCHLIST);

export const isWatchlisted = (slug: string | null | undefined) => !!slug && slug in WATCHLIST;
