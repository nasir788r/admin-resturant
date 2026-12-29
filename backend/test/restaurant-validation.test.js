import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSettings } from '../src/restaurantSettings/validation.js';

const sample = () => ({
  operatingMode: 'AUTO', closedUntil: null, showClosedPopup: true,
  onlineOrdersEnabled: true, pickupEnabled: true, deliveryEnabled: true, reservationsEnabled: true,
  minimumOrderAmount: 0, minimumDeliveryAmount: 0, maximumActiveOrders: null,
  preparationTimeMinutes: 30, pickupTimeMinutes: 30, deliveryTimeMinutes: 45,
  minimumGuests: 1, maximumGuests: 20, advanceBookingDays: 30,
  minimumDurationMinutes: 30, maximumDurationMinutes: 180, allowSameDayReservation: true,
  closedTitle: '', closedMessage: '', orderingUnavailableMessage: '', pickupUnavailableMessage: '', deliveryUnavailableMessage: '', reservationUnavailableMessage: '',
  workingHours: ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map((day) => ({ day, isOpen: true, openingTime: '14:00', closingTime: '01:00' })),
});

test('validates overnight hours and unlimited capacity', () => assert.doesNotThrow(() => validateSettings(sample())));
test('rejects invalid guest ranges, malformed times and negative prices', () => {
  assert.throws(() => validateSettings({ ...sample(), minimumGuests: 30 }), /Maximum/);
  assert.throws(() => validateSettings({ ...sample(), minimumOrderAmount: -1 }), /minimumOrderAmount/);
  const invalid = sample(); invalid.workingHours[0].openingTime = '25:00';
  assert.throws(() => validateSettings(invalid), /opening/);
});
