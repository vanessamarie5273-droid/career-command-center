import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { Card, PageHeader } from "@/components/ui";
import AutoField from "@/components/AutoField";
import NewVersion from "@/components/NewVersion";
import DeleteDocument from "@/components/DeleteDocument";
import { date, STAGE_LABEL } from "@/lib/format";
import type { AtsCheck } from "@/lib/resume";

export default async function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await prisma.document.findUnique({ where: { id }, select: { id: true, name: true, kind: true, version: true, industry: true, roleType: true, text: true, atsReport: true, createdAt: true, parentId: true, submittedAs: { include: { company: true } }, coverFor: { include: { company: true } } } });
  if (!d) notFound();
  const kit = await prisma.kit.findFirst({ where: { OR: [{ resumeDocId: id }, { letterDocId: id }, ...(d.parentId ? [{ resumeDocId: d.parentId }, { letterDocId: d.parentId }] : [])] }, select: { jobId: true, job: { select: { title: true, company: { select: { name: true } } } } } });
  const versions = await prisma.document.findMany({ where: { OR: [{ name: d.name, kind: d.kind }, { parentId: d.id }, ...(d.parentId ? [{ id: d.parentId }] : [])] }, select: { id: true, name: true, version: true, createdAt: true }, orderBy: { createdAt: "asc" } });
  const ats = d.atsReport as { score: number; checks: AtsCheck[]; words: number } | null;
  const ep = `/api/documents/${d.id}`;
  const used = [...d.submittedAs, ...d.coverFor];
  return (
    <>
      {kit && <Link className="link text-sm" href={`/jobs/${kit.jobId}#kit`}>← Back to the Application Kit for {kit.job.company.name}: {kit.job.title}</Link>}
      <PageHeader title={d.name} sub={`${d.kind.replace("_", " ")} · ${d.version ?? ""} · added ${date(d.createdAt)}`} actions={<><a className="btn-ghost" href={`/api/documents/${d.id}/download`}>Download original</a><a className="btn-ghost" href={`/api/documents/${d.id}/export?format=docx`}>Word</a><a className="btn-ghost" href={`/api/documents/${d.id}/export?format=pdf`}>PDF</a><DeleteDocument id={d.id} name={d.name} /></>} />
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <Card title="Extracted text" icon="doc" tone="slate"><pre className="max-h-[520px] overflow-auto whitespace-pre-wrap font-sans text-[13px] text-slate-700">{d.text || "No text could be extracted."}</pre></Card>
          {kit
            ? <Card title="Make changes" icon="gear" tone="amber"><p className="text-sm text-slate-600">This document belongs to an Application Kit. To change it, open the kit, pick its tab and click Edit. Your changes save into the kit and into the Word and PDF downloads.</p><Link className="btn-primary mt-3" href={`/jobs/${kit.jobId}#kit`}>Edit in the Application Kit</Link></Card>
            : <Card title="Create a tailored version" icon="spark" tone="gold"><NewVersion parentId={d.id} name={d.name} text={d.text ?? ""} /></Card>}
        </div>
        <div className="space-y-4">
          <Card title="Classification" icon="layers">
            <div className="space-y-2">
              <AutoField endpoint={ep} field="name" label="Name" value={d.name} />
              <AutoField endpoint={ep} field="version" label="Version" value={d.version} />
              <AutoField endpoint={ep} field="industry" label="Industry" value={d.industry} />
              <AutoField endpoint={ep} field="roleType" label="Role type" value={d.roleType} />
            </div>
          </Card>
          {ats && <Card title={`ATS readability · ${ats.score}%`} icon="chart" tone="sky"><ul className="space-y-1.5 text-[13px]">{ats.checks.map((c) => <li key={c.label}><span className={c.pass ? "text-emerald-600" : "text-red-600"}>{c.pass ? "✓" : "✕"}</span> <b>{c.label}</b>{c.detail && <div className="ml-4 text-slate-500">{c.detail}</div>}</li>)}</ul></Card>}
          <Card title="Submitted to" icon="send" tone="emerald">{used.length ? <ul className="text-sm space-y-1">{used.map((a) => <li key={a.id}><Link className="link" href={`/applications/${a.id}`}>{a.company.name}: {a.title}</Link> <span className="text-[13px] text-slate-500">{STAGE_LABEL[a.stage]}</span></li>)}</ul> : <p className="text-sm text-slate-500">Not yet used on an application.</p>}</Card>
          <Card title="Versions" icon="history" tone="violet"><ul className="text-sm space-y-1">{versions.map((v) => <li key={v.id}>{v.id === d.id ? <b>{v.name} {v.version}</b> : <Link className="link" href={`/documents/${v.id}`}>{v.name} {v.version}</Link>} <span className="text-[13px] text-slate-400">{date(v.createdAt)}</span></li>)}</ul></Card>
        </div>
      </div>
    </>
  );
}
