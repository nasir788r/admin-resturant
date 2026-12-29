import express from 'express';
import { randomUUID } from 'node:crypto';
import pool from '../config/db.js';
import { supportsAudit, writeAuditEntry } from '../db/audit.js';
import { getPublicSchema, isPublicColumn, quoteIdentifier, resolveResource } from '../db/schema.js';

const router = express.Router();

const firstColumn = (columns, names) =>
  names.find((name) => columns.some((column) => column.column_name === name)) || null;

const getNotificationColumns = (resource) => {
  if (!resource) return null;
  const columns = resource.columns;
  return {
    id: resource.primaryKey[0] || firstColumn(columns, ['id', 'notification_id']),
    title: firstColumn(columns, ['title', 'subject', 'heading', 'name']),
    message: firstColumn(columns, ['message', 'body', 'content', 'description', 'text']),
    type: firstColumn(columns, ['type', 'category', 'kind', 'level', 'severity']),
    isRead: firstColumn(columns, ['isRead', 'is_read', 'read', 'seen']),
    readAt: firstColumn(columns, ['readAt', 'read_at', 'seen_at']),
    createdAt: firstColumn(columns, ['createdAt', 'created_at', 'sent_at', 'timestamp']),
    updatedAt: firstColumn(columns, ['updatedAt', 'updated_at']),
    link: firstColumn(columns, ['link', 'url', 'actionUrl', 'action_url', 'href']),
    userId: firstColumn(columns, ['userId', 'user_id', 'admin_user_id', 'recipient_id']),
  };
};

const normalizeRow = (row, resource, cols) => {
  const isRead = cols.isRead
    ? Boolean(row[cols.isRead])
    : cols.readAt
      ? Boolean(row[cols.readAt])
      : false;
  const rawType = cols.type ? row[cols.type] : null;
  const type = typeof rawType === 'string' && rawType.trim() ? rawType.trim().toLowerCase() : 'system';
  const rawDetails = {};
  for (const [key, value] of Object.entries(row)) {
    if (isPublicColumn(key)) rawDetails[key] = value;
  }
  return {
    id: cols.id ? row[cols.id] : null,
    title: (cols.title && row[cols.title]) || 'Notification',
    message: (cols.message && row[cols.message]) || '',
    type,
    isRead,
    readAt: cols.readAt ? row[cols.readAt] ?? null : null,
    createdAt: cols.createdAt ? row[cols.createdAt] ?? null : null,
    link: cols.link ? row[cols.link] ?? null : null,
    userId: cols.userId ? row[cols.userId] ?? null : null,
    raw: rawDetails,
  };
};

const unreadPredicate = (cols) => {
  if (cols.isRead) return `COALESCE(${quoteIdentifier(cols.isRead)}, FALSE) = FALSE`;
  if (cols.readAt) return `${quoteIdentifier(cols.readAt)} IS NULL`;
  return 'FALSE';
};

