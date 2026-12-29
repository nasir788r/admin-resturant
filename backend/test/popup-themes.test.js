import { test } from 'node:test';
import assert from 'node:assert/strict';
import { themes, colorsForTheme, matchTheme } from '../../frontend/src/pages/WebsiteManagement/popupThemes.js';
import { addDays, fromLocalInput, toLocalInput, formatPakistan } from '../../frontend/src/pages/WebsiteManagement/popupDates.js';

test('both themes restore only when all five saved colors match', () => {
  for (const theme of themes) assert.equal(matchTheme(colorsForTheme(theme))?.name, theme.name);
  assert.equal(matchTheme({ ...colorsForTheme(themes[0]), buttonTextColor: '#123456' }), undefined);
  assert.equal(matchTheme({ backgroundColor:'#F7EFE3', textColor:'#69422C', buttonColor:'#78482E' }), undefined);
});

test('Pakistan date conversion and expiry durations remain consistent across midnight', () => {
  const start = fromLocalInput('2026-12-25T14:00');
  assert.equal(start, '2026-12-25T09:00:00.000Z');
  assert.equal(toLocalInput(start), '2026-12-25T14:00');
  assert.equal(toLocalInput(addDays(start,7)), '2027-01-01T14:00');
  for (const days of [1,3,4,7,15,30]) assert.equal((new Date(addDays(start,days))-new Date(start))/86400000,days);
  assert.match(formatPakistan(start), /02:00 pm/i);
});
