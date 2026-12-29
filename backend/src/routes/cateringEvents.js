import express from 'express';
import { randomUUID } from 'node:crypto';
import pool from '../config/db.js';
import { hasPermission } from '../auth/permissions.js';

const router = express.Router();
const statuses = new Set(['pending', 'confirmed', 'completed', 'cancelled']);
const methods = new Set(['cash', 'bank_transfer', 'easypaisa', 'jazzcash', 'other']);
const allowed = (req, action) => String(req.authUser?.role).toUpperCase() === 'ADMIN' || hasPermission(req.authUser?.permissions, 'catering', action);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const money = (value, label) => { const number = Number(value); if (!Number.isFinite(number) || number < 0) throw fail(`${label} must be a valid positive amount.`); return number; };
const bookingCode = () => `CE-${new Date().getFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`;
const summary = (row) => ({ ...row, total_amount: Number(row.total_amount), received_payment: Number(row.received_payment || 0), remaining_payment: Math.max(0, Number(row.total_amount) - Number(row.received_payment || 0)) });
const queryBookings = `SELECT b.*, COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'confirmed'), 0) AS received_payment
  FROM catering_event_bookings b LEFT JOIN catering_event_payments p ON p.booking_id = b.id
  WHERE b.archived_at IS NULL GROUP BY b.id`;

