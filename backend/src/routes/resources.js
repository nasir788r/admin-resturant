import express from 'express';
import { randomUUID } from 'node:crypto';
import pool from '../config/db.js';
import { supportsAudit, writeAuditEntry } from '../db/audit.js';
import { getPublicSchema, isPublicColumn, listResources, quoteIdentifier, resolveResource } from '../db/schema.js';

const router = express.Router();
const sensitiveStatuses = {
  orders: new Set(['new', 'pending', 'confirmed', 'preparing', 'ready', 'ready_for_pickup', 'out_for_delivery', 'delivered', 'cancelled']),
  reservations: new Set(['pending', 'cancelled', 'completed']),
  tables: new Set(['available', 'reserved', 'occupied', 'maintenance', 'unavailable']),
  deliveries: new Set(['pending', 'assigned', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled']),
  catering: new Set(['pending', 'approved', 'rejected', 'completed', 'cancelled']),
};

const publicRow = (row, resource) => Object.fromEntries(
  Object.entries(row)
    .filter(([name]) => isPublicColumn(name))
    .map(([name, value]) => {
      const column = resource.columns.find((item) => item.column_name === name);
      return [name, column?.enum_values.length && typeof value === 'string' ? value.toLowerCase() : value];
    })
);

const orderRelations = {
  items: {
    tables: ['OrderItem', 'order_items'],
    orderColumn: ['id', 'order_id'],
    relatedColumn: ['orderId', 'order_id'],
    fields: ['id', 'name', 'price', 'quantity', 'addons'],
    many: true,
  },
  customer: {
    tables: ['User', 'customers', 'users'],
    orderColumn: ['userId', 'user_id', 'customer_id'],
    relatedColumn: ['id'],
    fields: ['id', 'name', 'email', 'phone'],
    many: false,
  },
  address: {
    tables: ['Address', 'addresses'],
    orderColumn: ['addressId', 'address_id'],
    relatedColumn: ['id'],
    fields: ['id', 'label', 'line1', 'line2', 'city', 'state', 'postalCode', 'country'],
    many: false,
  },
  payments: {
    tables: ['Payment', 'payments'],
    orderColumn: ['id', 'order_id'],
    relatedColumn: ['orderId', 'order_id'],
    fields: ['id', 'method', 'status', 'amount', 'createdAt', 'created_at'],
    many: true,
  },
};

const firstColumn = (columns, names) => names.find((name) =>
  columns.some((column) => column.column_name === name)
);

const enrichOrders = async (rows, resource) => {
  if (resource.name !== 'orders' || !rows.length) return rows;

  const schema = await getPublicSchema();
  const orderIdColumn = resource.primaryKey[0] || firstColumn(resource.columns, ['id', 'order_id']);
  if (!orderIdColumn) return rows;

  const orderIds = rows.map((row) => row[orderIdColumn]).filter((id) => id !== null && id !== undefined);
  if (!orderIds.length) return rows;
  const relationRows = await Promise.all(Object.entries(orderRelations).map(async ([name, relation]) => {
    const tableName = relation.tables.find((candidate) => schema.has(candidate));
    if (!tableName) return [name, new Map()];

    const table = schema.get(tableName);
    const linkColumn = firstColumn(table.columns, relation.relatedColumn);
    const relationKey = firstColumn(resource.columns, relation.orderColumn);
    if (!linkColumn || !relationKey) return [name, new Map()];

    const selected = [...new Set([linkColumn, ...relation.fields.filter((field) =>
      table.columns.some((column) => column.column_name === field)
    )])];
    const result = await pool.query(
      `SELECT ${selected.map(quoteIdentifier).join(', ')} FROM ${quoteIdentifier(tableName)} WHERE ${quoteIdentifier(linkColumn)} = ANY($1)`,
      [rows.map((row) => row[relationKey]).filter((id) => id !== null && id !== undefined)]
    );
    const grouped = new Map();
    for (const relatedRow of result.rows) {
      const key = relatedRow[linkColumn];
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(relatedRow);
    }
    return [name, grouped];
  }));
  const relatedByName = new Map(relationRows);

  return rows.map((row) => {
    const orderId = row[orderIdColumn];
    const enriched = { ...row };
    for (const [name, relation] of Object.entries(orderRelations)) {
      const linkedId = row[firstColumn(resource.columns, relation.orderColumn)];
      const relatedRows = relatedByName.get(name)?.get(linkedId) || [];
      const cleanRows = relatedRows.map((relatedRow) => publicRow(relatedRow, {
        columns: schema.get(relation.tables.find((candidate) => schema.has(candidate))).columns,
      }));
      enriched[name] = relation.many ? cleanRows : cleanRows[0] || null;
    }
    return enriched;
  });
};

const requiredResource = async (name) => {
  const resource = await resolveResource(name);
  if (!resource) {
    const error = new Error(`The '${name}' resource was not found in the connected database schema.`);
    error.status = 404;
    throw error;
  }
  return resource;
};

const safePageSize = (input) => {
  const parsed = Number.parseInt(input, 10);
  return Number.isInteger(parsed) ? Math.min(Math.max(parsed, 1), 100) : 25;
};

const resourceWhere = (resource, query, startIndex = 1) => {
  const conditions = [];
  const values = [];
  const publicColumns = resource.columns.filter((column) => isPublicColumn(column.column_name));

  if (['customers', 'staff'].includes(resource.name) &&
      resource.columns.some((column) => column.column_name === 'role')) {
    values.push(resource.name === 'customers' ? 'customer' : 'staff');
    conditions.push(`lower(${quoteIdentifier('role')}::text) = $${startIndex + values.length - 1}`);
  }

  if (typeof query.q === 'string' && query.q.trim()) {
    const searchable = publicColumns.filter(({ data_type }) =>
      ['text', 'character varying', 'character'].includes(data_type)
    );
    const predicates = [];
    if (searchable.length) {
      values.push(`%${query.q.trim().slice(0, 100)}%`);
      const parameter = `$${startIndex + values.length - 1}`;
      predicates.push(...searchable.map(({ column_name }) => `CAST(${quoteIdentifier(column_name)} AS TEXT) ILIKE ${parameter}`));
    }
    const dailyNumber = resource.name === 'orders' && publicColumns.find(({ column_name }) => ['daily_order_number', 'dailyOrderNumber'].includes(column_name));
    const normalized = query.q.trim().replace(/^order\s*#?/i, '').replace(/^#/, '');
    if (dailyNumber && /^\d+$/.test(normalized)) {
      values.push(`%${normalized}%`);
      predicates.push(`CAST(${quoteIdentifier(dailyNumber.column_name)} AS TEXT) LIKE $${startIndex + values.length - 1}`);
    }
    if (predicates.length) conditions.push(`(${predicates.join(' OR ')})`);
  }

  for (const [field, value] of Object.entries(query.filter || {})) {
    const column = publicColumns.find((item) => item.column_name === field);
    if (!column || typeof value !== 'string') {
      const error = new Error(`Invalid filter field: ${field}`);
      error.status = 400;
      throw error;
    }
    values.push(value.slice(0, 200));
    const parameter = `$${startIndex + values.length - 1}`;
    conditions.push(column.enum_values.length
      ? `lower(${quoteIdentifier(field)}::text) = lower(${parameter})`
      : `${quoteIdentifier(field)} = ${parameter}`);
  }
  if (['today', '3days', '7days'].includes(String(query.period))) {
    const dateField = firstColumn(resource.columns, ['createdAt', 'created_at', 'paidAt', 'paid_at', 'date', 'reservation_date', 'booking_date', 'event_date']);
    if (dateField) {
      const days = query.period === 'today' ? 0 : query.period === '3days' ? 2 : 6;
      conditions.push(`(${quoteIdentifier(dateField)} AT TIME ZONE 'Asia/Karachi')::date BETWEEN (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date - ${days} AND (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date`);
    }
  }
  return { clause: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', values };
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

router.get('/modules', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const modules = [];
    for (const name of listResources()) {
      const resource = await resolveResource(name, schema);
      if (resource) {
        modules.push({
          name,
          table: resource.tableName,
          fields: resource.columns.filter(({ column_name }) => isPublicColumn(column_name)).map(({ column_name, data_type, is_nullable }) => ({
            name: column_name,
            type: data_type,
            required: is_nullable === 'NO',
          })),
          canWrite: resource.writable.length > 0 && supportsAudit(schema),
          primaryKey: resource.primaryKey,
          writableFields: resource.writable.filter((field) =>
            resource.columns.some((column) => column.column_name === field)
          ),
        });
      }
    }
    res.json({ modules });
  } catch (error) {
    next(error);
  }
});

router.get('/:resource', async (req, res, next) => {
  try {
    const resource = await requiredResource(req.params.resource);
    const { clause, values } = resourceWhere(resource, req.query);
    const limit = safePageSize(req.query.limit);
    const offsetValue = Number.parseInt(req.query.offset, 10);
    const offset = Number.isInteger(offsetValue) ? Math.max(offsetValue, 0) : 0;
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total FROM ${quoteIdentifier(resource.tableName)} ${clause}`,
      values
    );
    const id = resource.primaryKey[0];
    const sort = resource.columns.find(({ column_name }) => column_name === req.query.sort);
    const orderBy = sort && isPublicColumn(sort.column_name) ? quoteIdentifier(sort.column_name) : id ? quoteIdentifier(id) : '1';
    const direction = String(req.query.direction).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const result = await pool.query(
      `SELECT * FROM ${quoteIdentifier(resource.tableName)} ${clause} ORDER BY ${orderBy} ${direction} LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );
    const data = await enrichOrders(result.rows.map((row) => publicRow(row, resource)), resource);
    res.json({ data, pagination: { total: countResult.rows[0].total, limit, offset } });
  } catch (error) {
    next(error);
  }
});

router.get('/:resource/:id', async (req, res, next) => {
  try {
    const resource = await requiredResource(req.params.resource);
    if (resource.primaryKey.length !== 1) {
      return res.status(409).json({ message: 'This resource does not have a supported single-column primary key.' });
    }
    const key = resource.primaryKey[0];
    const result = await pool.query(
      `SELECT * FROM ${quoteIdentifier(resource.tableName)} WHERE ${quoteIdentifier(key)} = $1 LIMIT 1`,
      [req.params.id]
    );
    if (!result.rows[0]) return res.status(404).json({ message: 'Record not found.' });
    const [data] = await enrichOrders([publicRow(result.rows[0], resource)], resource);
    return res.json({ data });
  } catch (error) {
    return next(error);
  }
});

router.post('/reservations/:id/allocate', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const reservation = await requiredResource('reservations');
    const tables = await resolveResource('tables', schema);
    if (!tables || reservation.primaryKey.length !== 1) {
      return res.status(503).json({ message: 'Table allocation requires compatible reservation and table records.' });
    }

    const tableReference = ['table_id', 'tableId', 'table_number'].find((name) =>
      reservation.columns.some((column) => column.column_name === name)
    );
    const dateField = ['reservation_date', 'booking_date', 'date'].find((name) =>
      reservation.columns.some((column) => column.column_name === name)
    );
    const timeField = ['reservation_time', 'time', 'time_slot'].find((name) =>
      reservation.columns.some((column) => column.column_name === name)
    );
    const startsField = reservation.columns.some((column) => column.column_name === 'starts_at') ? 'starts_at' : null;
    const endsField = reservation.columns.some((column) => column.column_name === 'ends_at') ? 'ends_at' : null;
    const tableKey = tableReference === 'table_number'
      ? tables.columns.some((column) => column.column_name === 'table_number') ? 'table_number' : null
      : tables.primaryKey.length === 1 ? tables.primaryKey[0] : null;
    const reservationStatusField = reservation.columns.some((column) => column.column_name === 'status') ? 'status' : null;
    const stateField = ['status', 'is_available', 'isAvailable', 'available'].find((name) =>
      tables.columns.some((column) => column.column_name === name)
    );
    if (!tableReference || !tableKey || !stateField || !reservationStatusField || ((!dateField || !timeField) && !(startsField && endsField))) {
      return res.status(503).json({ message: 'The current schema cannot safely validate table allocation.' });
    }

    const requestedTable = req.body?.tableId ?? req.body?.tableNumber;
    if (requestedTable === undefined || requestedTable === null || String(requestedTable).trim() === '') {
      return res.status(400).json({ message: 'A table ID or table number is required.' });
    }

    const allocated = await withTransaction(async (client) => {
      const currentResult = await client.query(
        `SELECT * FROM ${quoteIdentifier(reservation.tableName)} WHERE ${quoteIdentifier(reservation.primaryKey[0])} = $1 FOR UPDATE`,
        [req.params.id]
      );
      const current = currentResult.rows[0];
      if (!current) {
        const error = new Error('Reservation not found.');
        error.status = 404;
        throw error;
      }
      if (!['pending', 'confirmed'].includes(String(current.status).toLowerCase())) {
        const error = new Error('Only pending or confirmed reservations can be allocated.');
        error.status = 409;
        throw error;
      }
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [`zaykaos-reservation:${requestedTable}:${String(current[dateField] || current[startsField]).slice(0, 10)}`]
      );

      const tableResult = await client.query(
        `SELECT * FROM ${quoteIdentifier(tables.tableName)} WHERE ${quoteIdentifier(tableKey)} = $1 FOR UPDATE`,
        [requestedTable]
      );
      const table = tableResult.rows[0];
      if (!table) {
        const error = new Error('The requested table does not exist.');
        error.status = 404;
        throw error;
      }
      const available = stateField === 'status'
        ? ['available', 'open', 'reserved'].includes(String(table.status).toLowerCase())
        : table[stateField] === true;
      if (!available && String(current[tableReference]) !== String(requestedTable)) {
        const error = new Error('The requested table is not available.');
        error.status = 409;
        throw error;
      }
      const guestField = ['guest_count', 'guests', 'number_of_guests'].find((name) =>
        reservation.columns.some((column) => column.column_name === name)
      );
      const capacityField = ['capacity', 'seating_capacity'].find((name) =>
        tables.columns.some((column) => column.column_name === name)
      );
      if (capacityField && guestField && Number(table[capacityField]) < Number(current[guestField])) {
        const error = new Error('The requested table does not have enough seats.');
        error.status = 409;
        throw error;
      }

      const activeStatuses = ['confirmed', 'pending', 'reserved', 'active'];
      const predicates = [
        `${quoteIdentifier(tableReference)} = $1`,
        `lower(${quoteIdentifier(reservationStatusField)}::text) = ANY($2::text[])`,
        `${quoteIdentifier(reservation.primaryKey[0])} <> $3`,
      ];
      const values = [requestedTable, activeStatuses, req.params.id];
      if (startsField && endsField) {
        predicates.push(`${quoteIdentifier(startsField)} < $5`, `${quoteIdentifier(endsField)} > $4`);
        values.push(current[startsField], current[endsField]);
      } else {
        predicates.push(`${quoteIdentifier(dateField)} = $4`, `${quoteIdentifier(timeField)} = $5`);
        values.push(current[dateField], current[timeField]);
      }
      const collision = await client.query(
        `SELECT 1 FROM ${quoteIdentifier(reservation.tableName)} WHERE ${predicates.join(' AND ')} LIMIT 1`,
        values
      );
      if (collision.rowCount) {
        const error = new Error('The requested table already has an active reservation at that time.');
        error.status = 409;
        throw error;
      }
      const saved = await client.query(
        `UPDATE ${quoteIdentifier(reservation.tableName)} SET ${quoteIdentifier(tableReference)} = $1 WHERE ${quoteIdentifier(reservation.primaryKey[0])} = $2 RETURNING *`,
        [requestedTable, req.params.id]
      );
      await writeAuditEntry(client, schema, {
        actor: req.authUser,
        action: 'allocated reservation table',
        description: 'Allocated a restaurant table to a reservation.',
        resource: 'reservations',
        recordId: req.params.id,
        ipAddress: req.ip || req.socket.remoteAddress || null,
      });
      return saved.rows[0];
    });
    return res.json({ data: publicRow(allocated, reservation) });
  } catch (error) {
    return next(error);
  }
});

