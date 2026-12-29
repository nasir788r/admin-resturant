import { useEffect, useState } from 'react';
import api from '../../api/client';

export default function SettingsCard({ record, request }) {
  const [form, setForm] = useState(record);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(Date.now());
  useEffect(() => setForm((current) => ({ ...current, qrCodeUrl: record.qrCodeUrl, updatedAt: record.updatedAt })), [record]);
  const field = (name, label, type = 'text') => <label className="field"><span>{label}</span>
    {type === 'textarea' ? <textarea value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} /> :
      <input value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} />}</label>;
  const run = async (fn, message) => { setBusy(true); const result = await request(fn, message); setBusy(false); return result; };
  const upload = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const row = await run(() => api.post(`/admin/payment-settings/${record.id}/qr-code`, { image: reader.result }), 'QR code updated.');
      if (row) setVersion(Date.now());
    };
    reader.readAsDataURL(file);
  };
  return <section className="panel">
    <div className="panel-header"><h2>{record.method}</h2><label><input type="checkbox" checked={form.isEnabled}
      onChange={(e) => setForm({ ...form, isEnabled: e.target.checked })} /> Enabled</label></div>
    <div className="business-detail-grid">
      {record.id === 'bank-transfer' && field('bankName', 'Bank name')}
      {field('accountTitle', 'Account holder name')}{field('accountNumber', 'Account number')}
      {record.id === 'bank-transfer' && field('iban', 'IBAN')}{field('instructions', 'Payment instructions', 'textarea')}
    </div>
    <div className="business-card-footer">
      <div><label className="field"><span>QR code (PNG or JPEG, up to 500 KB)</span>
        <input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={upload} /></label>
        {record.qrCodeUrl && <><img src={`${record.qrCodeUrl}?v=${version}`} alt={`${record.method} QR code`} style={{ maxWidth: 140, display: 'block' }} />
          <button className="business-secondary-button" disabled={busy} onClick={async () => {
            await run(() => api.delete(`/admin/payment-settings/${record.id}/qr-code`), 'QR code removed.');
          }}>Remove QR code</button></>}
      </div>
      <span>Last updated: {new Date(record.updatedAt).toLocaleString()}</span>
      <div className="business-card-actions">
        <button className="business-secondary-button" disabled={busy} onClick={() => setForm(record)}>Reset</button>
        <button className="primary-button small" disabled={busy} onClick={async () => {
          const saved = await run(() => api.put(`/admin/payment-settings/${record.id}`, form), 'Payment settings saved.');
          if (saved) setForm(saved);
        }}>Save</button>
      </div>
    </div>
  </section>;
}
