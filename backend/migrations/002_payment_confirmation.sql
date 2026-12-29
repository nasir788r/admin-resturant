DO $$
DECLARE
  payment_status_type REGTYPE;
BEGIN
  SELECT attribute.atttypid::regtype
    INTO payment_status_type
  FROM pg_attribute attribute
  JOIN pg_class relation ON relation.oid = attribute.attrelid
  JOIN pg_namespace schema ON schema.oid = relation.relnamespace
  JOIN pg_type type ON type.oid = attribute.atttypid
  WHERE schema.nspname = 'public'
    AND relation.relname IN ('Payment', 'payments')
    AND attribute.attname IN ('status', 'payment_status')
    AND attribute.attnum > 0
    AND NOT attribute.attisdropped
    AND type.typtype = 'e'
  LIMIT 1;

  IF payment_status_type IS NOT NULL THEN
    EXECUTE format('ALTER TYPE %s ADD VALUE IF NOT EXISTS %L', payment_status_type, 'CONFIRMED');
  END IF;
END
$$;
