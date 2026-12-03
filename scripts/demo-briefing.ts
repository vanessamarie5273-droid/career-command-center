// Screenshot demo only (not used by the app): seeds a ServiceNow application and writes its one-page briefing through
// the real pipeline (loadBriefing → runBriefing → cleanBriefing → saved row), with the model's reply replaced by
// content researched by hand on Dec 3, 2026 from the URLs below. Usage: DATABASE_URL=... npx tsx scripts/demo-briefing.ts <resume.txt>
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import type Anthropic from "@anthropic-ai/sdk";
import { loadBriefing } from "../src/lib/interview";
import { writeBriefing } from "../src/lib/prepBriefing";

const db = new PrismaClient();
const U = {
  q3: "https://investor.servicenow.com/news/news-details/2026/ServiceNow-Reports-Third-Quarter-2026-Financial-Results/default.aspx",
  crm: "https://www.techtarget.com/enterprise-software/news/366642658/ServiceNows-Autonomous-CRM-takes-aim-at-Salesforce",
  armis: "https://investor.servicenow.com/news/news-details/2026/ServiceNow-completes-Armis-acquisition-closing-the-gap-between-asset-visibility-and-cyber-risk/default.aspx",
  forrester: "https://www.forrester.com/blogs/context-is-the-new-competitive-edge-takeaways-from-servicenow-knowledge-2026/",
  sled: "https://repvue.com/companies/ServiceNow/salaries/sled-account-executive",
  ent: "https://www.repvue.com/companies/ServiceNow/salaries/enterprise-account-executive",
  cx: "https://www.cxtoday.com/event-news/servicenow-unveils-agentic-ai-to-replace-manual-crm/",
};

const POSTING = `Senior CRM Account Executive, SLED (Arizona / Colorado). Remote in territory, travel up to 50%.
You will sell ServiceNow CRM (Sales CRM, Service CRM, Field Service Management, CPQ and Order Management) to state and local government and education in Arizona and Colorado.
Requirements: 10+ years of software sales experience with a record of hitting quota. Enterprise account executive experience in complex sales. Build territory and account plans, run discovery, demos and business reviews. Sell to line-of-business owners in call center, field operations, revenue operations and sales. Coordinate solution consultants and partners. Manage C-level relationships. Public sector and SLED experience. Use AI in your work processes.`;

