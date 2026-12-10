"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import Logo from "./Logo";
import { TrashButton, useQuickDelete } from "./QuickDelete";
import { dropStage, LANE_CAP, subStage, type StageGroup } from "@/lib/stageGroups";
import { LANE_FILL, LANE_TINT } from "@/lib/stageColors";

export type BoardCard = {
  id: string; title: string; stage: string; company: string; logo: string | null; score: number | null; nextAction: string | null; due: string | null;
  applied: boolean; priority: number | null; inStageSince: string; lastActivity: string; interviewAt: string | null;
};

const days = (s: string, now: number) => Math.max(0, Math.floor((now - new Date(s).getTime()) / 86400_000));
const short = (s: string) => new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Phoenix" });

/**
 * The Applications board: one lane per stage group, every lane the same width (empty ones say so; Nov 30 she disliked folded slim lanes), and long lanes cut
 * to the first few cards. Drag a card (or use its stage menu on a touch screen) to move it. Clicking a card opens it
 * in the side panel. The trash button or a right-click deletes it, with a few seconds to undo (Dec 10).
 */
export default function Kanban({ groups, cards, options, menus = false }: { groups: StageGroup[]; cards: BoardCard[]; options: [string, string][]; menus?: boolean }) {
  const [items, setItems] = useState(cards);
  // After a move the server clears the old stage's next action; take the refreshed cards.
  useEffect(() => setItems(cards), [cards]);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Date.now()), []);
  const r = useRouter();
  const sp = useSearchParams();
  const path = usePathname();
  const cardHref = (id: string) => { const u = new URLSearchParams(sp.toString()); u.set("app", id); return `${path}?${u}`; };
  const quick = useQuickDelete();
  const target = (c: BoardCard) => ({ id: c.id, title: c.title, company: c.company, href: cardHref(c.id) });
  async function move(stage: string, id: string | null = drag) {
    setOver(null);
    if (!id) return;
    const prev = items;
    if (prev.find((x) => x.id === id)?.stage === stage) { setDrag(null); return; }
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, stage } : x)));
    const res = await fetch(`/api/applications/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage }) });
    if (!res.ok) { setItems(prev); setError((await res.json().catch(() => ({}))).error ?? "That move was not saved."); } else { setError(null); r.refresh(); }
    setDrag(null);
  }
  const dragged = items.find((x) => x.id === drag);
  const live = items.filter((x) => !quick.hidden.has(x.id));
  return (
    <>
      {error && <p role="alert" className="mb-3 rounded-ctl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:flex xl:items-stretch">
        {groups.map((g) => {
          const col = live.filter((c) => g.stages.includes(c.stage));
          const shown = open.has(g.key) ? col : col.slice(0, LANE_CAP);
          const empty = !col.length;
          const hover = over === g.key;
          const tint = LANE_TINT[g.key] ?? LANE_TINT.applied;
          return (
            <section key={g.key} aria-label={`${g.label}, ${col.length}`}
              onDragOver={(e) => { e.preventDefault(); if (over !== g.key) setOver(g.key); }} onDragLeave={() => setOver(null)} onDrop={() => dragged && move(dropStage(g, dragged.stage))}
              className={`min-w-0 overflow-hidden rounded-card border transition ${tint.body} ${hover ? "!border-brand-500 ring-2 ring-brand-500/40" : ""} xl:min-w-0 xl:flex-1 xl:basis-0`}>
              <header title={g.hint} className={`flex min-h-[52px] items-center justify-between gap-2 px-3 py-2 text-white ${LANE_FILL[g.key] ?? LANE_FILL.applied}`}>
                <h2 className="text-[14px] font-semibold leading-tight text-white">{g.label}</h2>
                <span className="shrink-0 rounded-full bg-white/25 px-2 py-0.5 text-[12px] font-semibold tabular-nums text-white">{col.length}</span>
              </header>
              {empty ? <p className="px-3 py-4 text-center text-[13px] font-medium text-ink-2">{drag ? "Drop here" : "None right now"}</p> : (
                <ol className="space-y-2 p-2">
                  {shown.map((c) => {
                    const overdue = !!c.due && now > 0 && new Date(c.due).getTime() < now;
                    const sub = subStage(c.stage);
                    const age = now ? days(c.inStageSince, now) : null;
                    const quiet = now ? days(c.lastActivity, now) : null;
                    return (
                      <li key={c.id} draggable onContextMenu={quick.contextMenu(target(c))} onDragStart={() => setDrag(c.id)} onDragEnd={() => { setDrag(null); setOver(null); }}
                        className={`cursor-grab rounded-ctl border p-3 shadow-[0_1px_2px_rgba(26,20,70,0.06)] transition hover:border-brand-400 active:cursor-grabbing ${tint.card} ${drag === c.id ? "opacity-50" : ""}`}>
                        <div className="-mr-1.5 -mt-1 flex items-start gap-1">
                          <Link href={cardHref(c.id)} scroll={false} className="mt-1 block min-w-0 flex-1 text-[14px] font-semibold leading-snug text-ink hover:text-brand-700 hover:underline">{c.title}</Link>
                          <TrashButton label={`Delete ${c.title} at ${c.company}`} onClick={() => quick.remove(target(c))} />
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[13px] text-ink-3">
                          <Logo src={c.logo} name={c.company} size={18} />
                          <span className="min-w-0 flex-1 truncate">{c.company}</span>
                          {c.score != null && <span className="font-semibold tabular-nums text-brand-700" title="Match score">{c.score}</span>}
                        </div>
                        {(c.priority != null || sub || (c.interviewAt && now > 0 && new Date(c.interviewAt).getTime() > now)) && (
                          <div className="mt-2 flex flex-wrap items-center gap-1">
                            {c.priority != null && <span className={`chip ${c.priority <= 2 ? "tone-bad" : "tone-closed"}`} title="Your priority, 1 is highest">P{c.priority}</span>}
                            {sub && <span className="chip tone-progress">{sub}</span>}
                            {c.interviewAt && now > 0 && new Date(c.interviewAt).getTime() > now && <span className="chip tone-good">Interview {short(c.interviewAt)}</span>}
                          </div>
                        )}
                        {age != null && quiet != null && <div className="mt-1.5 text-[12px] text-ink-3"><span title={`In this stage since ${short(c.inStageSince)}`}>{age}d in stage</span> · <span title={`Last change ${short(c.lastActivity)}`}>active {quiet ? `${quiet}d ago` : "today"}</span></div>}
                        {(c.nextAction || c.due) && <div className={`mt-1.5 text-[13px] leading-snug ${overdue ? "font-medium text-rose-700" : "text-ink-2"}`}>→ {c.nextAction || "Next step"}{c.due ? ` · ${overdue ? "overdue, " : ""}${short(c.due)}` : ""}</div>}
                        <select aria-label={`Move ${c.title} to stage`} className={`input mt-2 !h-8 text-[13px] ${menus ? "" : "lg:hidden"}`} value={c.stage} onChange={(e) => move(e.target.value, c.id)}>{options.some(([k]) => k === c.stage) ? null : <option value={c.stage}>Ready to Apply</option>}{options.map(([sk, sl]) => <option key={sk} value={sk}>{sl}</option>)}</select>
                      </li>
                    );
                  })}
                  {col.length > LANE_CAP && (
                    <li><button onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n; })} className="link w-full rounded-ctl px-2 py-1.5 text-left text-[13px]">{open.has(g.key) ? "Show fewer" : `Show ${col.length - LANE_CAP} more`}</button></li>
                  )}
                </ol>
              )}
            </section>
          );
        })}
      </div>
      {quick.ui}
    </>
  );
}
