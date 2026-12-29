import { getResourceDefinition, quoteIdentifier, resolveResource } from './schema.js';

const firstColumn = (columns, names) => names.find((name) => columns.some((column) => column.column_name === name));

export const supportsAudit = (schema) => {
  const tableName = getResourceDefinition('activity').candidates.find((candidate) => schema.has(candidate));
  if (!tableName) return true;
  const columns = schema.get(tableName).columns;
  const actionColumn = firstColumn(columns, ['action', 'action_type', 'event', 'description']);
  const actorColumn = firstColumn(columns, ['actor_email', 'admin_email', 'email', 'actor_id', 'admin_id', 'user_id']);
  if (!actionColumn || !actorColumn) return false;

  const known = new Set([
    actionColumn,
    actorColumn,
    firstColumn(columns, ['resource', 'entity', 'entity_type', 'target_type']),
    firstColumn(columns, ['record_id', 'entity_id', 'target_id']),
    firstColumn(columns, ['details', 'metadata', 'payload']),
    firstColumn(columns, ['created_at', 'logged_at', 'timestamp']),
  ].filter(Boolean));
  return !columns.some((column) =>
    column.is_nullable === 'NO' &&
    !column.column_default &&
    column.is_identity !== 'YES' &&
    column.is_generated === 'NEVER' &&
    !known.has(column.column_name)
  );
};

export const writeAuditEntry = async (client, schema, {
  actor,
  action,
  resource,
  recordId,
  description = '',
  ipAddress = null,
  details = {},
}) => {
  const definition = getResourceDefinition('activity');
  const tableName = definition.candidates.find((candidate) => schema.has(candidate));
  if (!tableName) return;

  const table = await resolveResource('activity', schema);
  const columns = table.columns;
  const actionColumn = firstColumn(columns, ['action', 'action_type', 'event', 'description']);
  const actorColumn = firstColumn(columns, ['actor_email', 'admin_email', 'email', 'actor_id', 'admin_id', 'user_id']);
  const actorIdColumn = firstColumn(columns, ['actor_id', 'admin_id', 'user_id']);
  const actorNameColumn = firstColumn(columns, ['actor_name', 'admin_name', 'user_name']);
  const resourceColumn = firstColumn(columns, ['resource', 'entity', 'entity_type', 'target_type']);
  const recordColumn = firstColumn(columns, ['record_id', 'entity_id', 'target_id']);
  const descriptionColumn = firstColumn(columns, ['description', 'summary']);
  const ipColumn = firstColumn(columns, ['ip_address', 'ip']);
  const detailsColumn = firstColumn(columns, ['details', 'metadata', 'payload']);
  const timestampColumn = firstColumn(columns, ['created_at', 'logged_at', 'timestamp']);
  if (!actionColumn || !actorColumn) {
    const error = new Error('The existing activity log table does not support required audit fields.');
    error.status = 503;
    throw error;
  }

  const valuesByColumn = new Map([
    [actionColumn, action],
    [actorColumn, actorColumn.endsWith('email') || actorColumn === 'email' ? actor.email : actor.id],
  ]);
  if (actorIdColumn) valuesByColumn.set(actorIdColumn, actor.id);
  if (actorNameColumn) valuesByColumn.set(actorNameColumn, actor.name || actor.email);
  if (resourceColumn) valuesByColumn.set(resourceColumn, resource);
  if (recordColumn && recordId !== undefined) valuesByColumn.set(recordColumn, String(recordId));
  if (descriptionColumn && descriptionColumn !== actionColumn) valuesByColumn.set(descriptionColumn, description);
  if (ipColumn) valuesByColumn.set(ipColumn, ipAddress);
  if (detailsColumn) {
    const type = columns.find((column) => column.column_name === detailsColumn)?.data_type;
    valuesByColumn.set(detailsColumn, ['json', 'jsonb'].includes(type)
      ? { resource, recordId, ...details }
      : `${resource}:${recordId ?? ''}`);
  }
  if (timestampColumn) valuesByColumn.set(timestampColumn, new Date());
  const insertable = columns.filter((column) =>
    valuesByColumn.has(column.column_name) &&
    column.is_generated === 'NEVER' &&
    column.is_identity !== 'YES'
  );
  const omittedRequired = columns.some((column) =>
    column.is_nullable === 'NO' &&
    !column.column_default &&
    column.is_identity !== 'YES' &&
    column.is_generated === 'NEVER' &&
    !valuesByColumn.has(column.column_name)
  );
  if (omittedRequired || !insertable.length) {
    const error = new Error('The existing activity log table has additional required fields that cannot be populated safely.');
    error.status = 503;
    throw error;
  }

  const parameters = insertable.map((column) => valuesByColumn.get(column.column_name));
  const names = insertable.map((column) => quoteIdentifier(column.column_name)).join(', ');
  const placeholders = parameters.map((_, index) => `$${index + 1}`).join(', ');
  await client.query(
    `INSERT INTO ${quoteIdentifier(tableName)} (${names}) VALUES (${placeholders})`,
    parameters
  );
};
