import { ArrowRight } from 'lucide-react';
import ReportCard from './ReportCard';
import { reportRoute } from '../reportRoutes';

const labels = { today: 'Today', '3days': 'Last 3 Days', '7days': 'Last 7 Days', all: 'All Time' };
export default function ReportSection({ title, subtitle, icon: Icon, section, periods, supporting = [], currency = false, tone = 'orange' }) {
  return <section className="report-section">
    <header><div className={`report-section-icon ${tone}`}><Icon size={19} /></div><div><h2>{title}</h2><p>{subtitle}</p></div><ArrowRight size={17} /></header>
    <div className="report-card-grid">{Object.entries(labels).map(([key, label]) => <ReportCard key={key} label={label} value={periods?.[key]} href={reportRoute(section, key)} tone={tone} prefix={currency ? 'PKR ' : ''} />)}</div>
    {supporting.length > 0 && <div className="report-supporting">{supporting.map(([label, value, status]) => <span key={label} className={status || ''}>{label}<b>{Number(value || 0).toLocaleString()}</b></span>)}</div>}
  </section>;
}
