import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";
import { makeCompany } from "./setup-db";

vi.mock("@/lib/db", async () => ({ prisma: (await import("./setup-db")).testDb() }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), requireUser: async () => ({ sub: "u1", role: "ADMIN" }) }));

// Dec 10: the trash button and right-click Delete on the Applications board and table.
describe("quick delete from Applications", () => {
  let db: Awaited<typeof import("@/lib/db")>["prisma"];
  let DELETE: typeof import("@/app/api/applications/[id]/route")["DELETE"];
  beforeAll(async () => {
    db = (await import("@/lib/db")).prisma;
    DELETE = (await import("@/app/api/applications/[id]/route")).DELETE;
  });
  afterAll(() => db.$disconnect());
  const del = (id: string, q = "") => DELETE(new Request(`http://x/api/applications/${id}${q}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });

  it("removes the application and hides its posting from Discover as Not a fit", async () => {
    const c = await makeCompany(db);
    const job = await db.job.create({ data: { companyId: c.id, fingerprint: `qd-${Math.random()}`, title: "Enterprise AE", applyUrl: "https://example.com/j/1" } });
    const app = await db.application.create({ data: { companyId: c.id, jobId: job.id, title: job.title, stage: "APPLIED", applied: true } });
    const res = await del(app.id, "?notFit=1");
    expect(res.status).toBe(200);
    expect(await db.application.findUnique({ where: { id: app.id } })).toBeNull();
    const after = await db.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.dismissed).toBe(true);
    expect(after.dismissReason).toBe("not_fit");
    expect(await db.auditLog.count({ where: { entityId: app.id, action: "delete" } })).toBe(1);
  });

  it("answers OK when the application is already gone, so a second click or a retried request is not an error", async () => {
    const c = await makeCompany(db);
    const app = await db.application.create({ data: { companyId: c.id, title: "Enterprise AE, SLED" } });
    expect((await del(app.id, "?notFit=1")).status).toBe(200);
    const again = await del(app.id, "?notFit=1");
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ ok: true, alreadyDeleted: true });
    expect(await db.auditLog.count({ where: { entityId: app.id, action: "delete" } })).toBe(1);
  });

  it("keeps a posting already marked Duplicate as Duplicate", async () => {
    const c = await makeCompany(db);
    const job = await db.job.create({ data: { companyId: c.id, fingerprint: `qd-${Math.random()}`, title: "Strategic AE", applyUrl: "https://example.com/j/2", dismissed: true, dismissReason: "duplicate" } });
    const app = await db.application.create({ data: { companyId: c.id, jobId: job.id, title: job.title } });
    expect((await del(app.id, "?notFit=1")).status).toBe(200);
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).dismissReason).toBe("duplicate");
  });

  it("deletes a company-level pursuit with no posting, and the full record's Delete leaves the posting alone", async () => {
    const c = await makeCompany(db);
    const pursuit = await db.application.create({ data: { companyId: c.id, title: "Regional Sales Director" } });
    expect((await del(pursuit.id, "?notFit=1")).status).toBe(200);
    expect(await db.application.findUnique({ where: { id: pursuit.id } })).toBeNull();

    const job = await db.job.create({ data: { companyId: c.id, fingerprint: `qd-${Math.random()}`, title: "Enterprise AE", applyUrl: "https://example.com/j/3" } });
    const app = await db.application.create({ data: { companyId: c.id, jobId: job.id, title: job.title } });
    expect((await del(app.id)).status).toBe(200);
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).dismissed).toBe(false);
  });
});
