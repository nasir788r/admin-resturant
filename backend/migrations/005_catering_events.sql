CREATE TABLE IF NOT EXISTS catering_event_bookings (
  id UUID PRIMARY KEY,
  booking_code TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  alternate_phone TEXT,
  customer_address TEXT,
  service_type TEXT NOT NULL CHECK (service_type IN ('catering', 'event')),
  event_type TEXT NOT NULL,
  event_date DATE NOT NULL,
  start_time TIME,
  end_time TIME,
  guest_count INTEGER NOT NULL CHECK (guest_count > 0),
  event_location TEXT,
  menu_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  additional_services TEXT,
  decoration_requirements TEXT,
  special_instructions TEXT,
  additional_charges NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (additional_charges >= 0),
  discount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  payment_method TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),
  notes TEXT,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS catering_event_payments (
  id UUID PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES catering_event_bookings(id) ON DELETE RESTRICT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash', 'bank_transfer', 'easypaisa', 'jazzcash', 'other')),
  transaction_reference TEXT,
  payment_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'voided')),
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS catering_bookings_active_idx ON catering_event_bookings (archived_at, event_date DESC);
CREATE INDEX IF NOT EXISTS catering_payments_booking_idx ON catering_event_payments (booking_id, status);