router.post('/reservations/:id/approve', async (req, res, next) => {
  try {
    const schema = await getPublicSchema();
    const reservation = await requiredResource('reservations');
    const tables = await resolveResource('tables', schema);
    if (!tables || reservation.primaryKey.length !== 1) {
      return res.status(503).json({ message: 'Reservation approval requires compatible reservation and table records.' });
    }

    const reservationColumns = new Set(reservation.columns.map(({ column_name }) => column_name));
    const tableReference = ['table_id', 'tableId', 'table_number'].find((name) => reservationColumns.has(name));
    const dateField = ['reservation_date', 'booking_date', 'date'].find((name) => reservationColumns.has(name));
    const timeField = ['reservation_time', 'time', 'time_slot'].find((name) => reservationColumns.has(name));
    const startsField = ['starts_at', 'startsAt'].find((name) => reservationColumns.has(name)) || null;
    const endsField = ['ends_at', 'endsAt'].find((name) => reservationColumns.has(name)) || null;
    const guestField = ['guest_count', 'guests', 'number_of_guests'].find((name) => reservationColumns.has(name));
    const tableKey = tableReference === 'table_number'
      ? tables.columns.some(({ column_name }) => column_name === 'table_number') ? 'table_number' : null
      : tables.primaryKey.length === 1 ? tables.primaryKey[0] : null;
    const reservationStatusField = reservationColumns.has('status') ? 'status' : null;
    const tableStateField = ['status', 'is_available', 'isAvailable', 'available'].find((name) =>
      tables.columns.some((column) => column.column_name === name)
    );
    if ((!dateField || !timeField) && !(startsField && endsField)) {
      return res.status(503).json({ message: 'Reservation approval requires date/time or start/end fields to prevent double booking.' });
    }
    if (!tableReference || !tableKey || !tableStateField || !reservationStatusField) {
      return res.status(503).json({ message: 'Reservation approval requires table allocation and availability fields.' });
    }

    const result = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM ${quoteIdentifier(reservation.tableName)} WHERE ${quoteIdentifier(reservation.primaryKey[0])} = $1 FOR UPDATE`,
        [req.params.id]
      );
      const current = rows[0];
      if (!current) {
        const error = new Error('Reservation not found.');
        error.status = 404;
        throw error;
      }
      if (String(current.status).toLowerCase() !== 'pending') {
        const error = new Error('Only pending reservations can be approved.');
        error.status = 409;
        throw error;
      }

      const advanceField = ['advance_amount', 'advanceAmount', 'advance_payment', 'deposit_amount'].find((name) => reservationColumns.has(name));
      const paymentField = ['payment_status', 'advance_payment_status', 'deposit_status'].find((name) => reservationColumns.has(name));
      const advanceAmount = advanceField ? Number(current[advanceField] || 0) : 0;
      if (advanceAmount > 0) {
        let isPaid = paymentField && String(current[paymentField]).toLowerCase() === 'paid';
        const reservationPayment = schema.get('ReservationPayment');
        if (!isPaid && reservationPayment) {
          const paymentColumns = new Set(reservationPayment.columns.map(({ column_name }) => column_name));
          if (paymentColumns.has('reservationId') && paymentColumns.has('status')) {
            const payment = await client.query(
              `SELECT 1 FROM ${quoteIdentifier('ReservationPayment')} WHERE ${quoteIdentifier('reservationId')} = $1 AND lower(${quoteIdentifier('status')}::text) = 'paid' LIMIT 1`,
              [req.params.id]
            );
            isPaid = payment.rowCount > 0;
          }
        }
        if (!isPaid) {
          const error = new Error('A reservation with an advance payment can only be approved after verified payment is marked paid.');
          error.status = 409;
          throw error;
        }
      }
      const assignedTable = current[tableReference];
      if (assignedTable === null || assignedTable === undefined) {
        const error = new Error('Allocate a table before approving this reservation.');
        error.status = 409;
        throw error;
      }

      await client.query(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [`zaykaos-reservation:${assignedTable}:${String(current[dateField] || current[startsField]).slice(0, 10)}`]
      );
      const tableResult = await client.query(
        `SELECT * FROM ${quoteIdentifier(tables.tableName)} WHERE ${quoteIdentifier(tableKey)} = $1 FOR UPDATE`,
        [assignedTable]
      );
      const table = tableResult.rows[0];
      if (!table) {
        const error = new Error('The allocated table does not exist.');
        error.status = 409;
        throw error;
      }
      const tableAvailable = tableStateField === 'status'
        ? ['available', 'open', 'reserved'].includes(String(table.status).toLowerCase())
        : table[tableStateField] === true;
      if (!tableAvailable) {
        const error = new Error('The allocated table is not available.');
        error.status = 409;
        throw error;
      }
      const capacityField = ['capacity', 'seating_capacity'].find((name) =>
        tables.columns.some((column) => column.column_name === name)
      );
      if (capacityField && guestField && Number(table[capacityField]) < Number(current[guestField])) {
        const error = new Error('The allocated table does not have enough seats.');
        error.status = 409;
        throw error;
      }

      const statusField = reservationColumns.has('status') ? 'status' : null;
      if (!statusField) {
        const error = new Error('Reservation status is not available in the existing schema.');
        error.status = 503;
        throw error;
      }
      const activeStatuses = ['confirmed', 'pending', 'reserved', 'active'];
      const predicates = [
        `${quoteIdentifier(tableReference)} = $1`,
        `lower(${quoteIdentifier(statusField)}::text) = ANY($2::text[])`,
        `${quoteIdentifier(reservation.primaryKey[0])} <> $3`,
      ];
      const conflictValues = [assignedTable, activeStatuses, req.params.id];
      if (startsField && endsField) {
        predicates.push(`${quoteIdentifier(startsField)} < $5`, `${quoteIdentifier(endsField)} > $4`);
        conflictValues.push(current[startsField], current[endsField]);
      } else {
        predicates.push(`${quoteIdentifier(dateField)} = $4`, `${quoteIdentifier(timeField)} = $5`);
        conflictValues.push(current[dateField], current[timeField]);
      }
      const conflict = await client.query(
        `SELECT 1 FROM ${quoteIdentifier(reservation.tableName)} WHERE ${predicates.join(' AND ')} LIMIT 1`,
        conflictValues
      );
      if (conflict.rowCount) {
        const error = new Error('Another active reservation already uses this table and time.');
        error.status = 409;
        throw error;
      }

      const confirmedStatus = reservation.columns
        .find(({ column_name }) => column_name === statusField)
        ?.enum_values.find((value) => value.toLowerCase() === 'confirmed') || 'confirmed';
      const updated = await client.query(
        `UPDATE ${quoteIdentifier(reservation.tableName)} SET ${quoteIdentifier(statusField)} = $1 WHERE ${quoteIdentifier(reservation.primaryKey[0])} = $2 RETURNING *`,
        [confirmedStatus, req.params.id]
      );
      const tableStateColumn = tables.columns.find(({ column_name }) => column_name === tableStateField);
      const tableStateValue = tableStateField === 'status'
        ? tableStateColumn.enum_values.find((value) => value.toLowerCase() === 'reserved') || 'reserved'
        : false;
      const tableUpdate = client.query(
        `UPDATE ${quoteIdentifier(tables.tableName)} SET ${quoteIdentifier(tableStateField)} = $1 WHERE ${quoteIdentifier(tableKey)} = $2`,
        [tableStateValue, assignedTable]
      );
      await tableUpdate;
      await writeAuditEntry(client, schema, {
        actor: req.authUser,
        action: 'approved reservation and allocated table',
        description: 'Approved a reservation and allocated its table.',
        resource: 'reservations',
        recordId: req.params.id,
        ipAddress: req.ip || req.socket.remoteAddress || null,
      });
      return updated.rows[0];
    });
    return res.json({ data: publicRow(result, reservation) });
  } catch (error) {
    return next(error);
  }
});

router.post('/:resource', async (req, res, next) => {
  try {
    const resource = await requiredResource(req.params.resource);
    if (!['menu', 'categories', 'tables', 'offers', 'website'].includes(resource.name)) {
      return res.status(405).json({ message: 'Creating records is not supported for this resource.' });
    }
    const valuesByColumn = getWritableValues(resource, req.body);
    const columns = resource.columns.filter((column) => valuesByColumn.has(column.column_name));
    if (!columns.length) return res.status(400).json({ message: 'Provide at least one supported field.' });
    if (resource.name === 'categories' && valuesByColumn.has('name')) {
      const duplicate = await pool.query(
        `SELECT 1 FROM ${quoteIdentifier(resource.tableName)} WHERE lower(trim(${quoteIdentifier('name')})) = lower(trim($1)) LIMIT 1`,
        [String(valuesByColumn.get('name'))]
      );
      if (duplicate.rowCount) return res.status(409).json({ message: 'A category with this name already exists.' });
    }
    const result = await withTransaction(async (client) => {
      const insertValues = new Map(columns.map(({ column_name }) => [column_name, valuesByColumn.get(column_name)]));
      for (const column of resource.columns) {
        if (column.column_name === 'id' && column.data_type === 'text' &&
            !column.column_default && column.is_nullable === 'NO' && !insertValues.has(column.column_name)) {
          insertValues.set(column.column_name, randomUUID());
        }
        if (column.column_name === 'updatedAt' && !column.column_default && column.is_nullable === 'NO' &&
            !insertValues.has(column.column_name)) {
          insertValues.set(column.column_name, new Date());
        }
      }
      const insertColumns = resource.columns.filter(({ column_name }) => insertValues.has(column_name));
      const names = insertColumns.map(({ column_name }) => quoteIdentifier(column_name)).join(', ');
      const parameters = insertColumns.map(({ column_name }) => insertValues.get(column_name));
      const placeholders = parameters.map((_, index) => `$${index + 1}`).join(', ');
      const inserted = await client.query(
        `INSERT INTO ${quoteIdentifier(resource.tableName)} (${names}) VALUES (${placeholders}) RETURNING *`,
        parameters
      );
      const schema = await getPublicSchema();
      const idColumn = resource.primaryKey.length === 1 ? resource.primaryKey[0] : null;
      await writeAuditEntry(client, schema, {
        actor: req.authUser,
        action: `created ${resource.name} record`,
        description: `Created a ${resource.name} record.`,
        resource: resource.name,
        recordId: idColumn ? inserted.rows[0][idColumn] : undefined,
        ipAddress: req.ip || req.socket.remoteAddress || null,
      });
      return inserted.rows[0];
    });
    return res.status(201).json({ data: publicRow(result, resource) });
  } catch (error) {
    return next(error);
  }
});

router.delete('/:resource/:id', async (req, res, next) => {
  try {
    const resource = await requiredResource(req.params.resource);
    if (resource.name !== 'menu' || resource.primaryKey.length !== 1) {
      return res.status(405).json({ message: 'Deleting records is not supported for this resource.' });
    }
    const key = resource.primaryKey[0];
    const result = await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT * FROM ${quoteIdentifier(resource.tableName)} WHERE ${quoteIdentifier(key)} = $1 FOR UPDATE`, [req.params.id]
      );
      if (!existing.rows[0]) { const error = new Error('Food item not found.'); error.status = 404; throw error; }
      const references = await client.query(`
        SELECT tc.table_name, kcu.column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        JOIN information_schema.constraint_column_usage ccu
          ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
          AND ccu.table_name = $1 AND ccu.column_name = $2
      `, [resource.tableName, key]);
      let referenced = false;
      for (const relation of references.rows) {
        const linked = await client.query(
          `SELECT 1 FROM ${quoteIdentifier(relation.table_name)} WHERE ${quoteIdentifier(relation.column_name)} = $1 LIMIT 1`, [req.params.id]
        );
        if (linked.rowCount) { referenced = true; break; }
      }
      let archived = false;
      if (referenced) {
        const availability = ['isAvailable', 'is_available'].find((name) => resource.writable.includes(name) && resource.columns.some((column) => column.column_name === name));
        if (!availability) { const error = new Error('This food item is linked to historical orders and cannot be safely deleted.'); error.status = 409; throw error; }
        await client.query(
          `UPDATE ${quoteIdentifier(resource.tableName)} SET ${quoteIdentifier(availability)} = false WHERE ${quoteIdentifier(key)} = $1`, [req.params.id]
        );
        archived = true;
      } else {
        await client.query(`DELETE FROM ${quoteIdentifier(resource.tableName)} WHERE ${quoteIdentifier(key)} = $1`, [req.params.id]);
      }
      const schema = await getPublicSchema();
      await writeAuditEntry(client, schema, {
        actor: req.authUser, action: archived ? 'archived menu record' : 'deleted menu record',
        description: archived ? 'Archived a menu item with historical relationships.' : 'Deleted a menu item.',
        resource: 'menu', recordId: req.params.id, ipAddress: req.ip || req.socket.remoteAddress || null,
      });
      return archived;
    });
    return res.json({ data: { deleted: !result, archived: result } });
  } catch (error) { return next(error); }
});

