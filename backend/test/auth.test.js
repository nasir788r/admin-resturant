import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasPermission, permissionsAreSubset } from '../src/auth/permissions.js';
import { hashPassword, verifyPassword } from '../src/auth/passwords.js';
import { attachDefaultAdmin } from '../src/middleware/adminAuth.js';

test('password hashes verify without retaining clear text', async () => {
  const password = 'correct horse battery staple';
  const encoded = await hashPassword(password);
  assert.match(encoded, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword(password, encoded), true);
  assert.equal(await verifyPassword('incorrect password', encoded), false);
  assert.equal(await verifyPassword(password, 'legacy-unrecognized-hash'), false);
});

test('password length is validated before hashing', async () => {
  await assert.rejects(() => hashPassword('short'), { status: 400 });
  await assert.rejects(() => hashPassword('x'.repeat(129)), { status: 400 });
});

test('default admin middleware attaches full administrator context', () => {
  const req = {};
  let nextCalled = false;
  attachDefaultAdmin(req, {}, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(req.authUser.role, 'ADMIN');
  assert.equal(hasPermission(req.authUser.permissions, 'staff', 'manage'), true);
});

test('role permissions are enforced and cannot be escalated through assignment', () => {
  const manager = {
    dashboard: ['view'],
    orders: ['view', 'edit', 'manage'],
  };
  const cashier = { orders: ['view', 'create'] };
  assert.equal(hasPermission(manager, 'orders', 'edit'), true);
  assert.equal(hasPermission(manager, 'staff', 'view'), false);
  assert.equal(permissionsAreSubset(cashier, manager), true);
  assert.equal(permissionsAreSubset({ staff: ['manage'] }, manager), false);
  assert.equal(hasPermission({ '*': ['*'] }, 'staff', 'delete'), true);
});
