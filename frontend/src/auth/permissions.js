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

export const navigationPermissions = [
  { section: 'dashboard', path: '/' },
  { section: 'orders', path: '/orders' },
  { section: 'reservations', path: '/reservations' },
  { section: 'tables', path: '/tables' },
  { section: 'menu', path: '/menu' },
  { section: 'menu', path: '/categories' },
  { section: 'deliveries', path: '/deliveries' },
  { section: 'customers', path: '/customers' },
  { section: 'payments', path: '/payments' },
  { section: 'offers', path: '/offers' },
  { section: 'complaints', path: '/complaints' },
  { section: 'catering', path: '/catering' },
  { section: 'dashboard', path: '/reports' },
  { section: 'settings', path: '/settings' },
  { section: 'staff', path: '/staff' },
  { section: 'notifications', path: '/notifications' },
  { section: 'website', path: '/website' },
  { section: 'activity', path: '/activity' },
];

export const hasPermission = (permissions, section, action) => {
  if (permissions?.['*']?.includes('*')) return true;
  const allowed = permissions?.[section];
  return Array.isArray(allowed) && (allowed.includes('manage') || allowed.includes(action));
};

export const landingPath = (permissions) =>
  navigationPermissions.find(({ section }) => hasPermission(permissions, section, 'view'))?.path || '/';
