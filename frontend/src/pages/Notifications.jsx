import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  BellRing,
  CalendarRange,
  Check,
  CheckCheck,
  CircleAlert,
  CreditCard,
  Megaphone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import api from '../api/client';

const pageSize = 20;

const typeMeta = {
  order: { label: 'Order', icon: ShoppingBag, tone: 'orange' },
  reservation: { label: 'Reservation', icon: CalendarRange, tone: 'gold' },
  payment: { label: 'Payment', icon: CreditCard, tone: 'green' },
  catering: { label: 'Catering', icon: UtensilsCrossed, tone: 'purple' },
  alert: { label: 'Alert', icon: CircleAlert, tone: 'red' },
  promo: { label: 'Promotion', icon: Sparkles, tone: 'gold' },
  system: { label: 'System', icon: Megaphone, tone: 'neutral' },
};

const getTypeMeta = (type) => {
  const key = String(type || 'system').toLowerCase();
  if (key.includes('order')) return typeMeta.order;
  if (key.includes('reserv') || key.includes('table')) return typeMeta.reservation;
  if (key.includes('pay') || key.includes('refund')) return typeMeta.payment;
  if (key.includes('cater') || key.includes('event')) return typeMeta.catering;
  if (key.includes('alert') || key.includes('warn') || key.includes('error')) return typeMeta.alert;
  if (key.includes('promo') || key.includes('offer')) return typeMeta.promo;
  return typeMeta[key] || { label: key.replaceAll('_', ' '), icon: Bell, tone: 'neutral' };
};