const buildLiveAlerts = async (schema) => {
  const specs = [
    {
      resourceName: 'orders',
      statuses: ['pending', 'new'],
      id: 'alert-orders',
      type: 'order',
      severity: 'high',
      title: 'Pending Orders',
      singular: 'order is waiting for confirmation.',
      plural: 'orders are waiting for confirmation.',
      link: '/orders',
      cta: 'Review orders',
    },
    {
      resourceName: 'reservations',
      statuses: ['pending'],
      id: 'alert-reservations',
      type: 'reservation',
      severity: 'medium',
      title: 'Pending Reservations',
      singular: 'table reservation needs approval.',
      plural: 'table reservations need approval.',
      link: '/reservations',
      cta: 'Manage reservations',
    },
    {
      resourceName: 'payments',
      statuses: ['pending'],
      id: 'alert-payments',
      type: 'payment',
      severity: 'medium',
      title: 'Pending Payments',
      singular: 'payment transaction is still pending.',
      plural: 'payment transactions are still pending.',
      link: '/payments',
      cta: 'View payments',
    },
    {
      resourceName: 'catering',
      statuses: ['pending'],
      id: 'alert-catering',
      type: 'catering',
      severity: 'info',
      title: 'Catering Requests',
      singular: 'catering inquiry awaits review.',
      plural: 'catering inquiries await review.',
      link: '/catering',
      cta: 'Review inquiries',
    },
  ];

  const results = await Promise.all(specs.map(async (spec) => {
    const resource = await resolveResource(spec.resourceName, schema);
    if (!resource) return null;
    const statusCol = firstColumn(resource.columns, ['status', 'order_status', 'reservation_status', 'payment_status']);
    if (!statusCol) return null;
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS count FROM ${quoteIdentifier(resource.tableName)} WHERE lower(${quoteIdentifier(statusCol)}::text) = ANY($1::text[])`,
      [spec.statuses]
    );
    const count = countResult.rows[0]?.count || 0;
    if (!count) return null;
    return {
      id: spec.id,
      type: spec.type,
      severity: spec.severity,
      title: spec.title,
      message: `${count} ${count === 1 ? spec.singular : spec.plural}`,
      count,
      link: spec.link,
      cta: spec.cta,
    };
  }));

  return results.filter(Boolean);
};

const safePageSize = (input) => {
  const parsed = Number.parseInt(input, 10);
  return Number.isInteger(parsed) ? Math.min(Math.max(parsed, 1), 100) : 25;
};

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

const canCreateStoredNotification = (resource, cols) => {
  if (!resource || !cols || (!cols.title && !cols.message)) return false;
  const populated = new Set([cols.title, cols.message, cols.type, cols.isRead, cols.link, cols.createdAt, cols.updatedAt].filter(Boolean));
  return !resource.columns.some((col) => {
    if (populated.has(col.column_name)) return false;
    if (col.column_name === 'id' && col.data_type === 'text') return false;
    return (
      col.is_nullable === 'NO' &&
      !col.column_default &&
      col.is_identity !== 'YES' &&
      col.is_generated === 'NEVER'
    );
  });
};

router.get('/summary', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const resource = await resolveResource('notifications', schema);
    const cols = getNotificationColumns(resource);
    const liveAlerts = await buildLiveAlerts(schema);
    let total = 0;
    let unread = 0;
    let recent = [];

    if (resource && cols) {
      const orderColumn = cols.createdAt || cols.id;
      const [counts, latest] = await Promise.all([
        pool.query(`
          SELECT COUNT(*)::int AS total,
                 COUNT(*) FILTER (WHERE ${unreadPredicate(cols)})::int AS unread
          FROM ${quoteIdentifier(resource.tableName)}
        `),
        pool.query(`
          SELECT * FROM ${quoteIdentifier(resource.tableName)}
          ORDER BY ${orderColumn ? `${quoteIdentifier(orderColumn)} DESC` : '1 DESC'}
          LIMIT 6
        `),
      ]);
      total = counts.rows[0]?.total || 0;
      unread = counts.rows[0]?.unread || 0;
      recent = latest.rows.map((row) => normalizeRow(row, resource, cols));
    }

    return res.json({
      hasStoredTable: Boolean(resource),
      total,
      unread,
      read: Math.max(total - unread, 0),
      liveAlertsCount: liveAlerts.length,
      attentionCount: unread,
      liveAlerts,
      recent,
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const resource = await resolveResource('notifications', schema);
    const cols = getNotificationColumns(resource);
    const liveAlerts = await buildLiveAlerts(schema);

    if (!resource || !cols) {
      return res.json({
        hasStoredTable: false,
        canCreate: false,
        canMarkRead: false,
        canDelete: false,
        types: [],
        summary: {
          total: 0,
          unread: 0,
          read: 0,
          liveAlerts: liveAlerts.length,
        },
        liveAlerts,
        data: [],
        pagination: { total: 0, limit: safePageSize(req.query.limit), offset: 0 },
      });
    }

    const conditions = [];
    const values = [];

    if (req.query.status === 'unread') {
      conditions.push(unreadPredicate(cols));
    } else if (req.query.status === 'read') {
      conditions.push(`NOT (${unreadPredicate(cols)})`);
    }

    if (typeof req.query.type === 'string' && req.query.type.trim() && cols.type) {
      values.push(req.query.type.trim().toLowerCase());
      conditions.push(`lower(${quoteIdentifier(cols.type)}::text) = $${values.length}`);
    }

    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const searchable = resource.columns.filter(({ column_name, data_type }) =>
        isPublicColumn(column_name) && ['text', 'character varying', 'character'].includes(data_type)
      );
      if (searchable.length) {
        values.push(`%${req.query.q.trim().slice(0, 100)}%`);
        const param = `$${values.length}`;
        conditions.push(`(${searchable.map(({ column_name }) => `CAST(${quoteIdentifier(column_name)} AS TEXT) ILIKE ${param}`).join(' OR ')})`);
      }
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = safePageSize(req.query.limit);
    const offsetValue = Number.parseInt(req.query.offset, 10);
    const offset = Number.isInteger(offsetValue) ? Math.max(offsetValue, 0) : 0;
    const orderColumn = cols.createdAt || cols.id;

    const [summaryResult, filteredCountResult, rowsResult, typesResult] = await Promise.all([
      pool.query(`
        SELECT COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE ${unreadPredicate(cols)})::int AS unread
        FROM ${quoteIdentifier(resource.tableName)}
      `),
      pool.query(
        `SELECT COUNT(*)::int AS total FROM ${quoteIdentifier(resource.tableName)} ${whereClause}`,
        values
      ),
      pool.query(
        `SELECT * FROM ${quoteIdentifier(resource.tableName)} ${whereClause}
         ORDER BY ${orderColumn ? `${quoteIdentifier(orderColumn)} DESC` : '1 DESC'}
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset]
      ),
      cols.type
        ? pool.query(`
            SELECT DISTINCT lower(${quoteIdentifier(cols.type)}::text) AS type
            FROM ${quoteIdentifier(resource.tableName)}
            WHERE ${quoteIdentifier(cols.type)} IS NOT NULL AND trim(${quoteIdentifier(cols.type)}::text) <> ''
            ORDER BY type
          `)
        : Promise.resolve({ rows: [] }),
    ]);

    const totalAll = summaryResult.rows[0]?.total || 0;
    const unreadAll = summaryResult.rows[0]?.unread || 0;

    return res.json({
      hasStoredTable: true,
      canCreate: canCreateStoredNotification(resource, cols),
      canMarkRead: Boolean(cols.id && (cols.isRead || cols.readAt)),
      canDelete: Boolean(cols.id),
      types: typesResult.rows.map((row) => row.type).filter(Boolean),
      summary: {
        total: totalAll,
        unread: unreadAll,
        read: Math.max(totalAll - unreadAll, 0),
        liveAlerts: liveAlerts.length,
      },
      liveAlerts,
      data: rowsResult.rows.map((row) => normalizeRow(row, resource, cols)),
      pagination: { total: filteredCountResult.rows[0]?.total || 0, limit, offset },
    });
  } catch (error) {
    return next(error);
  }
});

