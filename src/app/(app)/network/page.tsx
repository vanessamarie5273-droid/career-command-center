import Link from "next/link";
import { prisma } from "@/lib/db";
import { Card, Empty, PageHeader, ScoreBadge } from "@/components/ui";
import ViewsMenu from "@/components/ViewsMenu";
import { ContactImport } from "@/components/ContactWidgets";
import { ReachOut } from "@/components/NetworkWidgets";
import { askFirst, isHiring, loadNetwork, PERSON_LABEL, type NetCompany, type NetPerson, type PersonType } from "@/lib/network";
import { date, STAGE_LABEL } from "@/lib/format";
import { LANE_FILL, STAGE_FILL } from "@/lib/stageColors";

export const metadata = { title: "Network" };
export const dynamic = "force-dynamic";

type P = { view?: string; q?: string; who?: string; scope?: string; status?: string; company?: string; sort?: string; page?: string };
const PER = 50;
/** Openings in my network: companies per screen, and the people shown under each before "Show all". */
const HIRING_PER = 10, PEOPLE_PER = 3;
const TYPES = Object.keys(PERSON_LABEL) as PersonType[];
/** One row per employer: a tracked company gathers every spelling ("Workday", "Workday VNDLY"); others group by name. */
const groupKey = (x: NetPerson) => (x.companyId ? `co-${x.companyId}` : x.key);