const formatTimestamp = (value) => {
  if (!value) return 'Just now';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds >= 0 && diffSeconds < 60) return 'Just now';
  if (diffSeconds >= 60 && diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds >= 3600 && diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const notifyUpdated = () => {
  window.dispatchEvent(new Event('zaykaos:notifications-updated'));
};

const emptyForm = {
  title: '',
  message: '',
  type: 'system',
  link: '',
};

const Notifications = () => {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [liveAlerts, setLiveAlerts] = useState([]);
  const [summary, setSummary] = useState({ total: 0, unread: 0, read: 0, liveAlerts: 0 });
  const [capabilities, setCapabilities] = useState({
    hasStoredTable: false,
    canCreate: false,
    canMarkRead: false,
    canDelete: false,
  });
  const [types, setTypes] = useState([]);
  const [statusTab, setStatusTab] = useState('all');
  const [typeFilter, setTypeFilter] = useState('');
  const [queryInput, setQueryInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [totalFiltered, setTotalFiltered] = useState(0);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [creating, setCreating] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/notifications', {
        params: {
          status: statusTab === 'all' ? undefined : statusTab,
          type: typeFilter || undefined,
          q: search || undefined,
          limit: pageSize,
          offset,
        },
      });
      setNotifications(data.data || []);
      setLiveAlerts(data.liveAlerts || []);
      setSummary(data.summary || { total: 0, unread: 0, read: 0, liveAlerts: 0 });
      setCapabilities({
        hasStoredTable: Boolean(data.hasStoredTable),
        canCreate: Boolean(data.canCreate),
        canMarkRead: Boolean(data.canMarkRead),
        canDelete: Boolean(data.canDelete),
      });
      setTypes(data.types || []);
      setTotalFiltered(data.pagination?.total || 0);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, [offset, search, statusTab, typeFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleRead = async (item) => {
    setWorkingId(item.id);
    setError('');
    setFeedback('');
    try {
      await api.patch(`/notifications/${encodeURIComponent(item.id)}`, { isRead: !item.isRead });
      notifyUpdated();
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update notification status.');
    } finally {
      setWorkingId(null);
    }
  };

  const markAllRead = async () => {
    setMarkingAll(true);
    setError('');
    setFeedback('');
    try {
      const { data } = await api.post('/notifications/mark-all-read');
      setFeedback(data.updated ? `Marked ${data.updated} notification${data.updated === 1 ? '' : 's'} as read.` : 'All notifications are already read.');
      notifyUpdated();
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not mark notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const deleteNotification = async (item) => {
    setWorkingId(item.id);
    setError('');
    setFeedback('');
    try {
      await api.delete(`/notifications/${encodeURIComponent(item.id)}`);
      setFeedback('Notification deleted.');
      notifyUpdated();
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not delete notification.');
    } finally {
      setWorkingId(null);
    }
  };

  const submitNew = async (event) => {
    event.preventDefault();
    setSavingNew(true);
    setError('');
    setFeedback('');
    try {
      await api.post('/notifications', form);
      setCreating(false);
      setForm(emptyForm);
      setFeedback('Notification published.');
      notifyUpdated();
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not publish notification.');
    } finally {
      setSavingNew(false);
    }
  };

  const openTargetLink = (link) => {
    if (!link) return;
    if (link.startsWith('/')) {
      navigate(link);
    } else {
      window.open(link, '_blank', 'noopener,noreferrer');
    }
  };

  const viewNotification = async (item) => {
    if (!item.isRead && capabilities.canMarkRead) await toggleRead(item);
    openTargetLink(item.link);
  };

  return (
    <div className="page-stack notifications-page">
      <div className="page-header">
        <div>
          <p className="eyebrow">System &amp; alerts</p>
          <h1>Notifications</h1>
          <p className="notifications-subtitle">
            Monitor live operational alerts, unread activity updates, and restaurant announcements.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="secondary-button" onClick={load} disabled={loading}>
            <RefreshCw size={16} /> Refresh
          </button>
          {capabilities.canMarkRead && (
            <button
              type="button"
              className="secondary-button"
              onClick={markAllRead}
              disabled={markingAll || summary.unread === 0}
            >
              <CheckCheck size={16} /> {markingAll ? 'Updating...' : 'Mark all read'}
            </button>
          )}
          {capabilities.canCreate && (
            <button
              type="button"
              className="primary-button small"
              onClick={() => {
                setForm(emptyForm);
                setCreating(true);
              }}
            >
              <Plus size={16} /> New notification
            </button>
          )}
        </div>
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}
      {feedback && (
        <div className="notifications-success" role="status">
          <Check size={16} /> <span>{feedback}</span>
        </div>
      )}

      <div className="metric-grid compact">
        <div className="metric-card orange">
          <div className="metric-head"><div className="metric-icon"><BellRing size={18} /></div></div>
          <h3>{summary.liveAlerts}</h3>
          <p>Live Alerts</p>
        </div>
        <div className="metric-card gold">
          <div className="metric-head"><div className="metric-icon"><Bell size={18} /></div></div>
          <h3>{summary.unread}</h3>
          <p>Unread</p>
        </div>
        <div className="metric-card green">
          <div className="metric-head"><div className="metric-icon"><CheckCheck size={18} /></div></div>
          <h3>{summary.read}</h3>
          <p>Read</p>
        </div>
        <div className="metric-card">
          <div className="metric-head"><div className="metric-icon"><Megaphone size={18} /></div></div>
          <h3>{summary.total}</h3>
          <p>Total Stored</p>
        </div>
      </div>

      {liveAlerts.length > 0 && (
        <section className="panel notifications-alerts-panel" aria-label="Live operational alerts">
          <div className="panel-header">
            <div>
              <h3>Attention Needed</h3>
              <p className="notifications-panel-note">Live counts from restaurant operations requiring action.</p>
            </div>
          </div>
          <div className="notifications-alerts-grid">
            {liveAlerts.map((alert) => {
              const meta = getTypeMeta(alert.type);
              const Icon = meta.icon;
              return (
                <article key={alert.id} className={`notification-alert-card tone-${meta.tone}`}>
                  <div className="notification-alert-icon"><Icon size={18} /></div>
                  <div className="notification-alert-body">
                    <div className="notification-alert-head">
                      <strong>{alert.title}</strong>
                      <span className="notification-count-pill">{alert.count}</span>
                    </div>
                    <p>{alert.message}</p>
                  </div>
                  <button
                    type="button"
                    className="secondary-button notification-alert-cta"
                    onClick={() => navigate(alert.link)}
                  >
                    {alert.cta} <ArrowRight size={14} />
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section className="panel notifications-feed-panel">
        <div className="notifications-toolbar">
          <div className="notifications-tabs" role="tablist" aria-label="Filter notifications by read state">
            {[
              { key: 'all', label: 'All', count: summary.total },
              { key: 'unread', label: 'Unread', count: summary.unread },
              { key: 'read', label: 'Read', count: summary.read },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={statusTab === item.key}
                className={statusTab === item.key ? 'active' : ''}
                onClick={() => {
                  setOffset(0);
                  setStatusTab(item.key);
                }}
              >
                <span>{item.label}</span>
                <small>{item.count}</small>
              </button>
            ))}
          </div>

          <form
            className="notifications-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              setOffset(0);
              setSearch(queryInput.trim());
            }}
          >
            <label className="notifications-search-box">
              <Search size={16} />
              <input
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
                placeholder="Search notifications..."
                aria-label="Search notifications"
              />
              {queryInput && (
                <button
                  type="button"
                  className="notifications-clear-btn"
                  aria-label="Clear search"
                  onClick={() => {
                    setQueryInput('');
                    setSearch('');
                    setOffset(0);
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </label>

            {types.length > 0 && (
              <select
                className="notifications-type-select"
                aria-label="Filter by notification type"
                value={typeFilter}
                onChange={(event) => {
                  setOffset(0);
                  setTypeFilter(event.target.value);
                }}
              >
                <option value="">All categories</option>
                {types.map((type) => (
                  <option key={type} value={type}>{getTypeMeta(type).label}</option>
                ))}
              </select>
            )}

            <button type="submit" className="secondary-button">Search</button>
          </form>
        </div>

        {loading ? (
          <div className="loading-state">Loading notifications...</div>
        ) : !capabilities.hasStoredTable ? (
          <div className="notifications-empty-state">
            <div className="notifications-empty-icon"><Bell size={22} /></div>
            <h2>{liveAlerts.length ? 'Live operational alerts are active above' : 'All caught up'}</h2>
            <p>
              No dedicated notifications table was detected in the connected database schema, so live alerts from orders, reservations, payments, and catering are shown automatically.
            </p>
          </div>
        ) : notifications.length === 0 ? (
          <div className="notifications-empty-state">
            <div className="notifications-empty-icon"><Bell size={22} /></div>
            <h2>{search || typeFilter || statusTab !== 'all' ? 'No matching notifications' : 'No notifications yet'}</h2>
            <p>
              {search || typeFilter || statusTab !== 'all'
                ? 'Try clearing your search or switching notification filters.'
                : 'New restaurant updates and announcements will appear here.'}
            </p>
          </div>
        ) : (
          <>
            <div className="notifications-list">
              {notifications.map((item) => {
                const meta = getTypeMeta(item.type);
                const Icon = meta.icon;
                const busy = workingId === item.id;
                return (
                  <article
                    key={item.id}
                    className={`notification-item ${item.isRead ? 'read' : 'unread'}`}
                  >
                    <div className={`notification-item-icon tone-${meta.tone}`}>
                      <Icon size={18} />
                    </div>
                    <div className="notification-item-content">
                      <div className="notification-item-top">
                        <div className="notification-item-heading">
                          {!item.isRead && <span className="notification-unread-dot" aria-label="Unread" />}
                          <h4>{item.title}</h4>
                          <span className={`notification-type-badge tone-${meta.tone}`}>{meta.label}</span>
                        </div>
                        <time className="notification-time">{formatTimestamp(item.createdAt)}</time>
                      </div>
                      {item.message && <p className="notification-item-message">{item.message}</p>}
                      <div className="notification-item-actions">
                        {item.link && (
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => viewNotification(item)}
                          >
                            Open <ArrowRight size={14} />
                          </button>
                        )}
                        {capabilities.canMarkRead && (
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={busy}
                            onClick={() => toggleRead(item)}
                          >
                            {item.isRead ? <><RotateCcw size={14} /> Mark unread</> : <><Check size={14} /> Mark read</>}
                          </button>
                        )}
                        {capabilities.canDelete && (
                          <button
                            type="button"
                            className="secondary-button danger-text"
                            disabled={busy}
                            aria-label={`Delete notification ${item.title}`}
                            onClick={() => deleteNotification(item)}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="pagination">
              <span>
                {totalFiltered
                  ? `${offset + 1}-${Math.min(offset + pageSize, totalFiltered)} of ${totalFiltered}`
                  : '0 notifications'}
              </span>
              <div>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(offset - pageSize, 0))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={offset + pageSize >= totalFiltered}
                  onClick={() => setOffset(offset + pageSize)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {creating && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCreating(false);
          }}
        >
          <form className="edit-modal notification-create-modal" onSubmit={submitNew}>
            <div className="panel-header">
              <h2>New notification</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Close"
                onClick={() => setCreating(false)}
              >
                <X size={17} />
              </button>
            </div>
            <label className="field">
              <span>Title</span>
              <input
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="e.g. Kitchen maintenance window"
                maxLength={160}
                required
              />
            </label>
            <label className="field">
              <span>Category</span>
              <select
                value={form.type}
                onChange={(event) => setForm({ ...form, type: event.target.value })}
              >
                <option value="system">System</option>
                <option value="order">Order</option>
                <option value="reservation">Reservation</option>
                <option value="payment">Payment</option>
                <option value="promo">Promotion</option>
                <option value="alert">Alert</option>
              </select>
            </label>
            <label className="field">
              <span>Message</span>
              <textarea
                rows={4}
                value={form.message}
                onChange={(event) => setForm({ ...form, message: event.target.value })}
                placeholder="Write the notification details..."
                maxLength={2000}
                required
              />
            </label>
            <label className="field">
              <span>Target link (optional)</span>
              <input
                value={form.link}
                onChange={(event) => setForm({ ...form, link: event.target.value })}
                placeholder="/orders or https://..."
                maxLength={500}
              />
            </label>
            <div className="page-actions">
              <button type="button" className="secondary-button" onClick={() => setCreating(false)} disabled={savingNew}>
                Cancel
              </button>
              <button type="submit" className="primary-button" disabled={savingNew}>
                {savingNew ? 'Publishing...' : 'Publish notification'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default Notifications;