router.post('/mark-all-read', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const resource = await resolveResource('notifications', schema);
    const cols = getNotificationColumns(resource);
    if (!resource || !cols || (!cols.isRead && !cols.readAt)) {
      return res.json({ updated: 0 });
    }

    const updated = await withTransaction(async (client) => {
      const assignments = [];
      if (cols.isRead) assignments.push(`${quoteIdentifier(cols.isRead)} = TRUE`);
      if (cols.readAt) assignments.push(`${quoteIdentifier(cols.readAt)} = CURRENT_TIMESTAMP`);
      if (cols.updatedAt) assignments.push(`${quoteIdentifier(cols.updatedAt)} = CURRENT_TIMESTAMP`);
      const result = await client.query(
        `UPDATE ${quoteIdentifier(resource.tableName)} SET ${assignments.join(', ')} WHERE ${unreadPredicate(cols)}`
      );
      if (result.rowCount > 0 && supportsAudit(schema)) {
        await writeAuditEntry(client, schema, {
          actor: req.authUser,
          action: 'marked all notifications as read',
          description: `Marked ${result.rowCount} notification(s) as read.`,
          resource: 'notifications',
          ipAddress: req.ip || req.socket.remoteAddress || null,
        });
      }
      return result.rowCount;
    });

    return res.json({ updated });
  } catch (error) {
    return next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const resource = await resolveResource('notifications', schema);
    const cols = getNotificationColumns(resource);
    if (!resource || !cols) {
      return res.status(404).json({ message: 'No notifications table exists in the connected database.' });
    }
    if (!canCreateStoredNotification(resource, cols)) {
      return res.status(409).json({ message: 'The connected notifications table requires fields that cannot be populated automatically.' });
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const type = typeof req.body?.type === 'string' && req.body.type.trim() ? req.body.type.trim().toLowerCase() : 'system';
    const link = typeof req.body?.link === 'string' ? req.body.link.trim() : '';

    if ((cols.title && !title) || title.length > 160) {
      return res.status(400).json({ message: 'Provide a notification title (up to 160 characters).' });
    }
    if ((cols.message && !message) || message.length > 2000) {
      return res.status(400).json({ message: 'Provide a notification message (up to 2000 characters).' });
    }
    if (type.length > 40) {
      return res.status(400).json({ message: 'Notification type must be 40 characters or fewer.' });
    }
    if (link && !link.startsWith('/') && !/^https?:\/\//i.test(link)) {
      return res.status(400).json({ message: 'Notification link must be a relative path or HTTP(S) URL.' });
    }

    const insertValues = new Map();
    if (cols.title) insertValues.set(cols.title, title);
    if (cols.message) insertValues.set(cols.message, message);
    if (cols.type) {
      const typeCol = resource.columns.find((col) => col.column_name === cols.type);
      if (typeCol?.enum_values?.length) {
        const matched = typeCol.enum_values.find((val) => val.toLowerCase() === type);
        if (!matched) {
          return res.status(400).json({ message: `Notification type '${type}' is not supported by the database.` });
        }
        insertValues.set(cols.type, matched);
      } else {
        insertValues.set(cols.type, type);
      }
    }
    if (cols.isRead) insertValues.set(cols.isRead, false);
    if (cols.link && link) insertValues.set(cols.link, link);

    for (const column of resource.columns) {
      if (column.column_name === 'id' && column.data_type === 'text' &&
          !column.column_default && column.is_nullable === 'NO' && !insertValues.has(column.column_name)) {
        insertValues.set(column.column_name, randomUUID());
      }
      if ((column.column_name === cols.createdAt || column.column_name === cols.updatedAt) &&
          !column.column_default && column.is_nullable === 'NO' && !insertValues.has(column.column_name)) {
        insertValues.set(column.column_name, new Date());
      }
    }

    const insertColumns = resource.columns.filter(({ column_name }) => insertValues.has(column_name));
    const names = insertColumns.map(({ column_name }) => quoteIdentifier(column_name)).join(', ');
    const parameters = insertColumns.map(({ column_name }) => insertValues.get(column_name));
    const placeholders = parameters.map((_, index) => `$${index + 1}`).join(', ');

    const created = await withTransaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO ${quoteIdentifier(resource.tableName)} (${names}) VALUES (${placeholders}) RETURNING *`,
        parameters
      );
      const record = inserted.rows[0];
      if (supportsAudit(schema)) {
        await writeAuditEntry(client, schema, {
          actor: req.authUser,
          action: 'created notification',
          description: `Created notification "${title || message.slice(0, 40)}".`,
          resource: 'notifications',
          recordId: cols.id ? record[cols.id] : undefined,
          ipAddress: req.ip || req.socket.remoteAddress || null,
        });
      }
      return record;
    });

    return res.status(201).json({ data: normalizeRow(created, resource, cols) });
  } catch (error) {
    return next(error);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const resource = await resolveResource('notifications', schema);
    const cols = getNotificationColumns(resource);
    if (!resource || !cols || !cols.id) {
      return res.status(404).json({ message: 'Notifications resource not available.' });
    }
    if (!cols.isRead && !cols.readAt) {
      return res.status(409).json({ message: 'The connected notifications table does not have a read-status field.' });
    }

    const desiredRead = req.body?.isRead ?? req.body?.is_read ?? req.body?.read;
    if (typeof desiredRead !== 'boolean') {
      return res.status(400).json({ message: 'Provide a boolean isRead value.' });
    }

    const updated = await withTransaction(async (client) => {
      const assignments = [];
      const params = [];
      if (cols.isRead) {
        params.push(desiredRead);
        assignments.push(`${quoteIdentifier(cols.isRead)} = $${params.length}`);
      }
      if (cols.readAt) {
        assignments.push(`${quoteIdentifier(cols.readAt)} = ${desiredRead ? 'CURRENT_TIMESTAMP' : 'NULL'}`);
      }
      if (cols.updatedAt) {
        assignments.push(`${quoteIdentifier(cols.updatedAt)} = CURRENT_TIMESTAMP`);
      }
      params.push(req.params.id);
      const result = await client.query(
        `UPDATE ${quoteIdentifier(resource.tableName)} SET ${assignments.join(', ')}
         WHERE ${quoteIdentifier(cols.id)} = $${params.length}
         RETURNING *`,
        params
      );
      if (!result.rows[0]) {
        const error = new Error('Notification not found.');
        error.status = 404;
        throw error;
      }
      if (supportsAudit(schema)) {
        await writeAuditEntry(client, schema, {
          actor: req.authUser,
          action: desiredRead ? 'marked notification as read' : 'marked notification as unread',
          description: `Marked notification #${req.params.id} as ${desiredRead ? 'read' : 'unread'}.`,
          resource: 'notifications',
          recordId: req.params.id,
          ipAddress: req.ip || req.socket.remoteAddress || null,
        });
      }
      return result.rows[0];
    });

    return res.json({ data: normalizeRow(updated, resource, cols) });
  } catch (error) {
    return next(error);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const resource = await resolveResource('notifications', schema);
    const cols = getNotificationColumns(resource);
    if (!resource || !cols || !cols.id) {
      return res.status(404).json({ message: 'Notifications resource not available.' });
    }

    await withTransaction(async (client) => {
      const deleted = await client.query(
        `DELETE FROM ${quoteIdentifier(resource.tableName)} WHERE ${quoteIdentifier(cols.id)} = $1 RETURNING ${quoteIdentifier(cols.id)}`,
        [req.params.id]
      );
      if (!deleted.rows[0]) {
        const error = new Error('Notification not found.');
        error.status = 404;
        throw error;
      }
      if (supportsAudit(schema)) {
        await writeAuditEntry(client, schema, {
          actor: req.authUser,
          action: 'deleted notification',
          description: `Deleted notification #${req.params.id}.`,
          resource: 'notifications',
          recordId: req.params.id,
          ipAddress: req.ip || req.socket.remoteAddress || null,
        });
      }
    });

    return res.json({ message: 'Notification deleted.' });
  } catch (error) {
    return next(error);
  }
});

export { buildLiveAlerts, getNotificationColumns, normalizeRow };
export default router;
