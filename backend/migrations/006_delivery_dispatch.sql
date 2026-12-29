CREATE TABLE IF NOT EXISTS delivery_riders (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  vehicle_registration TEXT,
  availability TEXT NOT NULL DEFAULT 'available' CHECK (availability IN ('available', 'on_delivery', 'offline')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS delivery_dispatches (
  id UUID PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE,
  rider_id UUID REFERENCES delivery_riders(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'assigned', 'out_for_delivery', 'delivered', 'cancelled')),
  assigned_at TIMESTAMPTZ,
  dispatched_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS delivery_dispatches_status_idx ON delivery_dispatches(status, created_at DESC);
