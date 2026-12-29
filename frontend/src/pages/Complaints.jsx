import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, MessageSquareWarning, Search, X } from 'lucide-react';
import api from '../api/client';

const label = (value) => value?.replace('_', ' ') || 'Pending';
const dateTime = (value) => value ? new Date(value).toLocaleString() : 'Not available';

export default function Complaints() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [rows, setRows] = useState([]), [query, setQuery] = useState(''), [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null), [mode, setMode] = useState('details'), [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [reply, setReply] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try { const { data } = await api.get('/complaints', { params: { q: query || undefined, period: searchParams.get('period') || undefined, status: searchParams.get('status') || undefined } }); setRows(data.data); setError(''); }
    catch (e) { setError(e.response?.data?.message || 'Could not load complaints.'); }
    finally { setLoading(false); }
  }, [query, searchParams]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const id = searchParams.get('complaint'); if (id) open(id); }, [searchParams]);
  const close = () => { setSelected(null); setMode('details'); setReply(''); setDetailLoading(false); };
  const open = async (id) => {
    setDetailLoading(true); setError(''); setNotice('');
    try {
      const { data } = await api.get(`/complaints/${encodeURIComponent(id)}`);
      let complaint = data.data;
      if (!complaint.isRead) { const seen = await api.patch(`/complaints/${encodeURIComponent(id)}/read`); complaint = { ...complaint, ...seen.data.data, isRead: true }; window.dispatchEvent(new Event('zaykaos:notifications-updated')); }
      setSelected(complaint); setReply(complaint.admin_reply || ''); setMode('details');
    } catch (e) { setError(e.response?.data?.message || 'Could not load complaint details.'); }
    finally { setDetailLoading(false); }
  };
  const complete = async (payload, message) => {
    if (!selected || saving) return;
    setSaving(true); setError('');
    try {
      await api.patch(`/complaints/${selected.id}`, payload);
      close(); await load(); window.dispatchEvent(new Event('zaykaos:notifications-updated')); setNotice(message);
    } catch (e) { setError(e.response?.data?.message || 'Could not update complaint.'); }
    finally { setSaving(false); }
  };
  const viewOrder = () => { const reference = selected?.order_reference; if (!reference) return; close(); navigate(`/orders?search=${encodeURIComponent(reference)}`); };
  return <div className="page-stack complaints-page">
    <header className="page-header"><div><p className="eyebrow">Customer care</p><h1>Complaints</h1></div></header>
    <div className="menu-search"><Search size={18}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search complaint, order, customer or phone" /></div>
    {error && <div className="error-box">{error}</div>}{notice && <div className="success-box">{notice}</div>}
    {loading ? <div className="loading-state">Loading complaints...</div> : !rows.length ? <div className="delivery-empty"><MessageSquareWarning size={28}/><h2>No complaints found</h2></div> : <div className="complaint-grid">{rows.map((complaint) => <article key={complaint.id} role="button" tabIndex="0" className={`complaint-card ${complaint.isRead ? 'seen' : 'unseen'}`} onClick={() => open(complaint.id)} onKeyDown={(e) => e.key === 'Enter' && open(complaint.id)}>
      <header><div><small>{complaint.complaint_reference}</small><h2>{complaint.subject}</h2><p>{complaint.customer_name || 'Customer'} · {complaint.customer_phone || 'Phone unavailable'}</p></div><span className={`complaint-status ${complaint.status}`}>{label(complaint.status)}</span></header>
      <p className="complaint-description">{complaint.description}</p><div className="complaint-meta"><span><i />{complaint.isRead ? 'Seen' : 'New Complaint'}</span><strong>{complaint.order_reference || 'General complaint'}</strong></div>
      <footer><button type="button" className="delivery-primary" onClick={(e) => { e.stopPropagation(); open(complaint.id); }}>View Details</button></footer>
    </article>)}</div>}
    {(selected || detailLoading) && <div className="modal-backdrop" onMouseDown={!saving ? close : undefined}><section className="complaint-modal" onMouseDown={(e) => e.stopPropagation()}>{detailLoading && !selected ? <div className="loading-state">Loading complaint details...</div> : selected && <>
      <header><div><p className="eyebrow">{selected.complaint_reference}</p><h2>{mode === 'reply' ? 'Reply to complaint' : selected.subject}</h2></div><button className="icon-button" disabled={saving} onClick={close} aria-label="Close"><X size={18}/></button></header>
      {mode === 'reply' ? <><label className="complaint-reply"><span>Admin reply</span><textarea autoFocus value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a response to the customer" /></label><footer className="complaint-actions"><button type="button" disabled={saving} onClick={() => setMode('details')}>Cancel</button><button type="button" className="resolve" disabled={saving || !reply.trim()} onClick={() => complete({ reply }, 'Reply sent successfully.')}>{saving ? 'Sending…' : 'Send Reply'}</button></footer></> : <>
        <div className="complaint-detail-grid"><p><small>Customer</small>{selected.customer_name || 'Customer'}<em>{selected.customer_phone || 'Phone unavailable'}</em></p><p><small>Order</small>{selected.order_reference || 'General complaint'}<em>{selected.order_amount ? `PKR ${selected.order_amount}` : 'No order amount'}</em></p><p><small>Order status</small>{selected.order_status || 'Not linked'}</p><p><small>Submitted</small>{dateTime(selected.created_at)}</p><p><small>Category</small>{selected.category}</p><p><small>Read status</small><span className="seen-label"><CheckCircle2 size={14}/> Seen</span></p></div>
        <div className="complaint-copy"><small>Description</small><p>{selected.description}</p></div>{selected.admin_reply && <div className="complaint-copy"><small>Admin reply</small><p>{selected.admin_reply}</p></div>}
        <footer className="complaint-actions"><button type="button" disabled={saving || !selected.order_reference} onClick={viewOrder}>View Order</button><button type="button" disabled={saving} onClick={() => setMode('reply')}>Reply</button><button type="button" disabled={saving || selected.status === 'in_progress'} onClick={() => complete({ status: 'in_progress' }, 'Complaint moved to In Progress.')}>{saving ? 'Saving…' : 'Mark In Progress'}</button><button type="button" className="resolve" disabled={saving || selected.status === 'resolved'} onClick={() => complete({ status: 'resolved' }, 'Complaint resolved successfully.')}>Resolve Complaint</button><button type="button" disabled={saving} onClick={close}>Close</button></footer>
      </>}</>}</section></div>}
  </div>;
}
