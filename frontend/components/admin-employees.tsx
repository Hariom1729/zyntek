'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  BadgeCheck,
  Building2,
  Clock,
  Download,
  Edit3,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import {
  EMPLOYEE_DEPARTMENTS,
  type EmployeeDto,
  type EmployeesDashboardData,
  type EmployeeStatus,
} from '@shared/employee-attendance-shared';
import { safeNavigationHref } from '@shared/url-safety';
import { post } from './interactive';
import { pushToast } from './toast-provider';
import { AnimatedCard, AnimatedCardGrid } from './animated-card';

function buildQrSvgPath(value: string): { size: number; path: string } {
  try {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const data = qr.modules.data;
    const parts: string[] = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (data[y * size + x]) parts.push(`M${x},${y}h1v1h-1z`);
      }
    }
    return { size, path: parts.join('') };
  } catch {
    return { size: 21, path: 'M0,0h7v7h-7z' };
  }
}

interface EmployeeFormState {
  fullName: string;
  roleTitle: string;
  department: string;
  warehouseId: string;
  phone: string;
  email: string;
  shiftStart: string;
  shiftEnd: string;
  status: EmployeeStatus;
  photoUrl: string;
}

const emptyForm = (defaultDept = EMPLOYEE_DEPARTMENTS[0]): EmployeeFormState => ({
  fullName: '',
  roleTitle: '',
  department: defaultDept,
  warehouseId: '',
  phone: '',
  email: '',
  shiftStart: '09:00',
  shiftEnd: '18:00',
  status: 'ACTIVE',
  photoUrl: '',
});

