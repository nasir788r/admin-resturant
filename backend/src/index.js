import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import { fileURLToPath } from 'node:url';
import './config/env.js';
import pool from './config/db.js';
import dashboardRoutes from './routes/dashboard.js';
import notificationsRoutes from './routes/notifications.js';
import paymentsRoutes from './routes/payments.js';
import paymentSettingsRoutes from './routes/paymentSettings.js';
import adminPaymentSettingsRoutes from './routes/adminPaymentSettings.js';
import cateringEventsRoutes from './routes/cateringEvents.js';
import deliveryManagementRoutes from './routes/deliveryManagement.js';
import customerDeliveryConfirmationRoutes from './routes/customerDeliveryConfirmation.js';
import complaintsRoutes from './routes/complaints.js';
import reportsRoutes from './routes/reports.js';
import websiteManagementRoutes from './routes/websiteManagement.js';
import websitePublicRoutes from './routes/websitePublic.js';
import { publicSettings, adminSettings } from './routes/restaurantSettings.js';
import adminAuthRoutes from './routes/adminAuth.js';
import { requireRestaurantSession } from './middleware/restaurantSession.js';
import roleRoutes from './routes/roles.js';
import resourceRoutes from './routes/resources.js';
import staffRoutes from './routes/staff.js';
import { attachDefaultAdmin } from './middleware/adminAuth.js';

const app = express();
const PORT = Number(process.env.PORT);
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5174';
const allowedOrigins = new Set([new URL(CLIENT_URL).origin]);
if (process.env.USER_CLIENT_URL) allowedOrigins.add(new URL(process.env.USER_CLIENT_URL).origin);
if (process.env.NODE_ENV !== 'production') {
  allowedOrigins.add('http://localhost:5175');
  allowedOrigins.add('http://127.0.0.1:5175');
  allowedOrigins.add('http://localhost:5174');
  allowedOrigins.add('http://127.0.0.1:5174');
  allowedOrigins.add('http://localhost:5173');
  allowedOrigins.add('http://127.0.0.1:5173');
}

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('Set a valid PORT in backend/.env.');
}

app.disable('x-powered-by');
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS.'));
  },
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ok', database: 'connected' });
  } catch {
    return res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
});

app.use('/api/payment-settings', paymentSettingsRoutes);
app.use('/api/customer', customerDeliveryConfirmationRoutes);
app.use('/api/website', websitePublicRoutes);
app.use('/api/restaurant-settings', publicSettings);
app.use('/api/admin/auth', adminAuthRoutes);
app.use('/api/admin/restaurant-settings', requireRestaurantSession, (req,res,next) => {
  if (!['GET','HEAD'].includes(req.method) && !allowedOrigins.has(req.get('origin'))) return res.status(403).json({success:false,message:'Invalid request origin.'});
  return next();
}, adminSettings);
app.use('/api', attachDefaultAdmin);
app.use('/api/admin/payment-settings', (req, res, next) => {
  if (!['GET', 'HEAD'].includes(req.method) && !allowedOrigins.has(req.get('origin'))) {
    return res.status(403).json({ message: 'Invalid request origin.' });
  }
  return next();
}, adminPaymentSettingsRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/admin/website', websiteManagementRoutes);
app.use('/api/admin/catering-events', cateringEventsRoutes);
app.use('/api/admin/delivery-management', deliveryManagementRoutes);
app.use('/api/admin/complaints', complaintsRoutes);
app.use('/api/complaints', complaintsRoutes);
app.use('/api', resourceRoutes);

app.use((req, res) => {
  res.status(404).json({ message: 'API route not found.' });
});

app.use((error, req, res, next) => {
  console.error('API error:', error.message);
  const isDatabaseUnavailable = ['28P01', '3D000'].includes(error.code) || String(error.code || '').startsWith('08');
  const status = Number.isInteger(error.status) ? error.status : isDatabaseUnavailable ? 503 : 500;
  const message = status >= 500
    ? isDatabaseUnavailable ? 'Database unavailable. Check the existing database connection configuration.' : 'The request could not be completed.'
    : error.message;
  return res.status(status).json({ message });
});

export default app;

const executedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (executedDirectly) {
  app.listen(PORT, async () => {
    console.log(`ZaykaOS admin API listening on port ${PORT}`);
    try {
      await pool.query('SELECT 1');
      console.log('✅ PostgreSQL Database Connected Successfully!');
    } catch (error) {
      console.error('Database connection failed:', error.code || error.message);
      return;
    }
  });
}
