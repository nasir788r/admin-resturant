import express from 'express';
import { changeSetting, listSettings } from '../paymentSettings/store.js';
import { parseImage, validateSettings } from '../paymentSettings/validation.js';

const router = express.Router();
router.use((req, res, next) => {
  if (req.authUser?.role !== 'ADMIN') return res.status(403).json({ message: 'Administrator access required.' });
  req.paymentAdmin = String(req.authUser.id ?? req.authUser.email);
  return next();
});
router.get('/', async (req, res, next) => {
  try { res.set('Cache-Control', 'no-store').json({ data: await listSettings() }); }
  catch (error) { next(error); }
});
router.put('/:id', async (req, res, next) => {
  try {
    if (!validateSettings(req.body || {})) return res.status(400).json({ message: 'Invalid payment details.' });
    const b = req.body;
    const row = await changeSetting(req.params.id, req.paymentAdmin, 'updated',
      'account_title=$2, account_number=$3, bank_name=$4, iban=$5, instructions=$6, is_enabled=$7',
      [b.accountTitle.trim(), b.accountNumber.trim(), b.bankName.trim(), b.iban.trim(), b.instructions.trim(), b.isEnabled]);
    return row ? res.json({ data: row }) : res.sendStatus(404);
  } catch (error) { return next(error); }
});
router.post('/:id/qr-code', async (req, res, next) => {
  try {
    const image = parseImage(req.body?.image);
    if (!image) return res.status(400).json({ message: 'Upload a PNG or JPEG image under 500 KB.' });
    const row = await changeSetting(req.params.id, req.paymentAdmin, 'uploaded QR code', 'qr_image=$2, qr_mime=$3', [image.data, image.mime]);
    return row ? res.json({ data: row }) : res.sendStatus(404);
  } catch (error) { return next(error); }
});
router.delete('/:id/qr-code', async (req, res, next) => {
  try {
    const row = await changeSetting(req.params.id, req.paymentAdmin, 'removed QR code', 'qr_image=NULL, qr_mime=NULL', []);
    return row ? res.json({ data: row }) : res.sendStatus(404);
  } catch (error) { return next(error); }
});
export default router;
