import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BadgeCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  CreditCard,
  Download,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Ticket,
  UserRound,
  UsersRound,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../auth/AuthContext';

const pageSize = 25;
const orderPageSize = 8;

const resourceConfig = {
  customers: {
    title: 'Customers',
    description: 'Customer profiles, contact information, and purchase history.',
    filterLabel: 'Account status',
  },
  payments: {
    title: 'Payments & Transactions',
    description: 'Transaction records, payment methods, and settlement status.',
    filterLabel: 'Payment status',
  },
  offers: {
    title: 'Offers & Promotions',
    description: 'Discounts, validity, usage limits, and active promotions.',
    filterLabel: 'Offer status',
  },
  catering: {
    title: 'Catering & Events',
    description: 'Event requests, guest counts, and booking progress.',
    filterLabel: 'Booking status',
  },
};

const valueFor = (record, ...fields) =>
  fields.map((field) => record?.[field]).find((value) => value !== null && value !== undefined && value !== '');

const fieldExists = (module, ...names) => names.find((name) =>
  module?.fields?.some((field) => field.name === name)
);

const normalizeStatus = (value) => String(value ?? '').toLowerCase().replaceAll(' ', '_');

const statusLabel = (value) => {
  const status = normalizeStatus(value);
  if (!status) return 'Unknown';
  return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const formatDate = (value, options = { dateStyle: 'medium' }) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(undefined, options).format(date);
};

