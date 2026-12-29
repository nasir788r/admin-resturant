import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseImage, validateSettings } from '../src/paymentSettings/validation.js';

test('payment settings reject missing fields and invalid IBANs', () => {
  const valid = { accountTitle: 'Example', accountNumber: '123', bankName: '', iban: '', instructions: '', isEnabled: true };
  assert.equal(validateSettings(valid), true);
  assert.equal(validateSettings({ ...valid, accountNumber: '' }), false);
  assert.equal(validateSettings({ ...valid, iban: 'invalid!' }), false);
});

test('image validation rejects non-image data and unsupported formats', () => {
  assert.equal(parseImage('data:image/png;base64,SGVsbG8='), null);
  assert.equal(parseImage('data:image/svg+xml;base64,SGVsbG8='), null);
});
