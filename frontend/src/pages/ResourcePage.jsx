import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Search, X } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../auth/AuthContext';

const pageSize = 25;
const statusChoices = {
  orders: ['new', 'pending', 'confirmed', 'preparing', 'ready', 'ready_for_pickup', 'out_for_delivery', 'delivered', 'cancelled'],
  reservations: ['pending', 'cancelled', 'completed'],
  tables: ['available', 'reserved', 'occupied', 'maintenance', 'unavailable'],
  deliveries: ['pending', 'assigned', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled'],
};

const displayValue = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const ResourcePage = ({ resource, title }) => {
  const { can } = useAuth();
  const [module, setModule] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [modulesResponse, dataResponse] = await Promise.all([
        api.get('/modules'),
        api.get(`/${resource}`, { params: { limit: pageSize, offset, q: search || undefined } }),
      ]);
      const found = modulesResponse.data.modules.find((item) => item.name === resource);
      if (!found) throw new Error(`The ${title} data table does not exist in the connected database.`);
      setModule(found);
      setRecords(dataResponse.data.data);
      setTotal(dataResponse.data.pagination.total);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || `Could not load ${title.toLowerCase()}.`);
    } finally {
      setLoading(false);
    }
  }, [offset, resource, search, title]);

  useEffect(() => {
    load();
  }, [load]);

  const columns = useMemo(() => {
    const available = module?.fields?.map((field) => field.name).filter((name) =>
      records.some((record) => Object.hasOwn(record, name))
    );
    return (available?.length ? available : module?.fields?.map((field) => field.name) || []).slice(0, 7);
  }, [module, records]);

  const idField = module?.primaryKey?.length === 1 ? module.primaryKey[0] : null;
  const editableFields = module?.writableFields || [];
  const permissionResource = resource === 'categories' ? 'menu' : resource;
  const canEdit = can(permissionResource, 'edit');
  const canCreate = module?.canWrite && can(permissionResource, 'create') &&
    ['menu', 'categories', 'tables', 'offers', 'website'].includes(resource);

  const openForm = (record = null) => {
    setEditing(record || false);
    setForm(record ? Object.fromEntries(editableFields.map((field) => [field, record[field] ?? ''])) : {});
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) {
        await api.patch(`/${resource}/${encodeURIComponent(editing[idField])}`, form);
      } else {
        await api.post(`/${resource}`, form);
      }
      setEditing(null);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'The change could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (record, status) => {
    try {
      await api.patch(`/${resource}/${encodeURIComponent(record[idField])}`, { status });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'The status could not be updated.');
    }
  };

  const approveReservation = async (record) => {
    try {
      await api.post(`/reservations/${encodeURIComponent(record[idField])}/approve`);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Reservation approval failed.');
    }
  };

  const allocateReservation = async (record) => {
    const tableId = window.prompt('Enter the table ID or table number to allocate.');
    if (!tableId?.trim()) return;
    try {
      await api.post(`/reservations/${encodeURIComponent(record[idField])}/allocate`, { tableId: tableId.trim() });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Table allocation failed.');
    }
  };

  const exportCsv = () => {
    const csvRows = [columns, ...records.map((record) => columns.map((field) => displayValue(record[field])))];
    const csv = csvRows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${resource}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <p className="eyebrow">Restaurant administration</p>
          <h1>{title}</h1>
        </div>
        <div className="page-actions">
          <button type="button" className="secondary-button" onClick={exportCsv} disabled={!records.length}>
            <Download size={16} /> Export CSV
          </button>
          {canCreate && (
            <button type="button" className="primary-button small" onClick={() => openForm()}>
              <Plus size={16} /> Add record
            </button>
          )}
        </div>
      </div>

      <div className="panel">
        <form className="search-bar" onSubmit={(event) => { event.preventDefault(); setOffset(0); setSearch(query.trim()); }}>
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${title.toLowerCase()}...`} />
          <button type="submit" className="secondary-button">Search</button>
        </form>

        {error && <div className="error-box" role="alert">{error}</div>}
        {!module && !loading && !error && <div className="empty-state">No connected data source was found.</div>}
        {!canEdit && module && <p className="notice">Read-only: your assigned role does not permit changes.</p>}

        {loading ? (
          <div className="loading-state">Loading records...</div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead><tr>{columns.map((field) => <th key={field}>{field.replaceAll('_', ' ')}</th>)}<th>Actions</th></tr></thead>
                <tbody>
                  {records.map((record, index) => (
                    <tr key={idField ? record[idField] : index}>
                      {columns.map((field) => (
                        <td key={field}>
                          {field.toLowerCase().includes('status')
                            ? <span className={`status-badge ${String(record[field] || '').toLowerCase()}`}>{displayValue(record[field])}</span>
                            : displayValue(record[field])}
                        </td>
                      ))}
                      <td className="row-actions">
                        {module?.canWrite && canEdit && idField && editableFields.includes('status') && statusChoices[resource] && (
                          <select
                            aria-label={`Update ${resource} status`}
                            value={record.status || 'pending'}
                            onChange={(event) => changeStatus(record, event.target.value)}
                          >
                            {statusChoices[resource].map((status) => <option key={status} value={status}>{status}</option>)}
                          </select>
                        )}
                        {resource === 'reservations' && can('reservations', 'manage') && record.status === 'pending' && (
                          <button type="button" className="secondary-button" onClick={() => approveReservation(record)}>Approve</button>
                        )}
                        {resource === 'reservations' && can('reservations', 'manage') && idField && ['pending', 'confirmed'].includes(record.status) && (
                          <button type="button" className="secondary-button" onClick={() => allocateReservation(record)}>Allocate table</button>
                        )}
                        {module?.canWrite && canEdit && editableFields.length > 0 && resource !== 'orders' && resource !== 'reservations' && resource !== 'deliveries' && idField && (
                          <button type="button" className="secondary-button" onClick={() => openForm(record)}>Edit</button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!records.length && <tr><td colSpan={columns.length + 1} className="empty-state">No records found.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <span>{total ? `${offset + 1}-${Math.min(offset + pageSize, total)} of ${total}` : '0 records'}</span>
              <div>
                <button className="secondary-button" disabled={offset === 0} onClick={() => setOffset(Math.max(offset - pageSize, 0))}>Previous</button>
                <button className="secondary-button" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}>Next</button>
              </div>
            </div>
          </>
        )}
      </div>

      {editing !== null && (
        <div className="modal-backdrop" role="presentation">
          <form className="edit-modal" onSubmit={save}>
            <div className="panel-header">
              <h2>{editing ? `Edit ${title}` : `Add ${title} record`}</h2>
              <button type="button" className="icon-button" aria-label="Close" onClick={() => setEditing(null)}><X size={17} /></button>
            </div>
            {editableFields.map((field) => {
              const metadata = module.fields.find((item) => item.name === field);
              const isBoolean = metadata?.type === 'boolean';
              return (
                <label key={field} className="field">
                  <span>{field.replaceAll('_', ' ')}</span>
                  {isBoolean ? (
                    <input type="checkbox" checked={Boolean(form[field])} onChange={(event) => setForm({ ...form, [field]: event.target.checked })} />
                  ) : (
                    <input
                      type={metadata?.type.includes('int') || metadata?.type.includes('numeric') || metadata?.type === 'double precision' ? 'number' : 'text'}
                      value={form[field] ?? ''}
                      onChange={(event) => setForm({ ...form, [field]: event.target.value })}
                    />
                  )}
                </label>
              );
            })}
            {!editableFields.length && <p>No editable fields are available in this database schema.</p>}
            <div className="page-actions">
              <button type="button" className="secondary-button" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="primary-button" disabled={saving || !editableFields.length}>{saving ? 'Saving...' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default ResourcePage;
