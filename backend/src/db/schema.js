import pool from '../config/db.js';

const resourceDefinitions = {
  orders: { candidates: ['Order', 'orders', 'food_orders'], writable: ['status'] },
  reservations: { candidates: ['Reservation', 'reservations', 'bookings'], writable: ['status'] },
  tables: { candidates: ['RestaurantTable', 'restaurant_tables', 'dining_tables', 'tables'], writable: ['number', 'capacity', 'location', 'isAvailable', 'table_number', 'tableNumber', 'is_available', 'status'] },
  menu: { candidates: ['Product', 'menu_items', 'products', 'food_items', 'foods'], writable: ['name', 'slug', 'description', 'categoryId', 'basePrice', 'originalPrice', 'image', 'isVeg', 'isVegan', 'isSpicy', 'isFeatured', 'isBestseller', 'isAvailable', 'prepTime', 'badge', 'sortOrder', 'category_id', 'price', 'preparation_time', 'image_url', 'is_featured', 'is_available', 'status'] },
  deliveries: { candidates: ['deliveries', 'delivery_orders'], writable: ['status', 'assigned_to', 'delivery_person_id'] },
  categories: { candidates: ['Category', 'menu_categories', 'categories'], writable: ['name', 'slug', 'icon', 'description', 'imageUrl', 'sortOrder', 'isActive', 'image_url', 'sort_order', 'status'] },
  customers: { candidates: ['User', 'customers', 'users'], writable: [] },
  payments: { candidates: ['Payment', 'payments', 'transactions', 'payment_transactions'], writable: [] },
  offers: { candidates: ['Coupon', 'offers', 'promotions', 'deals'], writable: ['code', 'description', 'discountType', 'discountValue', 'minOrderAmount', 'maxDiscount', 'usageLimit', 'expiresAt', 'isActive', 'discount_type', 'discount_value', 'min_order_amount', 'max_discount', 'usage_limit', 'expires_at', 'is_active'] },
  catering: { candidates: ['catering_requests', 'event_requests', 'catering'], writable: ['status'] },
  staff: { candidates: ['admin_users'], writable: [] },
  notifications: { candidates: ['Notification', 'admin_notifications', 'notifications'], writable: ['isRead', 'is_read', 'read_at'] },
  website: { candidates: ['website_settings', 'homepage_content', 'banners'], writable: ['title', 'subtitle', 'content', 'image_url', 'is_active', 'sort_order'] },
  settings: { candidates: ['restaurant_settings', 'site_settings', 'settings'], writable: ['value', 'setting_value'] },
  activity: { candidates: ['admin_activity_logs', 'activity_logs', 'audit_logs'], writable: [] },
};

const hiddenColumn = /password|secret|token|credential|card_number|cvv|security_code/i;

export const quoteIdentifier = (identifier) => `"${String(identifier).replaceAll('"', '""')}"`;

export const isPublicColumn = (columnName) => !hiddenColumn.test(columnName);

export const listResources = () => Object.keys(resourceDefinitions);

export const getResourceDefinition = (name) => resourceDefinitions[name];

export const getPublicSchema = async () => {
  const { rows } = await pool.query(`
    SELECT table_name, column_name, data_type, udt_name, is_nullable,
           column_default, is_identity, is_generated, ordinal_position
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN (
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      )
    ORDER BY table_name, ordinal_position
  `);
  const [primaryKeys, enumTypes] = await Promise.all([
    pool.query(`
      SELECT tc.table_name, kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
       AND tc.table_schema = kcu.table_schema
       AND tc.table_name = kcu.table_name
      WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY'
      ORDER BY kcu.ordinal_position
    `),
    pool.query(`
      SELECT t.typname AS type_name, e.enumlabel AS enum_value
      FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
      JOIN pg_enum e ON e.enumtypid = t.oid
      WHERE n.nspname = 'public'
      ORDER BY t.typname, e.enumsortorder
    `),
  ]);

  const enumValues = new Map();
  for (const { type_name, enum_value } of enumTypes.rows) {
    if (!enumValues.has(type_name)) enumValues.set(type_name, []);
    enumValues.get(type_name).push(enum_value);
  }

  const schema = new Map();
  for (const column of rows) {
    if (!schema.has(column.table_name)) schema.set(column.table_name, { columns: [], primaryKey: [] });
    column.enum_values = enumValues.get(column.udt_name) || [];
    schema.get(column.table_name).columns.push(column);
  }
  for (const key of primaryKeys.rows) {
    schema.get(key.table_name)?.primaryKey.push(key.column_name);
  }
  return schema;
};

export const resolveResource = async (name, schema) => {
  const definition = resourceDefinitions[name];
  if (!definition) return null;
  const availableSchema = schema || await getPublicSchema();
  const tableName = definition.candidates.find((candidate) => availableSchema.has(candidate));
  if (!tableName) return null;
  return { name, ...definition, tableName, ...availableSchema.get(tableName) };
};
