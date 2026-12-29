import assert from 'node:assert/strict';
import { test } from 'node:test';
import app from '../src/index.js';
import pool from '../src/config/db.js';
import { themes, colorsForTheme } from '../../frontend/src/pages/WebsiteManagement/popupThemes.js';

test('popup API persists both theme color sets and returns them publicly', async () => {
  const client = await pool.connect();
  const original = pool.query;
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await client.query('BEGIN');
    pool.query = (...args) => client.query(...args);
    const base = `http://127.0.0.1:${server.address().port}`;
    const startAt = new Date(Date.now()+60000).toISOString();
    const expiresAt = new Date(Date.now()+86400000).toISOString();
    for (const theme of themes) {
      const body = { type:'NOTICE',title:'Test popup',description:'Test',isActive:false,startAt,expiresAt,...colorsForTheme(theme) };
      const created = await fetch(`${base}/api/admin/website/popups`, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body) });
      assert.equal(created.status,201);
      const item = (await created.json()).data;
      assert.equal(item.descriptionColor,theme.descriptionColor);
      assert.equal(item.buttonTextColor,theme.buttonTextColor);
      const list = await fetch(`${base}/api/admin/website/popups`);
      const saved = (await list.json()).data.find((row)=>row.id===item.id);
      assert.equal(saved.backgroundColor,theme.backgroundColor);
      assert.equal(new Date(saved.expiresAt).toISOString(),expiresAt);
      const edited = await fetch(`${base}/api/admin/website/popups/${item.id}`, { method:'PUT', headers:{'content-type':'application/json'}, body:JSON.stringify({...saved,title:'Edited popup'}) });
      assert.equal(edited.status,200);
      const updated=(await edited.json()).data;
      assert.equal(new Date(updated.startAt).toISOString(),startAt);
      assert.equal(updated.descriptionColor,theme.descriptionColor);
      const invalid=await fetch(`${base}/api/admin/website/popups/${item.id}`, { method:'PUT', headers:{'content-type':'application/json'}, body:JSON.stringify({...updated,expiresAt:startAt}) });
      assert.equal(invalid.status,400);
    }
    for (const days of [1,3,4,7,15,30]) {
      const expiry = new Date(new Date(startAt).getTime() + days * 86400000).toISOString();
      const response = await fetch(`${base}/api/admin/website/popups`, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({type:'NOTICE',title:`Duration ${days}`,description:'',isActive:false,startAt,expiresAt:expiry,...colorsForTheme(themes[0])}) });
      assert.equal(response.status,201);
      const data = (await response.json()).data;
      assert.equal(new Date(data.startAt).toISOString(),startAt);
      assert.equal(new Date(data.expiresAt).toISOString(),expiry);
    }
    const past = await fetch(`${base}/api/admin/website/popups`, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({type:'NOTICE',title:'Past',isActive:false,startAt:'2005-03-24T09:00:00Z',expiresAt:'2005-03-27T09:00:00Z',...colorsForTheme(themes[0])}) });
    assert.equal(past.status,400);
    // Route a SELECT through a test record without changing existing data.
    const sample = await client.query("SELECT * FROM website_popups WHERE title='Edited popup' AND is_active=false LIMIT 1");
    const query = pool.query;
    pool.query = (sql,...args) => sql.includes('start_at<=NOW()') ? Promise.resolve({rows:sample.rows}) : query(sql,...args);
    const response=await fetch(`${base}/api/website/popup`);
    assert.equal((await response.json()).data.descriptionColor,sample.rows[0].description_color);
  } finally {
    pool.query=original;
    await client.query('ROLLBACK'); client.release();
    await new Promise((resolve)=>server.close(resolve));
  }
});
