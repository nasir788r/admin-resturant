import { ArrowUpRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function ReportCard({ label, value, href, tone = 'orange', prefix = '' }) {
  const navigate = useNavigate();
  const go = () => href && navigate(href);
  return <button type="button" className={`report-card ${tone}`} onClick={go} aria-label={`${label}: ${value}. View matching records`}>
    <span>{label}</span><strong>{prefix}{Number(value || 0).toLocaleString()}</strong>{href && <ArrowUpRight size={17} aria-hidden="true" />}
  </button>;
}