router.patch('/:resource/:id', async (req, res, next) => {
  try {
    const resource = await requiredResource(req.params.resource);
    if (resource.primaryKey.length !== 1) {
      return res.status(409).json({ message: 'This resource does not have a supported single-column primary key.' });
    }
    const valuesByColumn = getWritableValues(resource, req.body);
    if (!valuesByColumn.size) return res.status(400).json({ message: 'Provide at least one supported field.' });
    const key = resource.primaryKey[0];
    const result = await withTransaction(async (client) => {
      if (resource.name === 'reservations' && String(valuesByColumn.get('status')).toLowerCase() === 'confirmed') {
        const error = new Error('Use the reservation approval endpoint after payment and table availability checks.');
        error.status = 400;
        throw error;
      }
      const columns = [...valuesByColumn.keys()];
      const assignments = columns.map((column, index) => `${quoteIdentifier(column)} = $${index + 1}`);
      const values = columns.map((column) => valuesByColumn.get(column));
      const updatedAtColumn = resource.columns.find(({ column_name }) => column_name === 'updatedAt');
      if (updatedAtColumn && !valuesByColumn.has('updatedAt')) {
        assignments.push(`${quoteIdentifier('updatedAt')} = CURRENT_TIMESTAMP`);
      }
      const updated = await client.query(
        `UPDATE ${quoteIdentifier(resource.tableName)} SET ${assignments.join(', ')} WHERE ${quoteIdentifier(key)} = $${values.length + 1} RETURNING *`,
        [...values, req.params.id]
      );
      if (!updated.rows[0]) {
        const error = new Error('Record not found.');
        error.status = 404;
        throw error;
      }
      const schema = await getPublicSchema();
      await writeAuditEntry(client, schema, {
        actor: req.authUser,
        action: `updated ${resource.name} record`,
        description: `Updated a ${resource.name} record.`,
        resource: resource.name,
        recordId: req.params.id,
        ipAddress: req.ip || req.socket.remoteAddress || null,
      });
      return updated.rows[0];
    });
    return res.json({ data: publicRow(result, resource) });
  } catch (error) {
    return next(error);
  }
});

