// The one-page interview briefing: four columns (About You, The Company, The Role, The Money) and the sources.
// Drawn from a saved Briefing (src/lib/prepBriefing.ts). No client state, so it renders on the server and prints.
import type { ReactNode } from "react";
import { Card, type Tone } from "@/components/ui";
import type { IconName } from "@/components/icons";
import type { Briefing, MatchTag } from "@/lib/prepBriefingState";



const TAG: Record<MatchTag, string> = {
  Strong: "bg-emerald-100 text-emerald-800 ring-emerald-300",
  Good: "bg-sky-100 text-sky-800 ring-sky-300",
  Confirm: "bg-violet-100 text-violet-800 ring-violet-300",
  "Add Example": "bg-rose-100 text-rose-800 ring-rose-300",
  "Close Gap": "bg-red-100 text-red-800 ring-red-300",
};

/** Bolds the figures in a line so the numbers jump out when she skims. */
function Figures({ text }: { text: string }) {
  const parts = text.split(/(\$?\d[\d,.]*\s?(?:%|[KMB]\b|\+)?)/g);
  // Years ("Knowledge 2026") stay plain: only results and money stand out.
  return <>{parts.map((p, i) => (i % 2 && !/^(19|20)\d\d$/.test(p.trim().replace(/[.,]$/, "")) ? <b key={i} className="font-semibold text-ink">{p}</b> : p))}</>;
}

const Label = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div className={`text-[12px] font-bold uppercase tracking-wider text-brand-700 ${className}`}>{children}</div>;
const Inline = ({ label, children }: { label: string; children: ReactNode }) => <p className="mt-1 text-[14px] leading-snug text-ink-2"><span className="mr-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-700">{label}</span>{children}</p>;

function Box({ title, icon, tone, children }: { title: string; icon: IconName; tone: Tone; children: ReactNode }) {
  return <Card title={title} icon={icon} tone={tone} flush className="[&_.card-t]:whitespace-normal [&_.card-t]:[overflow:visible] [&_.card-t]:[text-overflow:clip]"><div className="p-4 text-[14px] leading-snug text-ink-2">{children}</div></Card>;
}

function ColumnHead({ n, title }: { n: number; title: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-card bg-white px-4 py-2.5 ring-1 ring-brand-200">
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#5D36FF] to-[#A100C2] text-[14px] font-bold text-white">{n}</span>
      <h2 className="text-[17px] font-semibold text-ink">{title}</h2>
    </div>
  );
}

const Divided = ({ children }: { children: ReactNode }) => <div className="divide-y divide-black/10">{children}</div>;

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-ctl bg-white px-3 py-2.5 ring-1 ring-black/5">
      <div className="text-[22px] font-bold leading-tight text-brand-700">{value}</div>
      <div className="mt-0.5 text-[13px] leading-snug text-ink-3">{label}</div>
    </div>
  );
}

const Bullets = ({ items }: { items: ReactNode[] }) => <ul className="mt-1 list-disc space-y-1 pl-5 marker:text-brand-500">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;

