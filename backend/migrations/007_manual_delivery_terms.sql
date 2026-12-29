ALTER TABLE delivery_dispatches ADD COLUMN IF NOT EXISTS delivery_charge NUMERIC(12,2);
ALTER TABLE delivery_dispatches ADD COLUMN IF NOT EXISTS charge_agreed_at TIMESTAMPTZ;
ALTER TABLE delivery_dispatches ADD COLUMN IF NOT EXISTS landmark TEXT;
ALTER TABLE delivery_dispatches ADD COLUMN IF NOT EXISTS delivery_instructions TEXT;
ALTER TABLE delivery_dispatches ADD COLUMN IF NOT EXISTS confirmation_source TEXT CHECK (confirmation_source IN ('ADMIN', 'CUSTOMER'));
ALTER TABLE delivery_dispatches ADD COLUMN IF NOT EXISTS confirmed_by_account_id TEXT;
