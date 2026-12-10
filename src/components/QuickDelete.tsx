"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Icon } from "./icons";

export type DeleteTarget = { id: string; title: string; company: string; href: string };

/** How long a deleted card stays restorable before the delete is sent. */
export const UNDO_MS = 8000;

/**
 * Quick delete for the Applications board and table (Dec 10: she spots roles that aren't a fit and wanted to remove them
 * from the row, not the full record). A trash button or the right-click menu hides the role at once and shows an Undo
 * bar; the delete only goes to the server when the bar runs out, so a misclick costs nothing. Leaving the page sends
 * whatever is still waiting. The delete also hides the posting from Discover as Not a fit, like Ready to Apply's Delete.
 */
export function useQuickDelete() {
  const [pending, setPending] = useState<DeleteTarget[]>([]);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; t: DeleteTarget; keyboard: boolean } | null>(null);
  const waiting = useRef(new Map<string, { t: DeleteTarget; timer: number }>());
  const r = useRouter();
  const sp = useSearchParams();
  const path = usePathname();

  const send = useCallback(async (id: string, keepalive = false) => {
    const w = waiting.current.get(id);
    if (!w) return;
    window.clearTimeout(w.timer);
    waiting.current.delete(id);
    setGone((s) => new Set(s).add(id));
    setPending((xs) => xs.filter((x) => x.id !== id));
    const call = () => fetch(`/api/applications/${id}?notFit=1`, { method: "DELETE", keepalive }).catch(() => null);
    let res = await call();
    if (keepalive) return;
    // A dropped connection (say, while the app restarts after a deploy) gets one more try; the delete is safe to repeat.
    if (!res || res.status >= 502) { await new Promise((ok) => window.setTimeout(ok, 1500)); res = await call(); }
    if (res?.ok) { r.refresh(); return; }
    setGone((s) => { const n = new Set(s); n.delete(id); return n; });
    setError(`Couldn’t delete “${w.t.title}”. ${res ? ((await res.json().catch(() => null))?.error ?? "Try again.") : "The app didn’t answer. Check your connection and try again."}`);
  }, [r]);

  const remove = useCallback((t: DeleteTarget) => {
    setMenu(null); setError(null);
    if (waiting.current.has(t.id)) return;
    waiting.current.set(t.id, { t, timer: window.setTimeout(() => send(t.id), UNDO_MS) });
    setPending((xs) => [...xs.filter((x) => x.id !== t.id), t]);
    // A role open in the side panel closes with it.
    if (sp.get("app") === t.id) { const u = new URLSearchParams(sp.toString()); u.delete("app"); r.replace(`${path}${u.size ? `?${u}` : ""}`, { scroll: false }); }
  }, [send, sp, r, path]);

  const undo = (id: string) => {
    const w = waiting.current.get(id);
    if (w) window.clearTimeout(w.timer);
    waiting.current.delete(id);
    setPending((xs) => xs.filter((x) => x.id !== id));
  };

  // Leaving the page or closing the tab sends the deletes still waiting, so nothing she removed comes back.
  useEffect(() => {
    const flush = () => [...waiting.current.keys()].forEach((id) => send(id, true));
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, [send]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent && e.key !== "Escape") return; if (e.type === "mousedown" && (e.target as Element).closest?.("[data-quick-menu]")) return; setMenu(null); };
    window.addEventListener("mousedown", close); window.addEventListener("keydown", close); window.addEventListener("scroll", close, true); window.addEventListener("resize", close);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", close); window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [menu]);

  const hidden = useMemo(() => new Set([...gone, ...pending.map((x) => x.id)]), [gone, pending]);

  /** Right-click (or the keyboard menu key) on a card or row opens Open / Delete. Links and fields keep the browser's own menu. */
  const contextMenu = (t: DeleteTarget) => (e: MouseEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    if (el.closest("input, select, textarea, a[target=_blank]")) return;
    e.preventDefault();
    let { clientX: x, clientY: y } = e;
    const keyboard = !x && !y;
    if (keyboard) { const b = e.currentTarget.getBoundingClientRect(); x = b.left + 16; y = b.top + 16; }
    setMenu({ x: Math.min(x, window.innerWidth - 232), y: Math.min(y, window.innerHeight - 120), t, keyboard });
  };

  const ui: ReactNode = (
    <>
      {menu && (
        <div data-quick-menu role="menu" aria-label={`Actions for ${menu.t.title}`} style={{ position: "fixed", top: menu.y, left: menu.x }} className="z-50 w-56 rounded-card border border-brand-200 bg-brand-50 p-1 text-ink shadow-lg">
          <Link role="menuitem" href={menu.t.href} scroll={false} onClick={() => setMenu(null)} className="block w-full rounded-md px-3 py-2 text-left text-[14px] hover:bg-brand-100">Open</Link>
          <div className="my-1 border-t border-brand-200" />
          <button role="menuitem" ref={(el) => { if (el && menu.keyboard) el.focus(); }} onClick={() => remove(menu.t)} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-[14px] font-semibold text-rose-700 hover:bg-rose-100 focus-visible:bg-rose-100" title="Removes the application and hides the posting from Discover as Not a fit">
            <Icon name="trash" size={16} />Delete
          </button>
        </div>
      )}
      {(pending.length > 0 || error) && (
        <div className="fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
          {error && <p role="alert" className="flex max-w-xl items-center gap-3 rounded-card bg-rose-700 px-4 py-3 text-[14px] font-medium text-white shadow-lg">{error}<button className="font-semibold underline" onClick={() => setError(null)}>Dismiss</button></p>}
          {pending.slice(-3).map((t) => (
            <div key={t.id} className="relative flex w-full max-w-xl items-center gap-3 overflow-hidden rounded-card bg-brand-900 px-4 py-3 text-white shadow-lg">
              <Icon name="trash" size={18} className="shrink-0 text-white/80" />
              <span className="min-w-0 flex-1 text-[14px]"><span className="font-semibold">Deleted</span> {t.title} · {t.company}</span>
              <button onClick={() => undo(t.id)} className="shrink-0 rounded-ctl bg-white px-3 py-1.5 text-[13px] font-semibold text-brand-800 hover:bg-brand-50">Undo</button>
              <span aria-hidden className="quick-undo-bar absolute inset-x-0 bottom-0 h-1 origin-left bg-white/50" style={{ animationDuration: `${UNDO_MS}ms` }} />
            </div>
          ))}
        </div>
      )}
    </>
  );

  return { hidden, remove, contextMenu, ui };
}

/** The small trash button on a card or row. */
export function TrashButton({ label, onClick, className = "" }: { label: string; onClick: () => void; className?: string }): ReactNode {
  return (
    <button type="button" aria-label={label} title="Delete (not a fit). You can undo for a few seconds."
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClick(); }} onMouseDown={(e) => e.stopPropagation()} draggable={false}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-ctl text-ink-3 transition hover:bg-rose-100 hover:text-rose-700 focus-visible:bg-rose-100 focus-visible:text-rose-700 ${className}`}>
      <Icon name="trash" size={16} />
    </button>
  );
}
