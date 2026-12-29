ALTER TABLE delivery_riders DROP CONSTRAINT IF EXISTS delivery_riders_availability_check;
ALTER TABLE delivery_riders ADD CONSTRAINT delivery_riders_availability_check
  CHECK (availability IN ('available', 'assigned', 'on_delivery', 'offline'));
