import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pool from '../config/db.js';

const migrationsPath = fileURLToPath(new URL('../../migrations/', import.meta.url));
const client = await pool.connect();
try {
  const files = (await readdir(migrationsPath)).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    const migration = await readFile(new URL(`../../migrations/${file}`, import.meta.url), 'utf8');
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`zaykaos-admin-${file}`]);
    await client.query(migration);
    await client.query('COMMIT');
  }
  console.log('Database migrations applied.');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('Staff and roles migration failed:', error.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
