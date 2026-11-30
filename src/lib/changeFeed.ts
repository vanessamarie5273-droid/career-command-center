// One posting, one entry in "Job and Company Updates" (her rule: one req = one entry, Nov 4; "all this duplicate
// stuff needs to stop", Nov 30). A posting changed several times in the window shows once, with its net change: a
// location that went SF → Atlanta → Dallas → SF nets to nothing and the posting drops out of the list.
import type { Prisma, PrismaClient } from "@prisma/client";
import type { TrackedChange } from "./briefing";

type Part = { label: "Title" | "Location" | "Pay"; from: string | null; to: string } | { label: "other"; text: string };
const UNKNOWN = null; // a pay range was removed, and the window does not say what it was

const squash = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

// A location can hold "; " itself ("Los Angeles, California; San Francisco, California"), so a detail splits only where
// the next change starts.
const PART_START = /;\s(?=(?:Title changed|Location changed|Pay changed|Pay now published|Pay range removed|Required qualifications|Preferred qualifications|Travel now listed|Now requires|Reposted after|Merged duplicate)\b)/;

function parse(detail: string): Part[] {
  return detail.split(PART_START).map((raw): Part => {
    const s = raw.trim();
    let m = s.match(/^(Title|Location|Pay) changed: (.*) → (.*)$/);
    if (m) return { label: m[1] as "Title", from: m[2], to: m[3] };
    if ((m = s.match(/^Pay now published: (.*)$/))) return { label: "Pay", from: "", to: m[1] };
    if (/^Pay range removed/.test(s)) return { label: "Pay", from: UNKNOWN, to: "" };
    return { label: "other", text: s };
  }).filter((p) => p.label !== "other" || p.text);
}

function render(label: "Title" | "Location" | "Pay", from: string | null, to: string): string | null {
  if (from !== UNKNOWN && squash(from) === squash(to)) return null; // changed and changed back
  if (from === UNKNOWN && to) return null; // pay taken down and put back up
  if (label !== "Pay") return `${label} changed: ${from ?? "none"} → ${to}`;
  if (!to) return "Pay range removed from the posting";
  return from ? `Pay changed: ${from} → ${to}` : `Pay now published: ${to}`;
}

const kindOf = (detail: string): TrackedChange["kind"] => (/Pay/.test(detail) ? "pay" : /qualifications|clearance|Travel/.test(detail) ? "requirements" : "other");

/** Items newest first, as the briefing lists them. Returns one item per posting, newest first. */
export function collapseChanges(items: TrackedChange[]): TrackedChange[] {
  const byJob = new Map<string, TrackedChange[]>();
  for (const c of items) {
    const k = c.href || `${c.company}|${c.title}`;
    byJob.set(k, [...(byJob.get(k) ?? []), c]);
  }
  const out: TrackedChange[] = [];
  for (const list of byJob.values()) {
    const latest = list[0];
    const oldestFirst = [...list].reverse();
    // Where the posting ended up: taken down, back up, or still open.
    const lastStatus = list.find((c) => c.kind === "closed" || c.kind === "reposted");
    if (lastStatus?.kind === "closed") { out.push({ ...lastStatus, title: latest.title }); continue; }
    const net = new Map<string, { from: string | null; to: string }>();
    const other: string[] = [];
    for (const c of oldestFirst) {
      if (c.kind === "closed") continue;
      for (const p of parse(c.detail)) {
        if (p.label === "other") { if (!/^(Reposted after|Merged duplicate)/.test(p.text) && !other.includes(p.text)) other.push(p.text); continue; }
        const was = net.get(p.label);
        net.set(p.label, { from: was ? was.from : p.from, to: p.to });
      }
    }
    const parts = [...[...net].map(([l, v]) => render(l as "Title", v.from, v.to)).filter((x): x is string => !!x), ...other];
    if (lastStatus?.kind === "reposted") { out.push({ ...latest, kind: "reposted", detail: ["Reposted after being taken down", ...parts].join("; ") }); continue; }
    if (!parts.length) continue; // every change was undone within the window
    const detail = parts.join("; ");
    out.push({ ...latest, kind: kindOf(detail), detail });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** True when a job's title, location or pay went back to a value it had before: one opening read from postings that
 *  disagree (rotating cities, one copy with pay and one without), not a real change. */
function churnLabels(details: string[]): Set<string> {
  const seen = new Map<string, Set<string>>();
  const churn = new Set<string>();
  for (const d of details) for (const p of parse(d)) {
    if (p.label === "other") continue;
    const vals = seen.get(p.label) ?? new Set<string>();
    if (vals.has(squash(p.to))) churn.add(p.label);
    if (p.from !== UNKNOWN) vals.add(squash(p.from));
    vals.add(squash(p.to));
    seen.set(p.label, vals);
  }
  return churn;
}

/** Ids of "updated" events that only record back-and-forth changes. Events oldest first. Pure, exported for tests. */
export function churnEventIds(events: { id: string; jobId: string; detail: string | null }[]): string[] {
  const byJob = new Map<string, typeof events>();
  for (const e of events) byJob.set(e.jobId, [...(byJob.get(e.jobId) ?? []), e]);
  const out: string[] = [];
  for (const list of byJob.values()) {
    const churn = churnLabels(list.map((e) => e.detail ?? ""));
    if (!churn.size) continue;
    for (const e of list) {
      const parts = parse(e.detail ?? "");
      if (parts.length && parts.every((p) => p.label !== "other" ? churn.has(p.label) : /^Merged duplicate/.test(p.text))) out.push(e.id);
    }
  }
  return out;
}

/**
 * Runs on deploy: removes the back-and-forth "Updated" events that rotating postings logged every refresh before Nov 30,
 * and folds the "Job and Company Updates" of saved briefings to one entry per posting, so today's Command Center is
 * clean before the next briefing runs.
 */
export async function purgeChangeChurn(db: PrismaClient) {
  const events = await db.jobEvent.findMany({ where: { kind: "updated", detail: { not: null } }, select: { id: true, jobId: true, detail: true }, orderBy: { at: "asc" } });
  const ids = churnEventIds(events);
  let removed = 0;
  for (let i = 0; i < ids.length; i += 1000) removed += (await db.jobEvent.deleteMany({ where: { id: { in: ids.slice(i, i + 1000) } } })).count;
  let briefings = 0;
  for (const b of await db.briefing.findMany({ select: { id: true, content: true } })) {
    const c = b.content as unknown as { v2?: { changes?: TrackedChange[] } } | null;
    const before = c?.v2?.changes;
    if (!before?.length) continue;
    const after = collapseChanges(before);
    if (after.length === before.length) continue;
    await db.briefing.update({ where: { id: b.id }, data: { content: { ...(c as object), v2: { ...c!.v2, changes: after } } as unknown as Prisma.InputJsonValue } });
    briefings++;
  }
  return { events: removed, briefings };
}