const briefing = {
  subtitle: "ServiceNow · Sr CRM Account Executive, SLED, AZ/CO",
  about: {
    intro: [
      { label: "Background", text: "9+ years at SAP in sales and sales development leadership" },
      { label: "Most Recent Role", text: "Senior Industry Account Executive, U.S. Public Services" },
      { label: "Core Expertise", text: "SLED cloud transformation, public procurement, C-suite business cases" },
      { label: "Engagement Strategy", text: "Lead with cost to serve and constituent experience, then the platform" },
    ],
    highlights: [
      { group: "Individual Contributor", items: [{ value: "$8.5M", label: "Closed Revenue" }, { value: "$1.58M", label: "TCV Upsell, At-Risk Account" }, { value: "$1.2M", label: "Self-Sourced Net-New" }, { value: "2025", label: "SAP Winners Circle" }] },
      { group: "Sales Leadership", items: [{ value: "$80.6M", label: "Qualified Pipeline" }, { value: "$15.6M", label: "Closed Revenue" }, { value: "25%", label: "Pipeline Growth" }, { value: "30%", label: "Conversion Improvement" }] },
    ],
    translation: [
      { title: "Demand Creation", quote: "I build pipeline before anyone asks: score the territory with intent data, then reach the agencies whose service backlog is already costing them.", proof: "Self-sourced and closed $1.2M net-new; $80.6M pipeline from 576 qualified opportunities." },
      { title: "Value-Based Selling", quote: "I start with the cost of the status quo and tie CRM to a number the agency already owns, like cost per case or time to resolve.", proof: "$8.5M closed from business cases built on customer financials." },
      { title: "Public Sector Execution", quote: "I know how SLED buys: the RFP, the procurement vehicle and the budget cycle. I plan the deal around them, not against them.", proof: "Public procurement, RFPs and multi-stakeholder deals across U.S. Public Services; Winners Circle 2025." },
      { title: "Retention and Expansion", quote: "When an implementation goes wrong, I run the recovery myself and earn the next deal in the same account.", proof: "Led an at-risk implementation rescue and a $1.58M TCV licensing upsell." },
      { title: "Applied AI", quote: "I use AI to research accounts and prioritize outreach, which is the agentic story ServiceNow tells its own customers.", proof: null },
    ],
  },
  company: {
    direction: [
      { title: "Governed, Autonomous AI", text: "ServiceNow wants to be the operating layer for AI agents across the enterprise. AI Control Tower governs every agent, including ones built elsewhere.", forYou: "Sell control and trust, not features. Agencies fear ungoverned AI more than they want it." },
      { title: "Context Is the Edge", text: "Forrester's Knowledge 2026 takeaway: the Service Graph, plus the Armis and Veza graphs, give agents a live view of the enterprise that rivals lack.", forYou: "Discovery should find the fragmented handoffs a government team already names as the problem." },
      { title: "CRM Tied to Fulfillment", text: "Sales and Order Management became Sales CRM, and Customer Service Management became Service CRM. Logik.ai CPQ is embedded in Sales CRM.", forYou: "In SLED, the pitch is one platform from the constituent request to the work order." },
      { title: "AI Revenue Target Raised", text: "The 2026 AI annual contract value target rose to $1.7B, up from $1B at the start of the year.", forYou: "Expect a high bar for multi-product deals. Show you can land and expand." },
    ],
    stats: [
      { value: "$3.99B", label: "Q3 2026 subscription revenue, up 21% year over year", sourceUrl: U.q3 },
      { value: "$13.65B", label: "Current remaining performance obligations, up 20.5%", sourceUrl: U.q3 },
      { value: "$1.7B", label: "2026 AI annual contract value target, raised from $1B", sourceUrl: U.q3 },
      { value: "680", label: "Customers above $5M annual contract value, up about 23%", sourceUrl: U.q3 },
    ],
    push: {
      heading: "The CRM Push",
      bullets: [
        "Autonomous CRM puts AI agents to work across sales, case management and field service.",
        "It builds on ServiceNow's CPQ and order management, the pieces Salesforce sells separately.",
        "Planned industry versions include government and healthcare.",
        "Competes with Salesforce first, then Oracle and Microsoft.",
      ],
    },
    acquisitions: [
      { name: "Armis", text: "about $7.75B in cash, completed April 2026: asset visibility and cyber risk across IT, OT and medical devices." },
      { name: "Veza", text: "completed March 2026: identity security. With Armis, ServiceNow expects to more than triple its security market." },
    ],
    useIt: [
      "Lead with outcomes for the agency COO and CIO: fewer manual touches, faster case resolution.",
      "Expect the question 'Why ServiceNow for CRM?' Answer with fulfillment: the request and the work order on one platform.",
      "Have a public sector cost-to-serve example ready. Seat price will come up; anchor on cost per case.",
      "Bring a view on Arizona and Colorado agencies already on ServiceNow for IT, where CRM is the expansion.",
    ],
  },
  role: {
    match: [
      { requirement: "Software sales with a record of hitting quota", source: "Job listing", align: "$8.5M closed in new and expansion revenue; SAP Winners Circle 2025.", tag: "Strong" },
      { requirement: "Enterprise AE, complex sales", source: "Job listing", align: "9+ years at SAP, most recently Senior Industry Account Executive selling cloud transformation.", tag: "Strong" },
      { requirement: "Territory and account plans, discovery, demos, business reviews", source: "Job listing", align: "Territory and account plans built from AI-driven whitespace and intent analysis; full cycles to contract.", tag: "Strong" },
      { requirement: "Sell to call center, field operations, revenue operations and sales leaders", source: "Job listing", align: "Business cases built from customer financials and operational priorities, sold to C-suite sponsors.", tag: "Good" },
      { requirement: "Coordinate solution consultants and partners", source: "Job listing", align: "Aligns solution engineers, implementation partners, commercial and legal teams on every deal.", tag: "Strong" },
      { requirement: "Manage C-level relationships", source: "Job listing", align: "Engages C-suite sponsors early to align buying committees. Name one sponsor and what came of it.", tag: "Good" },
      { requirement: "Public sector and SLED experience", source: "Job Hunt Hub score", align: "SLED, public procurement and RFPs across U.S. Public Services. Confirm which Arizona and Colorado references you can cite.", tag: "Confirm" },
      { requirement: "Use AI in work processes", source: "Job listing", align: "Co-built an automated RFP/RFX launchpad and was picked as global champion to present it.", tag: "Strong" },
      { requirement: "CRM product depth", source: "Your prep", align: "Your products are ERP, HCM and procurement. Prepare Sales CRM, CPQ and Service CRM by name.", tag: "Add Example" },
      { requirement: "10+ years of software sales", source: "Job listing", align: "The posting asks for 10+ years; you have 9+ at SAP. Lead with results, not tenure.", tag: "Close Gap" },
      { requirement: "Travel up to 50%", source: "Job listing", align: "Nothing on file about travel. Confirm it fits.", tag: "Confirm" },
    ],
    buyers: [
      { solution: "Service CRM", buyer: "Agency COO, Chief Customer Officer", goal: "Reduce cost to serve" },
      { solution: "Field Service Management", buyer: "COO, Field Operations Director", goal: "Workforce productivity" },
      { solution: "Sales CRM", buyer: "CRO, VP Sales (universities, utilities)", goal: "Revenue growth" },
      { solution: "CPQ (Logik.ai)", buyer: "CRO, Revenue Operations", goal: "Less quoting friction" },
      { solution: "AI Control Tower", buyer: "CIO, CISO", goal: "Governed AI" },
    ],
    differentiator: "One platform from customer engagement to fulfillment, which point CRMs can't match.",
    gaps: [
      { title: "Years of experience", text: "Lead with results, not tenure: $8.5M closed and a $15.6M leadership record. Ask the recruiter how firm the 10+ is." },
      { title: "CRM product depth", text: "Learn Sales CRM, Service CRM and CPQ by name, and frame your ERP deals as the fulfillment side CRM now connects to." },
      { title: "Arizona and Colorado references", text: "Write down the agencies, buyers and procurement paths you can speak to before the call." },
      { title: "AI in work processes", text: "Walk through the RFP launchpad: the tool, how you used it, and the result." },
    ],
    recruiterQuestions: [
      { topic: "Growth Strategy", question: "Is this territory expansion, displacement or net new? Net new plays to your strength." },
      { topic: "Territory", question: "How many named accounts, and how many already run ServiceNow for IT?" },
      { topic: "Sales Ownership", question: "How is credit split between the CRM specialist and the core account executive?" },
      { topic: "Performance", question: "What is the annual quota and ramp, and what share of the team hit plan last year?" },
      { topic: "Compensation", question: "What are base, OTE and equity? The posting publishes no pay." },
      { topic: "Hiring Criteria", question: "What matters most to the hiring manager? The posting asks for 10+ years; ask how firm that is." },
    ],
  },
  money: {
    publishedPay: "None for this posting",
    packageGoal: "Commensurate with scope and revenue ownership",
    references: [
      { value: "$320K", label: "Median SLED AE OTE at ServiceNow on RepVue, median base $160K", sourceUrl: U.sled },
      { value: "$315K", label: "Median Enterprise AE OTE at ServiceNow on RepVue", sourceUrl: U.ent },
    ],
    referenceNote: "RepVue figures are self-reported and the sample size isn't shown. Confirm the real band with the recruiter.",
    negotiate: [
      { title: "Base Salary", text: "The upper half of the band for this req, once the recruiter shares it.", why: "A senior-level base is supported by $8.5M closed and a Winners Circle year." },
      { title: "OTE and Pay Mix", text: "OTE at or above your prior target of approximately $280K, with the split in writing.", why: "SLED medians reported near $320K OTE give you room to ask." },
      { title: "Quota and Ramp", text: "Quota size, ramp length, and a non-recoverable draw during ramp.", why: "A new territory with few references makes early quarters harder." },
      { title: "Accelerators and Crediting", text: "Uncapped commission, accelerators above 100%, and clear credit rules on shared deals.", why: "Shared ownership with the core AE is the most common source of lost credit." },
      { title: "Equity", text: "RSU grant size, vesting schedule and refresh eligibility.", why: "Equity is a large share of long-term value and often has room to move." },
      { title: "Sign-On Bonus", text: "A bonus to cover what you forfeit by leaving SAP.", why: "Confirm what you would actually give up before you ask." },
    ],
    tip: "Let the recruiter state the band first, and get quota and pay mix in writing before you discuss a number.",
  },
  sources: [
    { title: "Q3 2026 results", url: U.q3 },
    { title: "Autonomous CRM (TechTarget)", url: U.crm },
    { title: "Knowledge 2026 takeaways (Forrester)", url: U.forrester },
    { title: "Armis acquisition", url: U.armis },
    { title: "CX Today", url: U.cx },
    { title: "RepVue: SLED AE", url: U.sled },
    { title: "RepVue: Enterprise AE", url: U.ent },
  ],
};

