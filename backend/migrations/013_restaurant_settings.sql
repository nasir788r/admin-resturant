-- Operational settings are separate from website contact details. Existing
-- contact values remain in place and seed the initial weekly schedule.
CREATE TABLE IF NOT EXISTS restaurant_settings (
  id boolean PRIMARY KEY DEFAULT TRUE CHECK (id),
  operating_mode text NOT NULL DEFAULT 'AUTO' CHECK (operating_mode IN ('AUTO','OPEN','CLOSED')),
  show_closed_popup boolean NOT NULL DEFAULT true,
  closed_title text NOT NULL DEFAULT 'Restaurant Currently Closed',
  closed_message text NOT NULL DEFAULT 'We are currently not accepting orders. You can still explore our menu.',
  closed_until timestamptz,
  online_orders_enabled boolean NOT NULL DEFAULT true,
  pickup_enabled boolean NOT NULL DEFAULT true,
  delivery_enabled boolean NOT NULL DEFAULT true,
  reservations_enabled boolean NOT NULL DEFAULT true,
  minimum_order_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (minimum_order_amount >= 0),
  minimum_delivery_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (minimum_delivery_amount >= 0),
  maximum_active_orders integer CHECK (maximum_active_orders > 0),
  preparation_time_minutes integer NOT NULL DEFAULT 30 CHECK (preparation_time_minutes > 0),
  pickup_time_minutes integer NOT NULL DEFAULT 30 CHECK (pickup_time_minutes > 0),
  delivery_time_minutes integer NOT NULL DEFAULT 45 CHECK (delivery_time_minutes > 0),
  minimum_guests integer NOT NULL DEFAULT 1 CHECK (minimum_guests > 0),
  maximum_guests integer NOT NULL DEFAULT 20 CHECK (maximum_guests >= minimum_guests),
  advance_booking_days integer NOT NULL DEFAULT 30 CHECK (advance_booking_days >= 0),
  minimum_duration_minutes integer NOT NULL DEFAULT 30 CHECK (minimum_duration_minutes > 0),
  maximum_duration_minutes integer NOT NULL DEFAULT 180 CHECK (maximum_duration_minutes >= minimum_duration_minutes),
  allow_same_day_reservation boolean NOT NULL DEFAULT true,
  ordering_unavailable_message text NOT NULL DEFAULT '',
  pickup_unavailable_message text NOT NULL DEFAULT '',
  delivery_unavailable_message text NOT NULL DEFAULT '',
  reservation_unavailable_message text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO restaurant_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS restaurant_working_hours (
  weekday integer PRIMARY KEY CHECK (weekday BETWEEN 0 AND 6),
  is_open boolean NOT NULL DEFAULT false,
  opening_time time NOT NULL,
  closing_time time NOT NULL,
  CHECK (opening_time <> closing_time)
);
INSERT INTO restaurant_working_hours (weekday,is_open,opening_time,closing_time)
SELECT d.weekday, COALESCE(c.working_days ? d.name, false),
       COALESCE(NULLIF(c.opening_time,'')::time, '12:00'::time),
       COALESCE(NULLIF(c.closing_time,'')::time, '23:00'::time)
FROM (VALUES (0,'Sunday'),(1,'Monday'),(2,'Tuesday'),(3,'Wednesday'),(4,'Thursday'),(5,'Friday'),(6,'Saturday')) AS d(weekday,name)
LEFT JOIN website_contact c ON c.id=true
ON CONFLICT (weekday) DO NOTHING;
