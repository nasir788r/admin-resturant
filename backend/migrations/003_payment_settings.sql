CREATE TABLE IF NOT EXISTS admin_payment_settings (
  id TEXT PRIMARY KEY,
  method TEXT NOT NULL UNIQUE,
  account_title TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  iban TEXT NOT NULL DEFAULT '',
  qr_code_url TEXT,
  instructions TEXT NOT NULL DEFAULT '',
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO admin_payment_settings (id, method, account_title, account_number, bank_name, instructions)
VALUES
  ('jazzcash', 'JazzCash', 'Example Account', '00000000000', '', 'Replace these sample details before enabling.'),
  ('easypaisa', 'Easypaisa', 'Example Account', '00000000000', '', 'Replace these sample details before enabling.'),
  ('bank-transfer', 'Bank Transfer', 'Example Account', '00000000000', 'Example Bank', 'Replace these sample details before enabling.')
ON CONFLICT (id) DO NOTHING;
