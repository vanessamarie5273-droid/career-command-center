import Link from "next/link";
import type { ReactNode } from "react";
import Logo from "./Logo";
import Gem from "./Gem";
import { Icon, iconForTitle, type IconName } from "./icons";
import { STAGE_LABEL, STAGE_TONE, titleCase } from "@/lib/format";

const tc = (x: ReactNode) => (typeof x === "string" ? titleCase(x) : x);

export { Logo, Icon };
export type { IconName };

/**
 * Accent colours for card icons, tiles and meters. Full class names so Tailwind keeps them. Icon chips are quiet tints
 * (redesign, Nov 28): the brand gradient is kept for headers, the main call to action and selected items. Card headers
 * carry a soft tint of their tone with a solid icon (Nov 30: she wanted more colour so sections stand out). Header tints end on
 * colour, not white, and `field` sets the input fill, border and label colour inside a card body, so form fields read as clear
 * coloured wells on a tinted panel (Dec 1: "too much white on white" on the application detail page).
 */
const TONES = {
  navy: { chip: "bg-brand-100 text-brand-700", bar: "bg-gradient-to-r from-[#5D36FF] to-[#7458FF]", ring: "ring-brand-500/25", text: "text-brand-600" , head: "bg-[linear-gradient(90deg,#cbbcff_0%,#ddd3ff_55%,#ebe5ff_100%)] border-b-[#d6cbff]", solid: "bg-gradient-to-br from-[#5D36FF] to-[#7458FF] text-white", body: "bg-[#efe9ff]", field: "[--field-bg:#e0d6ff] [--field-line:#a48ffc] [--field-label:#3b1fc4]" },
  gold: { chip: "bg-accent-300/50 text-accent-600", bar: "bg-gradient-to-r from-[#5D36FF] to-[#A100C2]", ring: "ring-accent-500/40", text: "text-accent-600" , head: "bg-[linear-gradient(90deg,#efbff8_0%,#f6d7fb_55%,#fae9fd_100%)] border-b-[#efc8f7]", solid: "bg-gradient-to-br from-[#A100C2] to-[#D522BF] text-white", body: "bg-[#fae8fd]", field: "[--field-bg:#f6d6fb] [--field-line:#d68ae8] [--field-label:#7d0f96]" },
  emerald: { chip: "bg-emerald-50 text-emerald-700", bar: "bg-gradient-to-r from-emerald-600 to-emerald-400", ring: "ring-emerald-500/25", text: "text-emerald-700" , head: "bg-[linear-gradient(90deg,#b2e8cd_0%,#cdf1df_55%,#e3f7ec_100%)] border-b-[#bfead5]", solid: "bg-gradient-to-br from-emerald-600 to-emerald-500 text-white", body: "bg-[#e6f7ee]", field: "[--field-bg:#cdeedd] [--field-line:#7fcca6] [--field-label:#065f46]" },
  violet: { chip: "bg-brand-100 text-brand-700", bar: "bg-gradient-to-r from-violet-600 to-violet-400", ring: "ring-violet-500/25", text: "text-violet-700" , head: "bg-[linear-gradient(90deg,#dcc0fd_0%,#e9d6ff_55%,#f4eaff_100%)] border-b-[#ddc8fb]", solid: "bg-gradient-to-br from-[#7458FF] to-[#A100C2] text-white", body: "bg-[#f4eaff]", field: "[--field-bg:#e9d8ff] [--field-line:#b993f5] [--field-label:#5b21b6]" },
  sky: { chip: "bg-sky-50 text-sky-700", bar: "bg-gradient-to-r from-sky-600 to-sky-400", ring: "ring-sky-500/25", text: "text-sky-700" , head: "bg-[linear-gradient(90deg,#b7dbf7_0%,#d2e8fb_55%,#e6f2fd_100%)] border-b-[#c1def5]", solid: "bg-gradient-to-br from-sky-600 to-sky-500 text-white", body: "bg-[#e8f3fd]", field: "[--field-bg:#d2e7fa] [--field-line:#84bde8] [--field-label:#075985]" },
  rose: { chip: "bg-rose-50 text-rose-700", bar: "bg-gradient-to-r from-rose-600 to-rose-400", ring: "ring-rose-500/25", text: "text-rose-700" , head: "bg-[linear-gradient(90deg,#f9c1cf_0%,#fcd9e1_55%,#ffebf0_100%)] border-b-[#f8c9d3]", solid: "bg-gradient-to-br from-rose-600 to-rose-500 text-white", body: "bg-[#ffecf0]", field: "[--field-bg:#fdd6df] [--field-line:#ee95a8] [--field-label:#9f1239]" },
  amber: { chip: "bg-amber-50 text-amber-700", bar: "bg-gradient-to-r from-amber-500 to-amber-300", ring: "ring-amber-500/30", text: "text-amber-700" , head: "bg-[linear-gradient(90deg,#f9d797_0%,#fce7bf_55%,#fff3dc_100%)] border-b-[#f6dca6]", solid: "bg-gradient-to-br from-amber-500 to-amber-400 text-white", body: "bg-[#fff4de]", field: "[--field-bg:#fbe6bb] [--field-line:#e0b04d] [--field-label:#854d0e]" },
  slate: { chip: "bg-slate-100 text-slate-600", bar: "bg-gradient-to-r from-slate-400 to-slate-300", ring: "ring-slate-400/25", text: "text-slate-600" , head: "bg-[linear-gradient(90deg,#d2d7e3_0%,#e1e5ee_55%,#edf0f5_100%)] border-b-[#d9dce6]", solid: "bg-gradient-to-br from-slate-500 to-slate-400 text-white", body: "bg-[#eef0f5]", field: "[--field-bg:#dde1ea] [--field-line:#a9b0c2] [--field-label:#334155]" },
} as const;
export type Tone = keyof typeof TONES;
/** The tinted header and body fills for a tone, for panels that are not a Card (e.g. the briefing drawers). */
export const toneFill = (tone: Tone) => ({ head: TONES[tone].head, body: TONES[tone].body });

