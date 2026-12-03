"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MOCK_FINISH, MOCK_OPENER, PERSONAS, PERSONA_LABEL, type MockMessage, type Persona } from "@/lib/personas";
import { dateTime } from "@/lib/format";
import { DraftButton } from "@/components/MailWidgets";
import { Card } from "@/components/ui";
import MindMap from "@/components/MindMap";
import { briefingState, type MatchTag } from "@/lib/prepBriefingState";

export type PrepRow = { id: string; kind: "prep" | "mindmap" | "mock" | "followup" | "briefing"; persona: Persona | "all"; input: string | null; output: string | null; messages: MockMessage[] | null; createdAt: string };

const KIND_LABEL = { prep: "Prep sheet", mindmap: "Mind map", mock: "Mock interview", followup: "Follow-up", briefing: "One-page briefing" } as const;
const running = (p: PrepRow) => p.kind === "briefing" && briefingState(p.output).status === "running";

export default function InterviewPrep({ applicationId, preps: initial, configured, outlook = false, lastOte = "" }: { applicationId: string; preps: PrepRow[]; configured: boolean; outlook?: boolean; lastOte?: string }) {
  const [preps, setPreps] = useState(initial);
  const [openId, setOpenId] = useState(initial[0]?.id ?? "");
  const [persona, setPersona] = useState<Persona>("hiring_manager");
  const [notes, setNotes] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [ote, setOte] = useState(lastOte);
  // A briefing is researched in the background: re-read the running ones until they finish.
  const waiting = preps.filter(running).map((p) => p.id).join(",");
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(async () => {
      for (const id of waiting.split(",")) {
        const res = await fetch(`/api/interview/${id}`).catch(() => null);
        if (!res?.ok) continue;
        const p = (await res.json()) as PrepRow;
        if (!running(p)) setPreps((xs) => xs.map((x) => (x.id === p.id ? p : x)));
      }
    }, 6000);
    return () => clearInterval(t);
  }, [waiting]);
  const open = preps.find((p) => p.id === openId);
  const mockDone = open?.kind === "mock" && (open.messages ?? []).some((m) => m.content === MOCK_FINISH || /OVERALL DEBRIEF/.test(m.content));

  async function call(url: string, body: object, label: string) {
    setBusy(label); setErr(null);
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({ error: "Request failed" }));
    setBusy(null);
    if (!res.ok) { setErr(j.error ?? "Request failed"); return null; }
    return j as PrepRow;
  }
  async function start(kind: PrepRow["kind"]) {
    const p = await call("/api/interview", { applicationId, kind, persona, notes: kind === "followup" ? notes : undefined, herOte: kind === "briefing" ? ote : undefined }, kind);
    if (p) { setPreps([p, ...preps]); setOpenId(p.id); if (kind === "followup") setNotes(""); }
  }
  async function turn(finish = false) {
    if (!open) return;
    const p = await call(`/api/interview/${open.id}`, finish ? { finish: true } : { answer }, finish ? "finish" : "turn");
    if (p) { setPreps(preps.map((x) => (x.id === p.id ? p : x))); if (!finish) setAnswer(""); }
  }
  async function saveMap() {
    if (!open || editing === null) return;
    setBusy("save"); setErr(null);
    const res = await fetch(`/api/interview/${open.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ output: editing }) });
    const j = await res.json().catch(() => ({ error: "Save failed" }));
    setBusy(null);
    if (!res.ok) { setErr(j.error ?? "Save failed"); return; }
    setPreps(preps.map((x) => (x.id === j.id ? j : x))); setEditing(null);
  }

  return (
    <Card id="interview" title="Interview prep" icon="spark" tone="gold" className="scroll-mt-4">
      <div className="space-y-3 text-sm">
        <p className="text-ink-2">Start with the one-page briefing: the company researched live, your match to the role, and the money. Then prep for each person on the hiring team with a prep sheet, a mind map, a scored mock interview and a follow-up email. Your numbers come only from your resume.</p>
        {!configured ? <p className="text-amber-700">Add ANTHROPIC_API_KEY to the web service to turn this on.</p> : (
          <>
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white/70 p-3 ring-1 ring-[#d68ae8]">
              <button className="btn-primary" disabled={!!busy} onClick={() => start("briefing")}>{busy === "briefing" ? "Starting…" : "One-page briefing"}</button>
              <input className="input w-auto min-w-[220px] max-w-xs" value={ote} onChange={(e) => setOte(e.target.value)} placeholder="Your last target OTE (optional)" aria-label="Your last target OTE (optional)" maxLength={120} />
              <span className="text-[13px] text-ink-3">Used only in The Money. Left blank, it shows [Your number].</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select className="input w-auto max-w-sm" value={persona} onChange={(e) => setPersona(e.target.value as Persona)}>{PERSONAS.map((p) => <option key={p} value={p}>Interviewing with: {PERSONA_LABEL[p]}</option>)}</select>
              <button className="btn-gold" disabled={!!busy} onClick={() => start("prep")}>{busy === "prep" ? "Writing… about a minute" : "Prep sheet"}</button>
              <button className="btn-gold" disabled={!!busy} onClick={() => start("mindmap")}>{busy === "mindmap" ? "Mapping… about a minute" : "Mind map"}</button>
              <button className="btn-primary" disabled={!!busy} onClick={() => start("mock")}>{busy === "mock" ? "Starting…" : "Mock interview"}</button>
            </div>
            <details className="rounded-lg bg-[#f6d6fb] p-3">
              <summary className="cursor-pointer font-medium text-[#7d0f96]">After the interview: write the follow-up</summary>
              <textarea className="input mt-2" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Who you met, what they said they need, questions they asked, signals, next steps" />
              <button className="btn-ghost mt-2" disabled={!!busy || !notes.trim()} onClick={() => start("followup")}>{busy === "followup" ? "Writing…" : "Write follow-up email"}</button>
              <p className="mt-1 text-[13px] text-slate-500">Your notes are also saved to this application&apos;s activity.</p>
            </details>
          </>
        )}
        {err && <p className="text-red-700">{err}</p>}
        {preps.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {preps.map((p) => <button key={p.id} onClick={() => { setOpenId(p.id); setEditing(null); }} className={`chip ring-1 ${p.id === openId ? "bg-navy-900 text-white ring-navy-900" : "bg-white text-slate-600 ring-slate-300"}`}>{KIND_LABEL[p.kind]}{p.persona !== "all" ? ` · ${PERSONA_LABEL[p.persona]}` : ""} · {dateTime(p.createdAt)}</button>)}
          </div>
        )}
        {open?.kind === "briefing" && <BriefingLaunch applicationId={applicationId} prep={open} />}
        {open?.kind === "mindmap" && (
          <div className="space-y-2">
            {editing === null ? (
              <>
                <MindMap outline={open.output ?? ""} />
                <button className="btn-ghost" onClick={() => setEditing(open.output ?? "")}>Edit map</button>
              </>
            ) : (
              <>
                <p className="text-[13px] text-ink-3">The title is the first line. Each branch starts with &quot;- &quot;, indented two spaces under its parent.</p>
                <textarea className="input font-mono text-[13px]" rows={18} value={editing} onChange={(e) => setEditing(e.target.value)} />
                <div className="flex gap-2">
                  <button className="btn-primary" disabled={busy === "save" || !editing.trim()} onClick={saveMap}>{busy === "save" ? "Saving…" : "Save map"}</button>
                  <button className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
                </div>
              </>
            )}
          </div>
        )}
        {open && open.kind !== "mock" && open.kind !== "mindmap" && open.kind !== "briefing" && (
          <div className="space-y-2">
            {open.input && <details><summary className="cursor-pointer text-[13px] text-slate-500">Your notes</summary><pre className="mt-1 whitespace-pre-wrap font-sans text-[13px] text-slate-600">{open.input}</pre></details>}
            <pre className="max-h-[620px] overflow-auto rounded-lg bg-[#f6d6fb] p-4 text-[14px] leading-relaxed whitespace-pre-wrap font-sans text-slate-800">{open.output}</pre>
            <div className="flex flex-wrap items-start gap-2">
              <button className="btn-ghost" onClick={() => navigator.clipboard.writeText(open.output ?? "")}>Copy</button>
              {open.kind === "followup" && outlook && <DraftButton key={open.id} applicationId={applicationId} kind="interview_followup" prepId={open.id} label="Save to Outlook drafts" />}
            </div>
          </div>
        )}
        {open?.kind === "mock" && (
          <div className="space-y-2">
            <div className="max-h-[620px] space-y-2 overflow-auto rounded-lg bg-[#f6d6fb] p-3">
              {(open.messages ?? []).filter((m) => m.content !== MOCK_OPENER).map((m, i) => (
                <div key={i} className={m.role === "assistant" ? "mr-10" : "ml-10"}>
                  <div className="mb-0.5 text-[12px] font-semibold uppercase tracking-wider text-slate-400">{m.role === "assistant" && open.persona !== "all" ? PERSONA_LABEL[open.persona] : "You"}</div>
                  <pre className={`whitespace-pre-wrap rounded-lg p-3 font-sans text-[14px] leading-relaxed ${m.role === "assistant" ? "bg-white ring-1 ring-slate-200 text-slate-800" : "bg-navy-900 text-white"}`}>{m.content === MOCK_FINISH ? "End the interview and debrief me." : m.content}</pre>
                </div>
              ))}
            </div>
            {!mockDone && (
              <>
                <textarea className="input" rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Answer as you would out loud. Aim for 60 to 90 seconds." />
                <div className="flex gap-2">
                  <button className="btn-primary" disabled={!!busy || !answer.trim()} onClick={() => turn()}>{busy === "turn" ? "Scoring…" : "Send answer"}</button>
                  <button className="btn-ghost" disabled={!!busy} onClick={() => turn(true)}>{busy === "finish" ? "Debriefing…" : "Finish and debrief"}</button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

const TAG_ORDER: MatchTag[] = ["Strong", "Good", "Confirm", "Add Example", "Close Gap"];

/** The briefing's place in the card: progress while it is researched, then a link to the full-width page. */
function BriefingLaunch({ applicationId, prep }: { applicationId: string; prep: PrepRow }) {
  const s = briefingState(prep.output);
  if (s.status === "running") return <p className="rounded-lg bg-white/80 p-3 text-[14px] text-ink ring-1 ring-[#d68ae8]"><b>Researching and writing your briefing.</b> Two to four minutes. You can leave this page; it is saved here when it&apos;s done.</p>;
  if (s.status === "error") return <p className="rounded-lg bg-rose-50 p-3 text-[14px] text-rose-800 ring-1 ring-rose-200">{s.error}</p>;
  const b = s.briefing;
  const counts = TAG_ORDER.map((t) => [t, b.role.match.filter((m) => m.tag === t).length] as const).filter(([, n]) => n);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-white/80 p-3 ring-1 ring-[#d68ae8]">
      <Link href={`/applications/${applicationId}/briefing/${prep.id}`} className="btn-primary">Open the one-page briefing</Link>
      <div className="text-[14px] text-ink"><b>{b.subtitle}</b><div className="text-[13px] text-ink-3">Qualification match: {counts.map(([t, n]) => `${n} ${t}`).join(" · ")} · {b.sources.length} sources</div></div>
    </div>
  );
}
