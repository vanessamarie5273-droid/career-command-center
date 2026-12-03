import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { briefingState } from "@/lib/prepBriefingState";
import PrepBriefing from "@/components/PrepBriefing";
import AutoRefresh from "@/components/AutoRefresh";
import PrintButton from "@/components/PrintButton";
import { dateTime } from "@/lib/format";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const a = await prisma.application.findUnique({ where: { id: (await params).id }, select: { title: true, company: { select: { name: true } } } });
  return { title: a ? `${a.company.name} interview briefing` : "Interview briefing" };
}

// Full-width page for the one-page briefing, so all four columns fit and it prints on one landscape page.
export default async function BriefingPage({ params }: { params: Promise<{ id: string; prepId: string }> }) {
  const { id, prepId } = await params;
  const prep = await prisma.interviewPrep.findFirst({ where: { id: prepId, applicationId: id, kind: "briefing" } });
  if (!prep) notFound();
  const s = briefingState(prep.output);
  return (
    <div className="briefing-page">
      <style>{"@media print { @page { size: landscape; margin: 6mm; } .briefing-sheet { zoom: 0.4; } }"}</style>
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <Link href={`/applications/${id}#interview`} className="btn-ghost">← Back to the application</Link>
        {s.status === "done" && <PrintButton />}
        {s.status === "done" && <span className="text-[13px] text-ink-3">Written {dateTime(s.briefing.writtenAt)}</span>}
      </div>
      {s.status === "running" && (
        <div className="rounded-card bg-brand-50 p-6 text-[15px] text-ink ring-1 ring-brand-200">
          <AutoRefresh seconds={6} />
          <b>Researching and writing your briefing.</b> This takes two to four minutes. You can leave this page; it will be saved with the application.
        </div>
      )}
      {s.status === "error" && <div className="rounded-card bg-rose-50 p-6 text-[15px] text-rose-800 ring-1 ring-rose-200">{s.error}</div>}
      {s.status === "done" && <PrepBriefing b={s.briefing} />}
    </div>
  );
}
