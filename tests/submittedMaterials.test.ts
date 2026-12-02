import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";
import { coverChoices, guessKind } from "@/lib/submittedDocs";
import { makeCompany } from "./setup-db";

vi.mock("@/lib/db", async () => ({ prisma: (await import("./setup-db")).testDb() }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), requireUser: async () => ({ sub: "u1", role: "ADMIN" }) }));

describe("what an attached file is", () => {
  it("reads cover letters and resumes from the file name", () => {
    expect(guessKind("Workstreet Cover Letter.docx")).toBe("cover_letter");
    expect(guessKind("workstreet_cover-letter.pdf")).toBe("cover_letter");
    expect(guessKind("Vanessa_Morales_Resume_2026.docx")).toBe("resume");
    expect(guessKind("30-60-90 plan.pdf")).toBe("other");
    expect(guessKind("Discovery notes.md")).toBe("other");
  });
});

describe("choices for the submitted cover letter", () => {
  const lib = [
    { id: "gen", name: "Commercial letter", kind: "cover_letter", applications: [] },
    { id: "elsewhere", name: "Acme letter", kind: "cover_letter", applications: [{ id: "app-2" }] },
    { id: "res", name: "Resume", kind: "resume", applications: [] },
  ];
  it("offers a file attached here even when it was filed as other, plus library letters", () => {
    const attached = [{ id: "ws", name: "Workstreet Cover Letter.docx", kind: "other" }, { id: "res2", name: "Resume copy", kind: "resume" }];
    expect(coverChoices(lib, attached, "app-1")).toEqual([["", "— none —"], ["ws", "Workstreet Cover Letter.docx · attached here"], ["gen", "Commercial letter"]]);
  });
  it("keeps another application's letter out, unless it is the current choice", () => {
    expect(coverChoices(lib, [], "app-1").map(([id]) => id)).not.toContain("elsewhere");
    expect(coverChoices(lib, [], "app-1", "elsewhere").map(([id]) => id)).toContain("elsewhere");
  });
});

describe("uploading in Submitted Materials", () => {
  let db: Awaited<typeof import("@/lib/db")>["prisma"];
  let POST: typeof import("@/app/api/documents/route")["POST"];
  beforeAll(async () => {
    db = (await import("@/lib/db")).prisma;
    POST = (await import("@/app/api/documents/route")).POST;
  });
  afterAll(() => db.$disconnect());

  async function app() {
    const c = await makeCompany(db, { name: "Workstreet" });
    return db.application.create({ data: { companyId: c.id, title: "Enterprise AE" } });
  }
  const upload = (fields: Record<string, string>, name = "Workstreet Cover Letter.txt") => {
    const fd = new FormData();
    fd.append("file", new File(["Dear hiring team"], name, { type: "text/plain" }));
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    return POST(new Request("http://x/api/documents", { method: "POST", body: fd }), {});
  };

  it("an upload in the cover letter field becomes the submitted cover letter", async () => {
    const a = await app();
    const res = await upload({ kind: "cover_letter", useAs: "cover_letter", applicationId: a.id, name: "Workstreet letter" });
    expect(res.status).toBe(200);
    const doc = await res.json();
    const after = await db.application.findUniqueOrThrow({ where: { id: a.id }, include: { documents: true } });
    expect(after.coverLetterId).toBe(doc.id);
    expect(after.documents.map((d) => d.id)).toContain(doc.id);
  });

  it("Attach file files a cover letter by its name and uses it when none is chosen", async () => {
    const a = await app();
    const doc = await (await upload({ kind: "auto", applicationId: a.id })).json();
    expect(doc.kind).toBe("cover_letter");
    expect((await db.application.findUniqueOrThrow({ where: { id: a.id } })).coverLetterId).toBe(doc.id);
    // A second letter attached later does not replace the one she chose.
    const second = await (await upload({ kind: "auto", applicationId: a.id }, "Workstreet letter v2.txt")).json();
    expect(second.kind).toBe("cover_letter");
    expect((await db.application.findUniqueOrThrow({ where: { id: a.id } })).coverLetterId).toBe(doc.id);
  });

  it("other attachments stay other and leave the cover letter alone", async () => {
    const a = await app();
    const doc = await (await upload({ kind: "auto", applicationId: a.id }, "30-60-90 plan.txt")).json();
    expect(doc.kind).toBe("other");
    expect((await db.application.findUniqueOrThrow({ where: { id: a.id } })).coverLetterId).toBeNull();
  });
});
