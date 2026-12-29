import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import pool from '../config/db.js';
import { hashPassword } from '../auth/passwords.js';

if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Run this command in an interactive terminal.');
let hide = false;
const output = new Writable({ write(chunk, encoding, done) { if (!hide) process.stdout.write(chunk, encoding); done(); } });
const prompt = createInterface({ input: process.stdin, output, terminal: true });
const question = (label) => new Promise((resolve) => prompt.question(label, resolve));
try {
  const email = (await question('Owner email: ')).trim().toLowerCase();
  process.stdout.write('New password (12–128 characters): '); hide = true;
  const password = await question(''); hide = false; process.stdout.write('\nConfirm password: '); hide = true;
  const confirmation = await question(''); hide = false; process.stdout.write('\n');
  if (password !== confirmation) throw new Error('Passwords do not match.');
  const passwordHash = await hashPassword(password);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const owner = await client.query("UPDATE admin_users SET password_hash=$1,updated_at=now() WHERE lower(email)=$2 AND role='ADMIN' AND is_active=true RETURNING id", [passwordHash,email]);
    if (owner.rowCount !== 1) throw new Error('An active owner with that email was not found.');
    await client.query('DELETE FROM admin_sessions WHERE admin_user_id=$1', [owner.rows[0].id]);
    await client.query('COMMIT');
    console.log('Owner password updated and existing sessions revoked.');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
} catch (error) { console.error(error.message); process.exitCode=1; }
finally { prompt.close(); await pool.end(); }
