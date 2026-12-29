import express from 'express';
import pool from '../config/db.js';
import { getPublicSchema, quoteIdentifier, resolveResource } from '../db/schema.js';

const router = express.Router();
const TZ = process.env.RESTAURANT_TIMEZONE || 'Asia/Karachi';
const first = (columns, names) => names.find((name) => columns.some((column) => column.column_name === name));
const periodSql = (column, period) => {
  if (period === 'all') return 'TRUE';
  const days = period === 'today' ? 0 : period === '3days' ? 2 : 6;
  const localDay = `(CURRENT_TIMESTAMP AT TIME ZONE '${TZ}')::date`;
  return `(${quoteIdentifier(column)} AT TIME ZONE '${TZ}')::date BETWEEN ${localDay} - ${days} AND ${localDay}`;
};
const count = async (resource, periods, extra = 'TRUE') => {
  if (!resource) return Object.fromEntries(periods.map((period) => [period, 0]));
  const date = first(resource.columns, ['createdAt', 'created_at', 'paidAt', 'paid_at', 'date', 'reservation_date', 'booking_date', 'event_date']);
  if (!date) return Object.fromEntries(periods.map((period) => [period, period === 'all' ? 0 : 0]));
  const values = await Promise.all(periods.map(async (period) => {
    const { rows } = await pool.query(`SELECT COUNT(*)::int AS value FROM ${quoteIdentifier(resource.tableName)} WHERE ${extra} AND ${periodSql(date, period)}`);
    return [period, rows[0].value];
  }));
  return Object.fromEntries(values);
};
const statuses = async (resource, names, extra = 'TRUE') => {
  const field = resource && first(resource.columns, ['status', 'order_status', 'reservation_status']);
  if (!resource || !field) return Object.fromEntries(names.map((name) => [name, 0]));
  const rows = await Promise.all(names.map(async (name) => {
    const result = await pool.query(`SELECT COUNT(*)::int AS value FROM ${quoteIdentifier(resource.tableName)} WHERE ${extra} AND lower(${quoteIdentifier(field)}::text) = $1`, [name]);
    return [name, result.rows[0].value];
  }));
  return Object.fromEntries(rows);
};

