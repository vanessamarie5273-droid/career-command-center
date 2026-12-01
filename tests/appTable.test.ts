import { describe, expect, it } from "vitest";
import { type AppTableRow, type TableFilters, NO_FILTERS, activeFilterCount, isOverdue, matches, sortRows } from "@/lib/appTable";

// Noon in Phoenix on Dec 10, 2026 (Phoenix is UTC-7 all year).
const NOW = Date.parse("2026-12-10T19:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86400_000).toISOString();
const row = (o: Partial<AppTableRow>): AppTableRow => ({
  id: Math.random().toString(36).slice(2), title: "Enterprise Account Executive", company: "Acme", logo: null, priority: null, stage: "APPLIED",
  applied: true, appliedAt: daysAgo(3), inStageSince: daysAgo(3), lastActivity: daysAgo(1), nextAction: null, due: null, interviewAt: null, resume: null, posting: null, ...o,
});
const f = (o: Partial<TableFilters>): TableFilters => ({ ...NO_FILTERS, ...o });
const keep = (rows: AppTableRow[], filters: Partial<TableFilters>) => rows.filter((r) => matches(r, f(filters), NOW)).map((r) => r.id);

describe("Applications table filters", () => {
  it("matches role or company text, any case", () => {
    const a = row({ id: "a", title: "Strategic AE", company: "Omnissa" }), b = row({ id: "b", title: "Sales Director", company: "Axway" });
    expect(keep([a, b], { text: "omni" })).toEqual(["a"]);
    expect(keep([a, b], { text: "DIRECTOR" })).toEqual(["b"]);
  });

  it("filters by stage", () => {
    expect(keep([row({ id: "a" }), row({ id: "b", stage: "OFFER" })], { stage: "OFFER" })).toEqual(["b"]);
  });

  it("filters date applied by preset and by range, using Phoenix days", () => {
    const rows = [row({ id: "today", appliedAt: "2026-12-10T15:00:00Z" }), row({ id: "d6", appliedAt: daysAgo(6) }), row({ id: "d20", appliedAt: daysAgo(20) }), row({ id: "d45", appliedAt: daysAgo(45) }), row({ id: "none", applied: false, appliedAt: null })];
    expect(keep(rows, { applied: { preset: "7", from: "", to: "" } })).toEqual(["today", "d6"]);
    expect(keep(rows, { applied: { preset: "30", from: "", to: "" } })).toEqual(["today", "d6", "d20"]);
    expect(keep(rows, { applied: { preset: "older30", from: "", to: "" } })).toEqual(["d45"]);
    expect(keep(rows, { applied: { preset: "none", from: "", to: "" } })).toEqual(["none"]);
    expect(keep(rows, { applied: { preset: "custom", from: "2026-11-15", to: "2026-12-05" } })).toEqual(["d6", "d20"]);
    expect(keep(rows, { applied: { preset: "custom", from: "2026-12-04", to: "" } })).toEqual(["today", "d6"]);
  });

  it("filters aging buckets by days in stage", () => {
    const rows = [row({ id: "2", inStageSince: daysAgo(2) }), row({ id: "10", inStageSince: daysAgo(10) }), row({ id: "40", inStageSince: daysAgo(40) })];
    expect(keep(rows, { aging: "0-7" })).toEqual(["2"]);
    expect(keep(rows, { aging: "8-14" })).toEqual(["10"]);
    expect(keep(rows, { aging: "31-" })).toEqual(["40"]);
  });

  it("filters next step and due dates", () => {
    const rows = [
      row({ id: "late", nextAction: "Follow up", due: "2026-12-08T00:00:00.000Z" }), row({ id: "today", nextAction: "Call", due: "2026-12-10T00:00:00.000Z" }),
      row({ id: "soon", due: "2026-12-15T00:00:00.000Z" }), row({ id: "later", due: "2027-01-20T00:00:00.000Z" }), row({ id: "none", nextAction: "  " }),
    ];
    expect(keep(rows, { next: "none" })).toEqual(["soon", "later", "none"]);
    expect(keep(rows, { next: "set" })).toEqual(["late", "today"]);
    expect(keep(rows, { due: { preset: "overdue", from: "", to: "" } })).toEqual(["late"]);
    expect(keep(rows, { due: { preset: "today", from: "", to: "" } })).toEqual(["today"]);
    expect(keep(rows, { due: { preset: "week", from: "", to: "" } })).toEqual(["today", "soon"]);
    expect(keep(rows, { due: { preset: "none", from: "", to: "" } })).toEqual(["none"]);
    expect(keep(rows, { due: { preset: "custom", from: "2027-01-01", to: "2027-01-31" } })).toEqual(["later"]);
  });

  it("calls a due date overdue only once its day has passed", () => {
    expect(isOverdue("2026-12-10T00:00:00.000Z", NOW)).toBe(false);
    expect(isOverdue("2026-12-09T00:00:00.000Z", NOW)).toBe(true);
    expect(isOverdue(null, NOW)).toBe(false);
  });

  it("filters interview, resume and posting", () => {
    const rows = [row({ id: "up", interviewAt: daysAgo(-2), resume: "AE resume", posting: "https://x" }), row({ id: "past", interviewAt: daysAgo(2) }), row({ id: "none" })];
    expect(keep(rows, { interview: "upcoming" })).toEqual(["up"]);
    expect(keep(rows, { interview: "past" })).toEqual(["past"]);
    expect(keep(rows, { interview: "none" })).toEqual(["none"]);
    expect(keep(rows, { resume: "AE resume" })).toEqual(["up"]);
    expect(keep(rows, { resume: "none" })).toEqual(["past", "none"]);
    expect(keep(rows, { posting: "set" })).toEqual(["up"]);
    expect(keep(rows, { posting: "none" })).toEqual(["past", "none"]);
  });

  it("counts the filters in use", () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
    expect(activeFilterCount(f({ text: " ae ", stage: "APPLIED", due: { preset: "overdue", from: "", to: "" } }))).toBe(3);
  });
});

describe("Applications table sorting", () => {
  const order = ["READY_TO_APPLY", "APPLIED", "RECRUITER_CONTACT", "OFFER"];
  const rows = [row({ id: "b", appliedAt: daysAgo(5), stage: "OFFER", company: "Beta" }), row({ id: "n", appliedAt: null, applied: false, stage: "READY_TO_APPLY", company: "Nexthink" }), row({ id: "a", appliedAt: daysAgo(1), stage: "APPLIED", company: "acme" })];
  const ids = (s: Parameters<typeof sortRows>[1]) => sortRows(rows, s, order, NOW).map((r) => r.id);

  it("keeps board order with no sort", () => expect(ids({ key: "", dir: "asc" })).toEqual(["b", "n", "a"]));
  it("sorts by date applied and keeps blanks last both ways", () => {
    expect(ids({ key: "applied", dir: "desc" })).toEqual(["a", "b", "n"]);
    expect(ids({ key: "applied", dir: "asc" })).toEqual(["b", "a", "n"]);
  });
  it("sorts stages in pipeline order", () => expect(ids({ key: "stage", dir: "asc" })).toEqual(["n", "a", "b"]));
  it("sorts company names ignoring case", () => expect(ids({ key: "company", dir: "asc" })).toEqual(["a", "b", "n"]));
});
