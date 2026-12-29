import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity, BadgeCheck, BriefcaseBusiness, CalendarDays, Check, ChevronDown, CircleUserRound,
  Clock3, Eye, KeyRound, Mail, Pencil, Phone, Plus, Search, Shield, ShieldCheck, Trash2, UserCheck,
  UserPlus, UserRoundX, Users, X,
} from 'lucide-react';
import api from '../api/client';
import { permissionActions, permissionSections } from '../auth/permissions';
import { useAuth } from '../auth/AuthContext';

const emptyStaffForm = {
  fullName: '',
  email: '',
  phone: '',
  avatarUrl: '',
  password: '',
  confirmPassword: '',
  role: '',
  isActive: true,
};

const formatDate = (value) => {
  if (!value) return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium' }).format(date);
};

const formatDateTime = (value) => {
  if (!value) return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const permissionSummary = (permissions) => {
  if (permissions?.['*']?.includes('*')) return 'Full system access';
  const active = permissionSections.filter(({ key }) =>
    permissionActions.some((action) => permissions?.[key]?.includes(action))
  );
  if (!active.length) return 'No sections assigned';
  if (active.length <= 2) return active.map(({ label }) => label).join(' · ');
  return `${active.length} sections · ${active.slice(0, 2).map(({ label }) => label).join(', ')} +${active.length - 2}`;
};

const initials = (name = '') => name
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((part) => part[0].toUpperCase())
  .join('') || 'S';

const Avatar = ({ staff, size = 'normal' }) => {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`staff-avatar ${size === 'large' ? 'large' : ''}`}>
      {staff.avatar_url && !failed
        ? <img src={staff.avatar_url} alt={`${staff.full_name || staff.email} profile`} onError={() => setFailed(true)} />
        : <span>{initials(staff.full_name || staff.email)}</span>}
    </div>
  );
};

