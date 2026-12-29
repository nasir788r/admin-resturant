const flags = ['showClosedPopup', 'onlineOrdersEnabled', 'pickupEnabled', 'deliveryEnabled', 'reservationsEnabled', 'allowSameDayReservation'];
const numbers = ['minimumOrderAmount', 'minimumDeliveryAmount', 'maximumActiveOrders', 'preparationTimeMinutes', 'pickupTimeMinutes', 'deliveryTimeMinutes', 'minimumGuests', 'maximumGuests', 'advanceBookingDays', 'minimumDurationMinutes', 'maximumDurationMinutes'];
const text = ['closedTitle', 'closedMessage', 'orderingUnavailableMessage', 'pickupUnavailableMessage', 'deliveryUnavailableMessage', 'reservationUnavailableMessage'];
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const invalid = (message) => { throw Object.assign(new Error(message), { status: 400 }); };

export function validateSettings(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) invalid('Settings must be an object.');
  if (!['AUTO', 'OPEN', 'CLOSED'].includes(data.operatingMode)) invalid('Invalid operating mode.');
  for (const key of flags) if (typeof data[key] !== 'boolean') invalid(`${key} must be true or false.`);
  for (const key of numbers) {
    if (key === 'maximumActiveOrders' && data[key] === null) continue;
    const value = data[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (key !== 'minimumOrderAmount' && key !== 'minimumDeliveryAmount' && !Number.isInteger(value))) invalid(`${key} must be a valid non-negative number.`);
  }
  for (const key of ['maximumActiveOrders', 'preparationTimeMinutes', 'pickupTimeMinutes', 'deliveryTimeMinutes', 'minimumGuests', 'maximumGuests', 'minimumDurationMinutes', 'maximumDurationMinutes']) if (data[key] !== null && data[key] < 1) invalid(`${key} must be positive.`);
  if (data.maximumGuests < data.minimumGuests || data.maximumDurationMinutes < data.minimumDurationMinutes) invalid('Maximum values must not be lower than minimum values.');
  for (const key of text) if (typeof data[key] !== 'string' || data[key].length > 1000) invalid(`${key} must be text of at most 1000 characters.`);
  if (data.closedUntil !== null && (!data.closedUntil || Number.isNaN(Date.parse(data.closedUntil)))) invalid('Invalid reopening date.');
  if (!Array.isArray(data.workingHours) || data.workingHours.length !== 7 || new Set(data.workingHours.map((item) => item.day)).size !== 7) invalid('Provide all seven working days.');
  for (const item of data.workingHours) {
    if (!weekdays.includes(item.day) || typeof item.isOpen !== 'boolean' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.openingTime || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.closingTime || '') || item.openingTime === item.closingTime) invalid('Each day requires valid, distinct opening and closing times.');
  }
  return data;
}
