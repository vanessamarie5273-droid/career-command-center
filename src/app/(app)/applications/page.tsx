import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { PageHeader, Empty } from "@/components/ui";
import Kanban from "@/components/Kanban";
import { STAGE_LABEL } from "@/lib/format";
import { METRICS, metricWhere } from "@/lib/metrics";
import { effectiveScore } from "@/lib/scoring";
import { tidyAction } from "@/lib/pipeline";
import { CLOSED_GROUPS, CLOSED_VIEW_STAGES, laneOrder, OPEN_GROUPS, stageOptions } from "@/lib/stageGroups";
import NewApplication from "@/components/NewApplication";
import ApplicationsTable from "@/components/ApplicationsTable";
import { toTableRow } from "@/lib/appTable";
import ApplicationDrawer from "@/components/ApplicationDrawer";

export const metadata = { title: "Applications" };

type P = { view?: string; closed?: string; stage?: string; applied?: string; followup?: string; interviews?: string; active?: string; open?: string; q?: string; app?: string };

/** The filters the Command Center numbers link to, named the way the numbers are, so a click explains itself. */
const FILTER_LABEL: [keyof P, (v: string) => string][] = [
  ["open", () => METRICS.active.label], ["active", () => METRICS.interviewProcesses.label], ["followup", () => METRICS.followUps.label],
  ["interviews", (v) => (v === "7" ? METRICS.interviewsSoon.label : "Upcoming interviews")], ["applied", () => METRICS.submitted.label],
  ["stage", (v) => `Stage: ${STAGE_LABEL[v as keyof typeof STAGE_LABEL] ?? v}`], ["q", (v) => `“${v}”`],
];

export default async function Applications({ searchParams }: { searchParams: Promise<P> }) {
  const p = await searchParams;
  const where: Prisma.ApplicationWhereInput = { AND: [
    p.stage ? { stage: p.stage as never } : {},
    p.applied ? { applied: true } : {},
    p.active ? metricWhere.interviewProcesses() : {},
    p.open ? metricWhere.active() : {},
    p.followup ? metricWhere.followUps() : {},
    p.interviews === "7" ? metricWhere.interviewsSoon() : p.interviews ? { interviewAt: { gte: new Date() } } : {},
    p.q ? { OR: [{ title: { contains: p.q, mode: "insensitive" } }, { company: { name: { contains: p.q, mode: "insensitive" } } }] } : {},
  ] };
  const [all, companies] = await Promise.all([
    prisma.application.findMany({ where, include: { company: true, job: true, resume: { select: { name: true } }, stageHistory: { orderBy: { at: "desc" }, take: 1, select: { at: true } } } }),
    prisma.company.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const closedCount = all.filter((a) => CLOSED_VIEW_STAGES.includes(a.stage)).length;
  // A stage link to a closed outcome (say, Rejected from Analytics) opens the closed view by itself.
  const closed = p.closed === "1" || (!!p.stage && CLOSED_VIEW_STAGES.includes(p.stage));
  const groups = closed ? CLOSED_GROUPS : OPEN_GROUPS;
  const rank = (s: string) => groups.findIndex((g) => g.stages.includes(s));
  const apps = laneOrder(all.filter((a) => rank(a.stage) >= 0)).sort((x, y) => rank(x.stage) - rank(y.stage));
  const openCount = all.length - closedCount;
  const view = p.view === "table" ? "table" : "board";
  const qs = (o: Partial<P>) => { const u = new URLSearchParams(Object.entries({ ...p, ...o }).filter(([, v]) => v) as [string, string][]); const s = u.toString(); return `/applications${s ? `?${s}` : ""}`; };
  const filters = FILTER_LABEL.flatMap(([k, label]) => (p[k] ? [{ key: k, label: label(p[k]!) }] : []));
  const tab = (on: boolean) => `inline-flex h-8 items-center rounded-ctl px-3 text-[13px] font-semibold transition ${on ? "bg-white text-brand-700 shadow-sm" : "text-white/90 hover:bg-white/15"}`;
  return (
    <>
      <PageHeader title="Applications" sub={`${openCount} open · ${closedCount} closed`} actions={<NewApplication companies={companies} />}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-card bg-white/10 p-1 ring-1 ring-white/20" role="tablist" aria-label="Open or closed">
            <Link role="tab" aria-selected={!closed} href={qs({ closed: "", stage: closed ? "" : p.stage, app: "" })} className={tab(!closed)}>Open ({openCount})</Link>
            <Link role="tab" aria-selected={closed} href={qs({ closed: "1", app: "" })} className={tab(closed)} title="Accepted, rejected, withdrawn and on hold">Closed ({closedCount})</Link>
          </div>
          <div className="flex gap-1 rounded-card bg-white/10 p-1 ring-1 ring-white/20" role="tablist" aria-label="Layout">
            <Link role="tab" aria-selected={view === "board"} href={qs({ view: "", app: "" })} className={tab(view === "board")}>Board</Link>
            <Link role="tab" aria-selected={view === "table"} href={qs({ view: "table", app: "" })} className={tab(view === "table")}>Table</Link>
          </div>
        </div>
      </PageHeader>

      {filters.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px]">
          <span className="text-ink-3">Showing</span>
          {filters.map((f) => <Link key={f.key} href={qs({ [f.key]: "", app: "" })} className="chip tone-progress gap-1 hover:bg-brand-200" aria-label={`Remove filter: ${f.label}`}>{f.label}<span aria-hidden>×</span></Link>)}
          <Link href={qs({ open: "", active: "", followup: "", interviews: "", applied: "", stage: "", q: "", app: "" })} className="link ml-1">Show all</Link>
        </div>
      )}

      {apps.length === 0 ? <Empty>{closed ? "No closed applications." : filters.length ? "No open application matches this filter." : <>No applications yet. Save a role in <Link className="link" href="/jobs">Discover</Link>, then click “I applied” once you submit it, or start a company-level pursuit above.</>}</Empty> : view === "board" ? (
        <Kanban groups={groups} menus={closed} options={stageOptions([...OPEN_GROUPS, ...CLOSED_GROUPS])}
          cards={apps.map((a) => ({
            id: a.id, title: a.title, stage: a.stage, company: a.company.name, logo: a.company.logoUrl, score: a.job ? effectiveScore(a.job) : null,
            nextAction: a.nextAction && tidyAction(a.nextAction), due: a.nextActionDue?.toISOString() ?? null, applied: a.applied, priority: a.priority,
            inStageSince: (a.stageHistory[0]?.at ?? a.appliedAt ?? a.createdAt).toISOString(), lastActivity: a.updatedAt.toISOString(), interviewAt: a.interviewAt?.toISOString() ?? null,
          }))} />
      ) : (
        <div className="card overflow-hidden"><ApplicationsTable rows={apps.map(toTableRow)} detailHref={qs({ app: "__APP__" })} filters deletable storageKey={`apps-table:${closed ? "closed" : "open"}`} /></div>
      )}
      {closed && <p className="mt-3 text-[13px] text-ink-3">{STAGE_LABEL.ACCEPTED} is only reachable from {STAGE_LABEL.OFFER}. Move a card back to an open stage from its stage menu.</p>}
      {p.app && <ApplicationDrawer id={p.app} closeHref={qs({ app: "" })} />}
    </>
  );
}
