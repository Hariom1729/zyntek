'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, RefreshCw, Search, X } from 'lucide-react';
import { InfoTip } from './dashboard-clarity';

interface AuditRow {
  id: string;
  actorUserId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson: unknown;
  afterJson: unknown;
  ipAddress: string | null;
  requestId: string | null;
  createdAt: string;
}

interface AuditResponse {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: AuditRow[];
  facets: {
    actions: string[];
    entityTypes: string[];
  };
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function AdminAuditLogsPanel() {
  const [data, setData] = useState<AuditResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [actorFilter, setActorFilter] = useState('');
  const [selected, setSelected] = useState<AuditRow | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('pageSize', '25');
      if (q.trim()) params.set('q', q.trim());
      if (actionFilter) params.set('action', actionFilter);
      if (entityFilter) params.set('entityType', entityFilter);
      if (actorFilter.trim()) params.set('actor', actorFilter.trim());
      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not load audit logs.');
      setData(body as AuditResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [page, q, actionFilter, entityFilter, actorFilter]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      <div
        className="panel"
        style={{
          padding: '14px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <FileText size={17} aria-hidden="true" />
          <strong>Normalized Audit Trail</strong>
          <InfoTip
            label="Audit Trail"
            what="Immutable, indexed record of all price updates, bookings, seller KYC decisions, password resets, and session revocations."
            why="Provides accountability and fast forensic search by action, entity, or actor."
          />
          {data && (
            <span className="tag" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {data.total.toLocaleString('en-IN')} events
            </span>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0 }}>
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search key, action, entity…"
              aria-label="Search audit trail"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              style={{ minWidth: 180 }}
            />
          </label>
          <input
            type="search"
            placeholder="Filter by actor email…"
            aria-label="Filter by actor email"
            value={actorFilter}
            onChange={(e) => {
              setActorFilter(e.target.value);
              setPage(1);
            }}
            style={{ minWidth: 160 }}
          />
          <select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All actions</option>
            {(data?.facets.actions ?? []).map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by entity type"
            value={entityFilter}
            onChange={(e) => {
              setEntityFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All entities</option>
            {(data?.facets.entityTypes ?? []).map((ent) => (
              <option key={ent} value={ent}>
                {ent}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="button secondary small"
            onClick={() => void fetchLogs()}
            disabled={loading}
          >
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </button>
        </div>
      </div>

      <section className="panel" style={{ padding: '12px 16px' }}>
        <div className="table-wrap" style={{ fontVariantNumeric: 'tabular-nums' }}>
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Entity ID</th>
                <th>Actor</th>
                <th>Diff</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr>
                  <td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 20 }}>
                    Loading indexed audit logs…
                  </td>
                </tr>
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 20 }}>
                    No audit log entries match the selected filters.
                  </td>
                </tr>
              ) : (
                data.items.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelected(row)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{formatDate(row.createdAt)}</td>
                    <td style={{ fontSize: 12 }}>
                      <span className="tag">{row.action}</span>
                    </td>
                    <td style={{ fontSize: 12 }}>{row.entityType}</td>
                    <td style={{ fontSize: 12 }}>
                      <code>{row.entityId}</code>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      {row.actorEmail || row.actorUserId || 'System'}
                      {row.actorRole ? ` (${row.actorRole})` : ''}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="button secondary small"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(row);
                        }}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {data && (
          <div
            style={{
              marginTop: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span className="muted" style={{ fontSize: 12 }}>
              Page {data.page} of {data.totalPages} ({data.total.toLocaleString('en-IN')} total)
            </span>
            <div className="actions" style={{ margin: 0 }}>
              <button
                type="button"
                className="button secondary small"
                disabled={data.page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={14} aria-hidden="true" /> Previous
              </button>
              <button
                type="button"
                className="button secondary small"
                disabled={data.page >= data.totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>

      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-drawer-title"
          onClick={() => setSelected(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            background: 'rgba(0,0,0,0.48)',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <aside
            className="panel"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(540px, 100vw)',
              height: '100%',
              overflowY: 'auto',
              borderRadius: 0,
              padding: '22px 20px',
              display: 'grid',
              alignContent: 'start',
              gap: 14,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <small className="card-meta-inline">{selected.entityType} · {selected.entityId}</small>
                <h3 id="audit-drawer-title" style={{ margin: '4px 0 0' }}>{selected.action}</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close audit detail"
                onClick={() => setSelected(null)}
              >
                <X size={18} />
              </button>
            </div>

            <dl className="facts" style={{ margin: 0 }}>
              <div><dt>Timestamp</dt><dd>{formatDate(selected.createdAt)}</dd></div>
              <div><dt>Actor</dt><dd>{selected.actorEmail || selected.actorUserId || 'System'}</dd></div>
              <div><dt>Role</dt><dd>{selected.actorRole || '—'}</dd></div>
              <div><dt>IP Address</dt><dd>{selected.ipAddress || '—'}</dd></div>
              <div><dt>Request ID</dt><dd><code>{selected.requestId || '—'}</code></dd></div>
            </dl>

            <div>
              <strong style={{ fontSize: 12 }}>Before</strong>
              <pre className="raw-record" style={{ maxHeight: 200, overflow: 'auto', fontSize: 12 }}>
                {selected.beforeJson ? JSON.stringify(selected.beforeJson, null, 2) : '—'}
              </pre>
            </div>
            <div>
              <strong style={{ fontSize: 12 }}>After / Event Data</strong>
              <pre className="raw-record" style={{ maxHeight: 260, overflow: 'auto', fontSize: 12 }}>
                {selected.afterJson ? JSON.stringify(selected.afterJson, null, 2) : '—'}
              </pre>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
