import express from 'express';
import pool from '../config/db.js';
import { getPublicSchema, quoteIdentifier, resolveResource } from '../db/schema.js';

const router = express.Router();
const first = (columns, names) => names.find((name) => columns.some((column) => column.column_name === name));
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

router.post('/orders/:id/delivery-confirmation', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const accountId = req.get('x-customer-id'); if (!accountId) throw fail('Customer authentication is required.', 401);
    const schema = await getPublicSchema(); const order = await resolveResource('orders', schema); const key = order?.primaryKey[0]; const owner = order && first(order.columns, ['userId', 'user_id', 'customer_id']); const status = order && first(order.columns, ['status', 'order_status']);
    if (!order || !key || !owner || !status) throw fail('Customer delivery confirmation is unavailable.', 409);
    await client.query('BEGIN'); const owns = await client.query(`SELECT 1 FROM ${quoteIdentifier(order.tableName)} WHERE ${quoteIdentifier(key)}::text=$1 AND ${quoteIdentifier(owner)}::text=$2 FOR UPDATE`, [req.params.id, accountId]); if (!owns.rowCount) throw fail('Order not found.', 404);
    const dispatch = await client.query("SELECT * FROM delivery_dispatches WHERE order_id=$1 FOR UPDATE", [req.params.id]); if (!dispatch.rowCount) throw fail('Delivery dispatch not found.', 409); if (dispatch.rows[0].status === 'delivered') { await client.query('COMMIT'); return res.json({ data: { status: 'delivered', alreadyConfirmed: true } }); }
    if (dispatch.rows[0].status !== 'out_for_delivery') throw fail('This delivery cannot be confirmed yet.', 409);
    await client.query("UPDATE delivery_dispatches SET status='delivered',delivered_at=NOW(),confirmation_source='CUSTOMER',confirmed_by_account_id=$1,updated_at=NOW() WHERE order_id=$2", [accountId, req.params.id]); await client.query("UPDATE delivery_riders SET availability='available',updated_at=NOW() WHERE id=$1", [dispatch.rows[0].rider_id]); await client.query(`UPDATE ${quoteIdentifier(order.tableName)} SET ${quoteIdentifier(status)}='delivered' WHERE ${quoteIdentifier(key)}::text=$1`, [req.params.id]); await client.query('COMMIT'); res.json({ data: { status: 'delivered', confirmationSource: 'CUSTOMER' } });
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); next(error); } finally { client.release(); }
});
export default router;