export default function PrepBriefing({ b }: { b: Briefing }) {
  const { about, company: co, role, money } = b;
  return (
    <div className="briefing-sheet space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-gradient-to-r from-[#5D36FF] to-[#A100C2] px-6 py-4 text-white shadow-[0_14px_30px_-18px_rgba(93,54,255,0.9)]">
        <h1 className="text-[24px] font-bold tracking-tight">Company Intelligence &amp; Interview Prep</h1>
        <div className="text-[14px] font-medium text-white/90">{b.subtitle} · One-Page Briefing</div>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-5 print:grid-cols-5">
        {/* 1. About You */}
        <div className="space-y-4">
          <ColumnHead n={1} title="About You" />
          <Box title="Professional Introduction" icon="people" tone="gold">
            <Divided>{about.intro.map((r, i) => (
              <div key={i} className="grid grid-cols-[minmax(92px,34%)_1fr] gap-3 py-2 first:pt-0 last:pb-0">
                <div className="text-[13px] font-semibold text-accent-600">{r.label}</div><div>{r.text}</div>
              </div>))}</Divided>
          </Box>
          {about.highlights.length > 0 && (
            <Box title="Performance Highlights" icon="trophy" tone="sky">
              <div className="space-y-3">{about.highlights.map((g, i) => (
                <div key={i}>
                  <Label className="mb-1.5">{g.group}</Label>
                  <div className="grid grid-cols-2 gap-2">{g.items.map((s, k) => <Stat key={k} value={s.value} label={s.label} />)}</div>
                </div>))}</div>
            </Box>
          )}
          <Box title="Experience Translation" icon="arrows" tone="violet">
            <div className="space-y-3">{about.translation.map((x, i) => (
              <div key={i}>
                <div className="font-semibold text-brand-700">{x.title}</div>
                <p className="mt-0.5 italic text-ink">&ldquo;{x.quote}&rdquo;</p>
                {x.proof ? <Inline label="Proof"><Figures text={x.proof} /></Inline>
                  : <Inline label="Proof"><span className="rounded border border-dashed border-brand-400 px-1.5 text-brand-700">Add your example: tool, workflow, result</span></Inline>}
              </div>))}</div>
          </Box>
        </div>

        {/* 2. The Company */}
        <div className="space-y-4">
          <ColumnHead n={2} title="The Company" />
          <Box title="Company Direction" icon="trend" tone="violet">
            <div className="space-y-3">{co.direction.map((d, i) => (
              <div key={i}>
                <div className="font-semibold text-brand-700">{d.title}</div>
                <p className="mt-0.5"><Figures text={d.text} /></p>
                {d.forYou && <Inline label="For you">{d.forYou}</Inline>}
              </div>))}</div>
          </Box>
          <Box title={`Company Intelligence: ${b.companyName}`} icon="building" tone="emerald">
            {co.stats.length > 0 && <div className="mb-3 grid grid-cols-2 gap-2">{co.stats.map((s, i) => <Stat key={i} value={s.value} label={s.label} />)}</div>}
            {co.push.bullets.length > 0 && <><Label>{co.push.heading}</Label><Bullets items={co.push.bullets.map((x, i) => <Figures key={i} text={x} />)} /></>}
            {co.acquisitions.length > 0 && <><Label className="mt-3">Acquisitions</Label><Bullets items={co.acquisitions.map((a, i) => <span key={i}><b className="text-ink">{a.name}</b>, <Figures text={a.text} /></span>)} /></>}
            {co.useIt.length > 0 && <><Label className="mt-3">How to use it in the interview</Label><Bullets items={co.useIt} /></>}
          </Box>
        </div>

        {/* 3. The Role */}
        <div className="space-y-4 md:col-span-2 print:col-span-2">
          <ColumnHead n={3} title="The Role" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 print:grid-cols-2">
            <div className="space-y-4">
              <Box title="Qualification Match" icon="check" tone="sky">
                <Divided>{role.match.map((m, i) => (
                  <div key={i} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-ink">{m.requirement}</div>
                      <span className={`chip shrink-0 ring-1 ${TAG[m.tag]}`}>{m.tag}</span>
                    </div>
                    <Inline label="Source">{m.source}</Inline>
                    <Inline label="Where you align"><Figures text={m.align} /></Inline>
                  </div>))}</Divided>
              </Box>
            </div>
            <div className="space-y-4">
              {role.buyers.length > 0 && (
                <Box title="Portfolio & Economic Buyers" icon="briefcase" tone="emerald">
                  <table className="w-full text-left text-[14px]">
                    <thead><tr className="text-[12px] uppercase tracking-wider text-emerald-800"><th className="pb-1.5 pr-2 font-bold">Solution</th><th className="pb-1.5 pr-2 font-bold">Economic buyer</th><th className="pb-1.5 font-bold">Goal</th></tr></thead>
                    <tbody className="divide-y divide-black/10">{role.buyers.map((r, i) => (
                      <tr key={i} className="align-top"><td className="py-1.5 pr-2 font-semibold text-ink">{r.solution}</td><td className="py-1.5 pr-2">{r.buyer}</td><td className="py-1.5">{r.goal}</td></tr>))}</tbody>
                  </table>
                  {role.differentiator && <p className="mt-3 rounded-ctl bg-white px-3 py-2 ring-1 ring-emerald-300"><b className="text-emerald-800">Competitive differentiator:</b> {role.differentiator}</p>}
                </Box>
              )}
              {role.gaps.length > 0 && (
                <Box title="How to Close the Gaps" icon="alert" tone="rose">
                  <Bullets items={role.gaps.map((g, i) => <span key={i}><b className="text-ink">{g.title}:</b> <Figures text={g.text} /></span>)} />
                </Box>
              )}
              <Box title="Recruiter Questions" icon="mail" tone="navy">
                <div className="space-y-2.5">{role.recruiterQuestions.map((q, i) => (
                  <div key={i}><div className="font-semibold text-brand-700">{q.topic}</div><p className="mt-0.5">{q.question}</p></div>))}</div>
              </Box>
            </div>
          </div>
        </div>

        {/* 4. The Money */}
        <div className="space-y-4">
          <ColumnHead n={4} title="The Money" />
          <Box title="Role Compensation" icon="dollar" tone="gold">
            <Divided>{money.pay.map((r, i) => (
              <div key={i} className="grid grid-cols-[minmax(92px,38%)_1fr] gap-3 py-2 first:pt-0">
                <div className="text-[13px] font-semibold text-accent-600">{r.label}</div>
                <div className={r.value.startsWith("[") ? "font-semibold text-accent-600" : ""}>{r.value}</div>
              </div>))}</Divided>
            {money.references.length > 0 && (
              <>
                <Label className="mt-3 text-accent-600">Reference points, not this exact role</Label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">{money.references.map((s, i) => <Stat key={i} value={s.value} label={s.label} />)}</div>
              </>
            )}
            {money.referenceNote && <p className="mt-2 text-[13px] text-ink-3">{money.referenceNote}</p>}
          </Box>
          <Box title="What to Negotiate" icon="send" tone="rose">
            <div className="space-y-3">{money.negotiate.map((n, i) => (
              <div key={i}>
                <div className="font-semibold text-rose-700">{n.title}</div>
                <p className="mt-0.5"><Figures text={n.text} /></p>
                {n.why && <Inline label="Why"><Figures text={n.why} /></Inline>}
              </div>))}</div>
            {money.tip && <p className="mt-3 rounded-ctl bg-white px-3 py-2 ring-1 ring-rose-300"><b className="text-rose-700">Tip:</b> {money.tip}</p>}
          </Box>
        </div>
      </div>

      {b.sources.length > 0 && (
        <footer className="rounded-card bg-white px-4 py-3 text-[13px] text-ink-2 ring-1 ring-brand-200">
          <b className="text-ink">Sources:</b>{" "}
          {b.sources.map((s, i) => <span key={i}>{i > 0 && " · "}<a className="link" href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></span>)}
        </footer>
      )}
    </div>
  );
}
