import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, MapPin, Pencil, Search, TableProperties, Users, X } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../auth/AuthContext';

const pageSize = 25;

const displayValue = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const valueFor = (record, ...fields) =>
  fields.map((field) => record?.[field]).find((value) => value !== null && value !== undefined && value !== '');

const getAvailability = (table) => {
  const flag = valueFor(table, 'isAvailable', 'is_available', 'available');
  if (typeof flag === 'boolean') return flag;
  const status = String(valueFor(table, 'status') || '').toLowerCase();
  if (status) return ['available', 'open'].includes(status);
  return null;
};

const TableCard = ({ table, number, onEdit, canWrite }) => {
  const availability = getAvailability(table);
  const availabilityLabel = availability === null
    ? displayValue(valueFor(table, 'status', 'availability'))
    : availability ? 'Available' : 'Unavailable';

  return (
    <article className="management-table-card">
      <header className="management-table-card-header">
        <div className="management-table-heading">
          <span className="management-table-icon"><TableProperties size={19} /></span>
          <div>
            <p className="eyebrow">Restaurant table</p>
            <h2>Table {number ?? '—'}</h2>
          </div>
        </div>
        <span className={`table-availability ${availability === false ? 'unavailable' : availability === true ? 'available' : 'unknown'}`}>
          <span />
          {availabilityLabel}
        </span>
      </header>

      <div className="management-table-details">
        <div>
          <span className="table-detail-icon"><Users size={16} /></span>
          <span className="table-detail-copy"><small>Capacity</small><strong>{valueFor(table, 'capacity', 'seating_capacity') ?? '—'} guests</strong></span>
        </div>
        <div>
          <span className="table-detail-icon"><MapPin size={16} /></span>
          <span className="table-detail-copy"><small>Location</small><strong>{valueFor(table, 'location') || '—'}</strong></span>
        </div>
        <div>
          <span className="table-detail-icon"><TableProperties size={16} /></span>
          <span className="table-detail-copy"><small>Size</small><strong>{valueFor(table, 'size', 'table_size') || '—'}</strong></span>
        </div>
      </div>

      {canWrite && (
        <footer className="management-table-actions">
          <button type="button" className="table-edit-button" onClick={() => onEdit(table)}>
            <Pencil size={15} /> Edit
          </button>
        </footer>
      )}
    </article>
  );
};

