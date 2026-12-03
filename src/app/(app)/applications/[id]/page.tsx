import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { kitDocIds, libraryOnly } from "@/lib/kitDocs";
import { Card, FactTag, Logo, ScorePill, TierBadge } from "@/components/ui";
import AutoField from "@/components/AutoField";
import { stageChoices, STAGE_LABEL, date, dateTime } from "@/lib/format";
import { effectiveScore, effectiveTier } from "@/lib/scoring";
import { TaskList, NoteForm, TouchForm, AttachDocument, UploadCoverLetter, UseAsCoverLetter, DeleteApplication } from "@/components/CrmWidgets";
import { coverChoices, DOC_KIND_LABEL } from "@/lib/submittedDocs";
import InterviewPrep, { type PrepRow } from "@/components/InterviewPrep";
import { assistantConfigured } from "@/lib/assistant";
import FollowUpEmails from "@/components/FollowUpEmails";
import { UndoEmail } from "@/components/MailWidgets";
import { outreachPlan } from "@/lib/outreach";
import { outlookConfigured } from "@/lib/mail/outlook";
import { KIND_LABEL } from "@/lib/mail/sync";
import { tidyAction, todoKey } from "@/lib/pipeline";

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await prisma.application.findUnique({
    where: { id },
    include: { company: { include: { contacts: true } }, job: true, tasks: { orderBy: [{ done: "asc" }, { dueAt: "asc" }] }, activities: { orderBy: { at: "desc" } }, touches: { include: { contact: true }, orderBy: { sentAt: "desc" } }, documents: { select: { id: true, name: true, kind: true, version: true } }, stageHistory: { orderBy: { at: "desc" } } },
  });
  if (!a) notFound();
  const [all, kitDocs, jobDocs, audit, preps, plan, emails, mail, lastBriefing] = await Promise.all([
    prisma.document.findMany({ select: { id: true, name: true, kind: true, version: true, applications: { select: { id: true } } }, orderBy: { createdAt: "desc" } }),
    kitDocIds(prisma),
    a.jobId ? kitDocIds(prisma, { jobId: a.jobId }) : new Set<string>(),
    prisma.auditLog.findMany({ where: { entity: "Application", entityId: id }, orderBy: { at: "desc" }, take: 40 }),
    prisma.interviewPrep.findMany({ where: { applicationId: id }, orderBy: { createdAt: "desc" }, take: 20 }),
    outreachPlan(prisma, id),
    prisma.emailEvent.findMany({ where: { applicationId: id }, orderBy: { receivedAt: "desc" }, take: 20 }),
    prisma.mailAccount.findUnique({ where: { id: "outlook" }, select: { id: true } }),
    // The OTE she typed for her last briefing (any application), so she types it once.
    prisma.interviewPrep.findFirst({ where: { kind: "briefing", input: { not: null } }, orderBy: { createdAt: "desc" }, select: { input: true } }),
  ]);
  const outlook = !!mail && outlookConfigured();
  // Your library plus this job's kit documents; other companies' kit documents stay out of the lists.
  const docs = libraryOnly(all, kitDocs, [...jobDocs, a.resumeId, a.coverLetterId]);
  const ep = `/api/applications/${a.id}`;
  const resumes: [string, string][] = [["", "— none —"], ...docs.filter((d) => d.kind === "resume").map((d) => [d.id, `${d.name}${d.version ? ` (${d.version})` : ""}`] as [string, string])];
  const covers = coverChoices(docs, a.documents, a.id, a.coverLetterId);
  const cover = a.coverLetterId ? all.find((d) => d.id === a.coverLetterId) : null;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-start gap-4">
        <Logo src={a.company.logoUrl} name={a.company.name} size={44} />
        <div className="flex-1 min-w-[240px]">
          <div className="text-sm text-slate-500"><Link className="link" href={`/companies/${a.company.id}`}>{a.company.name}</Link>{a.job && <> · <Link className="link" href={`/jobs/${a.job.id}`}>job record</Link> · <Link className="link" href={`/jobs/${a.job.id}#kit`}>Application Kit</Link></>}</div>
          <AutoField endpoint={ep} field="title" value={a.title} className="mt-1 max-w-xl [&_input]:text-xl [&_input]:font-semibold [&_input]:border-transparent [&_input]:bg-transparent [&_input]:px-0 [&_input:hover]:border-brand-300" />
          {a.job && <div className="mt-1 flex items-center gap-2"><TierBadge tier={effectiveTier(a.job)} /><ScorePill score={effectiveScore(a.job)} confidence={a.job.confidence} />{a.job.status === "CLOSED" && <span className="chip bg-red-50 text-red-700">Posting closed {date(a.job.closedAt)}</span>}</div>}
        </div>
        <div className="flex items-center gap-2">
          {a.job?.applyUrl && <a href={a.job.applyUrl} target="_blank" rel="noopener noreferrer" className="btn-gold">Open posting ↗</a>}
          <DeleteApplication id={a.id} />
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <Card title="Status" icon="board">
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <AutoField endpoint={ep} field="stage" type="select" label="Stage" value={a.stage} options={stageChoices(a.stage)} refresh />
              <AutoField endpoint={ep} field="applied" type="checkbox" label="Applied" value={a.applied} className="pb-2" />
              <AutoField endpoint={ep} field="appliedAt" type="date" label="Application date" value={a.appliedAt?.toISOString()} />
              <AutoField endpoint={ep} field="interviewAt" type="datetime" label="Next interview" value={a.interviewAt?.toISOString()} />
              <AutoField endpoint={ep} field="nextAction" label="Next action" value={a.nextAction} className="sm:col-span-2" />
              <AutoField endpoint={ep} field="nextActionDue" type="date" label="Due" value={a.nextActionDue?.toISOString()} />
              <AutoField endpoint={ep} field="priority" type="select" label="My priority" value={a.priority?.toString() ?? ""} options={[["", "—"], ["1", "1 · Highest"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5 · Lowest"]]} />
            </div>
          </Card>
          <Card title="Submitted materials" icon="doc" tone="sky">
            <div className="grid sm:grid-cols-2 gap-3">
              <AutoField endpoint={ep} field="resumeId" type="select" label="Resume version submitted" value={a.resumeId ?? ""} options={resumes} />
              <div>
                <AutoField endpoint={ep} field="coverLetterId" type="select" label="Cover letter submitted" value={a.coverLetterId ?? ""} options={covers} refresh />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {cover && <a className="btn-ghost btn-sm" href={`/api/documents/${cover.id}/download`}>Open cover letter ↓</a>}
                  <UploadCoverLetter applicationId={a.id} replace={!!cover} />
                </div>
              </div>
              <AutoField endpoint={ep} field="introText" type="textarea" label="Introduction / note sent with application" value={a.introText} className="sm:col-span-2" />
            </div>
            <div className="mt-4"><div className="label">Other documents & attachments</div>
              {a.documents.length > 0 ? (
                <ul className="mb-3 space-y-1.5 text-sm">{a.documents.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-2">
                    <a className="link" href={`/api/documents/${d.id}/download`}>{d.name}</a>
                    <span className="chip bg-[var(--field-bg)] text-[var(--field-label)]">{d.id === a.coverLetterId ? "Submitted cover letter" : DOC_KIND_LABEL[d.kind] ?? d.kind}</span>
                    {d.id !== a.coverLetterId && d.kind !== "resume" && <UseAsCoverLetter applicationId={a.id} docId={d.id} kind={d.kind} />}
                  </li>))}</ul>
              ) : <p className="mb-2 text-[13px] text-slate-500">Attach anything else you sent: a portfolio, a 30-60-90 plan, references. A file named like a cover letter is filed as one.</p>}
              <AttachDocument applicationId={a.id} />
            </div>
          </Card>
          <Card title="People & networking" icon="people" tone="emerald">
            <div className="grid sm:grid-cols-2 gap-3">
              <AutoField endpoint={ep} field="recruiterName" label="Recruiter" value={a.recruiterName} />
              <AutoField endpoint={ep} field="hiringManagerName" label="Hiring manager" value={a.hiringManagerName} />
              <AutoField endpoint={ep} field="linkedinActivity" type="textarea" label="LinkedIn networking activity" value={a.linkedinActivity} className="sm:col-span-2" />
            </div>
            <div className="mt-4"><div className="label">Outreach history</div>
              <ul className="space-y-1.5 text-sm mb-3">{a.touches.map((t) => <li key={t.id}><b>{t.contact.firstName} {t.contact.lastName}</b> · {t.channel} · {date(t.sentAt)}{t.replied ? " · replied" : ""}{t.followUpAt ? ` · follow up ${date(t.followUpAt)}` : ""}{t.message && <div className="text-[13px] text-slate-500 line-clamp-2">{t.message}</div>}</li>)}</ul>
              <TouchForm applicationId={a.id} contacts={a.company.contacts.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName ?? ""}`.trim() }))} />
            </div>
          </Card>
          <FollowUpEmails plan={plan} outlook={outlook} ai={assistantConfigured()} />
          {emails.length > 0 && (
            <Card title="Emails from the company" icon="mail" sub="Read from your Outlook">
              <ul className="space-y-2 text-sm">{emails.map((e) => (
                <li key={e.id} className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate"><b>{e.fromName ?? e.fromEmail}</b> · {e.subject}</div>
                    <div className="text-[13px] text-slate-500">{dateTime(e.receivedAt)} · {KIND_LABEL[e.kind as keyof typeof KIND_LABEL] ?? e.kind} · {e.undone ? <s>{e.action}</s> : e.action}{e.undone ? " (undone)" : ""}</div>
                  </div>
                  {e.newStage && !e.undone && <UndoEmail id={e.id} />}
                </li>))}</ul>
            </Card>
          )}
          <InterviewPrep applicationId={a.id} preps={JSON.parse(JSON.stringify(preps)) as PrepRow[]} configured={assistantConfigured()} outlook={outlook} lastOte={lastBriefing?.input ?? ""} />
          <Card title="Interview notes" icon="calendar" tone="violet"><AutoField endpoint={ep} field="interviewNotes" type="textarea" rows={6} value={a.interviewNotes} placeholder="Who you met, questions asked, signals, next steps" /></Card>
          <Card title="Notes & activity" icon="history" tone="amber">
            <NoteForm applicationId={a.id} />
            <ul className="mt-3 space-y-2 text-sm">{a.activities.map((n) => <li key={n.id} className="border-l-2 border-gold-500/60 pl-3"><div className="text-[13px] text-slate-500">{n.kind.replace(/_/g, " ")} · {dateTime(n.at)}</div><div className="whitespace-pre-wrap">{n.body}</div></li>)}</ul>
            <AutoField endpoint={ep} field="personalNotes" type="textarea" label="Personal notes (private)" value={a.personalNotes} className="mt-4" />
          </Card>
          {a.jdSnapshot && <Card title={`Job description snapshot (saved ${date(a.jdSnapshotAt)})`} icon="news" tone="slate"><pre className="max-h-96 overflow-auto whitespace-pre-wrap font-sans text-[13px] text-slate-700">{a.jdSnapshot}</pre></Card>}
        </div>
        <div className="space-y-4">
          <div id="todos" className="scroll-mt-20">
            <Card title="To-dos" icon="check" tone="rose" sub="Changing the stage clears the old stage's to-dos">
              <TaskList applicationId={a.id} tasks={a.tasks.map((t) => ({ id: t.id, title: t.title, dueAt: t.dueAt?.toISOString() ?? null, done: t.done }))}
                nextAction={(a.nextAction || a.nextActionDue) && !a.tasks.some((t) => !t.done && todoKey(t.title) === todoKey(a.nextAction || "Follow up")) ? { title: tidyAction(a.nextAction || "Follow up"), dueAt: a.nextActionDue?.toISOString() ?? null } : null} />
            </Card>
          </div>
          <Card title="Compensation" icon="dollar" tone="gold" action={<FactTag type={a.compFactType} />}>
            <div className="grid grid-cols-2 gap-2">
              <AutoField endpoint={ep} field="baseSalary" type="number" label="Base salary" value={a.baseSalary} />
              <AutoField endpoint={ep} field="ote" type="number" label="OTE" value={a.ote} />
              <AutoField endpoint={ep} field="variableComp" type="number" label="Variable / commission" value={a.variableComp} />
              <AutoField endpoint={ep} field="signingBonus" type="number" label="Signing bonus" value={a.signingBonus} />
              <AutoField endpoint={ep} field="quota" type="number" label="Annual quota" value={a.quota} />
              <AutoField endpoint={ep} field="equityType" type="select" label="Equity type" value={a.equityType ?? ""} options={[["", "—"], ["RSU", "RSUs (public)"], ["Options", "Stock options (private)"], ["RSU-private", "RSUs (private)"], ["None", "None"]]} />
              <AutoField endpoint={ep} field="equityGrant" label="Equity grant" value={a.equityGrant} placeholder="e.g. 20,000 options" className="col-span-2" />
              <AutoField endpoint={ep} field="equityValueEst" type="number" label="Equity value estimate ($)" value={a.equityValueEst} />
              <AutoField endpoint={ep} field="vesting" label="Vesting" value={a.vesting} placeholder="4 yr, 1 yr cliff" />
              <AutoField endpoint={ep} field="commissionNotes" type="textarea" label="Commission structure" value={a.commissionNotes} className="col-span-2" rows={2} />
              <AutoField endpoint={ep} field="compSource" type="select" label="Source" value={a.compSource ?? ""} options={[["", "—"], ["Published in job posting", "Published in posting"], ["Recruiter", "Recruiter"], ["Offer letter", "Offer letter"], ["Third-party estimate", "Third-party estimate"], ["My estimate", "My estimate"]]} />
              <AutoField endpoint={ep} field="compFactType" type="select" label="Reliability" value={a.compFactType ?? ""} options={[["", "—"], ["CONFIRMED", "Confirmed"], ["ESTIMATE", "Estimate"]]} />
            </div>
          </Card>
          <Card title="Outcome" icon="trophy" tone="violet">
            <AutoField endpoint={ep} field="outcome" label="Outcome" value={a.outcome} />
            <AutoField endpoint={ep} field="outcomeReason" type="textarea" label="Reason" value={a.outcomeReason} className="mt-2" />
          </Card>
          <Card title="History" icon="clock" tone="slate">
            <ul className="space-y-1 text-[13px]">
              {a.stageHistory.map((s) => <li key={s.id}>{s.from ? `${STAGE_LABEL[s.from]} → ` : "Created in "}<b>{STAGE_LABEL[s.to]}</b> · {dateTime(s.at)}</li>)}
            </ul>
            <details className="mt-3 text-[13px]"><summary className="cursor-pointer text-slate-500">Audit trail ({audit.length})</summary>
              <ul className="mt-2 space-y-1">{audit.map((x) => <li key={x.id}>{dateTime(x.at)} · {x.action} <span className="text-slate-500">{Object.keys((x.changes as object) ?? {}).join(", ")}</span></li>)}</ul>
            </details>
          </Card>
        </div>
      </div>
    </>
  );
}