export function AdminEmployeesView({ initial }: { initial: EmployeesDashboardData }) {
  const [employees, setEmployees] = useState<EmployeeDto[]>(initial.employees);
  const [warehouses] = useState(initial.warehouses);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeDto | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(() => emptyForm());
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  const [badgeEmployee, setBadgeEmployee] = useState<EmployeeDto | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (badgeEmployee) setBadgeEmployee(null);
        else if (drawerOpen) setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [badgeEmployee, drawerOpen]);

  const warehouseTitleMap = useMemo(
    () => new Map(warehouses.map((w) => [w.key, w.title])),
    [warehouses],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return false;
      if (warehouseFilter !== 'ALL' && (e.warehouseId ?? '') !== warehouseFilter) return false;
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (!q) return true;
      return [e.employeeCode, e.fullName, e.roleTitle, e.department, e.phone, e.email ?? ''].some((v) =>
        v.toLowerCase().includes(q),
      );
    });
  }, [employees, search, deptFilter, warehouseFilter, statusFilter]);

  const kpis = useMemo(() => {
    const total = employees.length;
    const activeCount = employees.filter((e) => e.status === 'ACTIVE').length;
    const inactiveCount = total - activeCount;
    const hubsCovered = new Set(employees.filter((e) => e.warehouseId).map((e) => e.warehouseId)).size;
    return { total, activeCount, inactiveCount, hubsCovered };
  }, [employees]);

  const badgeQr = useMemo(
    () => (badgeEmployee ? buildQrSvgPath(badgeEmployee.badgeToken) : null),
    [badgeEmployee],
  );

  function openCreateDrawer() {
    setEditing(null);
    setForm(emptyForm());
    setFormErr('');
    setDrawerOpen(true);
  }

  function openEditDrawer(emp: EmployeeDto) {
    setEditing(emp);
    setForm({
      fullName: emp.fullName,
      roleTitle: emp.roleTitle,
      department: emp.department,
      warehouseId: emp.warehouseId ?? '',
      phone: emp.phone,
      email: emp.email ?? '',
      shiftStart: emp.shiftStart,
      shiftEnd: emp.shiftEnd,
      status: emp.status,
      photoUrl: emp.photoUrl ?? '',
    });
    setFormErr('');
    setDrawerOpen(true);
  }

  async function saveEmployee(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormErr('');
    try {
      const payload = {
        fullName: form.fullName.trim(),
        roleTitle: form.roleTitle.trim(),
        department: form.department.trim(),
        warehouseId: form.warehouseId || null,
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        shiftStart: form.shiftStart,
        shiftEnd: form.shiftEnd,
        status: form.status,
        photoUrl: form.photoUrl.trim() || null,
      };
      if (editing) {
        const updated = (await post(`admin/employees/${editing.id}/update`, payload)) as EmployeeDto;
        setEmployees((cur) => cur.map((item) => (item.id === updated.id ? updated : item)));
        if (badgeEmployee?.id === updated.id) setBadgeEmployee(updated);
        pushToast({ title: 'Employee updated', description: `${updated.fullName} (${updated.employeeCode}) saved.`, tone: 'success' });
      } else {
        const created = (await post('admin/employees', payload)) as EmployeeDto;
        setEmployees((cur) => [created, ...cur]);
        pushToast({ title: 'Employee registered', description: `Issued badge ID ${created.employeeCode}.`, tone: 'success' });
      }
      setDrawerOpen(false);
    } catch (err) {
      const msg = (err as Error).message || 'Could not save employee.';
      setFormErr(msg);
      pushToast({ title: 'Save failed', description: msg, tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(emp: EmployeeDto) {
    if (busyId) return;
    const nextStatus: EmployeeStatus = emp.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setBusyId(emp.id);
    try {
      const updated = (await post(`admin/employees/${emp.id}/status`, { status: nextStatus })) as EmployeeDto;
      setEmployees((cur) => cur.map((item) => (item.id === updated.id ? updated : item)));
      if (badgeEmployee?.id === updated.id) setBadgeEmployee(updated);
      pushToast({
        title: `Status: ${updated.status}`,
        description: `${updated.fullName} (${updated.employeeCode}) updated.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Status update failed', description: (err as Error).message, tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  async function regenerateBadge(emp: EmployeeDto) {
    if (busyId) return;
    if (!window.confirm(`Regenerate QR ID badge for ${emp.fullName} (${emp.employeeCode})? Existing printed QR tags will stop working immediately.`)) {
      return;
    }
    setBusyId(emp.id);
    try {
      const updated = (await post(`admin/employees/${emp.id}/regenerate-badge`, {})) as EmployeeDto;
      setEmployees((cur) => cur.map((item) => (item.id === updated.id ? updated : item)));
      setBadgeEmployee(updated);
      pushToast({
        title: `Badge regenerated (v${updated.badgeVersion})`,
        description: 'Previous QR tags are now invalidated.',
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Badge regeneration failed', description: (err as Error).message, tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <AnimatedCardGrid variant="portal" className="ops-metrics">
        <AnimatedCard className="ops-kpi-card panel">
          <div className="ops-kpi-top">
            <span>Total Workforce</span>
            <Users size={15} />
          </div>
          <div className="ops-value tabular-nums">{kpis.total}</div>
          <span className="ops-kpi-note">Auto-numbered ZYN-EMP roster</span>
        </AnimatedCard>
        <AnimatedCard className="ops-kpi-card panel">
          <div className="ops-kpi-top">
            <span>Active Badges</span>
            <UserCheck size={15} />
          </div>
          <div className="ops-value tabular-nums">{kpis.activeCount}</div>
          <span className="ops-kpi-note">Authorized for QR check-in</span>
        </AnimatedCard>
        <AnimatedCard className="ops-kpi-card panel">
          <div className="ops-kpi-top">
            <span>Inactive Staff</span>
            <UserX size={15} />
          </div>
          <div className="ops-value tabular-nums">{kpis.inactiveCount}</div>
          <span className="ops-kpi-note">Blocked at camera terminals</span>
        </AnimatedCard>
        <AnimatedCard className="ops-kpi-card panel">
          <div className="ops-kpi-top">
            <span>Assigned Hubs</span>
            <Building2 size={15} />
          </div>
          <div className="ops-value tabular-nums">{kpis.hubsCovered}</div>
          <span className="ops-kpi-note">Warehouse facilities covered</span>
        </AnimatedCard>
      </AnimatedCardGrid>

      <section className="panel admin-list">
        <div className="filter-bar">
          <label style={{ flex: '1 1 220px' }}>
            Search staff
            <span className="emp-search-input">
              <Search size={14} aria-hidden="true" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ZYN-EMP-001, name, role or phone..."
              />
            </span>
          </label>
          <label>
            Department
            <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
              <option value="ALL">All Departments</option>
              {EMPLOYEE_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label>
            Hub / Warehouse
            <select value={warehouseFilter} onChange={(e) => setWarehouseFilter(e.target.value)}>
              <option value="ALL">All Locations</option>
              <option value="">Pan-India / HQ</option>
              {warehouses.map((w) => (
                <option key={w.key} value={w.key}>
                  {w.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">All</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </label>
          <div className="actions" style={{ alignSelf: 'flex-end' }}>
            <a className="button secondary small" href="/admin/attendance">
              <QrCode size={14} /> Open Attendance Scanner
            </a>
            <button type="button" className="button small" onClick={openCreateDrawer}>
              <Plus size={14} /> Add Employee
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee ID &amp; Name</th>
                <th>Role / Dept / Hub</th>
                <th>Shift (IST)</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {!filtered.length ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 28 }}>
                    <span className="muted">No employees match the current filters. Click &ldquo;Add Employee&rdquo; to issue a QR ID tag.</span>
                  </td>
                </tr>
              ) : (
                filtered.map((emp) => {
                  const safePhoto = emp.photoUrl ? safeNavigationHref(emp.photoUrl, '', { allowHttp: false, allowMailTel: false }) : '';
                  const initials = emp.fullName
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')
                    .toUpperCase();
                  return (
                    <tr key={emp.id}>
                      <td>
                        <div className="emp-row-identity">
                          <span className="emp-avatar" aria-hidden="true">
                            {safePhoto ? <img src={safePhoto} alt="" /> : initials}
                          </span>
                          <div>
                            <small className="card-meta-inline tabular-nums">{emp.employeeCode}</small>
                            <div style={{ fontWeight: 700 }}>{emp.fullName}</div>
                            <small className="muted tabular-nums">{emp.phone}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{emp.roleTitle}</div>
                        <small className="muted">
                          {emp.department} · {emp.warehouseId ? warehouseTitleMap.get(emp.warehouseId) ?? emp.warehouseId : 'Pan-India / HQ'}
                        </small>
                      </td>
                      <td className="tabular-nums">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Clock size={13} aria-hidden="true" />
                          {emp.shiftStart} – {emp.shiftEnd}
                        </span>
                      </td>
                      <td>
                        <span className={'status ' + (emp.status === 'ACTIVE' ? 'positive' : 'muted')}>
                          {emp.status} · v{emp.badgeVersion}
                        </span>
                      </td>
                      <td>
                        <div className="actions">
                          <button type="button" className="button small secondary" onClick={() => setBadgeEmployee(emp)}>
                            <QrCode size={13} /> ID Tag
                          </button>
                          <button type="button" className="button small secondary" onClick={() => openEditDrawer(emp)}>
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="button small secondary"
                            disabled={busyId === emp.id}
                            onClick={() => void toggleStatus(emp)}
                          >
                            {emp.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {drawerOpen && (
        <div
          className="cc-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Edit employee record' : 'Add employee'}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <form className="cc-drawer" onSubmit={saveEmployee}>
            <div className="cc-drawer-head">
              <div className="cc-drawer-title">
                <small className="card-meta-inline">{editing ? editing.employeeCode : 'Auto-Assigned Code'}</small>
                <h2>{editing ? `Edit ${editing.fullName}` : 'Add Employee & Issue ID Tag'}</h2>
              </div>
              <button type="button" className="icon-btn" aria-label="Close drawer" onClick={() => setDrawerOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="cc-drawer-body">
              {formErr && <p className="form-error">{formErr}</p>}
              <label>
                Full Name
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                  placeholder="e.g. Rajesh Kumar Verma"
                />
              </label>
              <div className="split">
                <label>
                  Role Title
                  <input
                    required
                    value={form.roleTitle}
                    onChange={(e) => setForm((f) => ({ ...f, roleTitle: e.target.value }))}
                    placeholder="e.g. Dock Supervisor"
                  />
                </label>
                <label>
                  Department
                  <select value={form.department} onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}>
                    {EMPLOYEE_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Assigned Hub / Warehouse
                <select value={form.warehouseId} onChange={(e) => setForm((f) => ({ ...f, warehouseId: e.target.value }))}>
                  <option value="">Pan-India / HQ</option>
                  {warehouses.map((w) => (
                    <option key={w.key} value={w.key}>
                      {w.title}
                    </option>
                  ))}
                </select>
              </label>
              <div className="split">
                <label>
                  Phone (Encrypted at Rest)
                  <input
                    required
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+919876543210"
                  />
                </label>
                <label>
                  Work Email (Optional)
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="staff@zyntek.in"
                  />
                </label>
              </div>
              <div className="split">
                <label>
                  Shift Start (IST HH:MM)
                  <input
                    type="time"
                    required
                    value={form.shiftStart}
                    onChange={(e) => setForm((f) => ({ ...f, shiftStart: e.target.value }))}
                  />
                </label>
                <label>
                  Shift End (IST HH:MM)
                  <input
                    type="time"
                    required
                    value={form.shiftEnd}
                    onChange={(e) => setForm((f) => ({ ...f, shiftEnd: e.target.value }))}
                  />
                </label>
              </div>
              <div className="split">
                <label>
                  Status
                  <select
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as EmployeeStatus }))}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </label>
                <label>
                  Photo URL (Optional HTTPS / Site Image)
                  <input
                    value={form.photoUrl}
                    onChange={(e) => setForm((f) => ({ ...f, photoUrl: e.target.value }))}
                    placeholder="https://... or /images/..."
                  />
                </label>
              </div>
            </div>

            <div className="cc-drawer-foot">
              <div className="cc-drawer-foot-row">
                <button type="button" className="button secondary small" onClick={() => setDrawerOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="button small" disabled={saving}>
                  {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create & Issue QR Badge'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {badgeEmployee && badgeQr && (
        <div
          className="emp-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Printable QR ID Badge for ${badgeEmployee.fullName}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setBadgeEmployee(null);
          }}
        >
          <div className="emp-badge-modal panel">
            <div className="emp-badge-modal-head no-print">
              <div>
                <small className="card-meta-inline">Signed Digital &amp; Printable ID Card</small>
                <h3>{badgeEmployee.employeeCode}</h3>
              </div>
              <button type="button" className="icon-btn" aria-label="Close ID tag modal" onClick={() => setBadgeEmployee(null)}>
                <X size={16} />
              </button>
            </div>

            <article className="emp-badge-card emp-badge-print-target">
              <header className="emp-badge-banner">
                <div>
                  <strong>ZYNTEK.</strong>
                  <span>AUTHORIZED PERSONNEL ID</span>
                </div>
                <span className="emp-badge-rev tabular-nums">v{badgeEmployee.badgeVersion}</span>
              </header>

              <div className="emp-badge-identity">
                <div>
                  <div className="emp-badge-code tabular-nums">{badgeEmployee.employeeCode}</div>
                  <h4>{badgeEmployee.fullName}</h4>
                  <p>{badgeEmployee.roleTitle}</p>
                  <small>
                    {badgeEmployee.department} ·{' '}
                    {badgeEmployee.warehouseId
                      ? warehouseTitleMap.get(badgeEmployee.warehouseId) ?? badgeEmployee.warehouseId
                      : 'Pan-India / HQ'}
                  </small>
                </div>
                {badgeEmployee.photoUrl && safeNavigationHref(badgeEmployee.photoUrl, '', { allowHttp: false, allowMailTel: false }) ? (
                  <img
                    className="emp-badge-photo"
                    src={safeNavigationHref(badgeEmployee.photoUrl, '', { allowHttp: false, allowMailTel: false })}
                    alt={badgeEmployee.fullName}
                  />
                ) : (
                  <span className="emp-badge-photo emp-badge-initials" aria-hidden="true">
                    {badgeEmployee.fullName
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p[0])
                      .join('')
                      .toUpperCase()}
                  </span>
                )}
              </div>

              <div className="emp-badge-qr-wrap">
                <svg
                  viewBox={`-4 -4 ${badgeQr.size + 8} ${badgeQr.size + 8}`}
                  width={220}
                  height={220}
                  shapeRendering="crispEdges"
                  role="img"
                  aria-label={`Scannable attendance QR for ${badgeEmployee.employeeCode}`}
                >
                  <rect x={-4} y={-4} width={badgeQr.size + 8} height={badgeQr.size + 8} fill="#FFFFFF" />
                  <path d={badgeQr.path} fill="#111111" />
                </svg>
              </div>

              <footer className="emp-badge-foot tabular-nums">
                <span>
                  <BadgeCheck size={13} aria-hidden="true" /> Shift: {badgeEmployee.shiftStart}–{badgeEmployee.shiftEnd} IST
                </span>
                <span>
                  <ShieldCheck size={13} aria-hidden="true" /> HMAC-SHA256 Signed
                </span>
              </footer>
            </article>

            <div className="actions no-print" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div className="actions">
                <a className="button small" href={`/api/admin/employees/${badgeEmployee.id}/badge-pdf`} download>
                  <Download size={14} /> Download PDF
                </a>
                <button type="button" className="button secondary small" onClick={() => window.print()}>
                  <Printer size={14} /> Print Tag
                </button>
              </div>
              <button
                type="button"
                className="button secondary small"
                disabled={busyId === badgeEmployee.id}
                onClick={() => void regenerateBadge(badgeEmployee)}
              >
                <RefreshCw size={14} /> Regenerate Badge
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
