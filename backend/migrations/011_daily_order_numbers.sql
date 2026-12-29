-- Shared, persistent Pakistan-day order numbers. Existing IDs and relations remain unchanged.
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS daily_order_date DATE;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS daily_order_number INTEGER;
WITH numbered AS (SELECT id,("createdAt" AT TIME ZONE 'Asia/Karachi')::date AS order_date,ROW_NUMBER() OVER (PARTITION BY ("createdAt" AT TIME ZONE 'Asia/Karachi')::date ORDER BY "createdAt", id)::int AS order_number FROM "Order")
UPDATE "Order" o SET daily_order_date=n.order_date,daily_order_number=n.order_number FROM numbered n WHERE o.id=n.id AND (o.daily_order_date IS NULL OR o.daily_order_number IS NULL);
CREATE TABLE IF NOT EXISTS order_daily_counters (order_date DATE PRIMARY KEY,last_number INTEGER NOT NULL CHECK(last_number>0),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
INSERT INTO order_daily_counters(order_date,last_number) SELECT daily_order_date,MAX(daily_order_number) FROM "Order" WHERE daily_order_date IS NOT NULL AND daily_order_number IS NOT NULL GROUP BY daily_order_date ON CONFLICT(order_date) DO UPDATE SET last_number=GREATEST(order_daily_counters.last_number,EXCLUDED.last_number),updated_at=NOW();
CREATE UNIQUE INDEX IF NOT EXISTS order_daily_number_unique_idx ON "Order" (daily_order_date,daily_order_number);
CREATE OR REPLACE FUNCTION assign_daily_order_number() RETURNS trigger AS $$ DECLARE current_day DATE; next_number INTEGER; BEGIN IF NEW.daily_order_date IS NOT NULL AND NEW.daily_order_number IS NOT NULL THEN RETURN NEW; END IF; current_day := (COALESCE(NEW."createdAt",NOW()) AT TIME ZONE 'Asia/Karachi')::date; INSERT INTO order_daily_counters(order_date,last_number) VALUES(current_day,1) ON CONFLICT(order_date) DO UPDATE SET last_number=order_daily_counters.last_number+1,updated_at=NOW() RETURNING last_number INTO next_number; NEW.daily_order_date:=current_day; NEW.daily_order_number:=next_number; RETURN NEW; END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS order_daily_number_trigger ON "Order";
CREATE TRIGGER order_daily_number_trigger BEFORE INSERT ON "Order" FOR EACH ROW EXECUTE FUNCTION assign_daily_order_number();
