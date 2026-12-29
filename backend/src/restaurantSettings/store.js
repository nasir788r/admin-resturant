import pool from '../config/db.js';
import { calculateAvailability } from './availability.js';
import { validateSettings } from './validation.js';

const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const snake = (value) => value.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
const camel = (value) => value.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
export const groups = {
  status: ['operatingMode','showClosedPopup','closedTitle','closedMessage','closedUntil'],
  orders: ['onlineOrdersEnabled','minimumOrderAmount','maximumActiveOrders','preparationTimeMinutes','orderingUnavailableMessage'],
  pickup: ['pickupEnabled','pickupTimeMinutes','pickupUnavailableMessage'],
  delivery: ['deliveryEnabled','minimumDeliveryAmount','deliveryTimeMinutes','deliveryUnavailableMessage'],
  reservations: ['reservationsEnabled','minimumGuests','maximumGuests','advanceBookingDays','minimumDurationMinutes','maximumDurationMinutes','allowSameDayReservation','reservationUnavailableMessage'],
  'working-hours': ['workingHours'],
};
const fields = Object.values(groups).flat().filter((key) => key !== 'workingHours');

export async function readSettings(client = pool) {
  const settings = await client.query('SELECT * FROM restaurant_settings WHERE id=true');
  if (!settings.rows[0]) throw new Error('Restaurant settings record is missing.');
  const hours = await client.query("SELECT weekday,is_open,to_char(opening_time,'HH24:MI') AS opening_time,to_char(closing_time,'HH24:MI') AS closing_time FROM restaurant_working_hours ORDER BY weekday");
  if (hours.rowCount !== 7) throw new Error('Restaurant working hours are incomplete.');
  const record = Object.fromEntries(Object.entries(settings.rows[0]).filter(([key]) => key !== 'id').map(([key,value]) => [camel(key), key === 'minimum_order_amount' || key === 'minimum_delivery_amount' ? Number(value) : value]));
  record.workingHours = hours.rows.map((row) => ({ day: days[row.weekday], isOpen: row.is_open, openingTime: row.opening_time, closingTime: row.closing_time }));
  const active = await client.query(`SELECT COUNT(*)::int AS count FROM "Order" WHERE lower(status::text) NOT IN ('delivered','completed','cancelled')`);
  return { ...record, ...calculateAvailability(record, active.rows[0].count), nextOpeningAt: null, timezone: 'Asia/Karachi' };
}

export async function updateSettings(body, group) {
  const keys = group ? groups[group] : [...fields, 'workingHours'];
  if (!keys || !body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !keys.includes(key))) throw Object.assign(new Error('Unsupported settings fields.'), { status: 400 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM restaurant_settings WHERE id=true FOR UPDATE');
    const current = await readSettings(client);
    const merged = { ...current, ...body };
    validateSettings(merged);
    const changed = fields.filter((key) => Object.hasOwn(body, key));
    if (changed.length) await client.query(`UPDATE restaurant_settings SET ${changed.map((key,index) => `${snake(key)}=$${index+1}`).join(',')},updated_at=now() WHERE id=true`, changed.map((key) => body[key]));
    if (Object.hasOwn(body, 'workingHours')) {
      for (const row of body.workingHours) await client.query('UPDATE restaurant_working_hours SET is_open=$1,opening_time=$2,closing_time=$3 WHERE weekday=$4', [row.isOpen,row.openingTime,row.closingTime,days.indexOf(row.day)]);
      const open = body.workingHours.filter((row) => row.isOpen);
      const first = open[0];
      await client.query('UPDATE website_contact SET working_days=$1,opening_time=$2,closing_time=$3,updated_at=now() WHERE id=true', [JSON.stringify(open.map((row) => row.day)),first?.openingTime || '',first?.closingTime || '']);
    }
    const result = await readSettings(client); await client.query('COMMIT'); return result;
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
