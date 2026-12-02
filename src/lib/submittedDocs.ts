// Submitted Materials on an application: which documents can be picked as the cover letter, and what an attached file is.

export type DocLite = { id: string; name: string; kind: string; version?: string | null; applications?: { id: string }[] };

export const DOC_KIND_LABEL: Record<string, string> = {
  resume: "Resume", cover_letter: "Cover letter", recommendation: "Recommendation", bio: "Bio", references: "References", other: "Other",
};

/** What a file most likely is, from its name: "Workstreet Cover Letter.docx" is a cover letter. */
export function guessKind(fileName: string): "cover_letter" | "resume" | "other" {
  const n = fileName.toLowerCase().replace(/[_\-.]+/g, " ");
  if (/\bcover\b|\bletter\b/.test(n)) return "cover_letter";
  if (/\bresume\b|\brésumé\b|\bcv\b/.test(n)) return "resume";
  return "other";
}

/**
 * Choices for "Cover letter submitted": her library cover letters, plus any file attached to this application
 * that is not a resume (so a letter attached as "other" can still be picked). A cover letter uploaded for another
 * application stays with that application. The current choice is always kept.
 */
export function coverChoices(library: DocLite[], attached: DocLite[], applicationId: string, currentId?: string | null): [string, string][] {
  const out: [string, string][] = [["", "— none —"]];
  const seen = new Set<string>();
  const add = (d: DocLite, note = "") => { if (seen.has(d.id)) return; seen.add(d.id); out.push([d.id, `${d.name}${d.version && d.version !== "v1" ? ` (${d.version})` : ""}${note}`]); };
  for (const d of attached) if (d.kind !== "resume") add(d, " · attached here");
  for (const d of library) {
    if (d.kind !== "cover_letter" && d.id !== currentId) continue;
    const apps = d.applications ?? [];
    if (apps.length && !apps.some((a) => a.id === applicationId) && d.id !== currentId) continue;
    add(d);
  }
  return out;
}