const formatMoney = (value, currency = 'PKR') => {
  if (value === null || value === undefined || value === '') return '—';
  const amount = Number(value);
  if (!Number.isFinite(amount)) return String(value);
  return `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const initialsFor = (name) =>
  String(name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');

const StatusBadge = ({ value, prefix = '' }) => {
  const normalized = normalizeStatus(value);
  return (
    <span className={`business-status-badge ${prefix}${normalized || 'unknown'}`}>
      <span className="business-status-dot" />
      {statusLabel(value)}
    </span>
  );
};

const CustomerCard = ({ customer, onViewProfile }) => {
  const name = valueFor(customer, 'name', 'fullName', 'full_name') || 'Customer';
  const accountStatus = valueFor(customer, 'accountStatus', 'account_status', 'status');
  const verified = valueFor(customer, 'isVerified', 'is_verified');
  return (
    <article className="business-card customer-business-card">
      <header className="business-card-header">
        <div className="customer-card-identity">
          <div className="customer-avatar" aria-hidden="true">{initialsFor(name)}</div>
          <div className="business-card-title">
            <p className="eyebrow">Customer profile</p>
            <h2>{name}</h2>
          </div>
        </div>
        {accountStatus ? <StatusBadge value={accountStatus} /> : verified ? (
          <span className="business-status-badge verified"><BadgeCheck size={14} /> Verified</span>
        ) : <span className="business-status-badge unknown">Unverified</span>}
      </header>

      <div className="business-card-details">
        <p><Mail size={15} /><span>{valueFor(customer, 'email') || 'Email unavailable'}</span></p>
        <p><Phone size={15} /><span>{valueFor(customer, 'phone') || 'Phone unavailable'}</span></p>
        <p><CalendarDays size={15} /><span>Joined {formatDate(valueFor(customer, 'createdAt', 'created_at'))}</span></p>
      </div>

      <footer className="business-card-footer">
        <span className="business-subtle-meta">
          {verified ? <><ShieldCheck size={14} /> Identity verified</> : <><UserRound size={14} /> {statusLabel(valueFor(customer, 'role'))}</>}
        </span>
        <button type="button" className="business-secondary-button" onClick={() => onViewProfile(customer)}>
          View profile
        </button>
      </footer>
    </article>
  );
};

const CustomerProfileDialog = ({ customer, onClose }) => {
  const [orders, setOrders] = useState([]);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersOffset, setOrdersOffset] = useState(0);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState('');
  const customerId = valueFor(customer, 'id', 'userId', 'user_id');

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError('');
    try {
      const modulesResponse = await api.get('/modules');
      const orderModule = modulesResponse.data.modules.find((item) => item.name === 'orders');
      const userField = fieldExists(orderModule, 'userId', 'user_id', 'customer_id', 'customerId');
      if (!userField) throw new Error('Order history is unavailable because orders are not linked to customers in the current schema.');
      const response = await api.get('/orders', {
        params: {
          limit: orderPageSize,
          offset: ordersOffset,
          filter: { [userField]: String(customerId) },
          sort: fieldExists(orderModule, 'createdAt', 'created_at', 'order_date'),
          direction: 'desc',
        },
      });
      setOrders(response.data.data);
      setOrdersTotal(response.data.pagination.total);
    } catch (requestError) {
      setOrdersError(requestError.response?.data?.message || requestError.message || 'Could not load customer order history.');
    } finally {
      setOrdersLoading(false);
    }
  }, [customerId, ordersOffset]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  const name = valueFor(customer, 'name', 'fullName', 'full_name') || 'Customer';
  return (
    <div className="business-dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <aside className="business-detail-panel" role="dialog" aria-modal="true" aria-labelledby="customer-profile-title">
        <header className="business-detail-header">
          <div>
            <p className="eyebrow">Customer profile</p>
            <h2 id="customer-profile-title">{name}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close customer profile" onClick={onClose}><X size={17} /></button>
        </header>
        <div className="business-detail-content">
          <div className="customer-profile-summary">
            <div className="customer-avatar large" aria-hidden="true">{initialsFor(name)}</div>
            <div>
              <strong>{name}</strong>
              <span>Customer ID · {customerId || '—'}</span>
            </div>
          </div>
          <div className="business-detail-grid">
            <div><small>Email</small><span>{valueFor(customer, 'email') || '—'}</span></div>
            <div><small>Phone</small><span>{valueFor(customer, 'phone') || '—'}</span></div>
            <div><small>Account status</small><span>{statusLabel(valueFor(customer, 'accountStatus', 'account_status', 'status') || 'unknown')}</span></div>
            <div><small>Joined</small><span>{formatDate(valueFor(customer, 'createdAt', 'created_at'))}</span></div>
            <div><small>Last active</small><span>{formatDate(valueFor(customer, 'lastLoginAt', 'last_login_at'), { dateStyle: 'medium', timeStyle: 'short' })}</span></div>
            <div><small>Email verification</small><span>{valueFor(customer, 'isVerified', 'is_verified') ? 'Verified' : 'Not verified'}</span></div>
          </div>
          <section className="customer-order-history">
            <div className="business-section-heading">
              <div><ShoppingBag size={17} /><h3>Order history</h3></div>
              <span>{ordersTotal} {ordersTotal === 1 ? 'order' : 'orders'}</span>
            </div>
            {ordersError && <div className="error-box" role="alert">{ordersError}</div>}
            {ordersLoading ? <div className="loading-state">Loading order history...</div> : orders.length ? (
              <ul className="customer-order-list">
                {orders.map((order) => (
                  <li key={order.id || order.order_id}>
                    <div>
                      <strong>#{order.id || order.order_id || '—'}</strong>
                      <small>{formatDate(valueFor(order, 'createdAt', 'created_at', 'order_date'), { dateStyle: 'medium', timeStyle: 'short' })}</small>
                    </div>
                    <div className="customer-order-meta">
                      <StatusBadge value={valueFor(order, 'status', 'order_status')} />
                      <strong>{formatMoney(valueFor(order, 'total', 'totalAmount', 'total_amount'), order.currency)}</strong>
                    </div>
                  </li>
                ))}
              </ul>
            ) : !ordersError ? <p className="empty-state">No orders are linked to this customer yet.</p> : null}
            {ordersTotal > orderPageSize && (
              <div className="pagination">
                <span>{ordersOffset + 1}–{Math.min(ordersOffset + orderPageSize, ordersTotal)} of {ordersTotal}</span>
                <div>
                  <button type="button" className="secondary-button" disabled={ordersOffset === 0} onClick={() => setOrdersOffset(Math.max(0, ordersOffset - orderPageSize))}>Previous</button>
                  <button type="button" className="secondary-button" disabled={ordersOffset + orderPageSize >= ordersTotal} onClick={() => setOrdersOffset(ordersOffset + orderPageSize)}>Next</button>
                </div>
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
};

const PaymentCard = ({ payment, onViewDetails, onConfirm, confirming, canConfirm }) => {
  const amount = valueFor(payment, 'amount', 'total_amount');
  const pending = normalizeStatus(valueFor(payment, 'status', 'payment_status')) === 'pending';
  return (
    <article className="business-card payment-business-card">
      <header className="business-card-header">
        <div className="business-card-title">
          <p className="eyebrow">Transaction</p>
          <h2>#{valueFor(payment, 'id', 'payment_id') || '—'}</h2>
        </div>
        <StatusBadge value={valueFor(payment, 'status', 'payment_status')} />
      </header>
      <div className="payment-amount">{formatMoney(amount, payment.currency)}</div>
      <div className="business-card-details">
        <p><CreditCard size={15} /><span>{valueFor(payment, 'method', 'paymentMethod', 'payment_method') || 'Method unavailable'}</span></p>
        <p><ShoppingBag size={15} /><span>Order #{valueFor(payment, 'orderId', 'order_id') || '—'}</span></p>
        <p><Clock3 size={15} /><span>{formatDate(valueFor(payment, 'createdAt', 'created_at', 'paidAt', 'paid_at'), { dateStyle: 'medium', timeStyle: 'short' })}</span></p>
      </div>
      <footer className="business-card-footer">
        <span className="business-subtle-meta">
          {valueFor(payment, 'reference', 'transaction_id', 'referenceNumber') ? `Ref · ${valueFor(payment, 'reference', 'transaction_id', 'referenceNumber')}` : 'Transaction record'}
        </span>
        <div className="business-card-actions">
          {pending && canConfirm && <button type="button" className="business-secondary-button" disabled={confirming} onClick={() => onConfirm(payment)}>{confirming ? 'Confirming...' : 'Confirm payment'}</button>}
          <button type="button" className="business-secondary-button" onClick={() => onViewDetails(payment)}>View details</button>
        </div>
      </footer>
    </article>
  );
};

const PaymentDetailsDialog = ({ payment, onClose }) => {
  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  const details = [
    ['Transaction ID', valueFor(payment, 'id', 'payment_id')],
    ['Order ID', valueFor(payment, 'orderId', 'order_id')],
    ['Payment method', valueFor(payment, 'method', 'paymentMethod', 'payment_method')],
    ['Amount', formatMoney(valueFor(payment, 'amount', 'total_amount'), payment.currency)],
    ['Status', statusLabel(valueFor(payment, 'status', 'payment_status'))],
    ['Reference', valueFor(payment, 'reference', 'transaction_id', 'referenceNumber')],
    ['Created', formatDate(valueFor(payment, 'createdAt', 'created_at'), { dateStyle: 'medium', timeStyle: 'short' })],
  ];
  return (
    <div className="business-dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="business-info-dialog" role="dialog" aria-modal="true" aria-labelledby="payment-detail-title">
        <header className="business-detail-header">
          <div><p className="eyebrow">Payment details</p><h2 id="payment-detail-title">Transaction #{valueFor(payment, 'id', 'payment_id') || '—'}</h2></div>
          <button type="button" className="icon-button" aria-label="Close payment details" onClick={onClose}><X size={17} /></button>
        </header>
        <div className="business-detail-grid">
          {details.map(([label, value]) => (
            <div key={label}><small>{label}</small><span>{value || '—'}</span></div>
          ))}
        </div>
      </section>
    </div>
  );
};

const OfferCard = ({ offer, onEdit, canEdit }) => {
  const discountType = String(valueFor(offer, 'discountType', 'discount_type') || '').toLowerCase();
  const discount = Number(valueFor(offer, 'discountValue', 'discount_value'));
  const discountLabel = discountType.includes('percent')
    ? `${discount || 0}% off`
    : `${formatMoney(discount, offer.currency)} off`;
  const active = Boolean(valueFor(offer, 'isActive', 'is_active'));
  const expires = valueFor(offer, 'expiresAt', 'expires_at', 'validUntil', 'valid_until');
  const used = valueFor(offer, 'usedCount', 'used_count');
  const limit = valueFor(offer, 'usageLimit', 'usage_limit');
  return (
    <article className="business-card offer-business-card">
      <header className="business-card-header">
        <div className="offer-code-wrap">
          <span className="offer-icon"><Ticket size={18} /></span>
          <div className="business-card-title">
            <p className="eyebrow">Promotion code</p>
            <h2>{valueFor(offer, 'code', 'name') || 'Offer'}</h2>
          </div>
        </div>
        <span className={`business-status-badge ${active ? 'active' : 'inactive'}`}>
          <span className="business-status-dot" />{active ? 'Active' : 'Inactive'}
        </span>
      </header>
      {valueFor(offer, 'description') && <p className="offer-description">{offer.description}</p>}
      <div className="offer-discount">
        <CircleDollarSign size={19} />
        <strong>{discountLabel}</strong>
      </div>
      <div className="offer-facts">
        <div><small>Minimum order</small><strong>{formatMoney(valueFor(offer, 'minOrderAmount', 'min_order_amount') ?? 0, offer.currency)}</strong></div>
        <div><small>Maximum discount</small><strong>{formatMoney(valueFor(offer, 'maxDiscount', 'max_discount'), offer.currency)}</strong></div>
        <div><small>Usage</small><strong>{used ?? 0}{limit ? ` / ${limit}` : ' used'}</strong></div>
        <div><small>Expires</small><strong>{expires ? formatDate(expires) : 'No expiry'}</strong></div>
      </div>
      <footer className="business-card-footer">
        <span className="business-subtle-meta"><CalendarDays size={14} /> Created {formatDate(valueFor(offer, 'createdAt', 'created_at'))}</span>
        {canEdit && <button type="button" className="business-secondary-button" onClick={() => onEdit(offer)}><Pencil size={14} /> Edit</button>}
      </footer>
    </article>
  );
};

const inputValueFor = (value, type) => {
  if (value === null || value === undefined) return '';
  if (type === 'datetime-local') {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }
  return String(value);
};

const OfferEditorDialog = ({ editing, module, writableFields, form, setForm, onClose, onSubmit, saving }) => {
  const fields = writableFields.map((name) => module.fields.find((field) => field.name === name)).filter(Boolean);
  const title = editing ? `Edit ${valueFor(editing, 'code', 'name') || 'offer'}` : 'Create an offer';
  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [saving, onClose]);

  return (
    <div className="business-dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose();
    }}>
      <form className="offer-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="offer-editor-title" onSubmit={onSubmit}>
        <header className="business-detail-header">
          <div><p className="eyebrow">Offers & promotions</p><h2 id="offer-editor-title">{title}</h2></div>
          <button type="button" className="icon-button" aria-label="Close offer form" onClick={onClose} disabled={saving}><X size={17} /></button>
        </header>
        <div className="offer-editor-fields">
          {fields.map((field) => {
            const boolean = field.type === 'boolean';
            const numeric = /int|numeric|decimal|double precision|real/.test(field.type);
            const dateTime = /timestamp|datetime/i.test(field.type);
            return (
              <label key={field.name} className={`offer-editor-field ${boolean ? 'boolean' : ''}`}>
                <span>{field.name.replace(/([A-Z])/g, ' $1').replaceAll('_', ' ')}</span>
                {boolean ? (
                  <span className="offer-checkbox-row">
                    <input
                      type="checkbox"
                      checked={Boolean(form[field.name])}
                      onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.checked }))}
                    />
                    <span>{form[field.name] ? 'Active' : 'Inactive'}</span>
                  </span>
                ) : (
                  <input
                    type={dateTime ? 'datetime-local' : numeric ? 'number' : 'text'}
                    step={numeric && !/int/.test(field.type) ? 'any' : undefined}
                    value={dateTime ? inputValueFor(form[field.name], 'datetime-local') : form[field.name] ?? ''}
                    required={field.required}
                    onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.value }))}
                  />
                )}
              </label>
            );
          })}
        </div>
        <div className="offer-editor-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="primary-button" disabled={saving || !fields.length}>{saving ? 'Saving…' : 'Save offer'}</button>
        </div>
      </form>
    </div>
  );
};

const CateringCard = ({ request, canWrite, onStatus }) => {
  const id = valueFor(request, 'id', 'request_id');
  const status = normalizeStatus(valueFor(request, 'status', 'booking_status'));
  const statusField = valueFor(request, 'status') !== undefined ? 'status' : 'booking_status';
  const actions = status === 'pending'
    ? [{ label: 'Approve', value: 'approved', icon: CheckCircle2 }, { label: 'Reject', value: 'rejected', icon: XCircle }]
    : status === 'approved'
      ? [{ label: 'Mark complete', value: 'completed', icon: Check }]
      : [];
  return (
    <article className="business-card catering-business-card">
      <header className="business-card-header">
        <div className="business-card-title">
          <p className="eyebrow">Event request</p>
          <h2>{valueFor(request, 'event_name', 'eventName', 'name', 'event_type', 'eventType') || `Request #${id || '—'}`}</h2>
        </div>
        <StatusBadge value={status} />
      </header>
      <div className="business-card-details">
        <p><UserRound size={15} /><span>{valueFor(request, 'customer_name', 'customerName', 'name', 'contact_name', 'contactName') || 'Customer details unavailable'}</span></p>
        <p><Mail size={15} /><span>{valueFor(request, 'email', 'customer_email', 'customerEmail') || 'Email unavailable'}</span></p>
        <p><Phone size={15} /><span>{valueFor(request, 'phone', 'customer_phone', 'customerPhone') || 'Phone unavailable'}</span></p>
        <p><CalendarDays size={15} /><span>{formatDate(valueFor(request, 'event_date', 'eventDate', 'date', 'starts_at', 'startsAt'))}</span></p>
        <p><UsersRound size={15} /><span>{valueFor(request, 'guest_count', 'guestCount', 'guests', 'number_of_guests') ?? '—'} guests</span></p>
      </div>
      {canWrite && actions.length > 0 && (
        <footer className="business-card-footer catering-actions">
          {actions.map(({ label, value, icon: Icon }) => (
            <button type="button" key={value} className={`business-action-button ${value}`} onClick={() => onStatus(request, statusField, value)}>
              <Icon size={15} />{label}
            </button>
          ))}
          {status !== 'cancelled' && status !== 'completed' && (
            <button type="button" className="business-action-button cancelled" onClick={() => onStatus(request, statusField, 'cancelled')}>
              <XCircle size={15} /> Cancel
            </button>
          )}
        </footer>
      )}
    </article>
  );
};