router.use((req, res, next) => allowed(req, 'view') ? next() : next(fail('You do not have access to catering bookings.', 403)));
router.get('/stats', async (req, res, next) => { try {
  const result = await pool.query(`${queryBookings}`); const rows = result.rows.map(summary);
  const count = (status) => rows.filter((row) => row.status === status).length;
  res.json({ totalBookings: rows.length, pendingBookings: count('pending'), confirmedBookings: count('confirmed'), completedBookings: count('completed'), totalReceived: rows.reduce((sum, row) => sum + row.received_payment, 0), remainingPayments: rows.reduce((sum, row) => sum + row.remaining_payment, 0) });
} catch (error) { next(error); } });
router.get('/', async (req, res, next) => { try {
  const result = await pool.query(`${queryBookings} ORDER BY b.event_date DESC, b.created_at DESC`);
  const search = String(req.query.q || '').toLowerCase(); const rows = result.rows.map(summary).filter((row) => !search || [row.booking_code, row.customer_name, row.phone].some((value) => String(value).toLowerCase().includes(search)))
    .filter((row) => !req.query.service || row.service_type === req.query.service).filter((row) => !req.query.status || row.status === req.query.status).filter((row) => !req.query.date || String(row.event_date).slice(0, 10) === req.query.date);
  res.json({ data: rows });
} catch (error) { next(error); } });
router.get('/:id', async (req, res, next) => { try {
  const result = await pool.query(`${queryBookings} HAVING b.id = $1`, [req.params.id]); if (!result.rowCount) throw fail('Booking not found.', 404);
  const payments = await pool.query('SELECT * FROM catering_event_payments WHERE booking_id = $1 ORDER BY payment_at DESC', [req.params.id]);
  res.json({ data: { ...summary(result.rows[0]), payments: payments.rows.map((row) => ({ ...row, amount: Number(row.amount) })) } });
} catch (error) { next(error); } });
router.post('/', async (req, res, next) => { try {
  if (!allowed(req, 'create')) throw fail('You cannot create bookings.', 403); const body = req.body || [];
  if (!body.customerName?.trim() || !body.phone?.trim() || !body.eventDate || !body.eventType || !body.eventLocation?.trim()) throw fail('Complete the required customer and event details.');
  if (!['catering', 'event'].includes(body.serviceType) || !Number.isInteger(Number(body.guestCount)) || Number(body.guestCount) < 1) throw fail('Service type and guest count are invalid.');
  const total = money(body.totalAmount, 'Total amount'); const extra = money(body.additionalCharges || 0, 'Additional charges'); const discount = money(body.discount || 0, 'Discount');
  const inserted = await pool.query(`INSERT INTO catering_event_bookings (id, booking_code, customer_name, phone, alternate_phone, customer_address, service_type, event_type, event_date, start_time, end_time, guest_count, event_location, menu_items, additional_services, decoration_requirements, special_instructions, additional_charges, discount, total_amount, payment_method, status, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING *`, [randomUUID(), bookingCode(), body.customerName.trim(), body.phone.trim(), body.alternatePhone || null, body.customerAddress || null, body.serviceType, body.eventType, body.eventDate, body.startTime || null, body.endTime || null, Number(body.guestCount), body.eventLocation.trim(), JSON.stringify(body.menuItems || []), body.additionalServices || null, body.decorationRequirements || null, body.specialInstructions || null, extra, discount, total, body.paymentMethod || null, body.status || 'pending', body.notes || null]);
  res.status(201).json({ data: summary(inserted.rows[0]) });
} catch (error) { next(error); } });
router.patch('/:id', async (req, res, next) => { try {
  if (!allowed(req, 'edit')) throw fail('You cannot edit bookings.', 403); const body = req.body || {}; const current = await pool.query('SELECT COALESCE(SUM(amount) FILTER (WHERE status = \'confirmed\'), 0) AS paid FROM catering_event_payments WHERE booking_id = $1', [req.params.id]);
  if (body.totalAmount !== undefined && money(body.totalAmount, 'Total amount') < Number(current.rows[0].paid)) throw fail('Total amount cannot be lower than confirmed payments.');
  const fields = { customerName: 'customer_name', phone: 'phone', alternatePhone: 'alternate_phone', customerAddress: 'customer_address', serviceType: 'service_type', eventType: 'event_type', eventDate: 'event_date', startTime: 'start_time', endTime: 'end_time', guestCount: 'guest_count', eventLocation: 'event_location', menuItems: 'menu_items', additionalServices: 'additional_services', decorationRequirements: 'decoration_requirements', specialInstructions: 'special_instructions', additionalCharges: 'additional_charges', discount: 'discount', totalAmount: 'total_amount', paymentMethod: 'payment_method', notes: 'notes' }; const entries = Object.entries(fields).filter(([key]) => body[key] !== undefined);
  if (!entries.length) throw fail('Provide a booking field to update.'); const values = entries.map(([key]) => key === 'menuItems' ? JSON.stringify(body[key]) : body[key]); const set = entries.map(([, column], index) => `${column} = $${index + 1}`).join(', ');
  const result = await pool.query(`UPDATE catering_event_bookings SET ${set}, updated_at = NOW() WHERE id = $${values.length + 1} AND archived_at IS NULL RETURNING *`, [...values, req.params.id]); if (!result.rowCount) throw fail('Booking not found.', 404); res.json({ data: summary(result.rows[0]) });
} catch (error) { next(error); } });
router.patch('/:id/status', async (req, res, next) => { try { if (!allowed(req, 'edit')) throw fail('You cannot update status.', 403); if (!statuses.has(req.body?.status)) throw fail('Unsupported booking status.'); const result = await pool.query('UPDATE catering_event_bookings SET status = $1, updated_at = NOW() WHERE id = $2 AND archived_at IS NULL RETURNING *', [req.body.status, req.params.id]); if (!result.rowCount) throw fail('Booking not found.', 404); res.json({ data: result.rows[0] }); } catch (error) { next(error); } });
router.get('/:id/payments', async (req, res, next) => { try { const result = await pool.query('SELECT * FROM catering_event_payments WHERE booking_id = $1 ORDER BY payment_at DESC', [req.params.id]); res.json({ data: result.rows.map((row) => ({ ...row, amount: Number(row.amount) })) }); } catch (error) { next(error); } });
router.post('/:id/payments', async (req, res, next) => { try { if (!allowed(req, 'edit')) throw fail('You cannot record payments.', 403); const amount = money(req.body?.amount, 'Payment amount'); if (!methods.has(req.body?.method)) throw fail('Select a valid payment method.'); const booking = await pool.query(`${queryBookings} HAVING b.id = $1`, [req.params.id]); if (!booking.rowCount) throw fail('Booking not found.', 404); if (amount > summary(booking.rows[0]).remaining_payment) throw fail('Payment cannot exceed the remaining balance.'); const result = await pool.query('INSERT INTO catering_event_payments (id, booking_id, amount, method, transaction_reference, payment_at, notes) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *', [randomUUID(), req.params.id, amount, req.body.method, req.body.transactionReference || null, req.body.paymentAt || new Date(), req.body.notes || null]); res.status(201).json({ data: { ...result.rows[0], amount: Number(result.rows[0].amount) } }); } catch (error) { next(error); } });
router.patch('/:id/payments/:paymentId/confirm', async (req, res, next) => { const client = await pool.connect(); try { if (!allowed(req, 'manage')) throw fail('You cannot confirm payments.', 403); await client.query('BEGIN'); const payment = await client.query('SELECT * FROM catering_event_payments WHERE id = $1 AND booking_id = $2 FOR UPDATE', [req.params.paymentId, req.params.id]); if (!payment.rowCount) throw fail('Payment not found.', 404); if (payment.rows[0].status !== 'pending') throw fail('Only pending payments can be confirmed.', 409); const totals = await client.query('SELECT b.total_amount, COALESCE(SUM(p.amount) FILTER (WHERE p.status = \'confirmed\'),0) AS paid FROM catering_event_bookings b LEFT JOIN catering_event_payments p ON p.booking_id=b.id WHERE b.id=$1 GROUP BY b.id FOR UPDATE', [req.params.id]); if (Number(totals.rows[0].paid) + Number(payment.rows[0].amount) > Number(totals.rows[0].total_amount)) throw fail('Payment exceeds remaining balance.', 409); const result = await client.query('UPDATE catering_event_payments SET status=\'confirmed\', confirmed_at=NOW() WHERE id=$1 RETURNING *', [req.params.paymentId]); await client.query('COMMIT'); res.json({ data: { ...result.rows[0], amount: Number(result.rows[0].amount) } }); } catch (error) { await client.query('ROLLBACK').catch(() => {}); next(error); } finally { client.release(); } });
router.delete('/:id', async (req, res, next) => { try { if (!allowed(req, 'delete')) throw fail('You cannot delete bookings.', 403); const result = await pool.query('UPDATE catering_event_bookings SET archived_at = NOW(), updated_at = NOW() WHERE id = $1 AND archived_at IS NULL RETURNING id', [req.params.id]); if (!result.rowCount) throw fail('Booking not found.', 404); res.json({ data: { archived: true } }); } catch (error) { next(error); } });
export default router;
