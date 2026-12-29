import express from 'express';
import pool from '../config/db.js';
import { hashPassword, validatePassword } from '../auth/passwords.js';
import { permissionsAreSubset } from '../auth/permissions.js';
import { recordAdminActivity } from '../db/activity.js';

const router = express.Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^[+0-9()\-\s]{6,24}$/;

const withTransaction = async (callback) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

const staffId = (value) => {
  if (!/^\d+$/.test(String(value))) return null;
  return String(value);
};

const emailValue = (value) => {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && emailPattern.test(email) ? email : null;
};

const nameValue = (value) => {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name.length >= 2 && name.length <= 120 ? name : null;
};

const phoneValue = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value !== 'string') return undefined;
  const phone = value.trim();
  return !phone || (phonePattern.test(phone) && /[0-9]/.test(phone)) ? phone || null : undefined;
};

const avatarValue = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value !== 'string' || value.length > 2048) return undefined;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
};

const findAssignableRole = async (client, roleKey, actorPermissions) => {
  if (typeof roleKey !== 'string' || roleKey === 'ADMIN') return null;
  const result = await client.query(
    'SELECT role_key, name, permissions FROM staff_roles WHERE role_key = $1',
    [roleKey]
  );
  const role = result.rows[0];
  if (!role || !permissionsAreSubset(role.permissions, actorPermissions)) return null;
  return role;
};

const findStaff = async (client, id) => {
  const result = await client.query(`
    SELECT u.id, u.full_name, u.email, u.phone, u.avatar_url, u.role, r.name AS role_name,
           r.description AS role_description, r.permissions, u.is_active, u.created_at,
           u.last_login_at, u.updated_at
    FROM admin_users u
    JOIN staff_roles r ON r.role_key = u.role
    WHERE u.id = $1 AND u.role <> 'ADMIN'
    LIMIT 1
  `, [id]);
  return result.rows[0] || null;
};

const recordStaffAction = (client, req, { action, description, id, details = {} }) =>
  recordAdminActivity(client, {
    actor: req.authUser,
    action,
    description,
    resource: 'staff',
    recordId: id,
    ipAddress: req.ip || req.socket.remoteAddress || null,
    details,
  });

router.get('/summary', async (req, res, next) => {
  try {
    const [staff, roles] = await Promise.all([
      pool.query(`
        SELECT COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE is_active)::int AS active,
               COUNT(*) FILTER (WHERE NOT is_active)::int AS inactive
        FROM admin_users WHERE role <> 'ADMIN'
      `),
      pool.query('SELECT COUNT(*)::int AS total FROM staff_roles'),
    ]);
    return res.json({
      totalStaff: staff.rows[0].total,
      activeStaff: staff.rows[0].active,
      inactiveStaff: staff.rows[0].inactive,
      totalRoles: roles.rows[0].total,
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const values = [];
    const filters = ["u.role <> 'ADMIN'"];
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      values.push(`%${req.query.q.trim().slice(0, 100)}%`);
      filters.push(`(u.full_name ILIKE $${values.length} OR u.email ILIKE $${values.length} OR COALESCE(u.phone, '') ILIKE $${values.length})`);
    }
    if (typeof req.query.role === 'string' && req.query.role) {
      values.push(req.query.role);
      filters.push(`u.role = $${values.length}`);
    }
    if (req.query.status === 'active') filters.push('u.is_active = TRUE');
    if (req.query.status === 'inactive') filters.push('u.is_active = FALSE');

    const where = filters.join(' AND ');
    const count = await pool.query(
      `SELECT COUNT(*)::int AS total FROM admin_users u WHERE ${where}`,
      values
    );
    const result = await pool.query(`
      SELECT u.id, u.full_name, u.email, u.phone, u.avatar_url, u.role, r.name AS role_name,
             r.description AS role_description, r.permissions, u.is_active, u.created_at,
             u.last_login_at
      FROM admin_users u
      JOIN staff_roles r ON r.role_key = u.role
      WHERE ${where}
      ORDER BY u.created_at DESC, u.id DESC
      LIMIT 100
    `, values);
    return res.json({ data: result.rows, pagination: { total: count.rows[0].total, limit: 100 } });
  } catch (error) {
    return next(error);
  }
});

router.post('/', async (req, res, next) => {
  const body = req.body;
  const name = nameValue(body?.fullName);
  const email = emailValue(body?.email);
  const phone = phoneValue(body?.phone);
  const avatarUrl = avatarValue(body?.avatarUrl);
  if (!name || !email || phone === undefined || avatarUrl === undefined || typeof body?.isActive !== 'boolean') {
    return res.status(400).json({ message: 'Provide a valid name, email, optional phone and profile image, and account status.' });
  }
  if (typeof body.password !== 'string' || body.password !== body.confirmPassword) {
    return res.status(400).json({ message: 'Password confirmation does not match.' });
  }

  try {
    validatePassword(body.password);
    const passwordHash = await hashPassword(body.password);
    const result = await withTransaction(async (client) => {
      const role = await findAssignableRole(client, body.role, req.authUser.permissions);
      if (!role) {
        const error = new Error('Choose an existing role that does not grant permissions beyond your own.');
        error.status = 400;
        throw error;
      }
      const inserted = await client.query(`
        INSERT INTO admin_users (full_name, email, phone, avatar_url, password_hash, role, is_active)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, full_name, email, phone, avatar_url, role, is_active, created_at, last_login_at
      `, [name, email, phone, avatarUrl, passwordHash, role.role_key, body.isActive]);
      await recordStaffAction(client, req, {
        action: 'staff.created',
        description: `Created staff account for ${name}.`,
        id: inserted.rows[0].id,
        details: { role: role.role_key },
      });
      return { ...inserted.rows[0], role_name: role.name, permissions: role.permissions };
    });
    return res.status(201).json({ data: result });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: 'An account with that email already exists.' });
    return next(error);
  }
});

