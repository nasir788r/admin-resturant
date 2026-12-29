import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getNotificationColumns, normalizeRow } from '../src/routes/notifications.js';

test('getNotificationColumns detects Prisma camelCase Notification columns', () => {
  const resource = {
    primaryKey: ['id'],
    columns: [
      { column_name: 'id' },
      { column_name: 'title' },
      { column_name: 'message' },
      { column_name: 'type' },
      { column_name: 'isRead' },
      { column_name: 'readAt' },
      { column_name: 'createdAt' },
      { column_name: 'actionUrl' },
    ],
  };

  const cols = getNotificationColumns(resource);
  assert.deepEqual(cols, {
    id: 'id',
    title: 'title',
    message: 'message',
    type: 'type',
    isRead: 'isRead',
    readAt: 'readAt',
    createdAt: 'createdAt',
    updatedAt: null,
    link: 'actionUrl',
    userId: null,
  });
});

test('normalizeRow maps snake_case notification rows and hides sensitive columns', () => {
  const resource = {
    primaryKey: ['notification_id'],
    columns: [
      { column_name: 'notification_id' },
      { column_name: 'subject' },
      { column_name: 'body' },
      { column_name: 'category' },
      { column_name: 'read_at' },
      { column_name: 'created_at' },
      { column_name: 'secret_token' },
    ],
  };
  const cols = getNotificationColumns(resource);

  const unread = normalizeRow({
    notification_id: 7,
    subject: 'New Order #104',
    body: 'Table 4 placed a dine-in order.',
    category: 'ORDER',
    read_at: null,
    created_at: '2026-12-07T13:00:00Z',
    secret_token: 'hidden',
  }, resource, cols);

  assert.equal(unread.id, 7);
  assert.equal(unread.title, 'New Order #104');
  assert.equal(unread.message, 'Table 4 placed a dine-in order.');
  assert.equal(unread.type, 'order');
  assert.equal(unread.isRead, false);
  assert.equal(Object.hasOwn(unread.raw, 'secret_token'), false);

  const read = normalizeRow({
    notification_id: 8,
    subject: 'Payment Received',
    body: 'PKR 4,200 settled.',
    category: 'payment',
    read_at: '2026-12-07T13:05:00Z',
    created_at: '2026-12-07T13:00:00Z',
  }, resource, cols);

  assert.equal(read.isRead, true);
  assert.equal(read.readAt, '2026-12-07T13:05:00Z');
});
