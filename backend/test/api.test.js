import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import app from '../src/index.js';
import { getPublicSchema, isPublicColumn, listResources, quoteIdentifier, resolveResource } from '../src/db/schema.js';

let server;
let origin;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('resource identifiers are quoted safely', () => {
  assert.equal(quoteIdentifier('orders'), '"orders"');
  assert.equal(quoteIdentifier('odd"name'), '"odd""name"');
});

test('resource visibility hides authentication and card data', () => {
  assert.equal(isPublicColumn('email'), true);
  assert.equal(isPublicColumn('password_hash'), false);
  assert.equal(isPublicColumn('passwordHash'), false);
  assert.equal(isPublicColumn('resetTokenExp'), false);
  assert.equal(isPublicColumn('card_number'), false);
  assert.ok(listResources().includes('orders'));
  assert.ok(listResources().includes('reservations'));
});

test('authentication routes are removed', async () => {
  const login = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(login.status, 404);

  const identity = await fetch(`${origin}/api/auth/me`);
  assert.equal(identity.status, 404);
});

test('shared PostgreSQL schema maps the User Side models to admin resources', async () => {
  const schema = await getPublicSchema();
  const expectedTables = {
    customers: 'User',
    categories: 'Category',
    menu: 'Product',
    orders: 'Order',
    reservations: 'Reservation',
    tables: 'RestaurantTable',
    payments: 'Payment',
    offers: 'Coupon',
  };
  for (const [resourceName, tableName] of Object.entries(expectedTables)) {
    assert.equal((await resolveResource(resourceName, schema)).tableName, tableName);
  }
});

test('admin APIs are accessible without a session', async () => {
  for (const path of [
    '/api/modules',
    '/api/customers?limit=1',
    '/api/orders?limit=1',
    '/api/dashboard/overview',
    '/api/staff',
    '/api/roles',
  ]) {
    const response = await fetch(`${origin}${path}`);
    assert.notEqual(response.status, 401, `${path} should not require sign-in`);
  }

  const health = await fetch(`${origin}/api/health`);
  assert.equal(health.status, 200);
});

test('payment confirmation uses the dedicated protected workflow', async () => {
  const response = await fetch(`${origin}/api/payments/not-a-payment/confirm`, { method: 'POST' });
  assert.equal(response.status, 404);
});

test('payment settings public list and dashboard settings are available', async () => {
  const publicResponse = await fetch(`${origin}/api/payment-settings`);
  assert.equal(publicResponse.status, 200);
  const body = await publicResponse.json();
  assert.ok(body.data.every((item) => item.isEnabled === true));
  const adminResponse = await fetch(`${origin}/api/admin/payment-settings`);
  assert.equal(adminResponse.status, 200);
});
