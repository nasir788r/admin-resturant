import assert from 'node:assert/strict';
import { test } from 'node:test';
import app from '../src/index.js';
import pool from '../src/config/db.js';
import { hashPassword } from '../src/auth/passwords.js';

test('settings session login, persistence and logout', async () => {
  const hash = await hashPassword('test password 12345');
  const original = pool.query; let session = null;
  pool.query = async (sql, values) => {
    if (sql.startsWith('SELECT id,password_hash')) return { rows:[{id:7,password_hash:hash,is_active:true}] };
    if (sql.startsWith('INSERT INTO admin_sessions')) { session=values[0]; return { rows:[] }; }
    if (sql.startsWith('UPDATE admin_users')) return { rows:[] };
    if (sql.includes('FROM admin_sessions s')) return { rows:values[0]===session ? [{id:7,name:'Owner',email:'owner@example.test',role:'ADMIN',permissions:{'*':['*']}}] : [] };
    if (sql.startsWith('DELETE FROM admin_sessions')) { session=null; return { rows:[] }; }
    throw new Error('Unexpected database query');
  };
  const server=app.listen(0); await new Promise((resolve)=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${server.address().port}`; const headers={'origin':'http://localhost:5174','content-type':'application/json'};
  try {
    assert.equal((await fetch(`${base}/api/admin/auth/me`)).status,401);
    assert.equal((await fetch(`${base}/api/admin/auth/login`,{method:'POST',headers,body:JSON.stringify({email:'owner@example.test',password:'wrong'})})).status,401);
    const login=await fetch(`${base}/api/admin/auth/login`,{method:'POST',headers,body:JSON.stringify({email:'owner@example.test',password:'test password 12345'})});
    assert.equal(login.status,200); const cookie=login.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(`${base}/api/admin/auth/me`,{headers:{cookie}})).status,200);
    assert.equal((await fetch(`${base}/api/admin/auth/me`,{headers:{cookie}})).status,200);
    assert.equal((await fetch(`${base}/api/admin/auth/logout`,{method:'POST',headers:{...headers,cookie}})).status,200);
    assert.equal((await fetch(`${base}/api/admin/auth/me`,{headers:{cookie}})).status,401);
  } finally { pool.query=original; await new Promise((resolve)=>server.close(resolve)); }
});
