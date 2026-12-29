import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, CheckCircle2, CircleDollarSign, ClipboardList, CreditCard, LayoutGrid, Package, RefreshCw, Truck, Users, UtensilsCrossed, MessageSquareWarning, TableProperties } from 'lucide-react';
import api from '../api/client';

const money = (value) => `PKR ${Number(value || 0).toLocaleString()}`;
const date = new Intl.DateTimeFormat('en-PK', { dateStyle: 'full', timeZone: 'Asia/Karachi' }).format(new Date());
const tones = ['slate', 'olive', 'brown', 'purple', 'teal', 'burgundy'];
const Card = ({ label, value, icon: Icon, to, index }) => { const navigate = useNavigate(); return <button type="button" className={`dashboard-card ${tones[index % tones.length]}`} onClick={() => navigate(to)}><Icon size={19}/><span>{label}</span><strong>{value}</strong></button>; };
const Section = ({ title, children }) => <section className="dashboard-section"><h2>{title}</h2>{children}</section>;

export default function Dashboard() {
  const [data, setData] = useState(null); const [loading, setLoading] = useState(true); const [refreshing, setRefreshing] = useState(false); const [error, setError] = useState(''); const navigate = useNavigate();
  const load = useCallback(async (manual = false) => { if (manual) setRefreshing(true); else setLoading(true); try { const response = await api.get('/dashboard/overview'); setData(response.data); setError(''); } catch (e) { setError(e.response?.data?.message || 'Dashboard data is unavailable.'); } finally { setLoading(false); setRefreshing(false); } }, []);
  useEffect(() => { load(); const update = () => load(true); window.addEventListener('zaykaos:payments-updated', update); return () => window.removeEventListener('zaykaos:payments-updated', update); }, [load]);
  if (loading && !data) return <div className="loading-state">Loading restaurant dashboard...</div>;
  const summary = [
    ['Total Revenue', money(data?.payments?.revenue), CircleDollarSign, '/payments', 0], ["Today's Revenue", money(data?.payments?.todayRevenue), CircleDollarSign, '/payments?period=today', 1],
    ["Today's Orders", data?.orders?.today || 0, Package, '/orders?period=today', 2], ['Active Orders', data?.orders?.active || 0, ClipboardList, '/orders?status=active', 3],
    ['Total Customers', data?.customers?.total || 0, Users, '/customers', 4], ['Reservations Today', data?.reservations?.today || 0, CalendarDays, '/reservations?period=today', 5],
    ['Pending Reservations', data?.reservations?.pending || 0, CalendarDays, '/reservations?status=pending', 0], ['Pending Payments', data?.payments?.pending || 0, CreditCard, '/payments?status=pending', 1],
  ];
  const operations = [['New Orders','new','/orders?status=pending'],['Confirmed Orders','confirmed','/orders?status=confirmed'],['Preparing Orders','preparing','/orders?status=preparing'],['Ready for Delivery','ready','/deliveries?status=ready'],['Out for Delivery','out_for_delivery','/deliveries?status=out_for_delivery'],['Delivered Orders','delivered','/orders?status=delivered'],['Available Tables','availableTables','/tables'],['Occupied Tables','occupiedTables','/tables'],['Open Complaints','pendingComplaints','/complaints?status=pending']];
  const quick = [['Orders',Package,'/orders'],['Reservations',CalendarDays,'/reservations'],['Tables',TableProperties,'/tables'],['Menu Management',UtensilsCrossed,'/menu'],['Delivery Management',Truck,'/deliveries'],['Customers',Users,'/customers'],['Payments',CreditCard,'/payments'],['Complaints',MessageSquareWarning,'/complaints'],['Catering & Events',UtensilsCrossed,'/catering'],['Reports',LayoutGrid,'/reports']];
  return <div className="page-stack dashboard-page"><header className="dashboard-header"><div><h1>Restaurant Dashboard</h1><p>{date} · Asia/Karachi</p></div><button className="primary-button" disabled={refreshing} onClick={() => load(true)}><RefreshCw size={16} className={refreshing ? 'spin' : ''}/>{refreshing ? 'Refreshing...' : 'Refresh Data'}</button></header>{error && <div className="error-box" role="alert">{error}</div>}
    <div className="dashboard-summary">{summary.map(([label,value,Icon,to,index]) => <Card key={label} label={label} value={value} icon={Icon} to={to} index={index}/>)}</div>
    <Section title="Revenue"><div className="dashboard-mini-grid">{[['Today','todayRevenue'],['Last 3 Days','threeDayRevenue'],['Last 7 Days','sevenDayRevenue'],['All Time','revenue']].map(([label,key], index) => <Card key={key} label={label} value={money(data?.payments?.[key] ?? (key === 'revenue' ? data?.payments?.revenue : 0))} icon={CircleDollarSign} to={`/payments?period=${index === 0 ? 'today' : index === 1 ? '3days' : index === 2 ? '7days' : 'all'}`} index={index}/>)}</div></Section>
    <Section title="Restaurant Operations"><div className="dashboard-operations">{operations.map(([label,key,to], index) => <Card key={key} label={label} value={data?.operations?.[key] || 0} icon={CheckCircle2} to={to} index={index}/>)}</div></Section>
    <div className="dashboard-two-column"><Section title="Recent Orders"><Recent rows={data?.orders?.recent || []} order onViewAll={() => navigate('/orders')}/></Section><Section title="Recent Reservations"><Recent rows={data?.reservations?.recent || []} onViewAll={() => navigate('/reservations')}/></Section></div>
    <Section title="Quick Access"><div className="quick-access-grid">{quick.map(([label,Icon,to], index) => <Card key={label} label={label} value="Open" icon={Icon} to={to} index={index}/>)}</div></Section>
  </div>;
}

function Recent({ rows, order, onViewAll }) { const navigate = useNavigate(); return <><div className="recent-list">{rows.length ? rows.map((row, index) => { const id = row.id || row.order_id || row.reservation_id; const number = row.daily_order_number || row.dailyOrderNumber; return <button key={id || index} type="button" className="recent-row" onClick={() => navigate(order ? `/orders?search=${encodeURIComponent(id)}` : '/reservations')}><span><strong>{order ? `Order #${number ? String(number).padStart(3,'0') : '—'}` : (row.customerName || row.customer_name || 'Reservation')}</strong><small>{row.createdAt || row.created_at || row.date || row.reservation_date || 'Date unavailable'}</small></span><em>{row.status || row.order_status || row.reservation_status || 'Pending'}</em></button>; }) : <p className="empty-state">No recent records.</p>}</div><button className="secondary-button dashboard-view-all" onClick={onViewAll}>View all</button></>; }
