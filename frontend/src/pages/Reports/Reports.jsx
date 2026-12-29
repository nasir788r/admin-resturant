import { useEffect, useState } from 'react';
import { Bike, CalendarRange, CircleDollarSign, MessageSquareWarning, ShoppingBag, Soup, Users, UtensilsCrossed } from 'lucide-react';
import api from '../../api/client';
import ReportSummary from './components/ReportSummary';
import ReportSection from './components/ReportSection';

export default function Reports() {
  const [data, setData] = useState(null); const [error, setError] = useState('');
  useEffect(() => { let active = true; api.get('/reports').then((r) => active && setData(r.data)).catch((e) => active && setError(e.response?.data?.message || 'Report data is unavailable.')); return () => { active = false; }; }, []);
  if (error) return <div className="page-stack"><div className="error-box" role="alert">{error}</div></div>;
  if (!data) return <div className="loading-state">Loading live business reports...</div>;
  return <div className="page-stack reports-page"><header className="page-header"><div><p className="eyebrow">Business intelligence</p><h1>Reports</h1><p className="report-timezone">Calendar periods use {data.timezone} time.</p></div></header><ReportSummary summary={data.summary}/><div className="reports-sections">
    <ReportSection title="Revenue" subtitle="Confirmed payments only" icon={CircleDollarSign} section="revenue" periods={data.revenue} currency tone="orange" />
    <ReportSection title="Customers" subtitle="New account registrations" icon={Users} section="customers" periods={data.customers} tone="blue" />
    <ReportSection title="Orders" subtitle="Order volume and fulfilment" icon={ShoppingBag} section="orders" periods={data.orders.periods} tone="purple" supporting={Object.entries(data.orders.statuses)} />
    <ReportSection title="Reservations" subtitle="Reservations by booking date" icon={CalendarRange} section="reservations" periods={data.reservations.periods} tone="gold" supporting={Object.entries(data.reservations.statuses)} />
    <ReportSection title="Delivery" subtitle="Delivered orders and delivery workflow" icon={Bike} section="delivery" periods={data.delivery.periods} tone="teal" supporting={Object.entries(data.delivery.statuses)} />
    <ReportSection title="Complaints" subtitle="Customer care records" icon={MessageSquareWarning} section="complaints" periods={data.complaints.periods} tone="red" supporting={Object.entries(data.complaints.statuses)} />
    <ReportSection title="Catering & Events" subtitle="Admin booking records" icon={UtensilsCrossed} section="catering" periods={data.catering} tone="green" />
    <ReportSection title="Menu Performance" subtitle={`Best-selling item: ${data.menu.bestSelling}`} icon={Soup} section="menu" periods={data.menu.periods} tone="pink" />
  </div></div>;
}
