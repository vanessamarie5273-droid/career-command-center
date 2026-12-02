"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const post = (url: string, body: unknown, method = "POST") => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** The application's to-dos: its next action (when no task already says the same) and its tasks, each with a checkbox. */
export function TaskList({ applicationId, tasks, nextAction }: { applicationId: string; tasks: { id: string; title: string; dueAt: string | null; done: boolean }[]; nextAction?: { title: string; dueAt: string | null } | null }) {
  const r = useRouter();
  const due = (d: string | null, done: boolean) => d && <span className={`ml-1 text-[13px] ${!done && new Date(d) < new Date() ? "text-red-600" : "text-slate-500"}`}>· {new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Phoenix" })}</span>;
  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await post("/api/tasks", { applicationId, title: f.get("title"), dueAt: f.get("dueAt") || null });
    e.currentTarget.reset(); r.refresh();
  }
  return (
    <div className="text-sm">
      <ul className="space-y-1.5 mb-3">
        {nextAction && (
          <li className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={false} aria-label={`Mark done: ${nextAction.title}`} onChange={async () => { await post("/api/todos/done", { kind: "followup", id: applicationId }); r.refresh(); }} />
            <span>{nextAction.title}{due(nextAction.dueAt, false)} <span className="ml-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">Next action</span></span>
          </li>
        )}
        {tasks.map((t) => (
          <li key={t.id} className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={t.done} aria-label={`${t.done ? "Reopen" : "Mark done"}: ${t.title}`} onChange={async (e) => { await post(`/api/tasks/${t.id}`, { done: e.target.checked }, "PATCH"); r.refresh(); }} />
            <span className={t.done ? "line-through text-slate-400" : ""}>{t.title}{due(t.dueAt, t.done)}</span>
          </li>))}
        {!nextAction && !tasks.length && <li className="text-[13px] text-slate-500">Nothing to do here yet.</li>}
      </ul>
      <form onSubmit={add} className="flex gap-1.5"><input name="title" required placeholder="New task" className="input" /><input name="dueAt" type="date" className="input w-36" /><button className="btn-primary">Add</button></form>
    </div>
  );
}

export function NoteForm({ applicationId, companyId }: { applicationId?: string; companyId?: string }) {
  const r = useRouter();
  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await post("/api/activities", { applicationId, companyId, kind: f.get("kind"), body: f.get("body") });
    e.currentTarget.reset(); r.refresh();
  }
  return (
    <form onSubmit={add} className="space-y-2">
      <textarea name="body" required rows={2} className="input" placeholder="Add a note, call summary or interview debrief" />
      <div className="flex gap-2"><select name="kind" className="input w-40"><option value="note">Note</option><option value="call">Call</option><option value="email">Email</option><option value="interview">Interview</option><option value="meeting">Meeting</option></select><button className="btn-primary">Save note</button></div>
    </form>
  );
}

export function TouchForm({ applicationId, contacts }: { applicationId?: string; contacts: { id: string; name: string }[] }) {
  const r = useRouter();
  if (!contacts.length) return <p className="text-[13px] text-slate-500">Add a contact for this company in Network & Contacts to log outreach.</p>;
  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    await post("/api/touches", { ...f, applicationId, followUpAt: f.followUpAt || null });
    e.currentTarget.reset(); r.refresh();
  }
  return (
    <form onSubmit={add} className="grid sm:grid-cols-4 gap-2">
      <select name="contactId" className="input">{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select name="channel" className="input"><option value="linkedin">LinkedIn</option><option value="email">Email</option><option value="phone">Phone</option><option value="in_person">In person</option></select>
      <input name="followUpAt" type="date" className="input" title="Follow-up date" />
      <button className="btn-ghost">Log outreach</button>
      <textarea name="message" rows={2} className="input sm:col-span-4" placeholder="Message sent (optional)" />
    </form>
  );
}

/** A file button that uploads to this application. kind "auto" files it by its name (a cover letter becomes one). */
function UploadButton({ applicationId, kind, useAs, label, accent }: { applicationId: string; kind: string; useAs?: string; label: string; accent?: boolean }) {
  const r = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function up(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true); setErr(null);
    const fd = new FormData(); fd.append("file", file); fd.append("kind", kind); fd.append("applicationId", applicationId); fd.append("name", file.name.replace(/\.[^.]+$/, ""));
    if (useAs) fd.append("useAs", useAs);
    const res = await fetch("/api/documents", { method: "POST", body: fd });
    setBusy(false); input.value = "";
    if (!res.ok) { setErr((await res.json().catch(() => ({}))).error ?? "Upload failed"); return; }
    r.refresh();
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <label className={`${accent ? "btn-primary" : "btn-ghost"} btn-sm cursor-pointer`}>{busy ? "Uploading…" : label}<input type="file" accept=".pdf,.docx,.txt,.md" className="hidden" onChange={up} disabled={busy} /></label>
      {err && <span className="text-[13px] text-red-600">{err}</span>}
    </span>
  );
}

/** Attach any file to the application; a file named like a cover letter is filed as one. */
export function AttachDocument({ applicationId }: { applicationId: string }) {
  return <UploadButton applicationId={applicationId} kind="auto" label="Attach file" />;
}

/** Upload a cover letter in the cover letter field; it becomes the submitted cover letter. */
export function UploadCoverLetter({ applicationId, replace }: { applicationId: string; replace?: boolean }) {
  return <UploadButton applicationId={applicationId} kind="cover_letter" useAs="cover_letter" label={replace ? "Upload a different one" : "Upload cover letter"} accent={!replace} />;
}

/** Make an attached file the submitted cover letter (and file it as a cover letter if it was "other"). */
export function UseAsCoverLetter({ applicationId, docId, kind }: { applicationId: string; docId: string; kind: string }) {
  const r = useRouter();
  const [busy, setBusy] = useState(false);
  async function use() {
    setBusy(true);
    if (kind === "other") await post(`/api/documents/${docId}`, { kind: "cover_letter" }, "PATCH");
    await post(`/api/applications/${applicationId}`, { coverLetterId: docId }, "PATCH");
    setBusy(false); r.refresh();
  }
  return <button type="button" className="btn-ghost btn-sm" onClick={use} disabled={busy}>{busy ? "Saving…" : "Use as cover letter"}</button>;
}

export function DeleteApplication({ id }: { id: string }) {
  const r = useRouter();
  return <button className="btn-danger" onClick={async () => { if (confirm("Delete this application record? This is recorded in the audit log.")) { const res = await fetch(`/api/applications/${id}`, { method: "DELETE" }); if (res.ok) r.push("/applications"); else alert((await res.json()).error); } }}>Delete</button>;
}
