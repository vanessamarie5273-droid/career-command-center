// Title classification. Deliberately tolerant of different terminology so strong roles are not missed.

export type RoleFamily =
  | "STRATEGIC_AE" | "ENTERPRISE_AE" | "ACCOUNT_DIRECTOR" | "SALES_DIRECTOR" | "SALES_VP"
  | "BD_LEADER" | "SDR_LEADER" | "GTM_LEADER" | "PARTNER_ALLIANCES" | "SALES_MANAGER"
  | "AE_OTHER" | "SDR_IC" | "NOT_RELEVANT";

export type Seniority = "IC" | "SENIOR_IC" | "MANAGER" | "DIRECTOR" | "HEAD" | "VP" | "EXEC";

const NOT_SALES = /\b(engineer(ing)?|developer|scientist|researcher|designer|counsel|attorney|lawyer|paralegal|accountant|payroll|recruit(er|ing)|talent|people partner|hr\b|support (engineer|specialist)|technician|nurse|physician|clinician|pharmacist|analyst(?! relations)|operations (analyst|specialist)|data entry|intern|internship|apprentice|solutions? (engineer|architect|consultant)|architect|sales engineer|pre[- ]?sales|customer success (manager|associate)|implementation|onboarding|deal desk|revenue operations|commercial (operations|ops|excellence)|growth marketing|marketing (planning|operations|ops|strategy)|demand gen(eration)?|sales operations|rev ?ops|enablement (specialist|manager)|marketing (manager|specialist)|product marketing|content|copywriter|writer|editor|social media|event|executive assistant|administrative|office manager|facilities|it (support|specialist)|security (engineer|analyst)|procurement (specialist|manager)|buyer|bookkeeper|controller|tax|treasury|audit)\b/i;

// Finance roles that match on "revenue". Checked apart from NOT_SALES so an Account Executive selling billing or accounting software still counts.
const FINANCE_ROLE = /\b(accounting|revenue (recognition|assurance|cycle|integrity)|billing|collections|fp ?& ?a|financial (planning|reporting|analysis))\b/i;
// A sales or business development leadership title stays relevant even when it names a non-sales area, e.g. "Director of Sales, Content".
const LEADS_SELLING = /\b(sales|business development|account) (director|leader|vp|vice|head)\b|\b(director|head|vp|vice president) (of )?(sales|business development|sales development)\b|\b(business development|sales development|bdrs?|sdrs?) (manager|lead|leader)\b|\b(manager|lead|leader) (of )?(business development|sales development|bdrs?|sdrs?)\b/;
const SELLING_ROLE = /\b(account executive|sales|account director|account manager|business development|client director|client partner)\b/i;

// Product management, partnerships/alliances/channel, growth and program management roles are off target: she is a direct seller and sales leader (Nov 12).
// These win over every sales word in the title, so "Product Manager, Sales Cloud" or "Director, Strategic Partnerships" never match.
const PRODUCT_ROLE = /\b(product (manager|management|owner|lead|leader|director|strategy|operations|ops|analyst|designer)|(director|head|vp|vice president|svp|chief|gm|general manager) (of )?product|cpo)\b/;
const PARTNER_ROLE = /\b(partnerships?|alliances?|ecosystems?|channels?|(?<!client )partner (manager|management|development|account|sales|success|marketing|programs?|lead|leader|director|executive|business|relations|enablement|operations)|resellers?|isvs?)\b/;

// Growth and program management are off target too (Nov 12). A growth title is kept only when it is plainly a selling role,
// e.g. "Growth Account Executive" or "Sales Manager, Growth"; "Growth Manager" or "Head of Growth" is excluded.
const PROGRAM_ROLE = /\b(program(me)?s? (manager|management|lead|leader|director|specialist|coordinator|analyst|owner)|(director|head|vp|vice president) (of )?programs?)\b/;
const GROWTH_ROLE = /\bgrowth\b/;
const SELLS = /\b(sales|account executive|\bae\b|account director|account manager|business development|sales development|bdrs?|sdrs?)\b/;

export function offTargetReason(title: string): string | undefined {
  const t = (title ?? "").toLowerCase().replace(/[,|()\-–—/&]+/g, " ").replace(/\s+/g, " ");
  if (PRODUCT_ROLE.test(t)) return "Product management role, not a sales role";
  if (PARTNER_ROLE.test(t)) return "Partnerships, alliances or channel role, not direct sales";
  if (PROGRAM_ROLE.test(t)) return "Program management role, not a sales role";
  if (GROWTH_ROLE.test(t) && !SELLS.test(t)) return "Growth role, not a sales role";
  return undefined;
}

