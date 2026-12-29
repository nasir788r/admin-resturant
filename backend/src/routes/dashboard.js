import express from 'express';
import pool from '../config/db.js';
import { getPublicSchema, quoteIdentifier, resolveResource } from '../db/schema.js';

const router = express.Router();
const firstColumn = (columns, names) => names.find((name) => columns.some((column) => column.column_name === name));

const countRows = async (resource, condition = '', values = []) => {
  if (!resource) return 0;
  const result = await pool.query(
    `SELECT COUNT(*)::int AS count FROM ${quoteIdentifier(resource.tableName)} ${condition}`,
    values
  );
  return result.rows[0].count;
};

router.get('/overview', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const [orders, reservations, customers, payments] = await Promise.all([
      resolveResource('orders', schema),
      resolveResource('reservations', schema),
      resolveResource('customers', schema),
      resolveResource('payments', schema),
    ]);

    const dashboardResources = { orders, reservations, customers, payments };
    const customerRoleCondition = customers?.tableName === 'User' &&
      customers.columns.some((column) => column.column_name === 'role')
      ? `WHERE lower(${quoteIdentifier('role')}::text) = 'customer'`
      : '';
    const result = {
      orders: { total: await countRows(orders), today: 0, pending: 0, recent: [] },
      reservations: { total: await countRows(reservations), today: 0, pending: 0, recent: [] },
      customers: { total: await countRows(customers, customerRoleCondition) },
      payments: { pending: 0, revenue: 0, todayRevenue: 0, threeDayRevenue: 0, sevenDayRevenue: 0, dailyRevenue: [] },
      schema: {
        available: [...schema.keys()],
        missing: Object.entries(dashboardResources).filter(([, resource]) => !resource).map(([name]) => name),
      },
    };

    result.operations = { new: 0, confirmed: 0, preparing: 0, ready: 0, out_for_delivery: 0, delivered: 0, cancelled: 0, availableTables: 0, occupiedTables: 0, pendingComplaints: 0, inProgressComplaints: 0, resolvedToday: 0 };

    const todayColumn = orders && firstColumn(orders.columns, ['createdAt', 'created_at', 'created_on', 'order_date']);
    const orderStatus = orders && firstColumn(orders.columns, ['status', 'order_status']);
    if (orders && todayColumn) {
      result.orders.today = await countRows(orders, `WHERE ${quoteIdentifier(todayColumn)}::date = CURRENT_DATE`);
    }
    if (orders && orderStatus) {
      result.orders.pending = await countRows(orders, `WHERE lower(${quoteIdentifier(orderStatus)}::text) IN ('pending', 'new')`);
      const statusRows = await pool.query(`SELECT lower(${quoteIdentifier(orderStatus)}::text) AS status, COUNT(*)::int AS count FROM ${quoteIdentifier(orders.tableName)} GROUP BY lower(${quoteIdentifier(orderStatus)}::text)`);
      for (const row of statusRows.rows) result.operations[row.status] = row.count;
      result.orders.active = statusRows.rows.filter((row) => !['delivered', 'cancelled'].includes(row.status)).reduce((sum, row) => sum + row.count, 0);
    }

    const tables = await resolveResource('tables', schema);
    if (tables) {
      const tableStatus = firstColumn(tables.columns, ['status']);
      const available = firstColumn(tables.columns, ['isAvailable', 'is_available', 'available']);
      if (tableStatus) {
        result.operations.availableTables = await countRows(tables, `WHERE lower(${quoteIdentifier(tableStatus)}::text) IN ('available', 'open')`);
        result.operations.occupiedTables = await countRows(tables, `WHERE lower(${quoteIdentifier(tableStatus)}::text) = 'occupied'`);
      } else if (available) {
        result.operations.availableTables = await countRows(tables, `WHERE ${quoteIdentifier(available)} = true`);
        result.operations.occupiedTables = await countRows(tables, `WHERE ${quoteIdentifier(available)} = false`);
      }
    }
    const complaintStats = await pool.query(`SELECT COUNT(*) FILTER (WHERE status='pending')::int AS pending, COUNT(*) FILTER (WHERE status='in_progress')::int AS in_progress, COUNT(*) FILTER (WHERE status='resolved' AND (resolved_at AT TIME ZONE 'Asia/Karachi')::date=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date)::int AS resolved_today FROM customer_complaints WHERE archived_at IS NULL`).catch((error) => error.code === '42P01' ? { rows: [{ pending: 0, in_progress: 0, resolved_today: 0 }] } : Promise.reject(error));
    result.operations.pendingComplaints = complaintStats.rows[0].pending;
    result.operations.inProgressComplaints = complaintStats.rows[0].in_progress;
    result.operations.resolvedToday = complaintStats.rows[0].resolved_today;

    const reservationDate = reservations && firstColumn(reservations.columns, ['date', 'reservation_date', 'booking_date', 'createdAt', 'created_at', 'created_on']);
    const reservationStatus = reservations && firstColumn(reservations.columns, ['status', 'reservation_status']);
    if (reservations && reservationDate) {
      result.reservations.today = await countRows(reservations, `WHERE ${quoteIdentifier(reservationDate)}::date = CURRENT_DATE`);
    }
    if (reservations && reservationStatus) {
      result.reservations.pending = await countRows(reservations, `WHERE lower(${quoteIdentifier(reservationStatus)}::text) IN ('pending', 'new')`);
    }

    if (payments) {
      const paymentStatus = firstColumn(payments.columns, ['status', 'payment_status']);
      const amount = firstColumn(payments.columns, ['amount', 'total_amount', 'amount_paid']);
      const paymentDate = firstColumn(payments.columns, ['paidAt', 'paid_at', 'paymentDate', 'payment_date', 'createdAt', 'created_at']);
      if (paymentStatus) {
        result.payments.pending = await countRows(payments, `WHERE lower(${quoteIdentifier(paymentStatus)}::text) = 'pending'`);
      }
      if (paymentStatus && amount) {
        const total = await pool.query(
          `SELECT COALESCE(SUM(${quoteIdentifier(amount)}), 0)::numeric AS amount FROM ${quoteIdentifier(payments.tableName)} WHERE lower(${quoteIdentifier(paymentStatus)}::text) = 'confirmed'`
        );
        result.payments.revenue = Number(total.rows[0].amount);
        if (paymentDate) {
          const today = await pool.query(
          `SELECT COALESCE(SUM(${quoteIdentifier(amount)}), 0)::numeric AS amount FROM ${quoteIdentifier(payments.tableName)} WHERE lower(${quoteIdentifier(paymentStatus)}::text) = 'confirmed' AND ${quoteIdentifier(paymentDate)}::date = CURRENT_DATE`
          );
          result.payments.todayRevenue = Number(today.rows[0].amount);
          const periods = await pool.query(
            `SELECT COALESCE(SUM(${quoteIdentifier(amount)}) FILTER (WHERE ${quoteIdentifier(paymentDate)} >= CURRENT_DATE - INTERVAL '2 days'),0)::numeric AS three_days, COALESCE(SUM(${quoteIdentifier(amount)}) FILTER (WHERE ${quoteIdentifier(paymentDate)} >= CURRENT_DATE - INTERVAL '6 days'),0)::numeric AS seven_days FROM ${quoteIdentifier(payments.tableName)} WHERE lower(${quoteIdentifier(paymentStatus)}::text) = 'confirmed'`
          );
          result.payments.threeDayRevenue = Number(periods.rows[0].three_days);
          result.payments.sevenDayRevenue = Number(periods.rows[0].seven_days);
          const sales = await pool.query(
            `SELECT ${quoteIdentifier(paymentDate)}::date AS date, COALESCE(SUM(${quoteIdentifier(amount)}), 0)::numeric AS amount FROM ${quoteIdentifier(payments.tableName)} WHERE lower(${quoteIdentifier(paymentStatus)}::text) = 'confirmed' AND ${quoteIdentifier(paymentDate)} >= CURRENT_DATE - INTERVAL '6 days' GROUP BY ${quoteIdentifier(paymentDate)}::date ORDER BY date`
          );
          result.payments.dailyRevenue = sales.rows.map((row) => ({ date: row.date, amount: Number(row.amount) }));
        }
      }
    }

    const cateringPayments = await pool.query(`
      SELECT COALESCE(SUM(amount) FILTER (WHERE status = 'confirmed'), 0)::numeric AS amount
      FROM catering_event_payments
    `).catch((error) => error.code === '42P01' ? { rows: [{ amount: 0 }] } : Promise.reject(error));
    result.payments.cateringRevenue = Number(cateringPayments.rows[0].amount);
    result.payments.revenue += result.payments.cateringRevenue;

    for (const [resourceName, resource] of [['orders', orders], ['reservations', reservations]]) {
      if (!resource) continue;
      const idColumn = resource.primaryKey[0] || firstColumn(resource.columns, ['id']);
      const dateColumn = firstColumn(resource.columns, ['createdAt', 'created_at', 'created_on', 'date', 'reservation_date', 'booking_date']);
      if (!idColumn) continue;
      const recent = await pool.query(
        `SELECT * FROM ${quoteIdentifier(resource.tableName)} ORDER BY ${dateColumn ? quoteIdentifier(dateColumn) : quoteIdentifier(idColumn)} DESC LIMIT 5`
      );
      result[resourceName].recent = recent.rows.map((row) => Object.fromEntries(
        Object.entries(row)
          .filter(([column]) => !/password|secret|token|credential|card_number|cvv/i.test(column))
          .map(([column, value]) => {
            const metadata = resource.columns.find((item) => item.column_name === column);
            return [column, metadata?.enum_values.length && typeof value === 'string' ? value.toLowerCase() : value];
          })
      ));
    }
    return res.json(result);
  } catch (error) {
    return next(error);
  }
});

export default router;
