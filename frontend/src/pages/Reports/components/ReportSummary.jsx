import { CircleDollarSign, ClipboardList, MessageSquareWarning, ShoppingBag, Users, CalendarDays } from 'lucide-react';

const items = [
  ['Total Revenue', 'revenue', CircleDollarSign, true], ["Today's Revenue", 'todayRevenue', CircleDollarSign, true],
  ['Total Customers', 'customers', Users], ['Total Orders', 'orders', ShoppingBag], ['Total Reservations', 'reservations', CalendarDays], ['Total Complaints', 'complaints', MessageSquareWarning],
];
export default function ReportSummary({ summary }) { return <div className="report-summary-grid">{items.map(([label, key, Icon, money]) => <article key={key} className="report-summary-card"><Icon size={20}/><span>{label}</span><strong>{money ? 'PKR ' : ''}{Number(summary?.[key] || 0).toLocaleString()}</strong></article>)}</div>; }
