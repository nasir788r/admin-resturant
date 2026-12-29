import pool from '../config/db.js';

export const cookieName = 'zaykaos_admin_session';
export function sessionId(req) {
  const part = (req.headers.cookie || '').split(';').map((item) => item.trim()).find((item) => item.startsWith(`${cookieName}=`));
  const value = part?.slice(cookieName.length + 1);
  return /^[0-9a-f-]{36}$/i.test(value || '') ? value : null;
}
export async function requireRestaurantSession(req, res, next) {
  try {
    const id = sessionId(req);
    if (!id) return res.status(401).json({ success: false, message: 'Please sign in.' });
    const result = await pool.query(`SELECT u.id,u.full_name AS name,u.email,u.role,r.permissions
      FROM admin_sessions s JOIN admin_users u ON u.id=s.admin_user_id
      JOIN staff_roles r ON r.role_key=u.role
      WHERE s.id=$1 AND s.expires_at>now() AND u.is_active=true`, [id]);
    if (!result.rows[0]) return res.status(401).json({ success: false, message: 'Session expired. Please sign in.' });
    req.authUser = result.rows[0];
    next();
  } catch (error) { next(error); }
}
