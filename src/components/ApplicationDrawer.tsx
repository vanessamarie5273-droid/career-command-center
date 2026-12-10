import Link from "next/link";
import type { ReactNode } from "react";
import { prisma } from "@/lib/db";
import { Logo, StagePill } from "@/components/ui";
import AutoField from "@/components/AutoField";
import DrawerKeys from "@/components/DrawerKeys";
import { date, dateTime, STAGE_LABEL, stageChoices } from "@/lib/format";
import { sanitize } from "@/lib/sanitize";

/**
 * An application opened from the board or table, in a side panel: where it stands, what's next (editable here),
 * the job description (Dec 10: she reads it here before deciding, without opening the full record), who's involved, and
 * what happened lately. Kit, emails, prep and compensation stay on the full page.
 */
export default async function ApplicationDrawer({ id, closeHref }: { id: string; closeHref: string }) {
  const a = await prisma.application.findUnique({
    where: { id },
    include: {
      company: true, job: { select: { id: true, applyUrl: true, location: true, description: true, descriptionText: true } },
      tasks: { where: { done: false }, orderBy: { dueAt: { sort: "asc", nulls: "last" } }, take: 4 },
      activities: { orderBy: { at: "desc" }, take: 5 }, stageHistory: { orderBy: { at: "desc" }, take: 5 },
    },
  });
  if (!a) return null;
  const contacts = await prisma.contact.findMany({ where: { companyId: a.companyId }, orderBy: { updatedAt: "desc" }, take: 3, select: { id: true, firstName: true, lastName: true, title: true, linkedinUrl: true } });
  const ep = `/api/applications/${a.id}`;
  const since = a.stageHistory[0]?.at ?? a.appliedAt ?? a.createdAt;
  const history = [
    ...a.stageHistory.map((s) => ({ at: s.at, text: `${s.from ? `${STAGE_LABEL[s.from]} → ` : ""}${STAGE_LABEL[s.to]}` })),
    ...a.activities.map((x) => ({ at: x.at, text: `${x.kind.replace(/_/g, " ")}: ${x.body.slice(0, 140)}${x.body.length > 140 ? "…" : ""}` })),
  ].sort((x, y) => y.at.getTime() - x.at.getTime()).slice(0, 6);
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="app-drawer-title">
      <DrawerKeys closeHref={closeHref} />
      <Link href={closeHref} scroll={false} aria-label="Close" className="absolute inset-0 bg-ink/30" />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[600px] flex-col bg-white shadow-2xl">
        <header className="border-b border-ink-line px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <Logo src={a.company.logoUrl} name={a.company.name} size={44} />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] text-ink-3"><Link className="link" href={`/companies/${a.company.id}`}>{a.company.name}</Link>{a.job?.location ? ` · ${a.job.location}` : ""}</div>
              <h2 id="app-drawer-title" className="mt-0.5 text-[20px] font-semibold leading-snug text-ink">{a.title}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-3"><StagePill stage={a.stage} /><span>since {date(since)}</span>{a.appliedAt && <span>· applied {date(a.appliedAt)}</span>}</div>
            </div>
            <Link href={closeHref} scroll={false} aria-label="Close panel" className="-mr-2 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-ctl text-[22px] leading-none text-ink-3 hover:bg-brand-50 hover:text-ink">×</Link>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/applications/${a.id}`} className="btn-primary">Open full record →</Link>
            {a.job?.applyUrl && <a href={a.job.applyUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost">Posting ↗</a>}
            {a.job && <Link href={`/jobs/${a.job.id}#kit`} className="btn-ghost">Kit</Link>}
          </div>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
          <Block title="Next step">
            <div className="grid gap-3 sm:grid-cols-[1fr_170px]">
              <AutoField endpoint={ep} field="nextAction" label="What" value={a.nextAction} placeholder="e.g. Follow up with recruiter" />
              <AutoField endpoint={ep} field="nextActionDue" type="date" label="Due" value={a.nextActionDue?.toISOString()} />
            </div>
            {a.tasks.length > 0 && (
              <ul className="mt-3 space-y-1 text-[14px]">
                {a.tasks.map((t) => <li key={t.id} className="flex justify-between gap-3"><span className="text-ink-2">{t.title}</span>{t.dueAt && <span className={`shrink-0 text-[13px] ${t.dueAt.getTime() < Date.now() ? "text-rose-700" : "text-ink-3"}`}>{date(t.dueAt)}</span>}</li>)}
              </ul>
            )}
          </Block>

          <Block title="Status">
            <div className="grid gap-3 sm:grid-cols-3">
              <AutoField endpoint={ep} field="stage" type="select" label="Stage" value={a.stage} options={stageChoices(a.stage)} refresh />
              <AutoField endpoint={ep} field="priority" type="select" label="My priority" value={a.priority?.toString() ?? ""} options={[["", "—"], ["1", "1 · Highest"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5 · Lowest"]]} refresh />
              <AutoField endpoint={ep} field="interviewAt" type="datetime" label="Next interview" value={a.interviewAt?.toISOString()} refresh />
            </div>
          </Block>

          <Block title="Job description" action={a.job?.applyUrl ? <a href={a.job.applyUrl} target="_blank" rel="noopener noreferrer" className="link text-[13px]">Posting ↗</a> : undefined}>
            {a.job?.description
              ? <div className="max-w-none text-[14px] leading-relaxed text-ink-2 [&_h1]:font-semibold [&_h1]:text-ink [&_h2]:mt-4 [&_h2]:font-semibold [&_h2]:text-ink [&_h3]:mt-3 [&_h3]:font-semibold [&_h3]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_p]:my-2 [&_strong]:text-ink" dangerouslySetInnerHTML={{ __html: sanitize(a.job.description) }} />
              : a.job?.descriptionText || a.jdSnapshot
                ? <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink-2">{a.job?.descriptionText || a.jdSnapshot}</p>
                : <p className="text-[14px] text-ink-3">{a.job ? "No description captured for this posting yet. Open the posting to read it." : "This is a company-level pursuit with no posting."}</p>}
          </Block>

          <Block title="People" action={<Link href={`/network?company=co-${a.company.id}`} className="link text-[13px]">Everyone at {a.company.name} →</Link>}>
            <dl className="grid grid-cols-[130px_1fr] gap-y-1.5 text-[14px]">
              <dt className="text-ink-3">Recruiter</dt><dd>{a.recruiterName || "Not recorded"}</dd>
              <dt className="text-ink-3">Hiring manager</dt><dd>{a.hiringManagerName || "Not recorded"}</dd>
            </dl>
            {contacts.length > 0 && (
              <ul className="mt-2 divide-y divide-ink-line">
                {contacts.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-[14px]"><span className="min-w-0"><span className="font-medium text-ink">{p.firstName} {p.lastName}</span>{p.title && <span className="block truncate text-[13px] text-ink-3">{p.title}</span>}</span>{p.linkedinUrl && <a href={p.linkedinUrl} target="_blank" rel="noopener noreferrer" className="link shrink-0 text-[13px]">LinkedIn ↗</a>}</li>)}
              </ul>
            )}
          </Block>

          <Block title="Recent activity">
            {history.length ? <ul className="space-y-2">{history.map((h, i) => <li key={i} className="text-[14px] text-ink-2"><span className="block text-[12px] text-ink-3">{dateTime(h.at)}</span><span className="block first-letter:uppercase">{h.text}</span></li>)}</ul> : <p className="text-[14px] text-ink-3">Nothing recorded yet.</p>}
          </Block>

          {a.personalNotes && (
            <Block title="Your notes">
              <p className="line-clamp-6 whitespace-pre-wrap text-[14px] text-ink-2">{a.personalNotes}</p>
            </Block>
          )}
        </div>
      </aside>
    </div>
  );
}

function Block({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <section><div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-[16px] font-semibold text-ink">{title}</h3>{action}</div>{children}</section>;
}
