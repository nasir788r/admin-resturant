export const permissionSections = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'orders', label: 'Orders' },
  { key: 'reservations', label: 'Reservations' },
  { key: 'tables', label: 'Tables' },
  { key: 'menu', label: 'Menu Management' },
  { key: 'customers', label: 'Customers' },
  { key: 'payments', label: 'Payments' },
  { key: 'offers', label: 'Offers & Promotions' },
  { key: 'complaints', label: 'Complaints' },
  { key: 'catering', label: 'Catering & Events' },
  { key: 'settings', label: 'Restaurant Settings' },
  { key: 'staff', label: 'Staff & Roles' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'website', label: 'Website Management' },
  { key: 'activity', label: 'Activity Logs' },
  { key: 'deliveries', label: 'Delivery Management' },
];

export const permissionActions = ['view', 'create', 'edit', 'delete', 'manage'];

export const normalizePermissions = (permissions) => {
  if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions)) return {};
  const normalized = {};
  for (const { key } of permissionSections) {
    const actions = permissions[key];
    if (!Array.isArray(actions)) continue;
    const supported = actions.filter((action) => permissionActions.includes(action));
    if (supported.length) normalized[key] = [...new Set(supported)];
  }
  if (Array.isArray(permissions['*']) && permissions['*'].includes('*')) {
    normalized['*'] = ['*'];
  }
  return normalized;
};

export const hasPermission = (permissions, section, action) => {
  const normalized = normalizePermissions(permissions);
  if (normalized['*']?.includes('*')) return true;
  const actions = normalized[section] || [];
  return actions.includes('manage') || actions.includes(action);
};

export const permissionsAreSubset = (candidate, maximum) => permissionSections.every(({ key }) =>
  permissionActions.every((action) =>
    !hasPermission(candidate, key, action) || hasPermission(maximum, key, action)
  )
);

export const permissionCount = (permissions) => permissionSections.reduce((total, { key }) =>
  total + permissionActions.filter((action) => hasPermission(permissions, key, action)).length,
0);
