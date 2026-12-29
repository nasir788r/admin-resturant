export const recordAdminActivity = async (client, {
  actor,
  action,
  description,
  resource = null,
  recordId = null,
  ipAddress = null,
  details = {},
}) => {
  await client.query(`
    INSERT INTO admin_activity_logs
      (actor_id, actor_name, actor_email, action, description, resource, record_id, ip_address, details)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
  `, [
    actor?.id ?? null,
    actor?.name || actor?.email || 'Unknown',
    actor?.email || 'unknown',
    action,
    description || '',
    resource,
    recordId === null || recordId === undefined ? null : String(recordId),
    ipAddress,
    JSON.stringify(details),
  ]);
};
