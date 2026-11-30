import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { PageHeader, Logo, StatusDot } from "@/components/ui";
import { CATEGORIES } from "@/data/companies";
import { MATCHING } from "@/lib/queries";
import { companyAttractiveness } from "@/lib/scoring";
import { growthOutlook } from "@/lib/growth";
import ViewsMenu from "@/components/ViewsMenu";

export const metadata = { title: "Companies" };
type P = { q?: string; category?: string; ownership?: string; openings?: string; feed?: string; sort?: string; fav?: string; page?: string };
const PER = 50;

const SORTS: [string, string][] = [["attract", "Attractiveness"], ["growth", "Growth"], ["matches", "Open roles"], ["best", "Best fit"], ["network", "People you know"], ["activity", "Your applications"], ["name", "Name"]];

/**
 * Companies, ranked by what decides where to spend time: attractiveness, growth, open roles that fit, best fit,
 * people she knows there, and her own activity. Sourcing details (job board, HQ, ownership) sit on each company's
 * page and under More filters.
 */
export default async function Companies({ searchParams }: { searchParams: Promise<P> }) {
  const p = await searchParams;
  const where: Prisma.CompanyWhereInput = { AND: [
    p.q ? { OR: [{ name: { contains: p.q, mode: "insensitive" } }, { description: { contains: p.q, mode: "insensitive" } }, { keyProducts: { contains: p.q, mode: "insensitive" } }] } : {},
    p.category ? { category: p.category } : {},
    p.ownership === "public" ? { ownership: { startsWith: "Public" } } : p.ownership === "private" ? { NOT: { ownership: { startsWith: "Public" } } } : {},
    p.openings === "none" ? { jobs: { none: MATCHING } } : p.openings === "some" ? { jobs: { some: MATCHING } } : {},
    p.feed ? { atsStatus: p.feed } : {},
    p.fav === "1" ? { favorite: true } : {},
  ] };
  const companies = await prisma.company.findMany({ where, include: { jobs: { where: MATCHING, select: { score: true, overrideScore: true, tier: true, overrideTier: true } }, news: { where: { kind: "funding" }, select: { kind: true, headline: true, publishedAt: true, createdAt: true } }, _count: { select: { applications: true, contacts: true } } } });
  const rows = companies.map((c) => ({ ...c, attract: companyAttractiveness(c), growth: growthOutlook(c), matches: c.jobs.length, best: Math.max(0, ...c.jobs.map((j) => j.overrideScore ?? j.score ?? 0)), tier1: c.jobs.filter((j) => (j.overrideTier ?? j.tier) === "TIER1").length }));
  const sort = p.sort ?? "attract";
  rows.sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : sort === "matches" ? b.matches - a.matches || b.best - a.best : sort === "best" ? b.best - a.best : sort === "growth" ? b.growth.score - a.growth.score
    : sort === "network" ? b._count.contacts - a._count.contacts || b.attract - a.attract : sort === "activity" ? b._count.applications - a._count.applications || b.attract - a.attract
    : (b.userPriority ? 6 - b.userPriority : 0) - (a.userPriority ? 6 - a.userPriority : 0) || b.attract - a.attract);
  const qs = (o: Partial<P>) => { const u = new URLSearchParams(Object.entries({ ...p, page: "", ...o }).filter(([, v]) => v) as [string, string][]); const s = u.toString(); return `/companies${s ? `?${s}` : ""}`; };
  const sortTh = (k: string, label: string, cls = "", title?: string) => <th className={cls} title={title} aria-sort={sort === k ? (k === "name" ? "ascending" : "descending") : undefined}><Link href={qs({ sort: k === "attract" ? "" : k })} scroll={false} className="inline-flex items-center gap-1 hover:underline">{label}{sort === k && <span aria-hidden>{k === "name" ? "▲" : "▼"}</span>}</Link></th>;
  const page = Math.max(1, Number(p.page) || 1);
  const pages = Math.max(1, Math.ceil(rows.length / PER));
  const current = p.fav === "1" ? "fav" : p.openings === "some" ? "hiring" : p.openings === "none" ? "monitor" : "all";
  const more = !!(p.ownership || p.feed || p.fav);
  const filters = [p.q && { k: "q", l: `“${p.q}”` }, p.category && { k: "category", l: p.category }, p.ownership && { k: "ownership", l: p.ownership === "public" ? "Public" : "Private or subsidiary" }, p.feed && { k: "feed", l: `Job board: ${p.feed}` }].filter(Boolean) as { k: keyof P; l: string }[];
  return (
    <>
      <PageHeader title="Companies" sub={`${rows.length} ${rows.length === 1 ? "company" : "companies"}`} actions={<Link href="/jobs/new?mode=company" className="btn-ghost">+ Add a company or job</Link>}>
        <ViewsMenu page="companies" current={current} tabs={[
          { key: "all", label: "All", href: "/companies" },
          { key: "hiring", label: "Hiring for you", href: "/companies?openings=some", hint: "At least one open role that fits" },
          { key: "monitor", label: "Monitoring", href: "/companies?openings=none", hint: "No fitting role right now; you'll be alerted when one appears" },
          { key: "fav", label: "Favorites", href: "/companies?fav=1" },
        ]} />
      </PageHeader>

      <form action="/companies" className="card mb-3 bg-[#efe9ff] p-3">
        {p.openings && <input type="hidden" name="openings" value={p.openings} />}
        <div className="flex flex-wrap items-center gap-2">
          <input name="q" defaultValue={p.q} className="input min-w-[200px] flex-[2_1_260px]" placeholder="Search name, product or description" aria-label="Search name, product or description" />
          <select name="category" aria-label="Industry" defaultValue={p.category ?? ""} className="input flex-[1_1_180px]"><option value="">All industries</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          <select name="sort" aria-label="Sort" defaultValue={sort === "attract" ? "" : sort} className="input flex-[1_1_160px]">{SORTS.map(([k, l]) => <option key={k} value={k === "attract" ? "" : k}>Sort: {l}</option>)}</select>
          <button className="btn-primary">Apply</button>
        </div>
        <details className="mt-2" open={more}>
          <summary className="link inline-flex cursor-pointer list-none items-center gap-1 text-[13px] [&::-webkit-details-marker]:hidden">More filters <span aria-hidden>▾</span></summary>
          <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
            <select name="ownership" aria-label="Ownership" defaultValue={p.ownership ?? ""} className="input"><option value="">Any ownership</option><option value="public">Public</option><option value="private">Private or subsidiary</option></select>
            <select name="feed" aria-label="Job board status" defaultValue={p.feed ?? ""} className="input"><option value="">Any job board status</option><option value="ok">Reading fine</option><option value="error">Failing</option><option value="paused">Paused</option><option value="not_found">Board not found</option><option value="pending">Not checked yet</option><option value="unsupported">No public feed</option></select>
            <label className="flex h-9 items-center gap-2 rounded-ctl border border-brand-200 bg-brand-50 px-3 text-[14px]"><input type="checkbox" name="fav" value="1" defaultChecked={p.fav === "1"} />Favorites only</label>
          </div>
        </details>
        {filters.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-ink-line pt-2 text-[13px]">
            <span className="text-ink-3">Filtered by</span>
            {filters.map((f) => <Link key={f.k} href={qs({ [f.k]: "" })} className="chip tone-progress gap-1 hover:bg-brand-200" aria-label={`Remove filter: ${f.l}`}>{f.l}<span aria-hidden>×</span></Link>)}
            <Link href={qs({ q: "", category: "", ownership: "", feed: "" })} className="link ml-1">Clear all</Link>
          </div>
        )}
      </form>

      <div className="card overflow-hidden"><div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr>
            {sortTh("name", "Company")}
            {sortTh("attract", "Attractiveness", "", "AI assessment of market position, equity upside and pay")}
            {sortTh("growth", "Growth", "hidden sm:table-cell", "Potential for very fast growth: AI assessment plus hiring and funding signals")}
            {sortTh("matches", "Open roles", "hidden md:table-cell")}
            {sortTh("best", "Best fit", "hidden lg:table-cell")}
            {sortTh("network", "People you know", "hidden xl:table-cell")}
            {sortTh("activity", "Applications", "hidden xl:table-cell")}
            <th className="hidden 2xl:table-cell">Job board</th>
          </tr></thead>
          <tbody>{rows.slice((page - 1) * PER, page * PER).map((c) => (
            <tr key={c.id}>
              <td className="min-w-[180px]">
                <Link href={`/companies/${c.id}`} className="inline-flex items-center gap-2 font-semibold text-ink hover:text-brand-700 hover:underline"><Logo src={c.logoUrl} name={c.name} size={24} />{c.favorite && <span className="text-accent-500" aria-label="Favorite">★</span>}{c.name}</Link>
                <div className="ml-8 text-[13px] text-ink-3">{[c.category, c.maturity].filter(Boolean).join(" · ")}</div>
              </td>
              <td className="whitespace-nowrap"><span className="font-semibold tabular-nums">{c.attract}</span><span className="ml-1 text-[11px] font-semibold text-accent-600" title="AI assessment">AI</span></td>
              <td className="hidden sm:table-cell" title={c.growth.signals.map((s) => s.text).join("\n")}>{c.growth.assessed ? <><span className="font-semibold tabular-nums">{c.growth.score}</span><div className={`whitespace-nowrap text-[12px] ${c.growth.score >= 85 ? "font-semibold text-emerald-700" : "text-ink-3"}`}>{c.growth.label}</div></> : <span className="text-[13px] text-ink-3">—</span>}</td>
              <td className="hidden whitespace-nowrap tabular-nums md:table-cell">{c.matches ? <Link className="link" href={`/jobs?company=${c.id}`}>{c.matches}{c.tier1 ? <span className="text-ink-3"> · {c.tier1} Tier 1</span> : ""}</Link> : <span className="text-[13px] text-ink-3">None that fit</span>}</td>
              <td className="hidden tabular-nums lg:table-cell">{c.best || "—"}</td>
              <td className="hidden tabular-nums xl:table-cell">{c._count.contacts ? <Link className="link" href={`/network?company=co-${c.id}`}>{c._count.contacts}</Link> : <span className="text-[13px] text-ink-3">—</span>}</td>
              <td className="hidden tabular-nums xl:table-cell">{c._count.applications ? <Link className="link" href={`/applications?view=table&q=${encodeURIComponent(c.name)}`}>{c._count.applications}</Link> : <span className="text-[13px] text-ink-3">—</span>}</td>
              <td className="hidden whitespace-nowrap text-[13px] 2xl:table-cell" title={c.atsError ?? undefined}><StatusDot status={c.atsStatus} /> {c.atsProvider !== "NONE" ? c.atsProvider.toLowerCase() : c.atsStatus === "unsupported" ? "manual" : c.atsStatus ?? "pending"}{c.careersUrl && <> · <a href={c.careersUrl} target="_blank" rel="noopener noreferrer" className="link">Careers ↗</a></>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div></div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-ink-3">Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className="btn-ghost" href={qs({ page: String(page - 1) })}>← Previous</Link>}
            {page < pages && <Link className="btn-ghost" href={qs({ page: String(page + 1) })}>Next →</Link>}
          </div>
        </div>
      )}
    </>
  );
}
