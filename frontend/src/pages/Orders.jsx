import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bike,
  CalendarDays,
  Check,
  CheckCircle2,
  ChefHat,
  CircleAlert,
  CircleX,
  Clock3,
  CreditCard,
  Eye,
  Home,
  MapPin,
  PackageCheck,
  Phone,
  Search,
  ShoppingBag,
  Store,
  Truck,
  UserRound,
  X,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../auth/AuthContext';

const pageSizes = [12, 24, 48];
const statusOptions = [
  { value: '', label: 'All statuses' },
  { value: 'pending', label: 'New / Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'ready', label: 'Ready' },
  { value: 'out_for_delivery', label: 'Out for delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

const valueFor = (record, ...fields) =>
  fields.map((field) => record?.[field]).find((value) => value !== null && value !== undefined && value !== '');

const normalizeStatus = (order) =>
  String(valueFor(order, 'status', 'order_status') || '').toLowerCase().replaceAll(' ', '_');

const fulfillmentFor = (order) => {
  const type = String(valueFor(order, 'fulfillmentType', 'fulfillment_type', 'type') || '').toLowerCase();
  if (type.includes('pickup')) return 'pickup';
  if (type.includes('deliver') || valueFor(order, 'address', 'addressId', 'address_id')) return 'delivery';
  return Number(valueFor(order, 'deliveryFee', 'delivery_fee') || 0) > 0 ? 'delivery' : 'pickup';
};

const formatMoney = (value, currency) => {
  if (value === null || value === undefined || value === '') return '—';
  const amount = Number(value);
  if (!Number.isFinite(amount)) return String(value);
  return `${currency || 'PKR'} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const formatDate = (value) => {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const formatStatus = (status) => {
  if (status === 'pending' || status === 'new') return 'New';
  if (status === 'out_for_delivery') return 'Out for delivery';
  if (status === 'ready_for_pickup') return 'Ready for pickup';
  return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const displayOrderNumber = (order) => {
  const number = valueFor(order, 'daily_order_number', 'dailyOrderNumber');
  return number === undefined ? '---' : String(number).padStart(3, '0');
};

const getItems = (order) => {
  if (Array.isArray(order.items)) return order.items;
  if (Array.isArray(order.orderItems)) return order.orderItems;
  return [];
};

const getAddress = (order) => {
  const address = order.address;
  if (typeof address === 'string') return address;
  if (!address || typeof address !== 'object') {
    return valueFor(order, 'deliveryAddress', 'delivery_address', 'addressLine', 'address_line');
  }
  return [
    address.label,
    address.line1,
    address.line2,
    address.city,
    address.state,
    address.postalCode || address.postal_code,
    address.country,
  ].filter(Boolean).join(', ');
};

const getPayment = (order) => {
  const payment = Array.isArray(order.payments) ? order.payments[0] : order.payment;
  return {
    method: valueFor(order, 'paymentMethod', 'payment_method') || payment?.method,
    status: valueFor(order, 'paymentStatus', 'payment_status') || payment?.status,
  };
};

const getAction = (order) => {
  const status = normalizeStatus(order);
  const fulfillment = fulfillmentFor(order);
  if (['new', 'pending'].includes(status)) return { label: 'Confirm order', nextStatus: 'confirmed', icon: CheckCircle2, tone: 'orange' };
  if (status === 'confirmed') return { label: 'Start preparing', nextStatus: 'preparing', icon: ChefHat, tone: 'blue' };
  if (status === 'preparing') return { label: 'Mark as ready', nextStatus: 'ready', icon: PackageCheck, tone: 'green' };
  if (status === 'ready' && fulfillment === 'delivery') return { label: 'Manage delivery', nextStatus: null, icon: Bike, tone: 'purple' };
  if (status === 'out_for_delivery') return { label: 'Mark as delivered', nextStatus: 'delivered', icon: House, tone: 'green' };
  return null;
};

const getProgress = (order) => {
  const pickup = fulfillmentFor(order) === 'pickup';
  const steps = pickup
    ? ['New', 'Confirmed', 'Preparing', 'Ready for pickup']
    : ['New', 'Confirmed', 'Preparing', 'Ready', 'Out for delivery', 'Delivered'];
  const status = normalizeStatus(order);
  const stepIndex = status === 'pending' || status === 'new'
    ? 0
    : steps.findIndex((step) => {
      if (step === 'Ready for pickup') return status === 'ready' || status === 'ready_for_pickup';
      return step.toLowerCase().replaceAll(' ', '_') === status;
    });
  return { steps, stepIndex, cancelled: status === 'cancelled' };
};

const OrderProgress = ({ order }) => {
  const { steps, stepIndex, cancelled } = getProgress(order);
  if (cancelled) {
    return <div className="order-cancelled-note"><CircleX size={15} /> This order was cancelled</div>;
  }

  return (
    <ol className="order-progress" aria-label="Order progress">
      {steps.map((step, index) => (
        <li key={step} className={index <= stepIndex ? 'complete' : ''}>
          <span className="progress-marker">{index < stepIndex ? <Check size={12} /> : index + 1}</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
};

const FulfillmentBadge = ({ order }) => {
  const status = normalizeStatus(order);
  const pickup = fulfillmentFor(order) === 'pickup';
  const Icon = pickup ? (status === 'ready' || status === 'ready_for_pickup' ? Store : ShoppingBag)
    : status === 'out_for_delivery' ? Bike
      : status === 'delivered' ? Home : Truck;
  return (
    <span className={`fulfillment-badge ${pickup ? 'pickup' : 'delivery'}`}>
      <Icon size={15} />
      {pickup ? 'Pickup' : status === 'out_for_delivery' ? 'Out for delivery' : status === 'delivered' ? 'Delivered' : 'Delivery'}
    </span>
  );
};

const StatusBadge = ({ order }) => {
  const status = normalizeStatus(order);
  const label = status === 'ready' && fulfillmentFor(order) === 'pickup' ? 'ready_for_pickup' : status;
  return <span className={`status-badge ${label}`}>{formatStatus(label || 'unknown')}</span>;
};

const OrderItems = ({ order, compact = false }) => {
  const items = getItems(order);
  if (!items.length) return <p className="order-no-items">Item details are unavailable for this order.</p>;
  return (
    <ul className={`order-items-list ${compact ? 'compact' : ''}`}>
      {items.map((item, index) => {
        const quantity = Number(item.quantity || 1);
        const addons = Array.isArray(item.addons)
          ? item.addons.map((addon) => typeof addon === 'string' ? addon : addon.name || addon.label).filter(Boolean).join(', ')
          : '';
        return (
          <li key={item.id || `${item.name || 'item'}-${index}`}>
            <div className="order-item-name">
              <span className="item-quantity">{quantity}×</span>
              <span>{item.name || item.productName || item.product_name || 'Menu item'}</span>
              {addons && <small>{addons}</small>}
            </div>
            <strong>{formatMoney(Number(item.price || 0) * quantity, order.currency)}</strong>
          </li>
        );
      })}
    </ul>
  );
};

const OrderTotals = ({ order }) => {
  const deliveryFee = valueFor(order, 'deliveryFee', 'delivery_fee');
  const discount = valueFor(order, 'discount');
  return (
    <div className="order-totals">
      <div><span>Subtotal</span><strong>{formatMoney(valueFor(order, 'subtotal'), order.currency)}</strong></div>
      <div><span>Delivery fee</span><strong>{formatMoney(deliveryFee ?? 0, order.currency)}</strong></div>
      <div><span>Tax</span><strong>{formatMoney(valueFor(order, 'tax') ?? 0, order.currency)}</strong></div>
      {discount !== undefined && Number(discount) > 0 && (
        <div><span>Discount</span><strong>−{formatMoney(discount, order.currency)}</strong></div>
      )}
      <div className="order-total"><span>Total</span><strong>{formatMoney(valueFor(order, 'total', 'totalAmount', 'total_amount'), order.currency)}</strong></div>
    </div>
  );
};

const OrderDetails = ({ order, onClose }) => {
  const customer = order.customer || {};
  const payment = getPayment(order);
  const address = getAddress(order);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return (
    <div className="order-detail-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <aside className="order-detail-panel" role="dialog" aria-modal="true" aria-labelledby="order-detail-title">
        <header className="order-detail-header">
          <div>
            <p className="eyebrow">Order details</p>
            <h2 id="order-detail-title">#{order.id || order.order_id || '—'}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close order details" onClick={onClose}><X size={18} /></button>
        </header>

        <div className="order-detail-content">
          <div className="order-detail-status"><StatusBadge order={order} /><FulfillmentBadge order={order} /></div>
          <div className="detail-section">
            <h3><UserRound size={16} /> Customer</h3>
            <p className="detail-primary">{customer.name || valueFor(order, 'customerName', 'customer_name') || 'Customer details unavailable'}</p>
            <p>Customer ID: {customer.id || valueFor(order, 'userId', 'user_id', 'customer_id') || '—'}</p>
            {(customer.phone || valueFor(order, 'customerPhone', 'customer_phone', 'phone')) && (
              <p><Phone size={14} /> {customer.phone || valueFor(order, 'customerPhone', 'customer_phone', 'phone')}</p>
            )}
            {customer.email && <p>{customer.email}</p>}
          </div>
          {address && (
            <div className="detail-section">
              <h3><MapPin size={16} /> Delivery address</h3>
              <p>{address}</p>
            </div>
          )}
          <div className="detail-section">
            <h3><CalendarDays size={16} /> Placed</h3>
            <p>{formatDate(valueFor(order, 'createdAt', 'created_at', 'order_date', 'created_on'))}</p>
            {valueFor(order, 'estimatedTime', 'estimated_time') && <p>Estimated preparation: {order.estimatedTime} min</p>}
          </div>
          <div className="detail-section">
            <h3><ShoppingBag size={16} /> Items</h3>
            <OrderItems order={order} />
          </div>
          <div className="detail-section">
            <h3><CreditCard size={16} /> Payment</h3>
            <p>Method: {payment.method || '—'}</p>
            <p>Status: {payment.status ? <span className={`status-badge ${String(payment.status).toLowerCase()}`}>{String(payment.status).replaceAll('_', ' ')}</span> : '—'}</p>
          </div>
          <div className="detail-section">
            <h3><Clock3 size={16} /> Order progress</h3>
            <OrderProgress order={order} />
          </div>
          {order.notes && (
            <div className="detail-section">
              <h3><CircleAlert size={16} /> Customer notes</h3>
              <p>{order.notes}</p>
            </div>
          )}
          <OrderTotals order={order} />
        </div>
      </aside>
    </div>
  );
};

const Orders = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { can } = useAuth();
  const [records, setRecords] = useState([]);
  const [module, setModule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState(searchParams.get('search') || '');
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [fulfillmentFilter, setFulfillmentFilter] = useState(searchParams.get('type') || '');
  const [period, setPeriod] = useState(searchParams.get('period') || 'all');
  const [pageSize, setPageSize] = useState(Number(searchParams.get('limit')) || 12);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [updatingId, setUpdatingId] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const modulesResponse = await api.get('/modules');
      const found = modulesResponse.data.modules.find((item) => item.name === 'orders');
      if (!found) throw new Error('The orders data table does not exist in the connected database.');

      const statusField = found.fields.find((field) => ['status', 'order_status'].includes(field.name))?.name;
      const fulfillmentField = found.fields.find((field) => ['fulfillmentType', 'fulfillment_type', 'order_type', 'type'].includes(field.name))?.name;
      const dateField = found.fields.find((field) => ['createdAt', 'created_at', 'order_date', 'created_on'].includes(field.name))?.name;
      const params = {
        limit: pageSize,
        offset,
        q: search || undefined,
        period: period === 'all' ? undefined : period,
        sort: dateField,
        direction: 'desc',
      };
      const filters = { ...(statusFilter && statusField ? { [statusField]: statusFilter } : {}), ...(fulfillmentFilter && fulfillmentField ? { [fulfillmentField]: fulfillmentFilter } : {}) };
      if (Object.keys(filters).length) params.filter = filters;
      const dataResponse = await api.get('/orders', { params });
      setModule(found);
      setRecords(dataResponse.data.data);
      setTotal(dataResponse.data.pagination.total);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Could not load orders.');
    } finally {
      setLoading(false);
    }
  }, [offset, search, statusFilter, fulfillmentFilter, period, pageSize]);

  useEffect(() => { const next = {}; if (search) next.search = search; if (statusFilter) next.status = statusFilter; if (fulfillmentFilter) next.type = fulfillmentFilter; if (period !== 'all') next.period = period; if (pageSize !== 12) next.limit = String(pageSize); setSearchParams(next, { replace: true }); }, [search, statusFilter, fulfillmentFilter, period, pageSize, setSearchParams]);

  useEffect(() => {
    load();
  }, [load]);

  const idField = useMemo(() => module?.primaryKey?.length === 1 ? module.primaryKey[0] : null, [module]);

  const updateStatus = async (order, nextStatus) => {
    const id = order[idField];
    if (!id || updatingId !== null) return;
    setUpdatingId(id);
    setError('');
    try {
      const { data } = await api.patch(`/orders/${encodeURIComponent(id)}`, { status: nextStatus });
      const updated = data.data || { ...order, status: nextStatus };
      const updatedStatus = normalizeStatus(updated);
      const stillMatchesStatus = !statusFilter || updatedStatus === statusFilter || (statusFilter === 'pending' && updatedStatus === 'new');
      setRecords((current) => stillMatchesStatus
        ? current.map((item) => item[idField] === id ? { ...item, ...updated } : item)
        : current.filter((item) => item[idField] !== id));
      if (!stillMatchesStatus) setTotal((current) => Math.max(0, current - 1));
      setSelectedOrder((current) => current && current[idField] === id ? { ...current, ...updated } : current);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'The order status could not be updated.');
    } finally {
      setUpdatingId(null);
    }
  };

  const submitSearch = (event) => {
    event.preventDefault();
    setOffset(0);
    setSearch(query.trim());
  };

  return (
    <div className="page-stack orders-page">
      <div className="page-header orders-page-header">
        <div>
          <p className="eyebrow">Restaurant operations</p>
          <h1>Orders</h1>
          <p className="orders-subtitle">A clear view of every order, from confirmation to handoff.</p>
        </div>
        <div className="orders-count"><span>{total}</span> {total === 1 ? 'order' : 'orders'}</div>
      </div>

      <section className="orders-toolbar" aria-label="Order search and filters">
        <form className="orders-search" onSubmit={submitSearch}>
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search order number, customer name or phone..." aria-label="Search orders" />
          <button type="submit" className="secondary-button">Search</button>
        </form>
        <label className="orders-filter"><span>Date</span><select value={period} onChange={(event) => { setOffset(0); setPeriod(event.target.value); }}><option value="today">Today</option><option value="3days">Last 3 Days</option><option value="7days">Last 7 Days</option><option value="all">All Time</option></select></label>
        <label className="orders-filter">
          <span>Status</span>
          <select value={statusFilter} onChange={(event) => { setOffset(0); setStatusFilter(event.target.value); }}>
            {statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label className="orders-filter"><span>Per page</span><select value={pageSize} onChange={(event) => { setOffset(0); setPageSize(Number(event.target.value)); }}>{pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
        <label className="orders-filter">
          <span>Order type</span>
          <select value={fulfillmentFilter} onChange={(event) => { setOffset(0); setFulfillmentFilter(event.target.value); }}>
            <option value="">All Orders</option><option value="pickup">Pickup Orders</option><option value="delivery">Delivery Orders</option>
          </select>
        </label>
      </section>

      {error && <div className="error-box" role="alert">{error}</div>}
      {module && !module.canWrite && (
        <div className="notice">Orders are read-only because the connected database does not permit audited changes.</div>
      )}

      {loading ? (
        <div className="loading-state">Loading orders...</div>
      ) : records.length ? (
        <div className="order-list compact-order-grid">
          {records.map((order, index) => {
            const id = order[idField] || index;
            const customer = order.customer || {};
            const payment = getPayment(order);
            const action = getAction(order);
            const ActionIcon = action?.icon;
            return (
              <article className={`order-card order-tone-${index % 6}`} key={id}>
                <header className="order-card-header">
                  <div className="order-card-title">
                    <div className="order-title-row">
                      <h2>Order #{displayOrderNumber(order)}</h2>
                      <StatusBadge order={order} />
                    </div>
                    <p><CalendarDays size={14} /> {formatDate(valueFor(order, 'createdAt', 'created_at', 'order_date', 'created_on'))}</p>
                  </div>
                  <FulfillmentBadge order={order} />
                </header>

                <div className="order-card-main">
                  <section className="order-customer-block">
                    <h3>Customer</h3>
                    <p className="customer-name"><UserRound size={15} /> {customer.name || valueFor(order, 'customerName', 'customer_name') || 'Customer details unavailable'}</p>
                    {(customer.phone || valueFor(order, 'customerPhone', 'customer_phone', 'phone')) && (
                      <p><Phone size={14} /> {customer.phone || valueFor(order, 'customerPhone', 'customer_phone', 'phone')}</p>
                    )}
                  </section>
                  <section className="order-items-block">
                    <h3>Items</h3><p className="order-item-count">{getItems(order).reduce((sum, item) => sum + Number(item.quantity || 1), 0)} items</p>
                  </section>
                  <section className="order-payment-block">
                    <h3>Payment</h3>
                    <p><CreditCard size={14} /> {payment.method || 'Method unavailable'}</p>
                    {payment.status
                      ? <p><span className={`status-badge ${String(payment.status).toLowerCase()}`}>{String(payment.status).replaceAll('_', ' ')}</span></p>
                      : <p className="muted-copy">Status unavailable</p>}
                    <p className="payment-total">{formatMoney(valueFor(order, 'total', 'totalAmount', 'total_amount'), order.currency)}</p>
                  </section>
                </div>

                <div className="order-progress-section">
                  <div className="order-progress-heading"><h3>Order progress</h3><span>{formatStatus(normalizeStatus(order) || 'unknown')}</span></div>
                  <OrderProgress order={order} />
                </div>

                <footer className="order-card-footer">
                  <button type="button" className="secondary-button order-details-button" onClick={() => setSelectedOrder(order)}>
                    <Eye size={16} /> View details
                  </button>
                  {action && module?.canWrite && idField && can('orders', 'edit') && (
                    <button
                      type="button"
                      className={`order-action-button ${action.tone}`}
                      onClick={() => action.nextStatus ? updateStatus(order, action.nextStatus) : navigate('/deliveries')}
                      disabled={updatingId === id}
                    >
                      <ActionIcon size={16} />
                      {updatingId === id ? 'Updating...' : action.label}
                    </button>
                  )}
                  {!action && normalizeStatus(order) === 'ready' && fulfillmentFor(order) === 'pickup' && (
                    <span className="pickup-ready-label"><Store size={16} /> Ready for pickup</span>
                  )}
                  {normalizeStatus(order) === 'delivered' && (
                    <span className="delivered-label"><Home size={16} /> Delivered</span>
                  )}
                  {normalizeStatus(order) === 'cancelled' && (
                    <span className="cancelled-label"><CircleX size={16} /> Cancelled</span>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state orders-empty-state">{search || statusFilter ? 'No orders match your search or filters.' : 'No orders found.'}</div>
      )}

      {!loading && total > 0 && (
        <div className="pagination">
          <span>{offset + 1}–{Math.min(offset + pageSize, total)} of {total}</span>
          <div>
            <button type="button" className="secondary-button" disabled={offset === 0} onClick={() => setOffset(Math.max(offset - pageSize, 0))}>Previous</button>
            <button type="button" className="secondary-button" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}>Next</button>
          </div>
        </div>
      )}

      {selectedOrder && <OrderDetails order={selectedOrder} onClose={() => setSelectedOrder(null)} />}
    </div>
  );
};

export default Orders;