export default async function NetworkPage({ searchParams }: { searchParams: Promise<P> }) {
  const p = await searchParams;
  const { people, companies } = await loadNetwork(prisma);
  const co = (x: NetPerson) => (x.companyId ? companies.get(x.companyId) : undefined);
  const hiringPeople = people.filter((x) => isHiring(co(x)));
  const view = p.view === "all" || p.view === "companies" || p.view === "hiring" ? p.view : p.company || p.who || p.status || p.scope ? "all" : hiringPeople.length ? "hiring" : "all";
  const qs = (o: Partial<P>) => { const u = new URLSearchParams(Object.entries({ ...p, page: "", ...o }).filter(([, v]) => v) as [string, string][]); return `/network?${u}`; };

  // Filters shared by the people lists.
  const words = (p.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const keep = (x: NetPerson) =>
    (!words.length || words.every((w) => `${x.name} ${x.title ?? ""} ${x.companyName ?? ""}`.toLowerCase().includes(w))) &&
    (!p.who || x.type === p.who) &&
    (!p.company || groupKey(x) === p.company) &&
    (p.scope !== "targets" || !!x.companyId) &&
    (p.scope !== "hiring" || isHiring(co(x))) &&
    (p.status !== "new" || !x.lastTouch) && (p.status !== "contacted" || !!x.lastTouch) && (p.status !== "replied" || !!x.lastTouch?.replied);
  const order = p.sort === "recent" ? (a: NetPerson, b: NetPerson) => (b.connectedOn?.getTime() ?? 0) - (a.connectedOn?.getTime() ?? 0)
    : p.sort === "name" ? (a: NetPerson, b: NetPerson) => a.name.localeCompare(b.name)
    : p.sort === "company" ? (a: NetPerson, b: NetPerson) => (a.companyName ?? "~").localeCompare(b.companyName ?? "~") || a.name.localeCompare(b.name)
    : askFirst(companies);

  const reached = people.filter((x) => x.lastTouch);
  const companyLabel = p.company ? (p.company.startsWith("co-") ? companies.get(p.company.slice(3))?.name : people.find((x) => x.key === p.company)?.companyName) ?? p.company : null;
  const dueTouches = await prisma.outreachTouch.count({ where: { replied: false, followUpAt: { lte: new Date(Date.now() + 86400000) } } });
  const stat = (n: number | string, label: string, href: string) => <Link href={href} className="hover:underline"><span className="font-semibold text-white tabular-nums">{n}</span> {label}</Link>;

  return (
    <>
      <PageHeader title="Network" icon="people" sub={`${people.length.toLocaleString()} connections`} actions={<NetworkMenu />}>
        <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-white/85">
          {stat(hiringPeople.length, "inside companies hiring", "/network?view=hiring")}
          {stat(people.filter((x) => x.companyId).length, "at target accounts", "/network?view=all&scope=targets")}
          {stat(people.filter((x) => x.type === "recruiter").length, "recruiters", "/network?view=all&who=recruiter")}
          {stat(reached.length, `reached out (${reached.filter((x) => x.lastTouch?.replied).length} replied)`, "/network?view=all&status=contacted")}
          {dueTouches > 0 && stat(dueTouches, `outreach follow-up${dueTouches === 1 ? "" : "s"} due`, "/contacts#follow-ups")}
        </p>
        <ViewsMenu page="network" current={view} tabs={[
          { key: "hiring", label: "Openings in my network", href: "/network?view=hiring", hint: "People inside companies with a role that fits you, or where you've applied" },
          { key: "all", label: "All connections", href: "/network?view=all" },
          { key: "companies", label: "By company", href: "/network?view=companies" },
        ]} />
      </PageHeader>

      <form action="/network" className="card mb-3 bg-[#efe9ff] p-3">
        <input type="hidden" name="view" value={view} />
        {p.company && <input type="hidden" name="company" value={p.company} />}
        <div className="flex flex-wrap items-center gap-2">
          <input name="q" defaultValue={p.q} placeholder={view === "companies" ? "Search companies" : "Search name, title or company"} aria-label="Search" className="input min-w-[200px] flex-[2_1_240px]" />
          {view !== "companies" && <>
            <select name="who" aria-label="Who" defaultValue={p.who ?? ""} className="input flex-[1_1_150px]"><option value="">Everyone</option>{TYPES.map((t) => <option key={t} value={t}>{PERSON_LABEL[t]}</option>)}</select>
            <select name="scope" aria-label="Companies" defaultValue={p.scope ?? ""} className="input flex-[1_1_150px]"><option value="">All companies</option><option value="targets">Target accounts</option><option value="hiring">Hiring now</option></select>
            <select name="status" aria-label="Outreach" defaultValue={p.status ?? ""} className="input flex-[1_1_150px]"><option value="">Any outreach</option><option value="new">Not contacted yet</option><option value="contacted">Reached out</option><option value="replied">Replied</option></select>
            <select name="sort" aria-label="Sort" defaultValue={p.sort ?? ""} className="input flex-[1_1_150px]"><option value="">Best to ask first</option><option value="recent">Recently connected</option><option value="company">Company</option><option value="name">Name</option></select>
          </>}
          <button className="btn-primary">Apply</button>
        </div>
        {(companyLabel || p.q || p.who || p.scope || p.status) && view !== "companies" && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-ink-line pt-2 text-[13px]">
            <span className="text-ink-3">Filtered by</span>
            {companyLabel && <Link href={qs({ company: "" })} className="chip tone-progress gap-1">{companyLabel}<span aria-hidden>×</span></Link>}
            {p.q && <Link href={qs({ q: "" })} className="chip tone-progress gap-1">“{p.q}”<span aria-hidden>×</span></Link>}
            {p.who && <Link href={qs({ who: "" })} className="chip tone-progress gap-1">{PERSON_LABEL[p.who as PersonType] ?? p.who}<span aria-hidden>×</span></Link>}
            {p.scope && <Link href={qs({ scope: "" })} className="chip tone-progress gap-1">{p.scope === "targets" ? "Target accounts" : "Hiring now"}<span aria-hidden>×</span></Link>}
            {p.status && <Link href={qs({ status: "" })} className="chip tone-progress gap-1">{p.status === "new" ? "Not contacted yet" : p.status === "replied" ? "Replied" : "Reached out"}<span aria-hidden>×</span></Link>}
            <Link href={`/network?view=${view}`} className="link ml-1">Clear all</Link>
          </div>
        )}
      </form>

      {people.length === 0 ? (
        <Card title="Import Your LinkedIn Connections" icon="people"><ContactImport /></Card>
      ) : view === "hiring" ? (
        <Hiring people={people.filter(keep)} companies={companies} order={order} qs={qs} more={Number(p.page) || 1} />
      ) : view === "companies" ? (
        <ByCompany people={people} companies={companies} q={words} qs={qs} />
      ) : (
        <AllPeople people={people.filter(keep).sort(order)} companies={companies} page={Math.max(1, Number(p.page) || 1)} qs={qs} />
      )}
    </>
  );
}

function openingsFor(c: NetCompany | undefined) {
  if (!c) return [];
  const applied = c.apps.map((a) => ({ title: a.title, applied: a.applied }));
  return [...applied, ...c.roles.filter((r) => !applied.some((a) => a.title === r.title)).map((r) => ({ title: r.title, applied: false }))];
}

