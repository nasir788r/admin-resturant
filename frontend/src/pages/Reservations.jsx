import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Download,
  Mail,
  Phone,
  Search,
  TableProperties,
  UsersRound,
  XCircle,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../auth/AuthContext';

const pageSize = 25;
const statusOptions = [
  { value: '', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Approved' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'completed', label: 'Completed' },
];

const valueFor = (record, ...fields) =>
  fields.map((field) => record?.[field]).find((value) => value !== null && value !== undefined && value !== '');

const getStatus = (reservation) =>
  String(valueFor(reservation, 'status', 'reservation_status') || '').toLowerCase();

const formatStatus = (status) => {
  if (status === 'confirmed' || status === 'approved') return 'Approved';
  return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const formatDateTime = (date, time) => {
  if (!date && !time) return 'Date and time unavailable';
  const datePart = date ? String(date).slice(0, 10) : '';
  const dateTime = datePart && time ? new Date(`${datePart}T${time}`) : new Date(date || time);
  if (Number.isNaN(dateTime.getTime())) return [date, time].filter(Boolean).join(' · ');
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(dateTime);
};

const tableIdFor = (table, tableModule) => {
  const key = tableModule?.primaryKey?.length === 1 ? tableModule.primaryKey[0] : 'id';
  return valueFor(table, key, 'id', 'table_id', 'tableId');
};

const isTableAvailable = (table) => {
  const available = valueFor(table, 'isAvailable', 'is_available', 'available');
  if (typeof available === 'boolean') return available;
  const status = String(valueFor(table, 'status') || '').toLowerCase();
  return !status || ['available', 'open', 'reserved'].includes(status);
};

const getReservationTableValue = (reservation) =>
  valueFor(reservation, 'tableId', 'table_id', 'table_number');

const tableLabel = (reservation, tables, tableModule) => {
  const value = getReservationTableValue(reservation);
  if (value === undefined) return 'Not assigned';
  const table = tables.find((item) => String(tableIdFor(item, tableModule)) === String(value)) ||
    tables.find((item) => String(valueFor(item, 'number', 'table_number', 'tableNumber')) === String(value));
  const number = table && valueFor(table, 'number', 'table_number', 'tableNumber');
  return number === undefined ? `Table ${value}` : `Table ${number}`;
};

const ReservationCard = ({
  reservation,
  tables,
  tableModule,
  canWrite,
  canManage,
  working,
  onApprove,
  onAllocate,
  onCancel,
  onComplete,
}) => {
  const status = getStatus(reservation);
  const pending = status === 'pending';
  const active = pending || status === 'confirmed' || status === 'approved';
  const reservationId = valueFor(reservation, 'id', 'reservation_id') || '—';
  const table = tableLabel(reservation, tables, tableModule);
  const reservationDate = valueFor(reservation, 'date', 'reservation_date', 'booking_date');
  const reservationTime = valueFor(reservation, 'time', 'reservation_time', 'time_slot');

  return (
    <article className="reservation-card">
      <header className="reservation-card-header">
        <div>
          <p className="eyebrow">Reservation</p>
          <h2>#{reservationId}</h2>
        </div>
        <span className={`reservation-status-badge ${status || 'unknown'}`}>
          <span className="reservation-status-dot" />
          {formatStatus(status || 'unknown')}
        </span>
      </header>

      <div className="reservation-card-content">
        <section className="reservation-customer">
          <h3>Guest</h3>
          <p className="reservation-customer-name">{valueFor(reservation, 'name', 'customerName', 'customer_name') || 'Guest name unavailable'}</p>
          <p><Mail size={15} /> <span>{valueFor(reservation, 'email', 'customerEmail', 'customer_email') || 'Email unavailable'}</span></p>
          <p><Phone size={15} /> <span>{valueFor(reservation, 'phone', 'customerPhone', 'customer_phone') || 'Phone unavailable'}</span></p>
        </section>

        <section className="reservation-booking">
          <h3>Booking details</h3>
          <div className="reservation-detail-grid">
            <p><TableProperties size={16} /><span>{table}</span></p>
            <p><UsersRound size={16} /><span>{valueFor(reservation, 'guests', 'guest_count', 'number_of_guests') ?? '—'} guests</span></p>
            <p className="reservation-datetime"><CalendarDays size={16} /><span>{formatDateTime(reservationDate, reservationTime)}</span></p>
          </div>
          {reservation.notes && <p className="reservation-notes">“{reservation.notes}”</p>}
        </section>
      </div>

      {(canWrite || canManage) && active && (
        <footer className="reservation-actions">
          {pending && canManage && (
            <button type="button" className="reservation-action-button approve" onClick={() => onApprove(reservation)} disabled={working}>
              <CheckCircle2 size={16} /> Approve
            </button>
          )}
          {canManage && (
            <button type="button" className="reservation-action-button allocate" onClick={() => onAllocate(reservation)} disabled={working}>
              <TableProperties size={16} /> Allocate Table
            </button>
          )}
          {canWrite && <button type="button" className="reservation-action-button cancel" onClick={() => onCancel(reservation)} disabled={working}>
            <XCircle size={16} /> Cancel
          </button>}
          {!pending && canWrite && (
            <button type="button" className="reservation-action-button complete" onClick={() => onComplete(reservation)} disabled={working}>
              <Check size={16} /> Complete
            </button>
          )}
          {working && <span className="reservation-saving">Saving…</span>}
        </footer>
      )}
    </article>
  );
};

const ConfirmationDialog = ({ action, onClose, onConfirm, busy }) => {
  const canceling = action.type === 'cancel';
  const title = canceling ? 'Cancel this reservation?' : 'Complete this reservation?';
  const message = canceling
    ? 'This will mark the reservation as cancelled. You can’t undo this action from the reservation list.'
    : 'This will mark the reservation as completed. You can’t undo this action from the reservation list.';

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [busy, onClose]);

  return (
    <div className="reservation-dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section className="reservation-dialog" role="alertdialog" aria-modal="true" aria-labelledby="reservation-confirm-title">
        <div className={`reservation-dialog-icon ${canceling ? 'cancel' : 'complete'}`}>
          {canceling ? <XCircle size={22} /> : <CheckCircle2 size={22} />}
        </div>
        <h2 id="reservation-confirm-title">{title}</h2>
        <p>{message}</p>
        <div className="reservation-dialog-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Keep reservation</button>
          <button
            type="button"
            className={`reservation-action-button ${canceling ? 'cancel' : 'complete'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Updating…' : canceling ? 'Yes, cancel' : 'Yes, complete'}
          </button>
        </div>
      </section>
    </div>
  );
};

const AllocationDialog = ({
  reservation,
  tables,
  tableModule,
  reservationTableField,
  selectedTable,
  setSelectedTable,
  onClose,
  onSubmit,
  busy,
}) => {
  const currentValue = getReservationTableValue(reservation);
  const options = tables.filter((table) =>
    isTableAvailable(table) || String(tableIdFor(table, tableModule)) === String(currentValue)
  );
  const tableNumberField = reservationTableField === 'table_number';
  const allocationValue = (table) => tableNumberField
    ? valueFor(table, 'table_number', 'number', 'tableNumber')
    : tableIdFor(table, tableModule);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [busy, onClose]);

  return (
    <div className="reservation-dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <form className="reservation-dialog allocation-dialog" role="dialog" aria-modal="true" aria-labelledby="allocation-title" onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}>
        <div className="reservation-dialog-icon allocate"><TableProperties size={22} /></div>
        <h2 id="allocation-title">Allocate a table</h2>
        <p>Select an available table for reservation #{valueFor(reservation, 'id', 'reservation_id')}.</p>
        <label className="reservation-table-select">
          <span>Table</span>
          <select value={selectedTable} onChange={(event) => setSelectedTable(event.target.value)} required>
            <option value="" disabled>Select an available table</option>
            {options.map((table, index) => {
              const value = allocationValue(table);
              const number = valueFor(table, 'number', 'table_number', 'tableNumber');
              const capacity = valueFor(table, 'capacity', 'seating_capacity');
              const location = valueFor(table, 'location');
              const label = [
                number === undefined ? `Table ${index + 1}` : `Table ${number}`,
                capacity ? `${capacity} seats` : '',
                location || '',
                String(tableIdFor(table, tableModule)) === String(currentValue) ? 'Current table' : '',
              ].filter(Boolean).join(' · ');
              return <option key={String(value)} value={String(value)}>{label}</option>;
            })}
          </select>
        </label>
        {!options.length && <p className="reservation-empty-tables">There are no available tables to allocate.</p>}
        <div className="reservation-dialog-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="reservation-action-button allocate" disabled={busy || !selectedTable || !options.length}>
            {busy ? 'Allocating…' : 'Allocate table'}
          </button>
        </div>
      </form>
    </div>
  );
};

const Reservations = () => {
  const { can } = useAuth();
  const [records, setRecords] = useState([]);
  const [tables, setTables] = useState([]);
  const [module, setModule] = useState(null);
  const [tablesModule, setTablesModule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [workingId, setWorkingId] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [allocation, setAllocation] = useState(null);
  const [selectedTable, setSelectedTable] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const modulesResponse = await api.get('/modules');
      const modules = modulesResponse.data.modules;
      const reservationModule = modules.find((item) => item.name === 'reservations');
      const tableResource = modules.find((item) => item.name === 'tables');
      if (!reservationModule) throw new Error('The reservations data table does not exist in the connected database.');

      const dateField = reservationModule.fields.find((field) =>
        ['date', 'reservation_date', 'booking_date', 'startAt', 'starts_at'].includes(field.name)
      )?.name;
      const params = {
        limit: pageSize,
        offset,
        q: search || undefined,
        sort: dateField,
        direction: 'desc',
      };
      if (statusFilter) params.filter = { status: statusFilter };

      const [reservationResponse, tableResponse] = await Promise.all([
        api.get('/reservations', { params }),
        tableResource ? api.get('/tables', { params: { limit: 100 } }) : Promise.resolve({ data: { data: [] } }),
      ]);
      setModule(reservationModule);
      setTablesModule(tableResource || null);
      setRecords(reservationResponse.data.data);
      setTables(tableResponse.data.data);
      setTotal(reservationResponse.data.pagination.total);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Could not load reservations.');
    } finally {
      setLoading(false);
    }
  }, [offset, search, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const idField = useMemo(() =>
    module?.primaryKey?.length === 1 ? module.primaryKey[0] : null,
  [module]);
  const reservationTableField = useMemo(() =>
    module?.fields?.find((field) => ['tableId', 'table_id', 'table_number'].includes(field.name))?.name,
  [module]);

  const setStatus = async (reservation, status) => {
    const id = reservation[idField];
    setWorkingId(id);
    setError('');
    try {
      await api.patch(`/reservations/${encodeURIComponent(id)}`, { status });
      setConfirmation(null);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Reservation status could not be updated.');
    } finally {
      setWorkingId(null);
    }
  };

  const approve = async (reservation) => {
    const id = reservation[idField];
    setWorkingId(id);
    setError('');
    try {
      await api.post(`/reservations/${encodeURIComponent(id)}/approve`);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Reservation approval failed.');
    } finally {
      setWorkingId(null);
    }
  };

  const allocateTable = async () => {
    if (!allocation || !selectedTable) return;
    const id = allocation[idField];
    setWorkingId(id);
    setError('');
    try {
      const body = reservationTableField === 'table_number'
        ? { tableNumber: selectedTable }
        : { tableId: selectedTable };
      await api.post(`/reservations/${encodeURIComponent(id)}/allocate`, body);
      setAllocation(null);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Table allocation failed.');
    } finally {
      setWorkingId(null);
    }
  };

  const openAllocation = (reservation) => {
    const currentValue = getReservationTableValue(reservation);
    const currentTable = tables.find((table) =>
      String(tableIdFor(table, tablesModule)) === String(currentValue)
    );
    setSelectedTable(currentTable
      ? String(reservationTableField === 'table_number'
        ? valueFor(currentTable, 'table_number', 'number', 'tableNumber')
        : tableIdFor(currentTable, tablesModule))
      : '');
    setAllocation(reservation);
  };

  const exportCsv = () => {
    const fields = module?.fields?.map((field) => field.name).filter((field) =>
      records.some((record) => Object.hasOwn(record, field))
    ) || [];
    if (!fields.length || !records.length) return;
    const csvRows = [fields, ...records.map((record) => fields.map((field) => record[field] ?? ''))];
    const csv = csvRows.map((row) => row.map((cell) =>
      `"${String(cell).replaceAll('"', '""')}"`
    ).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'reservations.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const submitSearch = (event) => {
    event.preventDefault();
    setOffset(0);
    setSearch(query.trim());
  };

  return (
    <div className="page-stack reservations-page">
      <div className="page-header reservations-page-header">
        <div>
          <p className="eyebrow">Restaurant operations</p>
          <h1>Reservations</h1>
          <p className="reservations-subtitle">Guest bookings, table assignments, and service status in one place.</p>
        </div>
        <div className="reservations-header-actions">
          <span className="reservations-count"><strong>{total}</strong> {total === 1 ? 'reservation' : 'reservations'}</span>
          <button type="button" className="secondary-button" onClick={exportCsv} disabled={!records.length}>
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      <section className="reservations-toolbar" aria-label="Reservation search and filters">
        <form className="reservations-search" onSubmit={submitSearch}>
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search reservations..." aria-label="Search reservations" />
          <button type="submit" className="secondary-button">Search</button>
        </form>
        <label className="reservations-filter">
          <span>Status</span>
          <select value={statusFilter} onChange={(event) => { setOffset(0); setStatusFilter(event.target.value); }}>
            {statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      </section>

      {error && <div className="error-box" role="alert">{error}</div>}
      {module && !module.canWrite && (
        <div className="notice">Reservations are read-only because the connected database does not permit audited changes.</div>
      )}

      {loading ? (
        <div className="loading-state">Loading reservations...</div>
      ) : records.length ? (
        <div className="reservation-list">
          {records.map((reservation, index) => {
            const id = idField ? reservation[idField] : index;
            return (
              <ReservationCard
                key={id}
                reservation={reservation}
                tables={tables}
                tableModule={tablesModule}
                canWrite={Boolean(module?.canWrite && idField && can('reservations', 'edit'))}
                canManage={can('reservations', 'manage')}
                working={workingId === id}
                onApprove={approve}
                onAllocate={openAllocation}
                onCancel={(item) => setConfirmation({ reservation: item, type: 'cancel' })}
                onComplete={(item) => setConfirmation({ reservation: item, type: 'complete' })}
              />
            );
          })}
        </div>
      ) : (
        <div className="empty-state reservations-empty-state">
          {search || statusFilter ? 'No reservations match your search or filters.' : 'No reservations found.'}
        </div>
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

      {confirmation && (
        <ConfirmationDialog
          action={confirmation}
          onClose={() => setConfirmation(null)}
          onConfirm={() => setStatus(confirmation.reservation, confirmation.type === 'cancel' ? 'cancelled' : 'completed')}
          busy={workingId === confirmation.reservation[idField]}
        />
      )}
      {allocation && (
        <AllocationDialog
          reservation={allocation}
          tables={tables}
          tableModule={tablesModule}
          reservationTableField={reservationTableField}
          selectedTable={selectedTable}
          setSelectedTable={setSelectedTable}
          onClose={() => setAllocation(null)}
          onSubmit={allocateTable}
          busy={workingId === allocation[idField]}
        />
      )}
    </div>
  );
};

export default Reservations;
