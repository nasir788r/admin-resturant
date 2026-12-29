import bcrypt from 'bcryptjs';
import pool from '../config/db.js';

if (process.env.NODE_ENV === 'production') throw new Error('This command is only available in development.');
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!email || !password || password.length < 8 || password.length > 72) throw new Error('Set valid development ADMIN_EMAIL and ADMIN_PASSWORD values.');
const hash = await bcrypt.hash(password, 12);
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(hashtext('zaykaos-development-owner'))");
  const owners = await client.query("SELECT id FROM admin_users WHERE role='ADMIN' FOR UPDATE");
  if (owners.rowCount > 1) throw new Error('Multiple owner records found; no credentials were changed.');
  let owner;
  if (owners.rowCount === 1) {
    owner = await client.query("UPDATE admin_users SET email=$1,password_hash=$2,is_active=true,updated_at=now() WHERE id=$3 RETURNING id", [email,hash,owners.rows[0].id]);
    await client.query('DELETE FROM admin_sessions WHERE admin_user_id=$1', [owner.rows[0].id]);
  } else {
    owner = await client.query("INSERT INTO admin_users(email,password_hash,role,is_active,full_name) VALUES($1,$2,'ADMIN',true,'Owner') RETURNING id", [email,hash]);
  }
  await client.query('COMMIT');
  console.log('Development owner configured; previous owner sessions were revoked.');
} catch (error) {
  await client.query('ROLLBACK');
  console.error('Owner configuration failed:', error.code || error.message);
  process.exitCode = 1;
} finally { client.release(); await pool.end(); }
