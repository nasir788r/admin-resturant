import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateAvailability, isWithinWorkingHours } from '../src/restaurantSettings/availability.js';

const hours = [{ day: 'Friday', isOpen: true, openingTime: '14:00', closingTime: '01:00' }];
const settings = { operatingMode: 'AUTO', workingHours: hours, onlineOrdersEnabled: true, pickupEnabled: true, deliveryEnabled: true, reservationsEnabled: true, maximumActiveOrders: null };

test('Pakistan overnight hours include the following day before closing', () => {
  assert.equal(isWithinWorkingHours(hours, new Date('2026-12-25T19:30:00Z')), true);
  assert.equal(isWithinWorkingHours(hours, new Date('2026-12-25T20:00:00Z')), false);
  assert.equal(isWithinWorkingHours(hours, new Date('2026-12-24T20:00:00Z')), false);
});

test('manual closure, capacity and independent service flags constrain checkout', () => {
  const now = new Date('2026-12-25T12:00:00Z');
  assert.equal(calculateAvailability({ ...settings, operatingMode: 'CLOSED' }, 0, now).checkoutAvailable, false);
  assert.equal(calculateAvailability({ ...settings, operatingMode: 'OPEN', maximumActiveOrders: 2 }, 2, now).checkoutAvailable, false);
  const result = calculateAvailability({ ...settings, operatingMode: 'OPEN', pickupEnabled: false }, 0, now);
  assert.equal(result.pickupAvailable, false);
  assert.equal(result.deliveryAvailable, true);
  assert.equal(calculateAvailability({ ...settings, operatingMode: 'CLOSED', closedUntil: '2026-12-25T11:00:00Z' }, 0, now).operatingMode, 'AUTO');
});
