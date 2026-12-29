ALTER TABLE customer_complaints ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS complaint_seen_idx ON customer_complaints (seen_at) WHERE seen_at IS NULL;