const CateringUnavailable = () => (
  <div className="business-unavailable">
    <div className="business-unavailable-icon"><CalendarDays size={22} /></div>
    <h2>Catering data isn’t connected</h2>
    <p>The current database schema does not expose a catering or event-request resource. No sample requests are shown. Connect an existing catering data source to manage event bookings here.</p>
  </div>
);

const getFilterField = (resource, module) => {
  if (resource === 'customers') return fieldExists(module, 'accountStatus', 'account_status', 'status');
  if (resource === 'payments') return fieldExists(module, 'status', 'payment_status');
  if (resource === 'offers') return fieldExists(module, 'isActive', 'is_active');
  if (resource === 'catering') return fieldExists(module, 'status', 'booking_status');
  return null;
};

const getFilterConfiguration = (resource, module, records) => {
  if (resource === 'customers' && getFilterField(resource, module)) {
    const field = getFilterField(resource, module);
    const values = [...new Set(records.map((record) => record[field]).filter((value) => value !== null && value !== undefined && value !== ''))];
    return { field, label: resourceConfig.customers.filterLabel, options: values.map((value) => ({ value: String(value), label: statusLabel(value) })) };
  }
  if (resource === 'payments' && getFilterField(resource, module)) {
    const field = getFilterField(resource, module);
    const values = ['pending', 'confirmed', 'paid', 'failed', 'refunded', 'expired'];
    return { field, label: resourceConfig.payments.filterLabel, options: values.map((value) => ({ value, label: statusLabel(value) })) };
  }
  if (resource === 'offers' && getFilterField(resource, module)) {
    const field = getFilterField(resource, module);
    return { field, label: resourceConfig.offers.filterLabel, options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] };
  }
  if (resource === 'catering' && getFilterField(resource, module)) {
    const field = getFilterField(resource, module);
    const values = ['pending', 'approved', 'rejected', 'completed', 'cancelled'];
    return { field, label: resourceConfig.catering.filterLabel, options: values.map((value) => ({ value, label: statusLabel(value) })) };
  }
  return null;
};

