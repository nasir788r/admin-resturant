import { useEffect, useState } from 'react';
import api from '../api/client';

const Reports = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/dashboard/overview')
      .then((response) => setData(response.data))
      .catch((requestError) => setError(requestError.response?.data?.message || 'Report data is unavailable.'));
  }, []);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Metric', 'Value'],
      ['Verified paid revenue', data.payments?.revenue ?? 0],
      ['Paid revenue today', data.payments?.todayRevenue ?? 0],
      ['Orders', data.orders?.total ?? 0],
      ['Reservations', data.reservations?.total ?? 0],
      ['Customers', data.customers?.total ?? 0],
      ...(data.payments?.dailyRevenue || []).map((day) => [`Revenue ${day.date}`, day.amount]),
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'zaykaos-report.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const cards = [
    ['Verified paid revenue', data?.payments?.revenue],
    ['Paid revenue today', data?.payments?.todayRevenue],
    ['Total orders', data?.orders?.total],
    ['Total reservations', data?.reservations?.total],
    ['Total customers', data?.customers?.total],
  ];

  return (
    <div className="page-stack">
      <div className="page-header">
        <div><p className="eyebrow">Analytics</p><h1>Reports & Analytics</h1></div>
        <button className="primary-button small" onClick={exportCsv} disabled={!data}>Export CSV</button>
      </div>
      {error && <div className="error-box" role="alert">{error}</div>}
      {!data && !error && <div className="loading-state">Loading actual database totals...</div>}
      {data && (
        <div className="metric-grid compact">
          {cards.map(([label, value]) => (
            <div key={label} className="metric-card orange">
              <h3>{label.toLowerCase().includes('revenue') ? `PKR ${Number(value || 0).toLocaleString()}` : Number(value || 0).toLocaleString()}</h3>
              <p>{label}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default Reports;
