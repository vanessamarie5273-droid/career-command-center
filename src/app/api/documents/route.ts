import { createHash } from "node:crypto";
import { route } from "@/lib/api";
import { prisma } from "@/lib/db";
import { atsReport, extractText } from "@/lib/resume";
import { guessKind } from "@/lib/submittedDocs";

const MAX = 10 * 1024 * 1024;
const OK_EXT = /\.(pdf|docx|txt|md)$/i;
const KINDS = ["resume", "cover_letter", "recommendation", "bio", "references", "other"];

export const GET = route("VIEWER", async () => ({ items: await prisma.document.findMany({ select: { id: true, name: true, kind: true, version: true, industry: true, roleType: true, fileName: true, size: true, createdAt: true }, orderBy: { createdAt: "desc" } }) }));

export const POST = route("EDITOR", async (req, _c, u) => {
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No file" }, { status: 400 });
  if (file.size > MAX) return Response.json({ error: "File exceeds 10 MB" }, { status: 400 });
  if (!OK_EXT.test(file.name)) return Response.json({ error: "Upload PDF, DOCX, TXT or MD files" }, { status: 400 });
  // "auto" reads the file name: "Workstreet Cover Letter.docx" is filed as a cover letter.
  const asked = String(fd.get("kind"));
  const kind = asked === "auto" ? guessKind(file.name) : KINDS.includes(asked) ? asked : "other";
  const applicationId = fd.get("applicationId") ? String(fd.get("applicationId")) : null;
  const buf = Buffer.from(await file.arrayBuffer());
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const text = await extractText(buf, file.type, file.name).catch(() => "");
  const name = String(fd.get("name") || file.name.replace(/\.[^.]+$/, "")).slice(0, 200);
  const prior = await prisma.document.count({ where: { kind, name } });
  const doc = await prisma.document.create({
    data: {
      kind, name, version: String(fd.get("version") || "") || (prior ? `v${prior + 1}` : "v1"), parentId: (fd.get("parentId") as string) || null,
      industry: (fd.get("industry") as string) || null, roleType: (fd.get("roleType") as string) || null,
      fileName: file.name, mimeType: file.type || "application/octet-stream", size: file.size, sha256, data: buf, text,
      atsReport: kind === "resume" ? atsReport(text, file.name) : undefined,
      applications: applicationId ? { connect: { id: applicationId } } : undefined,
    },
    select: { id: true, name: true, version: true },
  });
  await prisma.auditLog.create({ data: { userId: u.sub, entity: "Document", entityId: doc.id, action: "create", changes: { name, kind, size: file.size } } });
  // Uploaded in the cover letter field, or a cover letter attached while none is chosen: it becomes the submitted cover letter.
  if (applicationId && kind === "cover_letter") {
    const useAs = fd.get("useAs") === "cover_letter";
    const app = await prisma.application.findUnique({ where: { id: applicationId }, select: { coverLetterId: true } });
    if (app && (useAs || !app.coverLetterId)) {
      await prisma.application.update({ where: { id: applicationId }, data: { coverLetterId: doc.id } });
      await prisma.auditLog.create({ data: { userId: u.sub, entity: "Application", entityId: applicationId, action: "update", changes: { coverLetterId: { from: app.coverLetterId, to: doc.id } } } });
    }
  }
  return { ...doc, kind };
});
