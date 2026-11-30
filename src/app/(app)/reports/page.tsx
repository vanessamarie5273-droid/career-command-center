import Link from "next/link";
import { prisma } from "@/lib/db";
import { PageHeader, Card, Section } from "@/components/ui";
import { CompBars, Donut, IndustryBars, WeeklyLine } from "@/components/Charts";
import { ReplyBars } from "@/components/BriefingCharts";
import type { BriefingContent } from "@/lib/briefing";
import { chartData } from "@/lib/queries";
import { companyCap } from "@/lib/companyCap";
import { METRICS } from "@/lib/metrics";

export const metadata = { title: "Analytics" };
const table = (q: string) => `/applications?view=table&${q}`;

export default async function Reports() {
  const cap = await companyCap(prisma);
  const charts = await chartData(new Date(), cap.ids);
  const latest = await prisma.briefing.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true, content: true } });
  const working = (latest?.content as BriefingContent | undefined)?.v2?.working;
  const apps = await prisma.application.findMany({ select: { stage: true, applied: true, stageHistory: { select: { to: true } } } });
  const reached = (s: string[]) => apps.filter((a) => s.includes(a.stage) || a.stageHistory.some((h) => s.includes(h.to))).length;
  const applied = apps.filter((a) => a.applied).length;
  const funnel = [
    { label: METRICS.submitted.label, value: applied, href: table("applied=1") },
    { label: "Ever Reached Recruiter or Manager", value: reached(["RECRUITER_CONTACT", "HIRING_MANAGER", "INTERVIEWING", "FINAL_INTERVIEW", "OFFER", "ACCEPTED"]), href: table("applied=1") },
    { label: "Ever Reached Interviews", value: reached(["INTERVIEWING", "FINAL_INTERVIEW", "OFFER", "ACCEPTED"]), href: table("stage=INTERVIEWING") },
    { label: "Ever Reached Offer", value: reached(["OFFER", "ACCEPTED"]), href: table("stage=OFFER") },
  ];
  const tiers = [
    { name: "Tier 1", value: charts.pipeline[0].value, color: "#A100C2", href: "/jobs?tier=TIER1" },
    { name: "Tier 2", value: charts.pipeline[1].value, color: "#5D36FF", href: "/jobs?tier=TIER2" },
    { name: "Tier 3", value: charts.pipeline[2].value, color: "#9D85FF", href: "/jobs?tier=TIER3" },
  ];

  const asOf = latest ? `From the ${latest.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Phoenix" })} briefing` : undefined;

  // Each chart answers one question; the ranked lists that used to sit here live in Discover's views and Companies.
  return (
    <>
      <PageHeader title="Analytics" actions={<a className="btn-ghost" href="/api/export?format=csv&what=jobs">Export jobs</a>}>
        <Funnel steps={funnel} />
      </PageHeader>

      <Section title="Your search" className="mb-6">
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <Card title="Weekly activity" tone="violet" sub="Are you keeping pace? Applications sent and stage changes per week, last 12 weeks" icon="trend" className="xl:col-span-6"><WeeklyLine data={charts.weeks} /></Card>
          <Card title="Replies by role type" tone="gold" sub={working ? `Which roles answer back? ${working.responded} of ${working.sent} got a reply. ${asOf}.` : "Generate a briefing to see this"} icon="chart" className="xl:col-span-3">
            {working?.byFamily.length ? <ReplyBars data={working.byFamily} /> : <p className="text-sm text-ink-3">No applications yet.</p>}
          </Card>
          <Card title="Replies by resume" tone="sky" sub="Which version is working?" icon="doc" className="xl:col-span-3">
            {working?.byResume.length ? <ReplyBars data={working.byResume} /> : <p className="text-sm text-ink-3">No resume recorded on applications yet.</p>}
          </Card>
        </div>
        {working?.patterns.length ? <ul className="mt-3 list-disc space-y-1 pl-5 text-[14px] text-ink-2">{working.patterns.map((t) => <li key={t}>{t}</li>)}</ul> : working?.note ? <p className="mt-3 text-[14px] text-ink-3">{working.note}</p> : null}
      </Section>

      <Section title="The market" action={<span className="text-[13px] text-ink-3">Open roles in your feed, up to 3 per company</span>}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-12">
          <Card title="Where the roles are" tone="navy" sub="Which industries to target" icon="pie" className="lg:col-span-2 xl:col-span-5"><IndustryBars data={charts.industries.slice(0, 9)} /></Card>
          <Card title="Published pay" tone="emerald" sub="What to expect in comp talks" icon="dollar" className="xl:col-span-4"><CompBars data={charts.comp} /></Card>
          <Card title="Roles by tier" tone="gold" sub="How many are worth your time" icon="layers" className="xl:col-span-3"><Donut data={tiers} unit="open roles, incl. saved" /></Card>
        </div>
      </Section>
    </>
  );
}

/** The application funnel as connected steps, each with its count and the share of applications that reached it. */
function Funnel({ steps }: { steps: { label: string; value: number; href: string }[] }) {
  const top = Math.max(1, steps[0].value);
  return (
    <ol className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {steps.map((s, i) => {
        const pct = Math.round((s.value / top) * 100);
        return (
          <li key={s.label} className="relative">
            <Link href={s.href} className={`block h-full rounded-xl px-3.5 py-2.5 ring-1 backdrop-blur-sm transition hover:bg-white/20 ${i === steps.length - 1 && s.value ? "bg-white/25 ring-white/40" : "bg-white/[0.12] ring-white/20"}`}>
              <span className="block text-[13.5px] font-medium text-white/80">{s.label}</span>
              <span className="mt-0.5 flex items-baseline gap-2"><span className="text-[26px] font-semibold leading-tight tabular-nums">{s.value}</span>{i > 0 && <span className="text-sm font-semibold tabular-nums text-[#f6d0f2]">{pct}%</span>}</span>
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/20"><span className="block h-full rounded-full bg-gradient-to-r from-white to-[#f6d0f2]" style={{ width: `${s.value ? Math.max(4, pct) : 0}%` }} /></span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