const StaffModal = ({ title, onClose, children, className = '' }) => (
  <motion.div
    className="staff-modal-backdrop"
    role="presentation"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}
  >
    <motion.section
      className={`staff-modal ${className}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 12, scale: 0.98 }}
      transition={{ duration: 0.18 }}
    >
      {children}
    </motion.section>
  </motion.div>
);

const StaffManagementPage = () => {
  const { user, can } = useAuth();
  const isSuperAdmin = user?.role === 'ADMIN';
  const [staff, setStaff] = useState([]);
  const [roles, setRoles] = useState([]);
  const [summary, setSummary] = useState({ totalStaff: 0, activeStaff: 0, inactiveStaff: 0, totalRoles: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [tab, setTab] = useState('staff');
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [staffEditor, setStaffEditor] = useState(null);
  const [staffForm, setStaffForm] = useState(emptyStaffForm);
  const [details, setDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [roleEditor, setRoleEditor] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetForm, setResetForm] = useState({ password: '', confirmPassword: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        q: query || undefined,
        role: roleFilter || undefined,
        status: statusFilter || undefined,
      };
      const [staffResponse, rolesResponse, summaryResponse] = await Promise.all([
        api.get('/staff', { params }),
        api.get('/roles'),
        api.get('/staff/summary'),
      ]);
      setStaff(staffResponse.data.data);
      setRoles(rolesResponse.data.data);
      setSummary(summaryResponse.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load staff and role information.');
    } finally {
      setLoading(false);
    }
  }, [query, roleFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const assignableRoles = useMemo(() => roles.filter((role) => role.role_key !== 'ADMIN'), [roles]);

  const openStaffEditor = (mode, record = null) => {
    setError('');
    setSuccess('');
    setStaffEditor({ mode, record });
    setStaffForm(record ? {
      ...emptyStaffForm,
      fullName: record.full_name || '',
      email: record.email || '',
      phone: record.phone || '',
      avatarUrl: record.avatar_url || '',
      role: record.role || '',
      isActive: record.is_active,
    } : {
      ...emptyStaffForm,
      role: assignableRoles[0]?.role_key || '',
    });
  };

  const submitStaff = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (staffEditor.mode === 'create') {
        await api.post('/staff', staffForm);
        setSuccess('Staff account created successfully.');
      } else {
        const fields = staffEditor.mode === 'role'
          ? { role: staffForm.role }
          : {
            fullName: staffForm.fullName,
            email: staffForm.email,
            phone: staffForm.phone,
            avatarUrl: staffForm.avatarUrl,
            role: staffForm.role,
            isActive: staffForm.isActive,
          };
        await api.patch(`/staff/${staffEditor.record.id}`, fields);
        setSuccess(staffEditor.mode === 'role' ? 'Staff role updated.' : 'Staff details updated.');
      }
      setStaffEditor(null);
      await loadData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not save this staff account.');
    } finally {
      setSaving(false);
    }
  };

  const showDetails = async (member) => {
    setDetails({ ...member, recentActivities: [] });
    setDetailsLoading(true);
    setError('');
    try {
      const { data } = await api.get(`/staff/${member.id}`);
      setDetails(data.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load staff details.');
    } finally {
      setDetailsLoading(false);
    }
  };

  const updateStatus = async (member, isActive) => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api.patch(`/staff/${member.id}`, { isActive });
      setSuccess(`${member.full_name || member.email} ${isActive ? 'activated' : 'deactivated'}.`);
      setConfirmAction(null);
      await loadData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update this account status.');
    } finally {
      setSaving(false);
    }
  };

  const submitPasswordReset = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api.post(`/staff/${resetTarget.id}/password`, resetForm);
      setSuccess(`Password reset for ${resetTarget.full_name || resetTarget.email}.`);
      setResetTarget(null);
      setResetForm({ password: '', confirmPassword: '' });
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not reset the staff password.');
    } finally {
      setSaving(false);
    }
  };

  const openRoleEditor = (role = null) => {
    setError('');
    setRoleEditor({
      mode: role ? 'edit' : 'create',
      roleKey: role?.role_key || '',
      form: role
        ? { name: role.name, description: role.description, permissions: structuredClone(role.permissions || {}) }
        : { name: '', description: '', permissions: {} },
    });
  };

  const updateRolePermission = (section, action, checked) => {
    setRoleEditor((current) => {
      const permissions = structuredClone(current.form.permissions || {});
      const currentActions = Array.isArray(permissions[section]) ? permissions[section] : [];
      let nextActions;
      if (action === 'manage') {
        nextActions = checked ? ['manage'] : [];
      } else {
        const expanded = currentActions.includes('manage')
          ? permissionActions.filter((item) => item !== 'manage')
          : [...currentActions];
        nextActions = checked
          ? [...new Set([...expanded, action])]
          : expanded.filter((item) => item !== action);
      }
      if (nextActions.length) permissions[section] = nextActions;
      else delete permissions[section];
      return { ...current, form: { ...current.form, permissions } };
    });
  };

  const setAllPermissions = (enabled) => {
    const permissions = enabled
      ? Object.fromEntries(permissionSections.map(({ key }) => [key, [...permissionActions]]))
      : {};
    setRoleEditor((current) => ({ ...current, form: { ...current.form, permissions } }));
  };

  const submitRole = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (roleEditor.mode === 'create') {
        await api.post('/roles', roleEditor.form);
        setSuccess('Role created successfully.');
      } else {
        await api.patch(`/roles/${encodeURIComponent(roleEditor.roleKey)}`, roleEditor.form);
        setSuccess('Role and permissions updated.');
      }
      setRoleEditor(null);
      await loadData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not save the role.');
    } finally {
      setSaving(false);
    }
  };

  const confirmRoleDelete = async () => {
    setSaving(true);
    setError('');
    try {
      await api.delete(`/roles/${encodeURIComponent(confirmAction.role.role_key)}`);
      setSuccess(`${confirmAction.role.name} role deleted.`);
      setConfirmAction(null);
      await loadData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not delete the role.');
    } finally {
      setSaving(false);
    }
  };

  const setStaffField = (field, value) => setStaffForm((current) => ({ ...current, [field]: value }));

  return (
    <div className="page-stack staff-page">
      <header className="staff-page-header">
        <div>
          <p className="eyebrow">Restaurant administration</p>
          <h1>Staff &amp; Roles</h1>
          <p>Manage your team, assign responsibilities, and control dashboard access.</p>
        </div>
        <div className="staff-header-actions">
          {isSuperAdmin && (
            <button type="button" className="staff-button secondary" onClick={() => { setTab('roles'); openRoleEditor(); }}>
              <Shield size={17} /> Create New Role
            </button>
          )}
          {can('staff', 'create') && (
            <button type="button" className="staff-button primary" onClick={() => openStaffEditor('create')}>
              <UserPlus size={17} /> Add New Staff
            </button>
          )}
        </div>
      </header>

      {error && <div className="error-box" role="alert">{error}</div>}
      {success && <div className="staff-success" role="status"><Check size={16} />{success}</div>}

      <section className="staff-stat-grid" aria-label="Staff overview">
        {[
          { label: 'Total Staff', value: summary.totalStaff, icon: Users, tone: 'orange' },
          { label: 'Active Staff', value: summary.activeStaff, icon: UserCheck, tone: 'green' },
          { label: 'Inactive Staff', value: summary.inactiveStaff, icon: UserRoundX, tone: 'muted' },
          { label: 'Total Roles', value: summary.totalRoles, icon: ShieldCheck, tone: 'purple' },
        ].map(({ label, value, icon: Icon, tone }) => (
          <motion.article key={label} className="staff-stat-card" whileHover={{ y: -2 }}>
            <span className={`staff-stat-icon ${tone}`}><Icon size={19} /></span>
            <div><small>{label}</small><strong>{value}</strong></div>
          </motion.article>
        ))}
      </section>

      <div className="staff-tabs" role="tablist" aria-label="Staff management sections">
        <button type="button" role="tab" aria-selected={tab === 'staff'} className={tab === 'staff' ? 'active' : ''} onClick={() => setTab('staff')}>
          <Users size={16} /> Staff Members <span>{summary.totalStaff}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'roles'} className={tab === 'roles' ? 'active' : ''} onClick={() => setTab('roles')}>
          <Shield size={16} /> Roles &amp; Permissions <span>{summary.totalRoles}</span>
        </button>
      </div>

      {tab === 'staff' ? (
        <>
          <form className="staff-filters" onSubmit={(event) => { event.preventDefault(); setQuery(queryInput.trim()); }}>
            <label className="staff-search">
              <Search size={17} />
              <input value={queryInput} onChange={(event) => setQueryInput(event.target.value)} placeholder="Search name, email or phone..." aria-label="Search staff" />
              {queryInput && <button type="button" aria-label="Clear search" onClick={() => { setQueryInput(''); setQuery(''); }}><X size={15} /></button>}
              <button type="submit" className="staff-button secondary">Search</button>
            </label>
            <label className="staff-filter-select">
              <span>Role</span>
              <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
                <option value="">All roles</option>
                {roles.filter((role) => role.role_key !== 'ADMIN').map((role) => <option key={role.role_key} value={role.role_key}>{role.name}</option>)}
              </select>
              <ChevronDown size={15} />
            </label>
            <label className="staff-filter-select">
              <span>Status</span>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
              <ChevronDown size={15} />
            </label>
          </form>

          {loading ? (
            <div className="loading-state">Loading staff accounts...</div>
          ) : staff.length ? (
            <div className="staff-card-grid grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {staff.map((member, index) => (
                <motion.article
                  key={member.id}
                  className="staff-card"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: Math.min(index * 0.035, 0.2) }}
                  whileHover={{ y: -3 }}
                >
                  <div className="staff-card-top">
                    <Avatar staff={member} />
                    <span className={`staff-status ${member.is_active ? 'active' : 'inactive'}`}>
                      <i /> {member.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <div className="staff-card-identity">
                    <h2>{member.full_name || 'Name not set'}</h2>
                    <span><BriefcaseBusiness size={14} />{member.role_name}</span>
                  </div>
                  <div className="staff-contact-list">
                    <p><Mail size={15} /><span title={member.email}>{member.email}</span></p>
                    <p><Phone size={15} /><span>{member.phone || 'Phone not provided'}</span></p>
                  </div>
                  <div className="staff-card-meta">
                    <div><CalendarDays size={14} /><span>Joined {formatDate(member.created_at)}</span></div>
                    <div><Clock3 size={14} /><span>Last login {formatDateTime(member.last_login_at)}</span></div>
                  </div>
                  <div className="staff-permission-summary">
                    <ShieldCheck size={15} /><span>{permissionSummary(member.permissions)}</span>
                  </div>
                  <div className="staff-card-actions">
                    <button type="button" className="staff-button secondary" onClick={() => showDetails(member)}><Eye size={15} />View Details</button>
                    {can('staff', 'edit') && <button type="button" className="staff-icon-action" aria-label={`Edit ${member.full_name}`} onClick={() => openStaffEditor('edit', member)}><Pencil size={16} /></button>}
                    {can('staff', 'edit') && <button type="button" className="staff-icon-action" aria-label={`Change role for ${member.full_name}`} onClick={() => openStaffEditor('role', member)}><Shield size={16} /></button>}
                    {can('staff', 'edit') && (
                      <button
                        type="button"
                        className={`staff-icon-action ${member.is_active ? 'danger' : 'success'}`}
                        aria-label={`${member.is_active ? 'Deactivate' : 'Activate'} ${member.full_name}`}
                        onClick={() => member.is_active
                          ? setConfirmAction({ kind: 'deactivate', staff: member })
                          : updateStatus(member, true)}
                      >
                        {member.is_active ? <UserRoundX size={16} /> : <UserCheck size={16} />}
                      </button>
                    )}
                    {can('staff', 'manage') && <button type="button" className="staff-icon-action" aria-label={`Reset password for ${member.full_name}`} onClick={() => { setResetTarget(member); setResetForm({ password: '', confirmPassword: '' }); }}><KeyRound size={16} /></button>}
                  </div>
                </motion.article>
              ))}
            </div>
          ) : (
            <div className="staff-empty-state">
              <div><CircleUserRound size={23} /></div>
              <h2>{query || roleFilter || statusFilter ? 'No matching staff' : 'No staff accounts yet'}</h2>
              <p>{query || roleFilter || statusFilter ? 'Try adjusting your search or filters.' : 'Add team members to begin assigning restaurant roles and permissions.'}</p>
              {!query && !roleFilter && !statusFilter && can('staff', 'create') && (
                <button type="button" className="staff-button primary" onClick={() => openStaffEditor('create')}><UserPlus size={16} />Add New Staff</button>
              )}
            </div>
          )}
        </>
      ) : (
        <section className="staff-role-section">
          <div className="staff-role-heading">
            <div><h2>Roles &amp; Permissions</h2><p>Set the dashboard sections and actions each role can access.</p></div>
            {isSuperAdmin && <button type="button" className="staff-button primary" onClick={() => openRoleEditor()}><Plus size={16} />Create New Role</button>}
          </div>
          {loading ? (
            <div className="loading-state">Loading roles...</div>
          ) : (
            <div className="staff-role-grid grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {roles.map((role, index) => (
                <motion.article key={role.role_key} className="staff-role-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * 0.03, 0.18) }}>
                  <div className="staff-role-card-top">
                    <span className={`staff-role-icon ${role.role_key === 'ADMIN' ? 'super' : ''}`}><ShieldCheck size={18} /></span>
                    <span className={role.is_system ? 'staff-role-kind system' : 'staff-role-kind custom'}>{role.is_system ? 'Built-in' : 'Custom'}</span>
                  </div>
                  <h3>{role.name}</h3>
                  <p>{role.description || 'No role description provided.'}</p>
                  <div className="staff-role-assigned"><Users size={15} /><strong>{role.staff_count}</strong><span>assigned staff</span></div>
                  <div className="staff-permission-summary"><Shield size={15} /><span>{permissionSummary(role.permissions)}</span></div>
                  <div className="staff-role-actions">
                    {isSuperAdmin && role.role_key !== 'ADMIN' && (
                      <button type="button" className="staff-button secondary" onClick={() => openRoleEditor(role)}><Pencil size={15} />Edit Role</button>
                    )}
                    {role.role_key === 'ADMIN' && <span className="staff-protected-label"><BadgeCheck size={15} />Protected</span>}
                    {isSuperAdmin && !role.is_system && (
                      <button type="button" className="staff-icon-action danger" aria-label={`Delete ${role.name} role`} disabled={role.staff_count > 0} title={role.staff_count > 0 ? 'Reassign staff before deleting this role.' : 'Delete role'} onClick={() => setConfirmAction({ kind: 'delete-role', role })}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </motion.article>
              ))}
            </div>
          )}
        </section>
      )}

      <AnimatePresence>
        {staffEditor && (
          <StaffModal title={staffEditor.mode === 'create' ? 'Add New Staff' : staffEditor.mode === 'role' ? 'Change Staff Role' : 'Edit Staff Details'} onClose={() => setStaffEditor(null)}>
            <div className="staff-modal-header">
              <div><p>Staff management</p><h2>{staffEditor.mode === 'create' ? 'Add New Staff' : staffEditor.mode === 'role' ? 'Change Role' : 'Edit Staff Details'}</h2></div>
              <button type="button" className="staff-close-button" aria-label="Close dialog" onClick={() => setStaffEditor(null)}><X size={18} /></button>
            </div>
            <form className="staff-modal-form" onSubmit={submitStaff}>
              {staffEditor.mode !== 'role' && (
                <div className="staff-form-grid">
                  <label className="staff-field"><span>Full name</span><input autoComplete="name" value={staffForm.fullName} onChange={(event) => setStaffField('fullName', event.target.value)} required minLength={2} maxLength={120} /></label>
                  <label className="staff-field"><span>Email address</span><input type="email" autoComplete="email" value={staffForm.email} onChange={(event) => setStaffField('email', event.target.value)} required maxLength={254} /></label>
                  <label className="staff-field"><span>Phone number</span><input type="tel" autoComplete="tel" value={staffForm.phone} onChange={(event) => setStaffField('phone', event.target.value)} placeholder="Optional" /></label>
                  <label className="staff-field"><span>Profile image URL <small>Optional</small></span><input type="url" value={staffForm.avatarUrl} onChange={(event) => setStaffField('avatarUrl', event.target.value)} placeholder="https://" /></label>
                </div>
              )}
              {staffEditor.mode === 'create' && (
                <div className="staff-form-grid">
                  <label className="staff-field"><span>Password</span><input type="password" autoComplete="new-password" value={staffForm.password} onChange={(event) => setStaffField('password', event.target.value)} minLength={12} maxLength={128} required /><small>Use at least 12 characters.</small></label>
                  <label className="staff-field"><span>Confirm password</span><input type="password" autoComplete="new-password" value={staffForm.confirmPassword} onChange={(event) => setStaffField('confirmPassword', event.target.value)} minLength={12} maxLength={128} required /></label>
                </div>
              )}
              <div className="staff-form-grid compact">
                <label className="staff-field"><span>Assigned role</span>
                  <select value={staffForm.role} onChange={(event) => setStaffField('role', event.target.value)} required>
                    <option value="" disabled>Select a role</option>
                    {assignableRoles.map((role) => <option key={role.role_key} value={role.role_key}>{role.name}</option>)}
                  </select>
                </label>
                {staffEditor.mode !== 'role' && (
                  <label className="staff-field"><span>Account status</span>
                    <select value={staffForm.isActive ? 'active' : 'inactive'} onChange={(event) => setStaffField('isActive', event.target.value === 'active')}>
                      <option value="active">Active</option><option value="inactive">Inactive</option>
                    </select>
                  </label>
                )}
              </div>
              {staffForm.role && (
                <div className="staff-role-preview"><ShieldCheck size={16} /><span>{permissionSummary(assignableRoles.find((role) => role.role_key === staffForm.role)?.permissions)}</span></div>
              )}
              <div className="staff-modal-actions">
                <button type="button" className="staff-button secondary" onClick={() => setStaffEditor(null)} disabled={saving}>Cancel</button>
                <button type="submit" className="staff-button primary" disabled={saving || !assignableRoles.length}>
                  {saving ? 'Saving...' : staffEditor.mode === 'create' ? <><UserPlus size={16} />Create Staff</> : <><Check size={16} />Save Changes</>}
                </button>
              </div>
            </form>
          </StaffModal>
        )}

        {resetTarget && (
          <StaffModal title="Reset staff password" onClose={() => setResetTarget(null)} className="staff-modal-narrow">
            <div className="staff-modal-header">
              <div><p>Account security</p><h2>Reset Password</h2></div>
              <button type="button" className="staff-close-button" aria-label="Close dialog" onClick={() => setResetTarget(null)}><X size={18} /></button>
            </div>
            <p className="staff-modal-description">Set a new password for {resetTarget.full_name || resetTarget.email}. Their existing sessions will be revoked.</p>
            <form className="staff-modal-form" onSubmit={submitPasswordReset}>
              <label className="staff-field"><span>New password</span><input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={resetForm.password} onChange={(event) => setResetForm((current) => ({ ...current, password: event.target.value }))} /></label>
              <label className="staff-field"><span>Confirm new password</span><input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={resetForm.confirmPassword} onChange={(event) => setResetForm((current) => ({ ...current, confirmPassword: event.target.value }))} /></label>
              <div className="staff-modal-actions">
                <button type="button" className="staff-button secondary" onClick={() => setResetTarget(null)} disabled={saving}>Cancel</button>
                <button type="submit" className="staff-button primary" disabled={saving}>{saving ? 'Saving...' : <><KeyRound size={16} />Reset Password</>}</button>
              </div>
            </form>
          </StaffModal>
        )}

        {roleEditor && (
          <StaffModal title={roleEditor.mode === 'create' ? 'Create role' : 'Edit role permissions'} onClose={() => setRoleEditor(null)} className="staff-role-editor">
            <div className="staff-modal-header">
              <div><p>Role management</p><h2>{roleEditor.mode === 'create' ? 'Create New Role' : `Edit ${roleEditor.form.name}`}</h2></div>
              <button type="button" className="staff-close-button" aria-label="Close dialog" onClick={() => setRoleEditor(null)}><X size={18} /></button>
            </div>
            <form className="staff-modal-form" onSubmit={submitRole}>
              <div className="staff-form-grid">
                <label className="staff-field"><span>Role name</span><input value={roleEditor.form.name} onChange={(event) => setRoleEditor((current) => ({ ...current, form: { ...current.form, name: event.target.value } }))} minLength={2} maxLength={60} required disabled={roleEditor.roleKey === 'ADMIN'} /></label>
                <label className="staff-field"><span>Description</span><input value={roleEditor.form.description} onChange={(event) => setRoleEditor((current) => ({ ...current, form: { ...current.form, description: event.target.value } }))} maxLength={500} placeholder="Describe this role's responsibilities" /></label>
              </div>
              <div className="staff-permission-toolbar">
                <div><h3>Section permissions</h3><p>Manage grants access to every action in that section.</p></div>
                <div><button type="button" onClick={() => setAllPermissions(true)}>Select All</button><button type="button" onClick={() => setAllPermissions(false)}>Clear All</button></div>
              </div>
              <div className="staff-permission-grid">
                {permissionSections.map(({ key, label }) => (
                  <section key={key} className="staff-permission-card">
                    <h4>{label}</h4>
                    <div className="staff-permission-actions">
                      {permissionActions.map((action) => {
                        const checked = roleEditor.form.permissions?.[key]?.includes('manage')
                          || roleEditor.form.permissions?.[key]?.includes(action);
                        return (
                          <label key={action} className={checked ? 'checked' : ''}>
                            <input type="checkbox" checked={Boolean(checked)} onChange={(event) => updateRolePermission(key, action, event.target.checked)} />
                            <span>{action === 'manage' ? 'Manage all' : action}</span>
                          </label>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
              <div className="staff-modal-actions sticky">
                <button type="button" className="staff-button secondary" onClick={() => setRoleEditor(null)} disabled={saving}>Cancel</button>
                <button type="submit" className="staff-button primary" disabled={saving}>{saving ? 'Saving...' : <><Check size={16} />Save Permissions</>}</button>
              </div>
            </form>
          </StaffModal>
        )}

        {details && (
          <StaffModal title={`Staff details: ${details.full_name || details.email}`} onClose={() => setDetails(null)} className="staff-details-modal">
            <div className="staff-modal-header">
              <div><p>Staff profile</p><h2>Team Member Details</h2></div>
              <button type="button" className="staff-close-button" aria-label="Close details" onClick={() => setDetails(null)}><X size={18} /></button>
            </div>
            {detailsLoading ? <div className="loading-state">Loading profile and recent activities...</div> : (
              <div className="staff-details-content">
                <section className="staff-details-hero">
                  <Avatar staff={details} size="large" />
                  <div><h3>{details.full_name || 'Name not set'}</h3><p><BriefcaseBusiness size={15} />{details.role_name}</p></div>
                  <span className={`staff-status ${details.is_active ? 'active' : 'inactive'}`}><i />{details.is_active ? 'Active' : 'Inactive'}</span>
                </section>
                <div className="staff-details-grid">
                  <section className="staff-detail-panel">
                    <h3><CircleUserRound size={17} />Personal information</h3>
                    <dl><div><dt>Email</dt><dd>{details.email}</dd></div><div><dt>Phone</dt><dd>{details.phone || 'Not provided'}</dd></div></dl>
                  </section>
                  <section className="staff-detail-panel">
                    <h3><BriefcaseBusiness size={17} />Employment information</h3>
                    <dl><div><dt>Assigned role</dt><dd>{details.role_name}</dd></div><div><dt>Joined</dt><dd>{formatDateTime(details.created_at)}</dd></div><div><dt>Account created</dt><dd>{formatDateTime(details.created_at)}</dd></div></dl>
                  </section>
                </div>
                <section className="staff-detail-panel">
                  <h3><ShieldCheck size={17} />Accessible sections</h3>
                  <div className="staff-accessible-sections">
                    {permissionSections.filter(({ key }) =>
                      details.permissions?.['*']?.includes('*') ||
                      permissionActions.some((action) => details.permissions?.[key]?.includes(action))
                    ).map(({ key, label }) => <span key={key}>{label}</span>)}
                  </div>
                </section>
                <section className="staff-detail-panel">
                  <h3><Activity size={17} />Recent activities</h3>
                  {!details.recentActivities?.length ? <p className="staff-muted-copy">No recent staff activity recorded.</p> : (
                    <div className="staff-activity-list">
                      {details.recentActivities.map((activity) => (
                        <article key={activity.id}>
                          <span className="staff-activity-dot" />
                          <div><strong>{activity.description || activity.action}</strong><small>{formatDateTime(activity.created_at)} · {activity.ip_address || 'IP unavailable'}</small></div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </StaffModal>
        )}

        {confirmAction && (
          <StaffModal title={confirmAction.kind === 'deactivate' ? 'Deactivate staff member' : 'Delete custom role'} onClose={() => setConfirmAction(null)} className="staff-modal-narrow">
            <div className="staff-modal-header">
              <div><p>Confirm action</p><h2>{confirmAction.kind === 'deactivate' ? 'Deactivate account?' : 'Delete role?'}</h2></div>
              <button type="button" className="staff-close-button" aria-label="Close confirmation" onClick={() => setConfirmAction(null)}><X size={18} /></button>
            </div>
            <p className="staff-modal-description">
              {confirmAction.kind === 'deactivate'
                ? `${confirmAction.staff.full_name || confirmAction.staff.email} will no longer be able to sign in.`
                : `${confirmAction.role.name} can only be deleted if no staff members are assigned to it.`}
            </p>
            <div className="staff-modal-actions">
              <button type="button" className="staff-button secondary" onClick={() => setConfirmAction(null)} disabled={saving}>Cancel</button>
              <button type="button" className="staff-button danger" onClick={confirmAction.kind === 'deactivate' ? () => updateStatus(confirmAction.staff, false) : confirmRoleDelete} disabled={saving}>
                {saving ? 'Working...' : confirmAction.kind === 'deactivate' ? <><UserRoundX size={16} />Deactivate Staff</> : <><Trash2 size={16} />Delete Role</>}
              </button>
            </div>
          </StaffModal>
        )}
      </AnimatePresence>
    </div>
  );
};

export default StaffManagementPage;
