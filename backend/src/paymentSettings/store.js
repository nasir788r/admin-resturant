import pool from '../config/db.js';

const fields = `id, method, account_title AS "accountTitle", account_number AS "accountNumber",
 bank_name AS "bankName", iban, CASE WHEN qr_image IS NOT NULL THEN '/api/payment-settings/' || id || '/qr-code' ELSE NULL END AS "qrCodeUrl",
 instructions, is_enabled AS "isEnabled", updated_at AS "updatedAt"`;

export async function listSettings(enabledOnly = false) {
  const result = await pool.query(`SELECT ${fields} FROM admin_payment_settings ${enabledOnly ? 'WHERE is_enabled' : ''} ORDER BY method`);
  return result.rows;
}

export async function changeSetting(id, actor, action, assignments, values) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(`UPDATE admin_payment_settings SET ${assignments}, updated_at = NOW() WHERE id = $1 RETURNING ${fields}`, [id, ...values]);
    if (result.rowCount) await client.query('INSERT INTO payment_settings_audit (actor_id, setting_id, action) VALUES ($1, $2, $3)', [actor, id, action]);
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