export function classifyTitle(title: string): { family: RoleFamily; seniority: Seniority; adjacent: boolean; stretch: boolean } {
  const t = (title ?? "").toLowerCase().replace(/[,|()\-–—/]+/g, " ").replace(/\s+/g, " ");
  const seniority: Seniority =
    /\b(chief revenue|cro|chief sales|chief commercial|chief business)\b/.test(t) ? "EXEC"
    : /\b(svp|senior vice president|evp|vp|vice president)\b/.test(t) ? "VP"
    : /\bhead of\b/.test(t) ? "HEAD"
    : /\b(director|rvp|area vice)\b/.test(t) ? "DIRECTOR"
    : /\b(manager|lead|leader|team lead|supervisor)\b/.test(t) ? "MANAGER"
    : /\b(senior|sr|principal|strategic|staff|lead|major|global)\b/.test(t) ? "SENIOR_IC"
    : "IC";

  const sales = /\b(sales|account executive|\bae\b|account director|account manager|business development|bdrs?|sdrs?|revenue|go to market|gtm|commercial|partnerships?|alliances|territory|client partner|client director|customer director|enterprise (growth|accounts?)|new business|market development|growth)\b/.test(t);
  if (!sales || offTargetReason(t) || (FINANCE_ROLE.test(t) && !SELLING_ROLE.test(t)) || (NOT_SALES.test(t) && !LEADS_SELLING.test(t))) {
    return { family: "NOT_RELEVANT", seniority, adjacent: false, stretch: false };
  }

  let family: RoleFamily = "NOT_RELEVANT";
  let adjacent = false;
  if (/\b(sales development|business development representatives?|bdrs?|sdrs?|xdrs?|market development)\b/.test(t)) {
    family = ["MANAGER", "DIRECTOR", "HEAD", "VP", "EXEC"].includes(seniority) ? "SDR_LEADER" : "SDR_IC";
  } else if (/\b(go to market|gtm|growth|commercial strategy|revenue strategy)\b/.test(t) && ["DIRECTOR", "HEAD", "VP", "EXEC", "MANAGER"].includes(seniority)) {
    family = "GTM_LEADER";
  } else if (/\b(business development)\b/.test(t)) {
    family = ["DIRECTOR", "HEAD", "VP", "EXEC", "MANAGER"].includes(seniority) ? "BD_LEADER" : "AE_OTHER";
    adjacent = family === "AE_OTHER";
  } else if (/\baccount director|client director|client partner|customer director|global account (director|manager|executive)|strategic account manager\b/.test(t)) {
    family = "ACCOUNT_DIRECTOR";
  } else if (/\b(account executive|\bae\b|account manager|sales executive|sales representative|territory (manager|executive)|new business)\b/.test(t)) {
    if (/\b(strategic|major|global|key|named|principal|enterprise strategic|large enterprise|lead)\b/.test(t)) family = "STRATEGIC_AE";
    else if (/\b(enterprise|public sector|sled|state|federal|healthcare|health|government|senior|sr)\b/.test(t)) family = "ENTERPRISE_AE";
    else { family = "AE_OTHER"; adjacent = true; }
    if (/\b(mid ?market|smb|small business|commercial|inside|associate|junior|growth account executive)\b/.test(t) && family !== "STRATEGIC_AE") { family = "AE_OTHER"; adjacent = true; }
    if (/\baccount manager\b/.test(t) && !/strategic|enterprise|global|key/.test(t)) { family = "AE_OTHER"; adjacent = true; }
  } else if (/\b(sales|revenue)\b/.test(t)) {
    if (["VP", "EXEC"].includes(seniority)) family = "SALES_VP";
    else if (["DIRECTOR", "HEAD"].includes(seniority)) family = "SALES_DIRECTOR";
    else if (seniority === "MANAGER") family = "SALES_MANAGER";
    else { family = "AE_OTHER"; adjacent = true; }
  }
  const stretch = family === "SALES_VP" || seniority === "EXEC" || (seniority === "VP" && family !== "SDR_LEADER");
  return { family, seniority, adjacent, stretch };
}

export function isRelevantFamily(f: RoleFamily) {
  return f !== "NOT_RELEVANT" && f !== "SDR_IC";
}

// PARTNER_ALLIANCES is no longer assigned (see PARTNER_ROLE); its label stays for jobs and applications stored before Nov 12.
export const FAMILY_LABEL: Record<RoleFamily, string> = {
  STRATEGIC_AE: "Strategic Account Executive", ENTERPRISE_AE: "Enterprise Account Executive", ACCOUNT_DIRECTOR: "Account Director",
  SALES_DIRECTOR: "Sales Director", SALES_VP: "VP / Executive Sales", BD_LEADER: "Business Development Leadership",
  SDR_LEADER: "Sales Development Leadership", GTM_LEADER: "GTM / Growth Leadership", PARTNER_ALLIANCES: "Partnerships & Alliances",
  SALES_MANAGER: "Sales Management", AE_OTHER: "Account Executive (other segment)", SDR_IC: "SDR/BDR (individual)", NOT_RELEVANT: "Not relevant",
};
