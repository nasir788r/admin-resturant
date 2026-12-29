import { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, CheckCheck, LayoutDashboard, Menu, Package, Settings, Soup, Users, CalendarRange, TableProperties, WalletCards, BarChart3, MessageSquareWarning, Truck, UserCog, Globe, UtensilsCrossed } from 'lucide-react';
import api from '../api/client';

const navGroups = [
  {
    label: 'Overview',
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Restaurant Operations',
    items: [
      { to: '/orders', label: 'Orders', icon: Package },
      { to: '/reservations', label: 'Reservations', icon: CalendarRange },
      { to: '/tables', label: 'Tables', icon: TableProperties },
      { to: '/menu', label: 'Menu Management', icon: Soup },
      { to: '/deliveries', label: 'Delivery Management', icon: Truck },
    ],
  },
  {
    label: 'Business Management',
    items: [
      { to: '/customers', label: 'Customers', icon: Users },
      { to: '/payments', label: 'Payments', icon: WalletCards },
      { to: '/payment-settings', label: 'Payment Settings', icon: WalletCards },
      { to: '/complaints', label: 'Complaints', icon: MessageSquareWarning, hasComplaintBadge: true },
      { to: '/catering', label: 'Catering & Events', icon: UtensilsCrossed },
      { to: '/reports', label: 'Reports', icon: BarChart3 },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/settings', label: 'Restaurant Settings', icon: Settings },
      { to: '/staff', label: 'Staff & Roles', icon: UserCog },
      { to: '/notifications', label: 'Notifications', icon: Bell, hasBadge: true },
      { to: '/website', label: 'Website Management', icon: Globe },
    ],
  },
];

const Layout = () => {
  const navigate = useNavigate();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [summary, setSummary] = useState({
    unread: 0,
    liveAlertsCount: 0,
    attentionCount: 0,
    complaintUnread: 0,
    liveAlerts: [],
    recent: [],
  });
  const bellRef = useRef(null);

  const loadNotificationSummary = useCallback(async () => {
    try {
      const [{ data }, complaints] = await Promise.all([api.get('/notifications/summary'), api.get('/admin/complaints/unread-count')]);
      setSummary({
        unread: data.unread || 0,
        liveAlertsCount: data.liveAlertsCount || 0,
        attentionCount: data.attentionCount || 0,
        complaintUnread: complaints.data.unread || 0,
        liveAlerts: data.liveAlerts || [],
        recent: data.recent || [],
      });
    } catch {
      // Keep topbar silent if summary cannot be fetched
    }
  }, []);

  useEffect(() => {
    loadNotificationSummary();
    const timer = window.setInterval(loadNotificationSummary, 60000);
    const onUpdated = () => loadNotificationSummary();
    window.addEventListener('zaykaos:notifications-updated', onUpdated);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('zaykaos:notifications-updated', onUpdated);
    };
  }, [loadNotificationSummary]);

  useEffect(() => {
    if (!popoverOpen) return undefined;
    const onPointerDown = (event) => {
      if (bellRef.current && !bellRef.current.contains(event.target)) {
        setPopoverOpen(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setPopoverOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [popoverOpen]);

  const markAllRead = async () => {
    try {
      await api.post('/notifications/mark-all-read');
      window.dispatchEvent(new Event('zaykaos:notifications-updated'));
    } catch {
      // Errors are surfaced on the full Notifications page
    }
  };

  const openNotification = async (item) => {
    setPopoverOpen(false);
    if (!item.isRead) {
      try {
        await api.patch(`/notifications/${encodeURIComponent(item.id)}`, { isRead: true });
        window.dispatchEvent(new Event('zaykaos:notifications-updated'));
      } catch {
        // Navigation remains available if marking a notification read fails.
      }
    }
    const complaintRef = item.title?.toLowerCase() === 'complaint submitted'
      ? item.message?.match(/CMP-[A-Z0-9-]+/i)?.[0]
      : null;
    if (complaintRef) {
      try {
        const { data } = await api.get('/admin/complaints', { params: { q: complaintRef, limit: 1 } });
        const complaint = data.data?.[0];
        if (complaint) return navigate(`/complaints?complaint=${encodeURIComponent(complaint.id)}`);
      } catch {}
    }
    navigate(item.link?.startsWith('/') ? item.link : '/notifications');
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-block">
          <div className="brand-mark">Z</div>
          <div>
            <p className="eyebrow">Restaurant</p>
            <h2>ZaykaOS</h2>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navGroups.map((group) => (
            <div key={group.label} className="nav-group">
              <p>{group.label}</p>
              {group.items.map(({ to, label, icon: Icon, hasBadge, hasComplaintBadge }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon size={18} />
                  <span>{label}</span>
                  {hasBadge && summary.attentionCount > 0 && (
                    <span className="nav-badge">{summary.attentionCount > 99 ? '99+' : summary.attentionCount}</span>
                  )}
                  {hasComplaintBadge && summary.complaintUnread > 0 && <span className="nav-badge">{summary.complaintUnread > 99 ? '99+' : summary.complaintUnread}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="desktop-only">
            <button className="ghost-button"><Menu size={18} /></button>
          </div>

          <div className="topbar-actions">
            <div className="topbar-bell-wrap" ref={bellRef}>
              <button
                type="button"
                className="icon-button topbar-bell-btn"
                aria-label="Notifications"
                aria-expanded={popoverOpen}
                onClick={() => {
                  setPopoverOpen((open) => !open);
                  loadNotificationSummary();
                }}
              >
                <Bell size={18} />
                {summary.attentionCount > 0 && (
                  <span className="topbar-bell-badge">
                    {summary.attentionCount > 99 ? '99+' : summary.attentionCount}
                  </span>
                )}
              </button>

              {popoverOpen && (
                <section className="notification-popover" aria-label="Recent notifications">
                  <header className="notification-popover-header">
                    <div>
                      <strong>Notifications</strong>
                      <small>
                        {summary.unread} unread
                      </small>
                    </div>
                    {summary.unread > 0 && (
                      <button type="button" className="notification-popover-mark" onClick={markAllRead}>
                        <CheckCheck size={14} /> Mark all read
                      </button>
                    )}
                  </header>

                  <div className="notification-popover-body">
                    {summary.recent.filter((item) => !item.isRead).slice(0, 4).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`notification-popover-item ${item.isRead ? 'read' : 'unread'}`}
                        onClick={() => openNotification(item)}
                      >
                        <span className={`notification-popover-dot ${item.isRead ? 'read' : 'unread'}`} />
                        <div>
                          <strong>{item.title}</strong>
                          {item.message && <small>{item.message}</small>}
                        </div>
                      </button>
                    ))}

                    {summary.recent.every((item) => item.isRead) && (
                      <p className="notification-popover-empty">You are all caught up.</p>
                    )}
                  </div>

                  <footer className="notification-popover-footer">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => {
                        setPopoverOpen(false);
                        navigate('/notifications');
                      }}
                    >
                      View all notifications <ArrowRight size={14} />
                    </button>
                  </footer>
                </section>
              )}
            </div>
          </div>
        </header>

        <div className="content-area">
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default Layout;
