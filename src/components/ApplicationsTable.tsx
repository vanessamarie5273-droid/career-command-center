"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import Logo from "@/components/Logo";
import AutoField from "@/components/AutoField";
import { TrashButton, useQuickDelete } from "@/components/QuickDelete";
import { stageChoices, date, STAGES, STAGE_LABEL } from "@/lib/format";
import {
  type AppTableRow, type DateFilter, type Sort, type SortKey, type TableFilters, NO_FILTERS, matches, sortRows, activeFilterCount, daysSince, isOverdue,
  APPLIED_PRESETS, DUE_PRESETS, AGING_PRESETS, NEXT_PRESETS, INTERVIEW_PRESETS, POSTING_PRESETS,
} from "@/lib/appTable";

const STAGE_ORDER = STAGES.map(([k]) => k as string);
/** First click sorts the way she would read that column: newest applied, longest in stage, soonest due. */
const FIRST_DIR: Partial<Record<SortKey, "asc" | "desc">> = { applied: "desc", aging: "desc", interview: "asc", due: "asc" };
const ctl = "input h-8 px-2 text-[13px] font-normal normal-case tracking-normal";

/**
 * Applications with stage, next step and due date editable in place. Rows arrive in board order; with `filters` every
 * column gets a filter under its heading and the headings sort (Dec 1). `detailHref` holds `__APP__` where the id goes,
 * so the role opens in the Applications side panel instead of its full page. With `deletable` each row has a trash button
 * and a right-click menu, with a few seconds to undo (Dec 10).
 */