export function IconChip({ icon, tone = "navy", size = 32, solid }: { icon: IconName; tone?: Tone; size?: number; solid?: boolean }) {
  return <span style={{ width: size, height: size }} className={`inline-flex shrink-0 items-center justify-center rounded-lg ${solid ? `${TONES[tone].solid} shadow-sm` : TONES[tone].chip}`}><Icon name={icon} size={Math.round(size * 0.53)} /></span>;
}

export function Card({ id, title, sub, action, icon, tone = "navy", children, className = "", flush, dark }: { id?: string; title?: ReactNode; sub?: ReactNode; action?: ReactNode; icon?: IconName; tone?: Tone; children: ReactNode; className?: string; flush?: boolean; dark?: boolean }) {
  return (
    <section id={id} className={`card flex flex-col ${dark ? "card-dark" : ""} ${className}`}>
      {(title || action) && (
        <div className={`card-h ${dark ? "" : TONES[tone].head}`}>
          <div className="flex min-w-0 items-center gap-2.5">
            {icon ? dark ? <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white ring-1 ring-white/25"><Icon name={icon} size={16} /></span> : <IconChip icon={icon} tone={tone} size={32} solid /> : null}
            <div className="min-w-0"><h2 className="card-t">{tc(title)}</h2>{sub && <div className={`mt-0.5 text-[13px] ${dark ? "text-white/75" : "text-ink-3"}`}>{sub}</div>}</div>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={`flex-1 rounded-b-card ${dark ? "" : `${TONES[tone].body} ${TONES[tone].field}`} ${flush ? "" : "p-5"}`}>{children}</div>
    </section>
  );
}

/** A heading that groups the cards under it, so a page reads as a few sections instead of a wall of boxes. */
export function Section({ title, sub, action, children, className = "" }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`mb-6 ${className}`}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-[18px] font-semibold tracking-tight text-ink">{tc(title)}</h2>{sub && <p className="text-[13px] text-ink-3">{sub}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, href, sub, accent, icon, tone = "navy" }: { label: string; value: ReactNode; href?: string; sub?: ReactNode; accent?: boolean; icon?: IconName; tone?: Tone }) {
  const inner = (
    <div className={`card group h-full p-4 transition ${href ? "hover:border-brand-300" : ""} ${accent ? "border-accent-500/40" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[13px] font-semibold text-ink-2">{label}</div>
        {icon && <IconChip icon={icon} tone={accent ? "gold" : tone} size={28} />}
      </div>
      <div className="mt-2 text-[28px] font-semibold leading-none tabular-nums text-ink">{value}</div>
      {sub && <div className="mt-1.5 text-[13px] text-ink-3">{sub}</div>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

/** Horizontal meter for a 0–max value. */
export function Meter({ value, max = 100, tone = "navy", className = "" }: { value: number | null | undefined; max?: number; tone?: Tone; className?: string }) {
  const pct = value == null || !max ? 0 : Math.max(2, Math.min(100, (value / max) * 100));
  return <div className={`h-1.5 w-full overflow-hidden rounded-full bg-brand-100 ${className}`}><div className={`h-full rounded-full ${TONES[tone].bar}`} style={{ width: `${pct}%` }} /></div>;
}

/** Round score badge coloured by strength: gold 85+, green 75+, blue 65+, grey below. */
export function ScoreBadge({ score, size = 34 }: { score: number | null | undefined; size?: number }) {
  if (score == null) return <span className="muted text-sm">—</span>;
  const c = score >= 85 ? "bg-gradient-to-br from-[#5D36FF] to-[#A100C2] text-white ring-violet-400/40" : score >= 75 ? "bg-emerald-50 text-emerald-700 ring-emerald-500/30" : score >= 65 ? "bg-navy-500/[0.07] text-navy-600 ring-navy-500/25" : "bg-slate-50 text-slate-500 ring-slate-300";
  return <span style={{ width: size, height: size }} className={`inline-flex shrink-0 items-center justify-center rounded-full text-[14px] font-semibold tabular-nums ring-1 ${c}`}>{score}</span>;
}

/** Segmented toggle made of links, for server-rendered sort and view switches. */
export function Segmented({ options }: { options: { href: string; label: string; active: boolean }[] }) {
  return (
    <div className="inline-flex rounded-ctl bg-brand-100 p-0.5 text-[13px] font-semibold">
      {options.map((o) => <Link key={o.href + o.label} href={o.href} scroll={false} className={`rounded-md px-2.5 py-1 transition ${o.active ? "bg-white text-brand-800 shadow-sm" : "text-ink-2 hover:text-brand-800"}`}>{o.label}</Link>)}
    </div>
  );
}

export function TierBadge({ tier, overridden }: { tier: string | null | undefined; overridden?: boolean }) {
  if (!tier) return <span className="chip bg-slate-100 text-slate-500">Unscored</span>;
  const s = tier === "TIER1" ? "bg-gold-500 text-white" : tier === "TIER2" ? "bg-navy-700 text-white" : "bg-slate-200 text-slate-700";
  return <span className={`chip ${s}`} title={overridden ? "Manually overridden" : undefined}>{tier.replace("TIER", "Tier ")}{overridden ? " ✎" : ""}</span>;
}

export function ScorePill({ score, confidence }: { score: number | null | undefined; confidence?: string | null }) {
  if (score == null) return <span className="muted">—</span>;
  const c = score >= 72 ? "text-emerald-700 bg-emerald-50 ring-emerald-600/20" : score >= 60 ? "text-navy-700 bg-navy-500/5 ring-navy-500/20" : "text-slate-600 bg-slate-50 ring-slate-400/20";
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sm font-semibold tabular-nums ring-1 ${c}`} title={confidence ? `Confidence: ${confidence}` : undefined}>
      {score}{confidence && <span className={`h-1.5 w-1.5 rounded-full ${confidence === "High" ? "bg-emerald-500" : confidence === "Medium" ? "bg-amber-500" : "bg-slate-400"}`} />}
    </span>
  );
}

export function FactTag({ type }: { type: "CONFIRMED" | "ESTIMATE" | "AI_ASSESSMENT" | string | null | undefined }) {
  if (!type) return null;
  const m: Record<string, [string, string]> = {
    CONFIRMED: ["Confirmed", "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20"],
    ESTIMATE: ["Estimate", "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20"],
    AI_ASSESSMENT: ["AI assessment", "bg-violet-50 text-violet-700 ring-1 ring-violet-600/20"],
  };
  const [l, c] = m[type] ?? [type, "bg-slate-100 text-slate-600"];
  return <span className={`chip ${c}`}>{l}</span>;
}

export function ApplyLink({ url, label = "Open posting" }: { url: string; label?: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="btn-primary !py-1 !px-2.5 text-[13px] whitespace-nowrap">
      {label}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M7 17L17 7M9 7h8v8" /></svg>
    </a>
  );
}

/**
 * Page header: the brand gradient band with the title, actions on the right, and the page's headline numbers (HeroStat)
 * underneath. Kept short (redesign, Nov 28): 64px with no numbers.
 */
export function PageHeader({ title, sub, actions, icon, children }: { title: string; sub?: ReactNode; actions?: ReactNode; icon?: IconName; children?: ReactNode }) {
  return (
    <section className={`banner relative z-20 mb-6 rounded-2xl px-5 text-white ${children ? "py-4" : "py-3"}`}>
      {/* The decoration is clipped on its own layer, so menus opened from the header can hang below it. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"><Gem className="absolute -right-8 -top-24 hidden h-[170px] w-[340px] opacity-70 [mask-image:linear-gradient(to_bottom,black_45%,transparent_95%)] md:block" /></div>
      <div className="relative flex min-h-[40px] flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white ring-1 ring-white/25"><Icon name={icon ?? iconForTitle(title)} size={18} /></span>
          <h1 className="truncate text-[24px] font-semibold tracking-tight">{titleCase(title)}</h1>
          {sub && <span className="hidden truncate text-[14px] text-white/80 sm:inline">{sub}</span>}
        </div>
        {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="relative mt-3">{children}</div>}
    </section>
  );
}

/** One headline number in the PageHeader banner, as a glass tile. Links when `href` is set. */
export function HeroStat({ label, value, sub, href, icon, highlight }: { label: string; value: ReactNode; sub?: ReactNode; href?: string; icon?: IconName; highlight?: boolean }) {
  const inner = (
    <div className={`h-full rounded-xl px-3.5 py-2.5 ring-1 backdrop-blur-sm transition ${highlight ? "bg-white/25 ring-white/40" : "bg-white/[0.12] ring-white/20"} ${href ? "hover:bg-white/20" : ""}`}>
      <div className="flex items-center gap-1.5 text-[13px] font-medium text-white/85">{icon && <Icon name={icon} size={14} className="text-[#f6d0f2]" />}{titleCase(label)}</div>
      <div className="mt-0.5 text-[24px] font-semibold leading-tight tabular-nums">{value}</div>
      {sub && <div className="text-[13px] text-white/75">{sub}</div>}
    </div>
  );
  return href ? <Link href={href} className="block">{inner}</Link> : inner;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-card border border-dashed border-brand-200 bg-brand-50/60 px-4 py-5 text-center text-[14px] text-ink-3">{children}</div>;
}

/** One status pill for an application stage, coloured by meaning (STAGE_TONE). */
export function StagePill({ stage }: { stage: string }) {
  return <span className={`chip tone-${STAGE_TONE[stage] ?? "closed"}`}>{STAGE_LABEL[stage as keyof typeof STAGE_LABEL] ?? stage}</span>;
}

const STATUS_PILL: Record<string, [string, string]> = {
  ok: ["Live", "tone-good"], connected: ["Connected", "tone-good"], error: ["Error", "tone-bad"], failed: ["Failed", "tone-bad"],
  paused: ["Paused", "tone-due"], degraded: ["Limited", "tone-due"], partial: ["Partial", "tone-due"],
  not_found: ["No public board", "tone-closed"], unsupported: ["Careers site only", "tone-closed"], pending: ["Pending", "tone-closed"], not_configured: ["Not set up", "tone-closed"],
};
/** A coloured status pill for integrations and job feeds (Nov 30: easier to scan than a dot and a code word). */
export function StatusPill({ status }: { status: string | null | undefined }) {
  const [label, tone] = STATUS_PILL[status ?? "pending"] ?? [String(status).replace(/_/g, " "), "tone-closed"];
  return <span className={`chip whitespace-nowrap ${tone}`}>{label}</span>;
}

export function StatusDot({ status }: { status: string | null | undefined }) {
  const c = status === "ok" || status === "connected" ? "bg-emerald-500" : status === "error" || status === "failed" ? "bg-red-500" : status === "degraded" || status === "partial" || status === "paused" ? "bg-amber-500" : "bg-slate-300";
  return <span className={`inline-block h-2 w-2 rounded-full ${c}`} />;
}