/** Why this person is worth a message, in one line: what they can do for her, and what's happening at their company. */
function whyMatters(x: NetPerson, c?: NetCompany) {
  const role = x.type === "recruiter" ? "Recruiter: can put your resume in front of the hiring team" : x.type === "leader" ? "Sales leader: may own the hire or sit next to who does" : x.type === "exec" ? "Executive: can make an introduction" : null;
  const at = !c ? null : c.apps.length ? `you have ${c.apps.length} application${c.apps.length === 1 ? "" : "s"} there` : c.openRoles ? `${c.openRoles} open role${c.openRoles === 1 ? "" : "s"} there fit you` : "a target account";
  if (role && at) return `${role}; ${at}.`;
  if (role) return `${role}.`;
  if (at) return c!.apps.length || c!.openRoles ? `Inside the company: ${at}.` : "Works at a target account.";
  return null;
}
const TYPE_TONE: Record<PersonType, string> = { recruiter: "tone-progress", leader: "tone-progress", exec: "tone-progress", sales: "tone-closed", other: "tone-closed" };

function PersonRow({ x, c, showCompany = true }: { x: NetPerson; c?: NetCompany; showCompany?: boolean }) {
  const initials = x.name.split(/\s+/).map((w) => w.replace(/[^A-Za-z]/g, "")[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";
  const why = whyMatters(x, c);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink-line px-5 py-3 last:border-b-0">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[14px] font-semibold text-brand-700">{initials}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/contacts/${x.id}`} className="text-[15px] font-semibold text-ink hover:underline">{x.name}</Link>
          <span className={`chip ${TYPE_TONE[x.type]}`}>{PERSON_LABEL[x.type]}</span>
          {x.lastTouch && <span className={`chip ${x.lastTouch.replied ? "tone-good" : "tone-due"}`}>{x.lastTouch.replied ? "Replied" : `Reached out ${date(x.lastTouch.sentAt)}`}</span>}
        </div>
        <div className="text-[14px] text-ink-2">
          {x.title ?? "No title on LinkedIn"}
          {showCompany && x.companyName && <> · {c ? <Link href={`/companies/${c.id}`} className="font-medium text-brand-700 hover:underline">{x.companyName}</Link> : x.companyName}</>}
          {x.connectedOn && <span className="text-ink-3"> · connected {date(x.connectedOn)}</span>}
        </div>
        {why && <div className="mt-0.5 text-[13px] text-ink-3">{why}</div>}
      </div>
      {/* display:contents so an open Reach Out panel can wrap onto its own full-width line */}
      <div className="contents">
        {x.linkedinUrl && <a href={x.linkedinUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost btn-sm shrink-0">LinkedIn ↗</a>}
        <ReachOut key={x.id} contactId={x.id} first={x.first} company={x.companyName ?? c?.name ?? ""} type={x.type} linkedinUrl={x.linkedinUrl} email={x.email} openings={openingsFor(c)} />
      </div>
    </li>
  );
}

/** A stage as a small filled chip in its board colour. */
const stageFill = (stage: string) => STAGE_FILL[stage] ?? (stage === "ACCEPTED" ? LANE_FILL.accepted : stage === "REJECTED" || stage === "WITHDRAWN" ? LANE_FILL.rejected : stage === "ON_HOLD" ? LANE_FILL.closed : STAGE_FILL.READY_TO_APPLY);

/** One person as a compact card for the company blocks: who, why they matter, and the two actions. */
function PersonCard({ x, c }: { x: NetPerson; c: NetCompany }) {
  const initials = x.name.split(/\s+/).map((w) => w.replace(/[^A-Za-z]/g, "")[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";
  const why = whyMatters(x, c);
  return (
    <li className="flex flex-col rounded-lg bg-[#faf0fe] p-3 shadow-sm ring-1 ring-[#e3c6f5]">
      <div className="flex items-start gap-2.5">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#5D36FF] to-[#A100C2] text-[13px] font-semibold text-white">{initials}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link href={`/contacts/${x.id}`} className="text-[15px] font-semibold leading-tight text-ink hover:underline">{x.name}</Link>
            <span className={`chip ${TYPE_TONE[x.type]}`}>{PERSON_LABEL[x.type]}</span>
            {x.lastTouch && <span className={`chip ${x.lastTouch.replied ? "tone-good" : "tone-due"}`}>{x.lastTouch.replied ? "Replied" : `Reached out ${date(x.lastTouch.sentAt)}`}</span>}
          </div>
          <div className="mt-0.5 text-[13px] leading-snug text-ink-2">{x.title ?? "No title on LinkedIn"}{x.connectedOn && <span className="text-ink-3"> · connected {date(x.connectedOn)}</span>}</div>
          {why && <div className="mt-1 text-[13px] leading-snug text-ink-3">{why}</div>}
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-end gap-2 pt-2.5">
        {x.linkedinUrl && <a href={x.linkedinUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost btn-sm shrink-0">LinkedIn ↗</a>}
        <ReachOut key={x.id} contactId={x.id} first={x.first} company={x.companyName ?? c.name} type={x.type} linkedinUrl={x.linkedinUrl} email={x.email} openings={openingsFor(c)} />
      </div>
    </li>
  );
}

function Hiring({ people, companies, order, qs, more }: { people: NetPerson[]; companies: Map<string, NetCompany>; order: (a: NetPerson, b: NetPerson) => number; qs: (o: Partial<P>) => string; more: number }) {
  const groups = new Map<string, NetPerson[]>();
  for (const x of people) if (x.companyId && isHiring(companies.get(x.companyId))) (groups.get(x.companyId) ?? groups.set(x.companyId, []).get(x.companyId)!).push(x);
  const list = [...groups.entries()].map(([id, ps]) => ({ c: companies.get(id)!, ps: ps.sort(order) }))
    .sort((a, b) => b.c.apps.length - a.c.apps.length || (b.c.roles[0]?.score ?? 0) - (a.c.roles[0]?.score ?? 0) || b.ps.length - a.ps.length);
  if (!list.length) return <Empty>None of these connections work at a company with an open matching role right now. Try <Link className="link" href={qs({ view: "companies" })}>By Company</Link> to add employers where you know people as accounts.</Empty>;
  const shown = list.slice(0, HIRING_PER * more);
  return (
    <div className="space-y-4">
      {shown.map(({ c, ps }) => (
        <Card key={c.id} flush icon="building" title={<Link href={`/companies/${c.id}`} className="hover:underline">{c.name}</Link>}
          sub={<span className="text-[14px] text-ink-3">{ps.length} connection{ps.length === 1 ? "" : "s"}{c.openRoles ? ` · ${c.openRoles} open matching role${c.openRoles === 1 ? "" : "s"}` : ""}{c.apps.length ? ` · ${c.apps.length} in your pipeline` : ""}</span>}
          action={c.openRoles > 3 ? <Link href={`/jobs?company=${c.id}`} className="btn-ghost">All {c.openRoles} Roles</Link> : undefined}>
          {/* Nov 30: her applications and open roles as coloured cards on the left, people in a compact grid on the right. */}
          <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="space-y-3 border-b border-ink-line bg-[#e3dbff] p-4 lg:border-b-0 lg:border-r">
              {c.apps.length > 0 && (
                <section>
                  <h3 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wider text-brand-800">Your applications</h3>
                  <ul className="space-y-1.5">{c.apps.map((a) => (
                    <li key={a.id}><Link href={`/applications/${a.id}`} className="flex items-center gap-2 rounded-lg bg-[#f6f3ff] px-3 py-2 shadow-sm ring-1 ring-[#cfc4ff] transition hover:ring-brand-400">
                      <span className="min-w-0 flex-1 text-[14px] font-semibold leading-snug text-ink">{a.title}</span>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold text-white ${stageFill(a.stage)}`}>{STAGE_LABEL[a.stage as keyof typeof STAGE_LABEL] ?? a.stage}</span>
                    </Link></li>
                  ))}</ul>
                </section>
              )}
              {c.roles.some((r) => !c.apps.some((a) => a.title === r.title)) && (
                <section>
                  <h3 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wider text-brand-800">Open roles that fit</h3>
                  <ul className="space-y-1.5">{c.roles.filter((r) => !c.apps.some((a) => a.title === r.title)).map((r) => (
                    <li key={r.id}><Link href={`/jobs?job=${r.id}`} className="flex items-center gap-2 rounded-lg bg-[#f6f3ff] px-3 py-2 shadow-sm ring-1 ring-[#cfc4ff] transition hover:ring-brand-400">
                      <ScoreBadge score={r.score} size={26} /><span className="min-w-0 flex-1 text-[14px] font-medium leading-snug text-ink">{r.title}</span>
                    </Link></li>
                  ))}</ul>
                </section>
              )}
            </div>
            <ul className="grid gap-3 p-4 sm:grid-cols-2">{ps.slice(0, PEOPLE_PER).map((x) => <PersonCard key={x.id} x={x} c={c} />)}</ul>
          </div>
          {ps.length > PEOPLE_PER && <div className="border-t border-ink-line px-5 py-2.5"><Link className="link text-[14px] font-semibold" href={qs({ view: "all", company: groupKey(ps[0]) })}>Show all {ps.length} at {c.name}</Link></div>}
        </Card>
      ))}
      {list.length > shown.length && <Link href={qs({ page: String(more + 1) })} scroll={false} className="btn-ghost w-full justify-center">Show {Math.min(HIRING_PER, list.length - shown.length)} more companies ({list.length - shown.length} left)</Link>}
    </div>
  );
}

