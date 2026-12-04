import Link from "next/link";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { PageHeader, Card, StatusDot, StatusPill } from "@/components/ui";
import AutoField from "@/components/AutoField";
import { RestoreForm, PasswordForm, RescoreButton } from "@/components/SettingsWidgets";
import { PROFILE } from "@/lib/profile";
import { WEIGHTS, CRITERION_LABEL, type Criterion } from "@/lib/scoring";
import { emailConfigured } from "@/lib/email";
import { assistantConfigured } from "@/lib/assistant";
import { AI_MODELS, AI_MODE_LABEL, aiMode, aiPauseNow } from "@/lib/ai";
import { dateTime } from "@/lib/format";
import { outlookConfigured } from "@/lib/mail/outlook";
import { googleJobsConfigured } from "@/lib/ingest/googleJobs";
import { OutlookControls } from "@/components/MailWidgets";

export const metadata = { title: "Settings & Integrations" };

export default async function Settings({ searchParams }: { searchParams: Promise<{ outlook?: string; outlook_error?: string; note?: string }> }) {
  const s = await getSession();
  const sp = await searchParams;
  const [user, statuses, feeds, lastRun, mail, emailCount, lastHourly] = await Promise.all([
    prisma.user.findUnique({ where: { id: s!.sub } }),
    prisma.integrationStatus.findMany(),
    prisma.company.findMany({ select: { id: true, name: true, atsProvider: true, atsToken: true, atsStatus: true, atsError: true, atsCheckedAt: true, totalOpenings: true, careersUrl: true }, orderBy: [{ atsStatus: "asc" }, { name: "asc" }] }),
    prisma.ingestionRun.findFirst({ orderBy: { startedAt: "desc" } }),
    prisma.mailAccount.findUnique({ where: { id: "outlook" } }),
    prisma.emailEvent.count(),
    prisma.ingestionRun.findFirst({ where: { trigger: "hourly" }, orderBy: { startedAt: "desc" } }),
  ]);
  const [mode, pause] = await Promise.all([aiMode(), aiPauseNow()]);
  const aiKey = assistantConfigured();
  const outlookOk = !!mail && outlookConfigured();
  const st = (id: string) => statuses.find((x) => x.id === id);
  const byStatus = (k: string) => feeds.filter((f) => (f.atsStatus ?? "pending") === k).length;
  const integrations = [
    { name: "Database (PostgreSQL)", status: "connected", detail: "Persistent storage for all records and files", action: null },
    ...["greenhouse", "lever", "ashby", "smartrecruiters", "workday", "rippling"].map((id) => ({ name: `${id[0].toUpperCase()}${id.slice(1)} job boards`, status: st(id)?.status ?? "not_configured", detail: st(id)?.detail ?? "Public first-party job board API; no credentials needed", action: null })),
    // Shown only while Workday is limiting the app and its companies are searched on Google Jobs instead (Dec 4).
    ...(st("workday_fallback") && st("workday_fallback")!.status !== "standby" ? [{ name: "Workday companies via Google Jobs", status: st("workday_fallback")!.status, detail: `${st("workday_fallback")!.detail ?? ""}${st("workday_fallback")!.checkedAt ? ` · checked ${dateTime(st("workday_fallback")!.checkedAt)}` : ""}`, action: st("workday_fallback")!.status === "connected" ? "Nothing to do" : null }] : []),
    googleJobsConfigured() && (!st("google_jobs") || st("google_jobs")!.status === "not_configured")
      ? { name: "Google Jobs (via SerpApi)", status: "key set", detail: "Key is set. The first Google search runs at the end of the next scheduled refresh (hourly, 7 AM to 9 PM Arizona).", action: null }
      : { name: "Google Jobs (via SerpApi)", status: st("google_jobs")?.status ?? "not_configured", detail: st("google_jobs") ? `${st("google_jobs")!.detail ?? ""}${st("google_jobs")!.status !== "not_configured" ? ` · last search ${dateTime(st("google_jobs")!.checkedAt)}` : ""}` : "Set SERPAPI_API_KEY to add Phoenix and remote sales roles from Google Jobs", action: st("google_jobs")?.status === "connected" ? "Searches once a day" : "Free key at serpapi.com (see SETUP.md)" },
    { name: "Scheduled daily refresh", status: lastRun && lastRun.startedAt > new Date(Date.now() - 36 * 3600_000) ? "connected" : "not_configured", detail: lastRun ? `Last run ${dateTime(lastRun.startedAt)} (${lastRun.trigger}, ${lastRun.status})` : "No run yet", action: "Configured as a cron job on the host (see SETUP.md)" },
    { name: "Outlook (job inbox)", status: !outlookConfigured() ? "not_configured" : !mail ? "not_configured" : mail.status === "error" ? "error" : "connected", detail: !outlookConfigured() ? "Set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET" : mail ? `${mail.email} · ${mail.lastSyncNote ?? "connected"}` : "Not connected", action: !outlookConfigured() ? "Register the app with Microsoft (SETUP.md, Connect Outlook)" : !mail || mail.status === "error" ? "Connect Outlook below" : null },
    { name: "Instant job alerts", status: !user?.instantAlerts ? "not_configured" : lastHourly && lastHourly.startedAt > new Date(Date.now() - 18 * 3600_000) ? "connected" : "degraded", detail: user?.instantAlerts ? `Hourly 7 AM–9 PM Arizona for new roles scoring ${user.alertMinScore}+ · ${lastHourly ? `last hourly run ${dateTime(lastHourly.startedAt)} (${lastHourly.status})` : "no hourly run yet"}` : "Off: new roles wait for the morning briefing", action: user?.instantAlerts && !lastHourly ? "Runs from the ccc-hourly cron job (see SETUP.md)" : null },
    { name: "Email alerts (Resend)", status: emailConfigured() ? st("email")?.status === "error" ? "error" : "connected" : outlookOk ? "connected" : "not_configured", detail: emailConfigured() ? st("email")?.detail ?? "Configured" : outlookOk ? `Not needed: alerts and the briefing are sent from your Outlook (${mail!.email})` : "Set RESEND_API_KEY and ALERT_FROM_EMAIL, or connect Outlook", action: emailConfigured() || outlookOk ? null : "Connect Outlook below" },
    { name: "AI (Anthropic)", status: !aiKey ? "not_configured" : pause ? "paused" : st("anthropic")?.status === "error" ? "error" : "connected",
      detail: !aiKey ? "Set ANTHROPIC_API_KEY"
        : pause ? `${pause.message} Paused since ${dateTime(pause.since)}. Automatic AI work (briefing notes, research of newly added companies) waits and tries again every 6 hours.`
        : `${AI_MODE_LABEL[mode]} · ${AI_MODELS[mode]} · ${st("anthropic")?.detail ?? "key set, ready"}`,
      action: !aiKey ? "Create an API key at console.anthropic.com" : pause?.reason === "credit" ? "Add credit at console.anthropic.com, then use any AI button" : pause?.reason === "key" ? "Make a new key at console.anthropic.com and paste it into Render" : null },
    { name: "LinkedIn", status: st("linkedin")?.status === "connected" ? "connected" : "degraded", detail: st("linkedin")?.status === "connected" ? st("linkedin")!.detail : "Limited by LinkedIn's API policy: connections via official CSV export; profile and company links open in your browser", action: "Import Connections.csv in Network & Contacts" },
    { name: "Mobile notifications", status: "not_configured", detail: "Install the site to your phone's home screen; email alerts reach your phone today", action: null },
  ];
  const okCount = integrations.filter((i) => i.status === "connected").length;
  return (
    <>
      <PageHeader title="Settings & Integrations" />
      <ul className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {([
          ["Integrations connected", `${okCount} of ${integrations.length}`, "#integrations", "bg-gradient-to-br from-[#4a26ef] to-[#5D36FF]"],
          ["Need your attention", String(integrations.length - okCount), "#integrations", integrations.length - okCount ? "bg-gradient-to-br from-amber-500 to-amber-400" : "bg-gradient-to-br from-emerald-600 to-emerald-500"],
          ["Job boards live", String(byStatus("ok")), "#feeds", "bg-gradient-to-br from-[#5D36FF] to-[#7458FF]"],
          ["Paused by the job site", String(byStatus("paused")), "#feeds", "bg-gradient-to-br from-[#7458FF] to-[#A100C2]"],
          ["Feed errors", String(byStatus("error")), "#feeds", byStatus("error") ? "bg-gradient-to-br from-rose-600 to-rose-500" : "bg-gradient-to-br from-emerald-600 to-emerald-500"],
          ["Careers site only", String(byStatus("not_found") + byStatus("unsupported")), "#feeds", "bg-gradient-to-br from-slate-600 to-slate-500"],
        ] as const).map(([label, n, href, fill]) => (
          <li key={label}><a href={href} className={`flex h-full flex-col rounded-card px-4 py-3 text-white shadow-sm transition hover:brightness-110 ${fill}`}><span className="text-[13px] font-semibold leading-tight text-white/90">{label}</span><span className="mt-1 text-[28px] font-semibold leading-tight tabular-nums">{n}</span></a></li>
        ))}
      </ul>
      <div id="integrations" className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4 scroll-mt-20">
        <Card title="Integration health" icon="refresh" className="lg:col-span-2">
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Integration</th><th>Status</th><th className="hidden xl:table-cell">Detail</th><th>To do</th></tr></thead>
            <tbody>{integrations.map((i) => <tr key={i.name}><td className="font-medium [overflow-wrap:anywhere]">{i.name}</td><td><StatusPill status={i.status} /></td><td className="hidden text-[13px] text-slate-600 xl:table-cell">{i.detail}</td><td className="text-[13px] [overflow-wrap:anywhere]">{i.action ?? "—"}<span className="mt-1 block text-ink-3 xl:hidden">{i.detail}</span></td></tr>)}</tbody>
          </table></div>
        </Card>
        <div className="flex flex-col gap-4">
        <Card title="Alerts" icon="bell" tone="gold">
          <div className="space-y-3">
            {mail?.email
              ? <div><div className="label">Briefing &amp; alert email</div><div className="flex items-center gap-2 rounded-lg bg-[#f1edff] px-3 py-2 text-[14px] font-semibold text-[#4424e6] ring-1 ring-[#d4c8ff]"><StatusDot status="connected" />{mail.email}<span className="ml-auto text-[12px] font-medium text-slate-500">Outlook</span></div></div>
              : <AutoField endpoint="/api/settings" field="alertEmail" label="Briefing & alert email" value={user?.alertEmail} />}
            <AutoField endpoint="/api/settings" field="alertMinScore" type="number" label="Alert me for new jobs scoring at least" value={user?.alertMinScore} />
            <AutoField endpoint="/api/settings" field="instantAlerts" type="checkbox" label="Email me within the hour when a role at or above that score is posted" value={user?.instantAlerts} />
            <p className="text-[13px] text-slate-500">Feeds refresh every hour from 7 AM to 9 PM Arizona. Roles found overnight are in the 6 AM briefing.</p>
          </div>
        </Card>
        <Card title="AI model" icon="spark" tone="violet">
          <div className="space-y-2">
            <AutoField endpoint="/api/settings" field="aiMode" type="select" label="Kits, research and the assistant use" value={mode} options={[["saver", AI_MODE_LABEL.saver], ["full", AI_MODE_LABEL.full]]} refresh />
            <p className="text-[13px] text-slate-500">Credit saver costs about a tenth of Full quality per kit or research. Switch to Full quality once your Anthropic credit is topped up.</p>
          </div>
        </Card>
        </div>
      </div>
      <div id="outlook" className="scroll-mt-20" />
      <Card title="Outlook (your job inbox)" icon="mail" tone="sky" className="mb-4" action={mail ? <span className="text-[13px] text-slate-500">{mail.email}</span> : null}>
        {sp.outlook === "connected" && <p className="mb-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Outlook connected. {sp.note}</p>}
        {sp.outlook_error && <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{sp.outlook_error}</p>}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div className="lg:col-span-2 text-sm text-slate-700 space-y-1.5">
            <p>When a company you&apos;re in process with emails you, the app reads it and moves the application: confirmation → Applied, a recruiter reply or interview request → Recruiter contact or Interviewing, an offer → Offer, a rejection → Rejected. Each move shows on the Command Center with an Undo.</p>
            <p>People who write to you are saved as contacts, and follow-ups you draft from an application go to your Outlook Drafts, as replies in the recruiter&apos;s thread when there is one. Nothing is ever sent for you: you review and send every email. The only emails the app sends are your own alerts, to you.</p>
            {mail && <p className="text-[13px] text-slate-500">Last check: {mail.lastSyncAt ? dateTime(mail.lastSyncAt) : "never"}{mail.lastSyncNote ? ` · ${mail.lastSyncNote}` : ""} · {emailCount} company emails read so far. Checked every hour with the job feeds.</p>}
            {mail?.status === "error" && <p className="text-[13px] text-red-700">Microsoft sign-in needs renewing: click Reconnect.</p>}
          </div>
          <div>{outlookConfigured() ? <OutlookControls connected={!!mail} /> : <p className="text-[13px] text-slate-600">One-time setup first: register Job Hunt Hub with Microsoft and add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET to Render. Steps are in SETUP.md under “Connect Outlook”.</p>}</div>
        </div>
      </Card>
      <div id="feeds" className="scroll-mt-20" />
      <Card title="Job feeds by company" icon="board" sub="Every board refreshes on its own each hour, 6 AM to 9 PM Arizona time (Workday boards a few at a time, each about every 6 hours). Paused boards keep their saved openings and are tried again on their own. Refresh one company now from its page." className="mb-4">
        <div className="mb-3 flex flex-wrap gap-1.5 text-[13px]">
          {([["ok", "live"], ["error", "errors"], ["paused", "paused by the job site"], ["not_found", "no public board"], ["unsupported", "careers site only"], ["pending", "pending"]] as const).map(([k, l]) => <span key={k} className="inline-flex items-center gap-1.5"><StatusPill status={k} /><span className="font-semibold tabular-nums text-ink">{byStatus(k)}</span><span className="mr-2 text-ink-3">{l}</span></span>)}
        </div>
        <div className="max-h-[420px] overflow-auto rounded-card ring-1 ring-ink-line"><table className="tbl"><thead><tr><th>Company</th><th>Provider</th><th>Status</th><th>Openings</th><th>Checked</th><th>Error / note</th></tr></thead>
          <tbody>{feeds.map((f) => <tr key={f.id}><td><Link className="link" href={`/companies/${f.id}`}>{f.name}</Link></td><td className="text-[13px]">{f.atsProvider === "NONE" ? "—" : `${f.atsProvider.toLowerCase()} · ${f.atsToken}`}</td><td><StatusPill status={f.atsStatus} /></td><td>{f.totalOpenings ?? "—"}</td><td className="text-[13px] whitespace-nowrap">{dateTime(f.atsCheckedAt)}</td><td className="text-[13px] text-slate-500 max-w-md">{f.atsError}{(f.atsStatus === "not_found" || f.atsStatus === "unsupported") && f.careersUrl && <> · <a className="link" href={f.careersUrl} target="_blank" rel="noopener noreferrer">check careers site ↗</a></>}</td></tr>)}</tbody>
        </table></div>
      </Card>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title="Data export & restore" icon="doc" tone="emerald">
          <div className="space-y-2 text-sm">
            <a className="btn-primary" href="/api/export">Download full backup (JSON)</a>
            <div className="flex flex-wrap gap-2 text-[13px]">{["jobs", "applications", "companies", "contacts"].map((w) => <a key={w} className="link" href={`/api/export?format=csv&what=${w}`}>{w}.csv</a>)}</div>
            <RestoreForm />
          </div>
        </Card>
        <Card title="Matching model" icon="layers" tone="violet">
          <ul className="space-y-2">{(Object.keys(WEIGHTS) as Criterion[]).map((k) => <li key={k}><div className="flex justify-between text-[14px]"><span className="text-ink-2">{CRITERION_LABEL[k]}</span><b className="tabular-nums text-brand-700">{WEIGHTS[k]}%</b></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-brand-100"><div className="h-full rounded-full bg-gradient-to-r from-[#5D36FF] to-[#A100C2]" style={{ width: `${(WEIGHTS[k] / 25) * 100}%` }} /></div></li>)}</ul>
          <p className="mt-3 text-[13px] text-ink-3">Tier 1 ≥ 72 with an excellent role fit; Tier 2 ≥ 60; Tier 3 otherwise. Relocation, stretch and excluded roles are ranked separately.</p>
          <div className="mt-3"><RescoreButton /></div>
        </Card>
        <Card title="Account & security" icon="gear" tone="rose">
          <p className="text-sm">Signed in as <b>{user?.email}</b> ({user?.role.toLowerCase()})</p>
          <PasswordForm />
          <ul className="mt-3 text-[13px] text-slate-500 list-disc ml-4 space-y-0.5"><li>HTTPS enforced by the host, HSTS enabled</li><li>Passwords hashed with bcrypt; 5 failed attempts lock sign-in for 15 minutes</li><li>Sessions are signed, HTTP-only cookies</li><li>API keys live only in server environment variables</li><li>Every change is recorded in the audit log</li></ul>
        </Card>
      </div>
      <Card title="Your profile (basis of all matching)" icon="people" tone="gold" className="mt-4">
        <p className="text-sm text-slate-700">{PROFILE.summary}</p>
        <p className="mt-2 text-[13px] text-slate-500">Target roles: {PROFILE.targetRoles.join(" · ")}. Location: {PROFILE.homeBase}; remote U.S., Southwest, or hybrid near Phoenix. Clearance-required roles excluded.</p>
      </Card>
    </>
  );
}