router.get('/:id/activities', async (req, res, next) => {
  const id = staffId(req.params.id);
  if (!id) return res.status(400).json({ message: 'A valid staff ID is required.' });
  try {
    const staff = await findStaff(pool, id);
    if (!staff) return res.status(404).json({ message: 'Staff member not found.' });
    const activities = await pool.query(`
      SELECT id, actor_name, actor_email, action, description, resource, record_id, ip_address, created_at
      FROM admin_activity_logs
      WHERE actor_id = $1
      ORDER BY created_at DESC
      LIMIT 10
    `, [id]);
    return res.json({ data: activities.rows });
  } catch (error) {
    return next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  const id = staffId(req.params.id);
  if (!id) return res.status(400).json({ message: 'A valid staff ID is required.' });
  try {
    const staff = await findStaff(pool, id);
    if (!staff) return res.status(404).json({ message: 'Staff member not found.' });
    const activities = await pool.query(`
      SELECT id, action, description, resource, record_id, ip_address, created_at
      FROM admin_activity_logs
      WHERE actor_id = $1
      ORDER BY created_at DESC
      LIMIT 10
    `, [id]);
    return res.json({ data: { ...staff, recentActivities: activities.rows } });
  } catch (error) {
    return next(error);
  }
});

router.patch('/:id', async (req, res, next) => {
  const id = staffId(req.params.id);
  if (!id) return res.status(400).json({ message: 'A valid staff ID is required.' });
  const body = req.body;
  const allowedFields = new Set(['fullName', 'email', 'phone', 'avatarUrl', 'role', 'isActive']);
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((field) => !allowedFields.has(field))) {
    return res.status(400).json({ message: 'The staff update contains unsupported fields.' });
  }
  const values = {};
  if (Object.hasOwn(body, 'fullName')) {
    values.fullName = nameValue(body.fullName);
    if (!values.fullName) return res.status(400).json({ message: 'Enter a valid full name.' });
  }
  if (Object.hasOwn(body, 'email')) {
    values.email = emailValue(body.email);
    if (!values.email) return res.status(400).json({ message: 'Enter a valid email address.' });
  }
  if (Object.hasOwn(body, 'phone')) {
    values.phone = phoneValue(body.phone);
    if (values.phone === undefined) return res.status(400).json({ message: 'Enter a valid phone number.' });
  }
  if (Object.hasOwn(body, 'avatarUrl')) {
    values.avatarUrl = avatarValue(body.avatarUrl);
    if (values.avatarUrl === undefined) return res.status(400).json({ message: 'Enter a valid HTTP or HTTPS profile image URL.' });
  }
  if (Object.hasOwn(body, 'isActive')) {
    if (typeof body.isActive !== 'boolean') return res.status(400).json({ message: 'Account status must be active or inactive.' });
    values.isActive = body.isActive;
  }
  if (Object.hasOwn(body, 'role')) values.role = body.role;
  if (!Object.keys(values).length) return res.status(400).json({ message: 'Provide at least one supported field.' });
  if (
    String(req.authUser.id) === id &&
    (Object.hasOwn(values, 'role') || Object.hasOwn(values, 'isActive'))
  ) return res.status(403).json({ message: 'You cannot change your own role or account status.' });

  try {
    const updated = await withTransaction(async (client) => {
      const current = await findStaff(client, id);
      if (!current) {
        const error = new Error('Staff member not found.');
        error.status = 404;
        throw error;
      }
      let role = { role_key: current.role, name: current.role_name, permissions: current.permissions };
      if (Object.hasOwn(values, 'role')) {
        role = await findAssignableRole(client, values.role, req.authUser.permissions);
        if (!role) {
          const error = new Error('Choose an existing role that does not grant permissions beyond your own.');
          error.status = 400;
          throw error;
        }
      }
      const columns = [];
      const parameters = [];
      const add = (column, value) => {
        parameters.push(value);
        columns.push(`${column} = $${parameters.length}`);
      };
      if (Object.hasOwn(values, 'fullName')) add('full_name', values.fullName);
      if (Object.hasOwn(values, 'email')) add('email', values.email);
      if (Object.hasOwn(values, 'phone')) add('phone', values.phone);
      if (Object.hasOwn(values, 'avatarUrl')) add('avatar_url', values.avatarUrl);
      if (Object.hasOwn(values, 'role')) add('role', role.role_key);
      if (Object.hasOwn(values, 'isActive')) add('is_active', values.isActive);
      columns.push('updated_at = NOW()');
      parameters.push(id);
      const result = await client.query(`
        UPDATE admin_users
        SET ${columns.join(', ')}
        WHERE id = $${parameters.length} AND role <> 'ADMIN'
        RETURNING id, full_name, email, phone, avatar_url, role, is_active, created_at, last_login_at
      `, parameters);
      if (!result.rows[0]) {
        const error = new Error('Staff member not found.');
        error.status = 404;
        throw error;
      }
      if (values.isActive === false || Object.hasOwn(values, 'role')) {
        await client.query('DELETE FROM admin_sessions WHERE admin_user_id = $1', [id]);
      }
      await recordStaffAction(client, req, {
        action: 'staff.updated',
        description: `Updated staff account for ${current.full_name || current.email}.`,
        id,
        details: { fields: Object.keys(values) },
      });
      return { ...result.rows[0], role_name: role.name, permissions: role.permissions };
    });
    return res.json({ data: updated });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: 'An account with that email already exists.' });
    return next(error);
  }
});

router.post('/:id/password', async (req, res, next) => {
  const id = staffId(req.params.id);
  if (!id) return res.status(400).json({ message: 'A valid staff ID is required.' });
  const password = req.body?.password;
  if (typeof password !== 'string' || password !== req.body?.confirmPassword) {
    return res.status(400).json({ message: 'Password confirmation does not match.' });
  }
  try {
    validatePassword(password);
    const passwordHash = await hashPassword(password);
    await withTransaction(async (client) => {
      const staff = await findStaff(client, id);
      if (!staff) {
        const error = new Error('Staff member not found.');
        error.status = 404;
        throw error;
      }
      await client.query(
        'UPDATE admin_users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
        [passwordHash, id]
      );
      await client.query('DELETE FROM admin_sessions WHERE admin_user_id = $1', [id]);
      await recordStaffAction(client, req, {
        action: 'staff.password_reset',
        description: `Reset the password for ${staff.full_name || staff.email}.`,
        id,
      });
    });
    return res.json({ message: 'Staff password reset successfully.' });
  } catch (error) {
    return next(error);
  }
});

export default router;
