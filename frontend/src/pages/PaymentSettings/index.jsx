import { useEffect, useState } from 'react';
import api from '../../api/client';
import SettingsCard from './SettingsCard';

export default function PaymentSettings() {
  const [settings, setSettings] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = () => {
    api.get('/admin/payment-settings').then(({ data }) => setSettings(data.data))
      .then(() => setError(''))
      .catch((err) => setError(err.response?.data?.message || 'Could not load payment settings.'));
  };
  useEffect(() => { load(); }, []);
  const update = (record) => setSettings((rows) => rows.map((row) => row.id === record.id ? record : row));
  const request = async (operation, message) => {
    setError(''); setNotice('');
    try { const { data } = await operation(); update(data.data); setNotice(message); return data.data; }
    catch (err) {
      setError(err.response?.data?.message || 'Could not update payment settings.');
      return null;
    }
  };
  return <div className="page-stack">
    <div className="page-header"><div><p className="eyebrow">Business management</p><h1>Payment Settings</h1>
      <p>Manage the payment details shown to customers.</p></div></div>
    {error && <div className="error-box" role="alert">{error}</div>}
    {notice && <div className="notifications-success" role="status">{notice}</div>}
    {settings.map((record) => <SettingsCard key={record.id} record={record} request={request} />)}
  </div>;
}
