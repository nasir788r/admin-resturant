import express from 'express';
import pool from '../config/db.js';
import { hasPermission } from '../auth/permissions.js';
import { supportsAudit, writeAuditEntry } from '../db/audit.js';
import { getPublicSchema, isPublicColumn, quoteIdentifier, resolveResource } from '../db/schema.js';

const router = express.Router();
const firstColumn = (columns, names) => names.find((name) => columns.some((column) => column.column_name === name));

const publicRow = (row, resource) => Object.fromEntries(
  Object.entries(row).filter(([key]) => isPublicColumn(key))
);

const canConfirmPayments = (user) => String(user?.role).toUpperCase() === 'ADMIN' ||
  hasPermission(user?.permissions, 'payments', 'manage');

router.post('/:id/confirm', async (req, res, next) => {
  try {
    if (!canConfirmPayments(req.authUser)) {
      return res.status(403).json({ message: 'Only authorized administrators can confirm payments.' });
    }
    const schema = await getPublicSchema();
    const payment = await resolveResource('payments', schema);
    const id = payment?.primaryKey?.length === 1 ? payment.primaryKey[0] : null;
    const status = payment && firstColumn(payment.columns, ['status', 'payment_status']);
    if (!payment || !id || !status) {
      return res.status(409).json({ message: 'The payment table does not support confirmation.' });
    }
    const statusColumn = payment.columns.find((column) => column.column_name === status);
    const confirmed = statusColumn.enum_values.find((value) => value.toLowerCase() === 'confirmed') || 'confirmed';
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query(
        `UPDATE ${quoteIdentifier(payment.tableName)}
         SET ${quoteIdentifier(status)} = $1
         WHERE ${quoteIdentifier(id)} = $2 AND lower(${quoteIdentifier(status)}::text) = 'pending'
         RETURNING *`,
        [confirmed, req.params.id]
      );
      if (!updated.rowCount) {
        const existing = await client.query(
          `SELECT ${quoteIdentifier(status)} FROM ${quoteIdentifier(payment.tableName)} WHERE ${quoteIdentifier(id)} = $1`,
          [req.params.id]
        );
        await client.query('ROLLBACK');
        return res.status(existing.rowCount ? 409 : 404).json({
          message: existing.rowCount ? 'Only pending payments can be confirmed.' : 'Payment not found.',
        });
      }
      if (supportsAudit(schema)) {
        await writeAuditEntry(client, schema, {
          actor: req.authUser,
          action: 'confirmed payment',
          description: 'Confirmed a pending payment.',
          resource: 'payments',
          recordId: req.params.id,
          ipAddress: req.ip || req.socket.remoteAddress || null,
        });
      }
      await client.query('COMMIT');
      return res.json({ data: publicRow(updated.rows[0], payment) });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    return next(error);
  }
});

export default router;