export default function ApplicationsTable({ rows: all, detailHref, filters: filterable, storageKey, deletable }: { rows: AppTableRow[]; detailHref?: string; filters?: boolean; storageKey?: string; deletable?: boolean }) {
  const quick = useQuickDelete();
  const rows = useMemo(() => all.filter((r) => !quick.hidden.has(r.id)), [all, quick.hidden]);
  const [f, setF] = useState<TableFilters>(NO_FILTERS);
  const [sort, setSort] = useState<Sort>({ key: "", dir: "asc" });
  const [now, setNow] = useState(() => Date.now());
  // Filters last for the browser tab, so opening a role's side panel or reloading keeps the narrowed list.
  useEffect(() => {
    setNow(Date.now());
    if (!storageKey) return;
    try { const s = JSON.parse(sessionStorage.getItem(storageKey) ?? "null"); if (s?.f) setF({ ...NO_FILTERS, ...s.f }); if (s?.sort) setSort(s.sort); } catch { /* no storage */ }
  }, [storageKey]);
  useEffect(() => { if (storageKey) try { sessionStorage.setItem(storageKey, JSON.stringify({ f, sort })); } catch { /* no storage */ } }, [f, sort, storageKey]);

  const shown = useMemo(() => sortRows(filterable ? rows.filter((r) => matches(r, f, now)) : rows, sort, STAGE_ORDER, now), [rows, f, sort, now, filterable]);
  const stages = useMemo(() => STAGE_ORDER.filter((s) => rows.some((r) => r.stage === s)), [rows]);
  const resumes = useMemo(() => [...new Set(rows.map((r) => r.resume).filter((x): x is string => !!x))].sort(), [rows]);
  const count = activeFilterCount(f);
  const set = <K extends keyof TableFilters>(k: K, v: TableFilters[K]) => setF((x) => ({ ...x, [k]: v }));
  const href = (id: string) => (detailHref ? detailHref.replace("__APP__", id) : `/applications/${id}`);

  const toggle = (k: SortKey) => setSort((s) => {
    const first = FIRST_DIR[k] ?? "asc";
    if (s.key !== k) return { key: k, dir: first };
    return s.dir === first ? { key: k, dir: first === "asc" ? "desc" : "asc" } : { key: "", dir: "asc" };
  });
  // Plain render helpers, not components, so a date field keeps focus while she types in it.
  const sortBtn = (k: SortKey, label: string, dim = false) => {
    const on = sort.key === k;
    return <button type="button" onClick={() => toggle(k)} aria-label={`Sort by ${label}`} className={`inline-flex items-center gap-1 uppercase tracking-wider hover:text-white ${on ? "text-white" : dim ? "text-white/70" : "text-white/90"}`}>{label}<span aria-hidden className={on ? "" : "opacity-40"}>{on ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}</span></button>;
  };
  const ariaSort = (k: SortKey) => (sort.key === k ? (sort.dir === "asc" ? "ascending" : "descending") : undefined);
  const head = (k: SortKey, label: string, className = "") => <th className={className} aria-sort={ariaSort(k)}>{sortBtn(k, label)}</th>;
  const pick = (label: string, value: string, onChange: (v: string) => void, options: [string, string][]) => (
    <select aria-label={label} className={`${ctl} ${value ? "border-brand-500 bg-white font-semibold text-brand-800" : ""}`} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
  );
  const dates = (label: string, value: DateFilter, onChange: (v: DateFilter) => void, options: [string, string][]) => (
    <div className="space-y-1">
      {pick(label, value.preset, (preset) => onChange({ ...value, preset }), options)}
      {value.preset === "custom" && (
        <div className="grid gap-1">
          <input type="date" aria-label={`${label} from`} title="From" className={ctl} value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} />
          <input type="date" aria-label={`${label} to`} title="To" className={ctl} value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} />
        </div>
      )}
    </div>
  );
  const fth = "h-auto bg-brand-100 px-2 py-2 align-top normal-case tracking-normal";

  return (
    <div className="overflow-x-auto">
      {filterable && count > 0 && (
        <div className="flex flex-wrap items-center gap-2 bg-brand-100 px-3 py-2 text-[13px] font-semibold text-brand-900">
          Showing {shown.length} of {rows.length}
          <button type="button" className="link font-semibold" onClick={() => setF(NO_FILTERS)}>Clear {count === 1 ? "filter" : `all ${count} filters`}</button>
        </div>
      )}
      <table className="tbl">
        <thead>
          <tr>
            <th className="min-w-[180px]" aria-sort={ariaSort(sort.key === "company" ? "company" : "role")}><span className="inline-flex flex-wrap items-center gap-x-3">{sortBtn("role", "Role")}{sortBtn("company", "Company", true)}</span></th>
            {head("stage", "Stage")}
            {head("applied", "Date applied", "hidden lg:table-cell")}
            {head("aging", "Aging", "hidden xl:table-cell")}
            {head("next", "Next step", "hidden md:table-cell")}
            {head("due", "Due", "hidden xl:table-cell")}
            {head("interview", "Interview", "hidden 2xl:table-cell")}
            {head("resume", "Resume", "hidden 2xl:table-cell")}
            <th className="hidden sm:table-cell">Posting</th>
            {deletable && <th className="w-10"><span className="sr-only">Delete</span></th>}
          </tr>
          {filterable && (
            <tr>
              <th className={fth}><input aria-label="Filter by role or company" className={`${ctl} ${f.text ? "border-brand-500 bg-white" : ""}`} placeholder={`Search ${rows.length} roles or companies`} value={f.text} onChange={(e) => set("text", e.target.value)} /></th>
              <th className={fth}>{pick("Filter by stage", f.stage, (v) => set("stage", v), [["", "All stages"], ...stages.map((s) => [s, STAGE_LABEL[s as keyof typeof STAGE_LABEL] ?? s] as [string, string])])}</th>
              <th className={`${fth} hidden lg:table-cell`}>{dates("Filter by date applied", f.applied, (v) => set("applied", v), APPLIED_PRESETS)}</th>
              <th className={`${fth} hidden xl:table-cell`}>{pick("Filter by days in stage", f.aging, (v) => set("aging", v), AGING_PRESETS)}</th>
              <th className={`${fth} hidden md:table-cell`}>{pick("Filter by next step", f.next, (v) => set("next", v), NEXT_PRESETS)}</th>
              <th className={`${fth} hidden xl:table-cell`}>{dates("Filter by due date", f.due, (v) => set("due", v), DUE_PRESETS)}</th>
              <th className={`${fth} hidden 2xl:table-cell`}>{pick("Filter by interview", f.interview, (v) => set("interview", v), INTERVIEW_PRESETS)}</th>
              <th className={`${fth} hidden 2xl:table-cell`}>{pick("Filter by resume", f.resume, (v) => set("resume", v), [["", "Any"], ...resumes.map((r) => [r, r] as [string, string]), ["none", "None"]])}</th>
              <th className={`${fth} hidden sm:table-cell`}>{pick("Filter by posting", f.posting, (v) => set("posting", v), POSTING_PRESETS)}</th>
              {deletable && <th className={fth} />}
            </tr>
          )}
        </thead>
        <tbody>
          {shown.length === 0 && (
            <tr><td colSpan={deletable ? 10 : 9} className="py-6 text-center text-[14px] text-ink-2">No application matches these filters. <button type="button" className="link font-semibold" onClick={() => setF(NO_FILTERS)}>Clear filters</button></td></tr>
          )}
          {shown.map((a) => {
            const ep = `/api/applications/${a.id}`;
            const overdue = isOverdue(a.due, now);
            const idle = daysSince(a.lastActivity, now);
            return (
              <tr key={a.id} onContextMenu={deletable ? quick.contextMenu({ id: a.id, title: a.title, company: a.company, href: href(a.id) }) : undefined}>
                <td className="min-w-[140px] sm:min-w-[180px]">
                  <Link href={href(a.id)} scroll={!detailHref} className="inline-flex items-center gap-2 font-semibold text-ink hover:text-brand-700 hover:underline"><Logo src={a.logo} name={a.company} size={20} />{a.title}</Link>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] text-ink-3">{a.company}{a.priority != null && <span className={`chip ${a.priority <= 2 ? "tone-bad" : "tone-closed"}`} title="Your priority, 1 is highest">P{a.priority}</span>}</div>
                </td>
                <td className="min-w-[130px] sm:min-w-[150px]"><AutoField endpoint={ep} field="stage" type="select" value={a.stage} options={stageChoices(a.stage)} refresh /></td>
                <td className="hidden whitespace-nowrap text-[14px] lg:table-cell">
                  {a.appliedAt ? <span className="font-semibold text-ink" title={`Applied ${date(a.appliedAt)}`}>{date(a.appliedAt)}</span> : <label className="inline-flex items-center gap-2 text-[13px] text-ink-3"><AutoField endpoint={ep} field="applied" type="checkbox" value={a.applied} refresh />Not yet</label>}
                  {a.appliedAt && <div className="text-[13px] text-ink-3">{daysSince(a.appliedAt, now)}d ago</div>}
                </td>
                <td className="hidden whitespace-nowrap text-[13px] xl:table-cell"><span title={`In this stage since ${date(a.inStageSince)}`}>{daysSince(a.inStageSince, now)}d in stage</span><div className="text-ink-3" title={`Last change ${date(a.lastActivity)}`}>active {idle ? `${idle}d ago` : "today"}</div></td>
                <td className="hidden min-w-[180px] md:table-cell"><AutoField endpoint={ep} field="nextAction" value={a.nextAction} placeholder="e.g. Follow up with recruiter" /></td>
                <td className={`hidden min-w-[140px] xl:table-cell ${overdue ? "[&_input]:border-rose-300 [&_input]:text-rose-700" : ""}`}><AutoField endpoint={ep} field="nextActionDue" type="date" value={a.due} /></td>
                <td className="hidden whitespace-nowrap text-[13px] 2xl:table-cell">{a.interviewAt ? date(a.interviewAt) : "—"}</td>
                <td className="hidden text-[13px] 2xl:table-cell">{a.resume ?? "—"}</td>
                <td className="hidden sm:table-cell">{a.posting ? <a href={a.posting} target="_blank" rel="noopener noreferrer" className="link text-[13px]">Posting ↗</a> : <span className="text-[13px] text-ink-3">No posting</span>}</td>
                {deletable && <td className="w-10 !px-1 text-center"><TrashButton label={`Delete ${a.title} at ${a.company}`} onClick={() => quick.remove({ id: a.id, title: a.title, company: a.company, href: href(a.id) })} /></td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {quick.ui}
    </div>
  );
}