(async () => {
  const resumeText = readFileSync(process.argv[2], "utf8");
  const company = await db.company.upsert({ where: { slug: "servicenow-demo" }, update: {}, create: {
    slug: "servicenow-demo", name: "ServiceNow", category: "Enterprise AI & Agents", ownership: "Public", ticker: "NOW", maturity: "Established public", headquarters: "Santa Clara, CA",
    description: "Workflow platform for IT, customer service, HR and security, now pushing AI agents and CRM.", keyProducts: "Now Platform, Sales CRM, Service CRM, Field Service Management, AI Control Tower",
  } });
  const job = await db.job.upsert({ where: { fingerprint: "servicenow-demo-crm-sled" }, update: {}, create: {
    companyId: company.id, fingerprint: "servicenow-demo-crm-sled", title: "Sr CRM Account Executive, SLED", location: "Arizona / Colorado (Remote)", descriptionText: POSTING, applyUrl: "https://careers.servicenow.com/", score: 84,
  } as never }).catch(async (e) => { console.error(e.message); throw e; });
  await db.document.deleteMany({ where: { name: "Demo resume" } });
  const doc = await db.document.create({ data: { kind: "resume", name: "Demo resume", fileName: "resume.txt", mimeType: "text/plain", size: resumeText.length, sha256: "demo", data: Buffer.from(resumeText), text: resumeText } });
  let app = await db.application.findFirst({ where: { jobId: job.id } });
  app ??= await db.application.create({ data: { companyId: company.id, jobId: job.id, title: job.title, stage: "INTERVIEWING" as never, resumeId: doc.id } });
  const herOte = "Approximately $280K";
  const prep = await db.interviewPrep.create({ data: { applicationId: app.id, kind: "briefing", persona: "all", input: herOte, output: JSON.stringify({ status: "running", startedAt: new Date().toISOString() }) } });

  const search = { type: "web_search_tool_result", tool_use_id: "s1", content: Object.values(U).map((url) => ({ type: "web_search_result", url, title: url, encrypted_content: "x" })) };
  const create = async () => ({ stop_reason: "tool_use", content: [search, { type: "tool_use", id: "t1", name: "save_briefing", input: briefing }] }) as unknown as Anthropic.Beta.BetaMessage;
  await writeBriefing(db as never, prep.id, () => loadBriefing(app!.id, herOte), { create });
  const row = await db.interviewPrep.findUniqueOrThrow({ where: { id: prep.id } });
  const out = JSON.parse(row.output!);
  console.log(JSON.stringify({ app: app.id, prep: prep.id, status: out.status, error: out.error, removed: out.briefing?.removed }));
  await db.$disconnect();
})();