function AllPeople({ people, companies, page, qs }: { people: NetPerson[]; companies: Map<string, NetCompany>; page: number; qs: (o: Partial<P>) => string }) {
  if (!people.length) return <Empty>No connections match these filters.</Empty>;
  const pages = Math.ceil(people.length / PER);
  return (
    <>
      <Card flush icon="people" title={`${people.length.toLocaleString()} Connection${people.length === 1 ? "" : "s"}`}>
        <ul>{people.slice((page - 1) * PER, page * PER).map((x) => <PersonRow key={x.id} x={x} c={x.companyId ? companies.get(x.companyId) : undefined} />)}</ul>
      </Card>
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

function ByCompany({ people, companies, q, qs }: { people: NetPerson[]; companies: Map<string, NetCompany>; q: string[]; qs: (o: Partial<P>) => string }) {
  const groups = new Map<string, { name: string; ps: NetPerson[]; c?: NetCompany }>();
  for (const x of people) {
    const k = groupKey(x);
    if (!k) continue;
    const c = x.companyId ? companies.get(x.companyId) : undefined;
    const g = groups.get(k) ?? groups.set(k, { name: c?.name ?? x.companyName ?? "", ps: [], c }).get(k)!;
    g.ps.push(x);
  }
  const all = [...groups.entries()].filter(([, g]) => !q.length || q.every((w) => g.name.toLowerCase().includes(w)))
    .sort((a, b) => Number(isHiring(b[1].c)) - Number(isHiring(a[1].c)) || b[1].ps.length - a[1].ps.length);
  const list = all.slice(0, 150);
  if (!list.length) return <Empty>No companies match.</Empty>;
  const n = (ps: NetPerson[], t: PersonType) => ps.filter((x) => x.type === t).length;
  return (
    <Card flush icon="building" title={`${all.length.toLocaleString()} Companies in Your Network`} sub={all.length > list.length ? `Top ${list.length} shown. Search to find the rest.` : undefined}>
      <div className="overflow-x-auto">
        <table className="tbl text-[14px]">
          <thead><tr><th>Company</th><th>Connections</th><th className="hidden sm:table-cell">Recruiters</th><th className="hidden lg:table-cell">Sales leaders</th><th className="hidden md:table-cell">Open roles</th><th className="hidden md:table-cell">Account</th></tr></thead>
          <tbody>{list.map(([key, g]) => (
            <tr key={key}>
              <td><Link href={qs({ view: "all", company: key, q: "" })} className="text-[15px] font-semibold text-ink hover:underline">{g.name}</Link></td>
              <td className="tabular-nums"><Link className="link font-semibold" href={qs({ view: "all", company: key, q: "" })}>{g.ps.length}</Link></td>
              <td className="hidden tabular-nums sm:table-cell">{n(g.ps, "recruiter") || "—"}</td>
              <td className="hidden tabular-nums lg:table-cell">{n(g.ps, "leader") || "—"}</td>
              <td className="hidden tabular-nums md:table-cell">{g.c ? g.c.openRoles ? <Link className="link font-semibold" href={`/jobs?company=${g.c.id}`}>{g.c.openRoles}</Link> : "0" : "—"}</td>
              <td className="hidden md:table-cell">{g.c ? <Link className="link" href={`/companies/${g.c.id}`}>Target account</Link> : <Link className="btn-ghost btn-sm" href={`/companies/new?name=${encodeURIComponent(g.name)}`}>Add as Account</Link>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Card>
  );
}

/** Import, add and manage contacts: secondary, so it sits in a small menu instead of a page tab. */
function NetworkMenu() {
  return (
    <details className="relative">
      <summary className="btn-ghost cursor-pointer list-none [&::-webkit-details-marker]:hidden">Import and manage ▾</summary>
      <ul className="absolute right-0 z-30 mt-1 w-64 rounded-card border border-ink-line bg-white p-1 text-ink shadow-lg">
        <li><Link href="/contacts#import" className="block rounded-md px-3 py-2 text-[14px] hover:bg-brand-50">Import LinkedIn connections</Link></li>
        <li><Link href="/contacts#add" className="block rounded-md px-3 py-2 text-[14px] hover:bg-brand-50">Add a contact</Link></li>
        <li><Link href="/contacts#follow-ups" className="block rounded-md px-3 py-2 text-[14px] hover:bg-brand-50">Outreach follow-ups due</Link></li>
        <li><Link href="/contacts" className="block rounded-md px-3 py-2 text-[14px] hover:bg-brand-50">Every contact, as a table</Link></li>
      </ul>
    </details>
  );
}
