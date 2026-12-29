CREATE SEQUENCE IF NOT EXISTS zaykaos_order_reference_seq START WITH 1001;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS order_reference TEXT;
UPDATE "Order" SET order_reference = 'ZK-' || nextval('zaykaos_order_reference_seq') WHERE order_reference IS NULL;
ALTER TABLE "Order" ALTER COLUMN order_reference SET DEFAULT ('ZK-' || nextval('zaykaos_order_reference_seq'));
CREATE UNIQUE INDEX IF NOT EXISTS order_reference_unique_idx ON "Order" (order_reference);

CREATE SEQUENCE IF NOT EXISTS zaykaos_complaint_reference_seq START WITH 1001;
CREATE TABLE IF NOT EXISTS customer_complaints (
  id UUID PRIMARY KEY,
  complaint_reference TEXT NOT NULL UNIQUE DEFAULT ('CMP-' || nextval('zaykaos_complaint_reference_seq')),
  customer_id TEXT NOT NULL,
  order_id TEXT,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','resolved')),
  admin_reply TEXT,
  replied_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS complaint_status_created_idx ON customer_complaints (status, created_at DESC);
CREATE INDEX IF NOT EXISTS complaint_customer_idx ON customer_complaints (customer_id);
CREATE INDEX IF NOT EXISTS complaint_order_idx ON customer_complaints (order_id);

ALTER TABLE "Review" ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE "Review" ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS review_moderation_idx ON "Review" (moderation_status, "createdAt" DESC);
