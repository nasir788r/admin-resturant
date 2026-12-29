import express from 'express';
import pool from '../config/db.js';
import { hasPermission, permissionActions, permissionSections, normalizePermissions } from '../auth/permissions.js';
import { recordAdminActivity } from '../db/activity.js';

const router = express.Router();
const supportedSections = new Set(permissionSections.map(({ key }) => key));
const supportedActions = new Set(permissionActions);

const requireSuperAdmin = (req, res, next) => {
  if (req.authUser?.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Only the Super Admin can create, edit, or remove roles and permissions.' });
  }
  return next();
};

const validatePermissions = (permissions) => {
  if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions)) return null;
  for (const [section, actions] of Object.entries(permissions)) {
    if (!supportedSections.has(section) || !Array.isArray(actions)) return null;
    if (actions.some((action) => !supportedActions.has(action))) return null;
  }
  return normalizePermissions(permissions);
};

const roleName = (value) => {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name.length >= 2 && name.length <= 60 ? name : null;
};

const roleKeyFor = (name) => {
  const slug = name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  return slug && slug !== 'ADMIN' ? `CUSTOM_${slug}` : null;
};

router.get('/', async (req, res, next) => {
  if (!hasPermission(req.authUser?.permissions, 'staff', 'view')) {
    return res.status(403).json({ message: 'You do not have permission to view staff roles.' });
  }
  try {
    const result = await pool.query(`
      SELECT r.role_key, r.name, r.description, r.permissions, r.is_system, r.created_at, r.updated_at,
             COUNT(u.id)::int AS staff_count
      FROM staff_roles r
      LEFT JOIN admin_users u ON u.role = r.role_key
      GROUP BY r.role_key
      ORDER BY CASE WHEN r.role_key = 'ADMIN' THEN 0 WHEN r.is_system THEN 1 ELSE 2 END,
               r.name
    `);
    return res.json({ data: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.post('/', requireSuperAdmin, async (req, res, next) => {
  const name = roleName(req.body?.name);
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 500) : '';
  const permissions = validatePermissions(req.body?.permissions);
  if (!name || !permissions) {
    return res.status(400).json({ message: 'Provide a role name and a valid section/action permission map.' });
  }
  const roleKey = roleKeyFor(name);
  if (!roleKey) return res.status(400).json({ message: 'The requested role name cannot be used.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exists = await client.query('SELECT 1 FROM staff_roles WHERE LOWER(name) = LOWER($1)', [name]);
    if (exists.rowCount) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'A role with that name already exists.' });
    }
    const inserted = await client.query(`
      INSERT INTO staff_roles (role_key, name, description, permissions, is_system)
      VALUES ($1, $2, $3, $4::jsonb, FALSE)
      RETURNING role_key, name, description, permissions, is_system, created_at, updated_at
    `, [roleKey, name, description, JSON.stringify(permissions)]);
    await recordAdminActivity(client, {
      actor: req.authUser,
      action: 'role.created',
      description: `Created the ${name} role.`,
      resource: 'staff_roles',
      recordId: roleKey,
      ipAddress: req.ip || req.socket.remoteAddress || null,
    });
    await client.query('COMMIT');
    return res.status(201).json({ data: { ...inserted.rows[0], staff_count: 0 } });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') return res.status(409).json({ message: 'A role with that name already exists.' });
    return next(error);
  } finally {
    client.release();
  }
});

router.patch('/:roleKey', requireSuperAdmin, async (req, res, next) => {
  const { roleKey } = req.params;
  if (roleKey === 'ADMIN') return res.status(403).json({ message: 'Super Admin permissions are fixed and cannot be changed.' });
  const body = req.body;
  const allowedFields = new Set(['name', 'description', 'permissions']);
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((field) => !allowedFields.has(field))) {
    return res.status(400).json({ message: 'The role update contains unsupported fields.' });
  }
  const updates = {};
  if (Object.hasOwn(body, 'name')) {
    updates.name = roleName(body.name);
    if (!updates.name) return res.status(400).json({ message: 'Enter a valid role name.' });
  }
  if (Object.hasOwn(body, 'description')) {
    if (typeof body.description !== 'string' || body.description.length > 500) {
      return res.status(400).json({ message: 'Role descriptions must be 500 characters or fewer.' });
    }
    updates.description = body.description.trim();
  }
  if (Object.hasOwn(body, 'permissions')) {
    updates.permissions = validatePermissions(body.permissions);
    if (!updates.permissions) return res.status(400).json({ message: 'The permission map contains unsupported sections or actions.' });
  }
  if (!Object.keys(updates).length) return res.status(400).json({ message: 'Provide at least one role field to update.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT role_key, name FROM staff_roles WHERE role_key = $1 FOR UPDATE', [roleKey]);
    if (!current.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Role not found.' });
    }
    if (updates.name) {
      const duplicate = await client.query(
        'SELECT 1 FROM staff_roles WHERE LOWER(name) = LOWER($1) AND role_key <> $2',
        [updates.name, roleKey]
      );
      if (duplicate.rowCount) {
        await client.query('ROLLBACK');
        return res.status(409).json({ message: 'A role with that name already exists.' });
      }
    }
    const assignments = [];
    const values = [];
    for (const [key, column] of [['name', 'name'], ['description', 'description'], ['permissions', 'permissions']]) {
      if (!Object.hasOwn(updates, key)) continue;
      values.push(key === 'permissions' ? JSON.stringify(updates[key]) : updates[key]);
      assignments.push(`${column} = $${values.length}${key === 'permissions' ? '::jsonb' : ''}`);
    }
    assignments.push('updated_at = NOW()');
    values.push(roleKey);
    const saved = await client.query(`
      UPDATE staff_roles SET ${assignments.join(', ')}
      WHERE role_key = $${values.length}
      RETURNING role_key, name, description, permissions, is_system, created_at, updated_at
    `, values);
    await recordAdminActivity(client, {
      actor: req.authUser,
      action: 'role.updated',
      description: `Updated the ${current.rows[0].name} role.`,
      resource: 'staff_roles',
      recordId: roleKey,
      ipAddress: req.ip || req.socket.remoteAddress || null,
      details: { fields: Object.keys(updates) },
    });
    await client.query('COMMIT');
    return res.json({ data: saved.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') return res.status(409).json({ message: 'A role with that name already exists.' });
    return next(error);
  } finally {
    client.release();
  }
});

router.delete('/:roleKey', requireSuperAdmin, async (req, res, next) => {
  const { roleKey } = req.params;
  if (roleKey === 'ADMIN') return res.status(403).json({ message: 'The Super Admin role cannot be removed.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT name, is_system FROM staff_roles WHERE role_key = $1 FOR UPDATE', [roleKey]);
    if (!current.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Role not found.' });
    }
    if (current.rows[0].is_system) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'Built-in roles cannot be deleted.' });
    }
    const assigned = await client.query('SELECT COUNT(*)::int AS count FROM admin_users WHERE role = $1', [roleKey]);
    if (assigned.rows[0].count > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'Reassign staff members before deleting this role.' });
    }
    await client.query('DELETE FROM staff_roles WHERE role_key = $1', [roleKey]);
    await recordAdminActivity(client, {
      actor: req.authUser,
      action: 'role.deleted',
      description: `Deleted the ${current.rows[0].name} role.`,
      resource: 'staff_roles',
      recordId: roleKey,
      ipAddress: req.ip || req.socket.remoteAddress || null,
    });
    await client.query('COMMIT');
    return res.json({ message: 'Role deleted.' });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

export default router;
