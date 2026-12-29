const period = (value) => value === 'all' ? 'all' : value;
export const reportRoute = (section, value) => {
  const routes = {
    revenue: '/payments', customers: '/customers', orders: '/orders', reservations: '/reservations',
    delivery: '/deliveries', complaints: '/complaints', catering: '/catering', menu: '/orders',
  };
  const params = new URLSearchParams({ period: period(value) });
  if (section === 'customers') params.set('filter', 'new');
  if (section === 'delivery') params.set('status', 'delivered');
  return `${routes[section]}?${params}`;
};
