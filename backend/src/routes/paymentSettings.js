import express from 'express';
import pool from '../config/db.js';
import { listSettings } from '../paymentSettings/store.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store').json({ data: await listSettings(true) });
  } catch (error) {
    next(error);
  }
});

router.get('/:id/qr-code', async (req, res, next) => {
  try {
    const result = await pool.query('SELECT qr_image, qr_mime FROM admin_payment_settings WHERE id = $1', [req.params.id]);
    const row = result.rows[0];
    if (!row?.qr_image) return res.sendStatus(404);
    return res.set('Cache-Control', 'no-store').set('X-Content-Type-Options', 'nosniff').type(row.qr_mime).send(row.qr_image);
  } catch (error) { return next(error); }
});

export default router;