function getWritableValues(resource, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    const error = new Error('A JSON object is required.');
    error.status = 400;
    throw error;
  }
  const metadata = new Map(resource.columns.map((column) => [column.column_name, column]));
  const values = new Map();
  for (const [field, value] of Object.entries(body)) {
    const column = metadata.get(field);
    if (!resource.writable.includes(field) || !column || column.is_generated !== 'NEVER' || column.is_identity === 'YES') {
      const error = new Error(`Field '${field}' cannot be changed through this resource.`);
      error.status = 400;
      throw error;
    }
    let normalizedValue = value;
    if (field === 'status') {
      const normalizedStatus = String(value).toLowerCase();
      if (sensitiveStatuses[resource.name] && !sensitiveStatuses[resource.name].has(normalizedStatus)) {
        const error = new Error(`Unsupported status for ${resource.name}.`);
        error.status = 400;
        throw error;
      }
      if (column.enum_values.length) {
        const aliases = resource.name === 'orders'
          ? { new: 'pending', ready_for_pickup: 'ready' }
          : {};
        const enumStatus = aliases[normalizedStatus] || normalizedStatus;
        normalizedValue = column.enum_values.find((item) => item.toLowerCase() === enumStatus);
        if (!normalizedValue) {
          const error = new Error(`Status '${value}' is not supported by the connected database.`);
          error.status = 400;
          throw error;
        }
      }
    }
    if (value !== null && typeof value === 'object' && !['json', 'jsonb'].includes(column.data_type)) {
      const error = new Error(`Field '${field}' must be a scalar value.`);
      error.status = 400;
      throw error;
    }
    values.set(field, normalizedValue);
  }
  return values;
}

export default router;