const BusinessManagementPage = ({ resource }) => {
  const [searchParams] = useSearchParams();
  const { can } = useAuth();
  const config = resourceConfig[resource];
  const [module, setModule] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sourceMissing, setSourceMissing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [offerEditor, setOfferEditor] = useState(null);
  const [offerForm, setOfferForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [workingId, setWorkingId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setSourceMissing(false);
    try {
      const modulesResponse = await api.get('/modules');
      const found = modulesResponse.data.modules.find((item) => item.name === resource);
      if (!found) {
        setModule(null);
        setRecords([]);
        setTotal(0);
        setSourceMissing(true);
        return;
      }

      const filterField = getFilterField(resource, found);
      const sortField = fieldExists(found, 'createdAt', 'created_at', 'date', 'event_date', 'eventDate');
      const params = { limit: pageSize, offset, q: search || undefined, sort: sortField, direction: 'desc', period: searchParams.get('period') || undefined };
      if (statusFilter && filterField) params.filter = { [filterField]: statusFilter };
      const response = await api.get(`/${resource}`, { params });
      setModule(found);
      setRecords(response.data.data);
      setTotal(response.data.pagination.total);

    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || `Could not load ${config.title.toLowerCase()}.`);
    } finally {
      setLoading(false);
    }
  }, [config.title, offset, resource, search, statusFilter, searchParams]);

  useEffect(() => {
    load();
  }, [load]);

  const writableFields = module?.writableFields || [];
  const idField = module?.primaryKey?.length === 1 ? module.primaryKey[0] : null;
  const filterConfig = useMemo(() => getFilterConfiguration(resource, module, records), [module, records, resource]);

  const openOfferEditor = (offer = null) => {
    setOfferEditor(offer || false);
    setOfferForm(offer
      ? Object.fromEntries(writableFields.map((field) => [field, offer[field] ?? '']))
      : Object.fromEntries(writableFields.map((field) => [field, field === 'isActive' || field === 'is_active' ? true : ''])));
  };

  const closeOfferEditor = () => {
    if (saving) return;
    setOfferEditor(null);
    setOfferForm({});
  };

  const saveOffer = async (event) => {
    event.preventDefault();
    if (!module?.canWrite || !writableFields.length || !can('offers', offerEditor ? 'edit' : 'create')) return;
    setSaving(true);
    setError('');
    try {
      const payload = Object.fromEntries(writableFields.map((field) => {
        const metadata = module.fields.find((item) => item.name === field);
        const value = offerForm[field];
        return [field, value === '' && !metadata?.required ? null : value];
      }));
      if (offerEditor) {
        await api.patch(`/offers/${encodeURIComponent(offerEditor[idField])}`, payload);
      } else {
        await api.post('/offers', payload);
      }
      setOfferEditor(null);
      setOfferForm({});
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'The offer could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const updateCateringStatus = async (request, field, status) => {
    const id = valueFor(request, idField || 'id', 'id', 'request_id');
    setWorkingId(id);
    setError('');
    try {
      await api.patch(`/catering/${encodeURIComponent(id)}`, { [field]: status });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'The event request status could not be updated.');
    } finally {
      setWorkingId(null);
    }
  };

  const confirmPayment = async (payment) => {
    const id = valueFor(payment, idField || 'id', 'id', 'payment_id');
    if (!id) return;
    setWorkingId(id);
    setError('');
    try {
      const { data } = await api.post(`/payments/${encodeURIComponent(id)}/confirm`);
      setRecords((current) => current.map((item) => String(valueFor(item, idField || 'id', 'id', 'payment_id')) === String(id) ? data.data : item));
      window.dispatchEvent(new Event('zaykaos:payments-updated'));
      window.dispatchEvent(new Event('zaykaos:notifications-updated'));
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'The payment could not be confirmed.');
    } finally {
      setWorkingId(null);
    }
  };

  const exportCsv = () => {
    const fields = module?.fields?.map((field) => field.name).filter((field) =>
      records.some((record) => Object.hasOwn(record, field))
    ) || [];
    if (!fields.length || !records.length) return;
    const rows = [fields, ...records.map((record) => fields.map((field) => record[field] ?? ''))];
    const csv = rows.map((row) => row.map((cell) =>
      `"${String(cell).replaceAll('"', '""')}"`
    ).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${resource}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const submitSearch = (event) => {
    event.preventDefault();
    setOffset(0);
    setSearch(query.trim());
  };

  useEffect(() => {
    if (!offerEditor || saving) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') closeOfferEditor();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [offerEditor, saving]);

  if (!config) return null;
  const readOnly = module && !module.canWrite;
  const canCreateOffer = resource === 'offers' && module?.canWrite && idField && can('offers', 'create');
  const canEditOffer = resource === 'offers' && module?.canWrite && can('offers', 'edit');
  const canConfirmPayment = resource === 'payments' && idField && can('payments', 'manage');
  const filterOptions = filterConfig?.options || [];
  const headerIcon = {
    customers: UsersRound,
    payments: CreditCard,
    offers: Tag,
    catering: CalendarDays,
  }[resource];
  const HeaderIcon = headerIcon;

  return (
    <div className={`page-stack business-management-page ${resource}-management-page`}>
      <div className="page-header business-page-header">
        <div>
          <p className="eyebrow">Business management</p>
          <h1>{config.title}</h1>
          <p className="business-page-subtitle">{config.description}</p>
        </div>
        <div className="business-page-actions">
          {module && <span className="business-record-count"><strong>{total}</strong> {total === 1 ? 'record' : 'records'}</span>}
          {records.length > 0 && (
            <button type="button" className="secondary-button" onClick={exportCsv}>
              <Download size={16} /> Export CSV
            </button>
          )}
          {canCreateOffer && (
            <button type="button" className="primary-button small" onClick={() => openOfferEditor()}>
              <Plus size={16} /> Create offer
            </button>
          )}
        </div>
      </div>

      {!sourceMissing && (
        <section className="business-toolbar" aria-label={`${config.title} search and filters`}>
          <form className="business-search" onSubmit={submitSearch}>
            <Search size={17} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${config.title.toLowerCase()}...`} aria-label={`Search ${config.title.toLowerCase()}`} />
            <button type="submit" className="secondary-button">Search</button>
          </form>
          {filterConfig && (
            <label className="business-filter">
              <span>{filterConfig.label}</span>
              <select value={statusFilter} onChange={(event) => { setOffset(0); setStatusFilter(event.target.value); }}>
                <option value="">All</option>
                {filterOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
          )}
        </section>
      )}

      {error && <div className="error-box" role="alert">{error}</div>}
      {readOnly && (resource === 'customers' || (resource === 'payments' && !canConfirmPayment)) && (
        <div className="business-readonly-note">
          <ShieldCheck size={15} /> {resource === 'customers' ? 'Customer profiles' : 'Payment transactions'} are read-only through the connected API.
        </div>
      )}

      {loading ? (
        <div className="loading-state">Loading {config.title.toLowerCase()}...</div>
      ) : sourceMissing ? (
        <CateringUnavailable />
      ) : records.length ? (
        <div className={`business-card-grid ${resource}-card-grid`}>
          {resource === 'customers' && records.map((customer, index) => (
            <CustomerCard key={customer[idField] || index} customer={customer} onViewProfile={setSelectedCustomer} />
          ))}
          {resource === 'payments' && records.map((payment, index) => (
            <PaymentCard key={payment[idField] || index} payment={payment} onViewDetails={setSelectedPayment} onConfirm={confirmPayment} confirming={String(workingId) === String(valueFor(payment, idField || 'id', 'id', 'payment_id'))} canConfirm={canConfirmPayment} />
          ))}
          {resource === 'offers' && records.map((offer, index) => (
            <OfferCard key={offer[idField] || index} offer={offer} onEdit={openOfferEditor} canEdit={canEditOffer} />
          ))}
          {resource === 'catering' && records.map((request, index) => (
            <CateringCard
              key={request[idField] || index}
              request={request}
              canWrite={Boolean(module?.canWrite && idField && can('catering', 'edit'))}
              onStatus={updateCateringStatus}
            />
          ))}
        </div>
      ) : (
        <div className="business-empty-state">
          <span className="business-empty-icon"><HeaderIcon size={21} /></span>
          <h2>{`No ${config.title.toLowerCase()} found`}</h2>
          <p>{search || statusFilter ? 'Try adjusting your search or filters.' : 'There are no records in this data source yet.'}</p>
        </div>
      )}

      {!loading && !sourceMissing && total > 0 && (
        <div className="pagination">
          <span>{offset + 1}–{Math.min(offset + pageSize, total)} of {total}</span>
          <div>
            <button type="button" className="secondary-button" disabled={offset === 0} onClick={() => setOffset(Math.max(offset - pageSize, 0))}>Previous</button>
            <button type="button" className="secondary-button" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}>Next</button>
          </div>
        </div>
      )}

      {selectedCustomer && <CustomerProfileDialog customer={selectedCustomer} onClose={() => setSelectedCustomer(null)} />}
      {selectedPayment && <PaymentDetailsDialog payment={selectedPayment} onClose={() => setSelectedPayment(null)} />}
      {offerEditor !== null && (
        <OfferEditorDialog
          editing={offerEditor}
          module={module}
          writableFields={writableFields}
          form={offerForm}
          setForm={setOfferForm}
          onClose={closeOfferEditor}
          onSubmit={saveOffer}
          saving={saving}
        />
      )}
    </div>
  );
};

export default BusinessManagementPage;
