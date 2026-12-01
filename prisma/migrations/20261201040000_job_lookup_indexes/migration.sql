-- Postgres does not index foreign keys by itself. Every refresh looks up a job's postings and history by job, and every
-- merged or removed job deletes its postings and history, each one a read of the whole table without these (Dec 1:
-- tabs slow while the hourly refresh runs).
CREATE INDEX IF NOT EXISTS "JobSource_jobId_idx" ON "JobSource"("jobId");
CREATE INDEX IF NOT EXISTS "JobEvent_jobId_at_idx" ON "JobEvent"("jobId", "at");
CREATE INDEX IF NOT EXISTS "JobEvent_kind_at_idx" ON "JobEvent"("kind", "at");
CREATE INDEX IF NOT EXISTS "Application_jobId_idx" ON "Application"("jobId");
