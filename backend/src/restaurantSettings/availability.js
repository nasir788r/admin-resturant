const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Pakistan has no daylight-saving transitions; an explicit offset keeps the
// calculation independent of the server's timezone.
const pakistanParts = (instant) => {
  const local = new Date(instant.getTime() + 5 * 60 * 60 * 1000);
  return { day: local.getUTCDay(), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
};
const minutes = (value) => {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value || '')) return null;
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
};

export function isWithinWorkingHours(hours, instant = new Date()) {
  const current = pakistanParts(instant);
  const today = hours.find((item) => item.day === days[current.day]);
  const yesterday = hours.find((item) => item.day === days[(current.day + 6) % 7]);
  const within = (item, previousDay) => {
    if (!item?.isOpen) return false;
    const start = minutes(item.openingTime), end = minutes(item.closingTime);
    if (start === null || end === null || start === end) return false;
    if (previousDay) return end < start && current.minutes < end;
    return end < start ? current.minutes >= start : current.minutes >= start && current.minutes < end;
  };
  return within(today, false) || within(yesterday, true);
}

export function calculateAvailability(settings, activeOrders, instant = new Date()) {
  const expired = settings.operatingMode === 'CLOSED' && settings.closedUntil && new Date(settings.closedUntil) <= instant;
  const operatingMode = expired ? 'AUTO' : settings.operatingMode;
  const isRestaurantOpen = operatingMode === 'OPEN' || (operatingMode === 'AUTO' && isWithinWorkingHours(settings.workingHours || [], instant));
  const belowLimit = settings.maximumActiveOrders == null || activeOrders < settings.maximumActiveOrders;
  const ordering = isRestaurantOpen && settings.onlineOrdersEnabled && belowLimit;
  const pickupAvailable = Boolean(ordering && settings.pickupEnabled);
  const deliveryAvailable = Boolean(ordering && settings.deliveryEnabled);
  return { operatingMode, isRestaurantOpen, checkoutAvailable: pickupAvailable || deliveryAvailable, pickupAvailable, deliveryAvailable, reservationAvailable: Boolean(settings.reservationsEnabled) };
}
