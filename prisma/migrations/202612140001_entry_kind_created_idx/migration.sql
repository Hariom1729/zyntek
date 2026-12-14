-- Strictly additive composite index for hot Entry list(kind) queries ordered by createdAt DESC
CREATE INDEX IF NOT EXISTS "Entry_kind_createdAt_idx" ON "Entry"("kind", "createdAt" DESC);