router.get('/', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const [orders, customers, reservations, payments] = await Promise.all(['orders', 'customers', 'reservations', 'payments'].map((name) => resolveResource(name, schema)));
    const periods = ['today', '3days', '7days', 'all'];
    const customerRole = customers?.tableName === 'User' && customers.columns.some((c) => c.column_name === 'role') ? "lower(\"role\"::text) = 'customer'" : 'TRUE';
    const paymentStatus = payments && first(payments.columns, ['status', 'payment_status']);
    const amount = payments && first(payments.columns, ['amount', 'total_amount', 'amount_paid']);
    const paymentDate = payments && first(payments.columns, ['paidAt', 'paid_at', 'paymentDate', 'payment_date', 'createdAt', 'created_at']);
    const confirmed = paymentStatus ? `lower(${quoteIdentifier(paymentStatus)}::text) = 'confirmed'` : 'FALSE';
    const revenue = Object.fromEntries(await Promise.all(periods.map(async (period) => {
      if (!payments || !amount || !paymentDate) return [period, 0];
      const { rows } = await pool.query(`SELECT COALESCE(SUM(${quoteIdentifier(amount)}), 0)::numeric AS value FROM ${quoteIdentifier(payments.tableName)} WHERE ${confirmed} AND ${periodSql(paymentDate, period)}`);
      return [period, Number(rows[0].value)];
    })));
    const [customerCounts, orderCounts, reservationCounts] = await Promise.all([
      count(customers, periods, customerRole),
      count(orders, periods),
      count(reservations, periods),
    ]);
    const complaints = await Promise.all(periods.map(async (period) => {
      const { rows } = await pool.query(`SELECT COUNT(*)::int AS value FROM customer_complaints WHERE archived_at IS NULL AND ${periodSql('created_at', period)}`).catch((error) => error.code === '42P01' ? { rows: [{ value: 0 }] } : Promise.reject(error));
      return [period, rows[0].value];
    }));
    const complaintStatuses = await Promise.all(['pending', 'in_progress', 'resolved', 'closed'].map(async (status) => {
      const { rows } = await pool.query("SELECT COUNT(*)::int AS value FROM customer_complaints WHERE archived_at IS NULL AND status = $1", [status]).catch((error) => error.code === '42P01' ? { rows: [{ value: 0 }] } : Promise.reject(error));
      return [status, rows[0].value];
    }));
    const catering = await Promise.all(periods.map(async (period) => {
      const { rows } = await pool.query(`SELECT COUNT(*)::int AS value FROM catering_event_bookings WHERE archived_at IS NULL AND ${periodSql('event_date', period)}`).catch((error) => error.code === '42P01' ? { rows: [{ value: 0 }] } : Promise.reject(error));
      return [period, rows[0].value];
    }));
    const deliveryStatus = await statuses(orders, ['ready', 'assigned', 'out_for_delivery', 'delivered', 'cancelled']);
    const delivered = orders ? await count(orders, periods, `lower(${quoteIdentifier(first(orders.columns, ['status', 'order_status']) || 'status')}::text) = 'delivered'`) : Object.fromEntries(periods.map((p) => [p, 0]));
    let menu = Object.fromEntries(periods.map((p) => [p, 0])); let bestSelling = 'No sales yet';
    const itemsTable = ['OrderItem', 'order_items'].find((name) => schema.has(name));
    const orderKey = orders?.primaryKey[0] || first(orders?.columns || [], ['id', 'order_id']);
    const itemOrderKey = itemsTable && first(schema.get(itemsTable).columns, ['orderId', 'order_id']);
    const quantity = itemsTable && first(schema.get(itemsTable).columns, ['quantity', 'qty']);
    const itemName = itemsTable && first(schema.get(itemsTable).columns, ['name', 'product_name', 'title']);
    const orderDate = orders && first(orders.columns, ['createdAt', 'created_at', 'order_date']);
    const orderStatus = orders && first(orders.columns, ['status', 'order_status']);
    if (itemsTable && orderKey && itemOrderKey && quantity && orderDate) {
      const valid = orderStatus ? `lower(o.${quoteIdentifier(orderStatus)}::text) <> 'cancelled'` : 'TRUE';
      menu = Object.fromEntries(await Promise.all(periods.map(async (period) => {
        const { rows } = await pool.query(`SELECT COALESCE(SUM(i.${quoteIdentifier(quantity)}),0)::int AS value FROM ${quoteIdentifier(itemsTable)} i JOIN ${quoteIdentifier(orders.tableName)} o ON o.${quoteIdentifier(orderKey)}::text = i.${quoteIdentifier(itemOrderKey)}::text WHERE ${valid} AND ${periodSql(`o.${orderDate}`, period).replaceAll(quoteIdentifier(`o.${orderDate}`), `o.${quoteIdentifier(orderDate)}`)}`);
        return [period, rows[0].value];
      })));
      if (itemName) {
        const { rows } = await pool.query(`SELECT i.${quoteIdentifier(itemName)} AS name FROM ${quoteIdentifier(itemsTable)} i JOIN ${quoteIdentifier(orders.tableName)} o ON o.${quoteIdentifier(orderKey)}::text = i.${quoteIdentifier(itemOrderKey)}::text WHERE ${valid} GROUP BY i.${quoteIdentifier(itemName)} ORDER BY SUM(i.${quoteIdentifier(quantity)}) DESC LIMIT 1`);
        bestSelling = rows[0]?.name || bestSelling;
      }
    }
    res.json({ timezone: TZ, summary: { revenue: revenue.all, todayRevenue: revenue.today, customers: customerCounts.all, orders: orderCounts.all, reservations: reservationCounts.all, complaints: Object.fromEntries(complaints).all }, revenue, customers: customerCounts, orders: { periods: orderCounts, statuses: await statuses(orders, ['completed', 'pending', 'cancelled', 'pickup', 'delivery']) }, reservations: { periods: reservationCounts, statuses: await statuses(reservations, ['confirmed', 'completed', 'cancelled']) }, delivery: { periods: delivered, statuses: deliveryStatus }, complaints: { periods: Object.fromEntries(complaints), statuses: Object.fromEntries(complaintStatuses) }, catering: Object.fromEntries(catering), menu: { periods: menu, bestSelling } });
  } catch (error) { next(error); }
});

export default router;
