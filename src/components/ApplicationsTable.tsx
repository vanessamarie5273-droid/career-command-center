import Link from "next/link";
import type { Application, Company, Job } from "@prisma/client";
import { Logo } from "@/components/ui";
import AutoField from "@/components/AutoField";
import { STAGES, date } from "@/lib/format";

export type AppRow = Application & { company: Company; job: Job | null; resume: { name: string } | null; stageHistory?: { at: Date }[] };

const daysSince = (d: Date, now: number) => Math.max(0, Math.floor((now - d.getTime()) / 86400_000));

/**
 * Applications with stage, next step and due date editable in place. Same records and order as the board; with
 * `detail` the role opens in the Applications side panel instead of its full page.
 */
export default function ApplicationsTable({ apps, detail }: { apps: AppRow[]; detail?: (id: string) => string }) {
  const now = Date.now();
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead><tr><th>Role</th><th>Stage</th><th className="hidden xl:table-cell">Aging</th><th className="hidden md:table-cell">Next step</th><th className="hidden xl:table-cell">Due</th><th className="hidden 2xl:table-cell">Applied</th><th className="hidden 2xl:table-cell">Interview</th><th className="hidden 2xl:table-cell">Resume</th><th className="hidden sm:table-cell"><span className="sr-only">Posting</span></th></tr></thead>
        <tbody>{apps.map((a) => {
          const ep = `/api/applications/${a.id}`;
          const since = a.stageHistory?.[0]?.at ?? a.appliedAt ?? a.createdAt;
          const overdue = !!a.nextActionDue && a.nextActionDue.getTime() < now;
          return (
            <tr key={a.id}>
              <td className="min-w-[140px] sm:min-w-[180px]">
                <Link href={detail ? detail(a.id) : `/applications/${a.id}`} scroll={!detail} className="inline-flex items-center gap-2 font-semibold text-ink hover:text-brand-700 hover:underline"><Logo src={a.company.logoUrl} name={a.company.name} size={20} />{a.title}</Link>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] text-ink-3">{a.company.name}{a.priority != null && <span className={`chip ${a.priority <= 2 ? "tone-bad" : "tone-closed"}`} title="Your priority, 1 is highest">P{a.priority}</span>}</div>
              </td>
              <td className="min-w-[130px] sm:min-w-[150px]"><AutoField endpoint={ep} field="stage" type="select" value={a.stage} options={STAGES.map(([k, l]) => [k, l])} refresh /></td>
              <td className="hidden whitespace-nowrap text-[13px] xl:table-cell"><span title={`In this stage since ${date(since)}`}>{daysSince(since, now)}d in stage</span><div className="text-ink-3" title={`Last change ${date(a.updatedAt)}`}>active {daysSince(a.updatedAt, now) ? `${daysSince(a.updatedAt, now)}d ago` : "today"}</div></td>
              <td className="hidden min-w-[180px] md:table-cell"><AutoField endpoint={ep} field="nextAction" value={a.nextAction} placeholder="e.g. Follow up with recruiter" /></td>
              <td className={`hidden min-w-[140px] xl:table-cell ${overdue ? "[&_input]:border-rose-300 [&_input]:text-rose-700" : ""}`}><AutoField endpoint={ep} field="nextActionDue" type="date" value={a.nextActionDue?.toISOString()} /></td>
              <td className="hidden whitespace-nowrap text-[13px] 2xl:table-cell"><label className="inline-flex items-center gap-2"><AutoField endpoint={ep} field="applied" type="checkbox" value={a.applied} /><span>{a.appliedAt ? date(a.appliedAt) : "Not yet"}</span></label></td>
              <td className="hidden whitespace-nowrap text-[13px] 2xl:table-cell">{a.interviewAt ? date(a.interviewAt) : "—"}</td>
              <td className="hidden text-[13px] 2xl:table-cell">{a.resume?.name ?? "—"}</td>
              <td className="hidden sm:table-cell">{a.job?.applyUrl ? <a href={a.job.applyUrl} target="_blank" rel="noopener noreferrer" className="link text-[13px]">Posting ↗</a> : <span className="text-[13px] text-ink-3">No posting</span>}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}