const Tables = () => {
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
        api.get('/tables', { params: { limit: pageSize, offset, q: search || undefined } }),
      ]);
      const found = modulesResponse.data.modules.find((item) => item.name === 'tables');
      if (!found) throw new Error('The tables data table does not exist in the connected database.');
      setModule(found);
      setRecords(dataResponse.data.data);
      setTotal(dataResponse.data.pagination.total);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Could not load tables.');
    } finally {
      setLoading(false);
    }
  }, [offset, search]);

  useEffect(() => {
    load();
  }, [load]);

  const idField = useMemo(() =>
    module?.primaryKey?.length === 1 ? module.primaryKey[0] : null,
  [module]);
  const editableFields = module?.writableFields || [];

  const openEdit = (table) => {
    setEditing(table);
    setForm(Object.fromEntries(editableFields.map((field) => [field, table[field] ?? ''])));
  };

  const closeEdit = () => {
    if (saving) return;
    setEditing(null);
    setForm({});
  };

  const save = async (event) => {
    event.preventDefault();
    if (!editing || !idField) return;
    setSaving(true);
    setError('');
    try {
      await api.patch(`/tables/${encodeURIComponent(editing[idField])}`, form);
      setEditing(null);
      setForm({});
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Table changes could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    const fields = module?.fields?.map((field) => field.name).filter((field) =>
      records.some((record) => Object.hasOwn(record, field))
    ) || [];
    if (!fields.length || !records.length) return;
    const rows = [fields, ...records.map((record) => fields.map((field) => displayValue(record[field])))];
    const csv = rows.map((row) => row.map((cell) =>
      `"${String(cell).replaceAll('"', '""')}"`
    ).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tables.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const submitSearch = (event) => {
    event.preventDefault();
    setOffset(0);
    setSearch(query.trim());
  };

  useEffect(() => {
    if (!editing || saving) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') closeEdit();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [editing, saving]);

  return (
    <div className="page-stack tables-management-page">
      <div className="page-header tables-management-header">
        <div>
          <p className="eyebrow">Restaurant operations</p>
          <h1>Tables</h1>
          <p className="tables-management-subtitle">Manage seating, capacity, and table availability.</p>
        </div>
        <div className="tables-page-actions">
          <span className="tables-count"><strong>{total}</strong> {total === 1 ? 'table' : 'tables'}</span>
          <button type="button" className="secondary-button" onClick={exportCsv} disabled={!records.length}>
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      <form className="tables-search" onSubmit={submitSearch}>
        <Search size={17} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search tables..." aria-label="Search tables" />
        <button type="submit" className="secondary-button">Search</button>
      </form>

      {error && <div className="error-box" role="alert">{error}</div>}
      {module && !can('tables', 'edit') && (
        <div className="notice">Tables are read-only because your assigned role does not permit changes.</div>
      )}

      {loading ? (
        <div className="loading-state">Loading tables...</div>
      ) : records.length ? (
        <div className="management-table-grid">
          {records.map((table, index) => {
            const number = valueFor(table, 'number', 'table_number', 'tableNumber');
            return (
              <TableCard
                key={idField ? table[idField] : index}
                table={table}
                number={number}
                canWrite={Boolean(module?.canWrite && idField && can('tables', 'edit'))}
                onEdit={openEdit}
              />
            );
          })}
        </div>
      ) : (
        <div className="empty-state tables-empty-state">{search ? 'No tables match your search.' : 'No tables found.'}</div>
      )}

      {!loading && total > 0 && (
        <div className="pagination">
          <span>{offset + 1}–{Math.min(offset + pageSize, total)} of {total}</span>
          <div>
            <button type="button" className="secondary-button" disabled={offset === 0} onClick={() => setOffset(Math.max(offset - pageSize, 0))}>Previous</button>
            <button type="button" className="secondary-button" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}>Next</button>
          </div>
        </div>
      )}

      {editing && (
        <div className="tables-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeEdit();
        }}>
          <form className="tables-edit-modal" onSubmit={save} aria-labelledby="table-edit-title">
            <header className="tables-modal-header">
              <div>
                <p className="eyebrow">Table settings</p>
                <h2 id="table-edit-title">Edit Table {valueFor(editing, 'number', 'table_number', 'tableNumber') ?? ''}</h2>
              </div>
              <button type="button" className="icon-button" aria-label="Close edit table form" onClick={closeEdit} disabled={saving}><X size={17} /></button>
            </header>

            <div className="tables-edit-fields">
              {module?.fields?.map((field) => {
                const editable = editableFields.includes(field.name);
                const boolean = field.type === 'boolean';
                const numeric = /int|numeric|decimal|double precision|real/.test(field.type);
                return (
                  <label key={field.name} className={`tables-edit-field ${boolean ? 'boolean-field' : ''}`}>
                    <span>{field.name.replaceAll('_', ' ')}</span>
                    {editable && boolean ? (
                      <span className="tables-checkbox-control">
                        <input
                          type="checkbox"
                          checked={Boolean(form[field.name])}
                          onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.checked }))}
                        />
                        <span>{form[field.name] ? 'Available' : 'Unavailable'}</span>
                      </span>
                    ) : editable ? (
                      <input
                        type={numeric ? 'number' : 'text'}
                        step={numeric && !/int/.test(field.type) ? 'any' : undefined}
                        value={form[field.name] ?? ''}
                        required={field.required}
                        onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.value }))}
                      />
                    ) : (
                      <input type="text" value={displayValue(editing[field.name])} readOnly aria-readonly="true" />
                    )}
                    {!editable && <small className="read-only-field-note">Read only</small>}
                  </label>
                );
              })}
            </div>
            <p className="tables-readonly-note">Fields marked read only are not editable through the existing table API.</p>
            <div className="tables-modal-actions">
              <button type="button" className="secondary-button" onClick={closeEdit} disabled={saving}>Cancel</button>
              <button type="submit" className="primary-button" disabled={saving || !editableFields.length}>
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default Tables;
