'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  CreditCard,
  Mail,
  MessageCircle,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  Server,
  ShieldCheck,
  Smartphone,
  X,
  AlertTriangle,
} from 'lucide-react';
import { InfoTip } from './dashboard-clarity';

interface HealthPayload {
  status: 'ok' | 'degraded';
  timestamp: string;
  uptimeSeconds: number;
  nodeVersion: string;
  dbLatencyMs: number;
  integrations: {
    database: boolean;
    razorpay: boolean;
    s3: boolean;
    email: boolean;
    whatsapp: boolean;
    sms: boolean;
    sentry: boolean;
    cron: boolean;
  };
}

interface OutboxLogRow {
  id: string;
  idempotencyKey: string;
  channel: string;
  recipient: string;
  eventType: string;
  subject: string;
  payload: Record<string, unknown>;
  status: string;
  providerMessageId: string | null;
  attempts: number;
  lastError: string | null;
  nextRetryAt: string | null;
  createdAt: string;
  sentAt: string | null;
}

interface RazorpayDiagnosticsPayload {
  mode: 'LIVE' | 'TEST' | 'SANDBOX_FALLBACK';
  configuredMode: 'live' | 'test';
  ready: boolean;
  keyIdConfigured: boolean;
  keyIdMasked: string | null;
  keyPrefixValid: boolean;
  keySecretConfigured: boolean;
  webhookSecretConfigured: boolean;
  sandboxAllowed: boolean;
  isCloudProd: boolean;
  warnings: string[];
}

interface RazorpayTestResponse {
  ok: boolean;
  mode: 'LIVE' | 'TEST' | 'SANDBOX_FALLBACK';
  latencyMs: number;
  httpStatus?: number;
  message: string;
  diagnostics: RazorpayDiagnosticsPayload;
}

interface WhatsAppStatusPayload {
  providerMode: 'CLOUD_API' | 'MSG91_FALLBACK' | 'DEV_OUTBOX' | 'UNCONFIGURED';
  cloudApiConfigured: boolean;
  phoneNumberIdMasked: string | null;
  apiVersion: string;
  defaultCountryCode: string;
  msg91Configured: boolean;
  storefrontNumber: string;
  storefrontEnabled: boolean;
  recentCounts: {
    total: number;
    sent: number;
    simulatedDev: number;
    failed: number;
  };
}

interface SystemOverviewResponse {
  health: HealthPayload;
  counts: {
    total: number;
    pending: number;
    sent: number;
    simulatedDev: number;
    failed: number;
    deadLetter: number;
  };
  logs: OutboxLogRow[];
  recentRuns: Array<Record<string, unknown>>;
}

function formatUptime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(s / 86400);
  const hrs = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (days > 0) return `${days}d ${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${rem}s`;
  return `${rem}s`;
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function channelIcon(channel: string) {
  if (channel === 'WHATSAPP') return <MessageSquare size={14} aria-hidden="true" />;
  if (channel === 'SMS') return <Smartphone size={14} aria-hidden="true" />;
  return <Mail size={14} aria-hidden="true" />;
}

export function AdminSystemOps() {
  const [data, setData] = useState<SystemOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'health' | 'jobs' | 'retry' | string | null>(null);

  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedLog, setSelectedLog] = useState<OutboxLogRow | null>(null);
  const [previewTab, setPreviewTab] = useState<'rendered' | 'json'>('rendered');

  const [razorpayDiag, setRazorpayDiag] = useState<RazorpayDiagnosticsPayload | null>(null);
  const [razorpayTestResult, setRazorpayTestResult] = useState<RazorpayTestResponse | null>(null);
  const [waStatus, setWaStatus] = useState<WhatsAppStatusPayload | null>(null);
  const [waNumberInput, setWaNumberInput] = useState<string>('');
  const [waEnabledInput, setWaEnabledInput] = useState<boolean>(true);
  const [waTestPhone, setWaTestPhone] = useState<string>('');
  const [waTestResult, setWaTestResult] = useState<string | null>(null);

  const loadOverview = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (channelFilter !== 'ALL') params.set('channel', channelFilter);
        if (statusFilter !== 'ALL') params.set('status', statusFilter);
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        const res = await fetch(`/api/admin/system/overview?${params.toString()}`, {
          cache: 'no-store',
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body?.error || 'Could not load system overview.');
        setData(body as SystemOverviewResponse);
        const [rzpRes, waRes] = await Promise.all([
          fetch('/api/admin/razorpay/status', { cache: 'no-store' }).catch(() => null),
          fetch('/api/admin/whatsapp/status', { cache: 'no-store' }).catch(() => null),
        ]);
        if (rzpRes?.ok) {
          const rzpBody = await rzpRes.json().catch(() => null);
          if (rzpBody?.diagnostics) setRazorpayDiag(rzpBody.diagnostics as RazorpayDiagnosticsPayload);
        }
        if (waRes?.ok) {
          const waBody = await waRes.json().catch(() => null);
          if (waBody?.whatsapp) {
            const snap = waBody.whatsapp as WhatsAppStatusPayload;
            setWaStatus(snap);
            setWaNumberInput((prev) => prev || snap.storefrontNumber);
            setWaEnabledInput(snap.storefrontEnabled);
            setWaTestPhone((prev) => prev || snap.storefrontNumber);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load system status.');
      } finally {
        setLoading(false);
      }
    },
    [channelFilter, statusFilter, searchQuery],
  );

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleRunJobs() {
    setBusyAction('jobs');
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/system/run-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Maintenance run failed.');
      const holds = body?.jobs?.expiredHolds?.expiredHolds ?? 0;
      const retried = body?.jobs?.notificationRetries?.attempted ?? 0;
      const sessions = body?.jobs?.sessionPruner?.sessionsDeleted ?? 0;
      setNotice(
        `Maintenance jobs finished in ${body.durationMs ?? 0}ms · ${holds} expired hold(s) swept, ${retried} notification(s) retried, ${sessions} stale session(s) pruned.`,
      );
      await loadOverview({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run maintenance jobs.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRetryNotifications(id?: string) {
    setBusyAction(id ?? 'retry');
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/system/retry-notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(id ? { id } : {}),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Notification retry failed.');
      if (id && body?.result?.retried) {
        const updated = body.result.retried as OutboxLogRow;
        setNotice(`Retried notification ${updated.id.slice(0, 8)} → ${updated.status}.`);
        if (selectedLog?.id === id) setSelectedLog(updated);
      } else {
        const r = body?.result ?? {};
        setNotice(
          `Retry complete · Attempted ${r.attempted ?? 0}, sent ${r.sent ?? 0}, simulated ${r.simulated ?? 0}, failed ${r.failed ?? 0}, dead-lettered ${r.deadLettered ?? 0}.`,
        );
      }
      await loadOverview({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not retry notifications.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTestRazorpay() {
    setBusyAction('razorpay-test');
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/razorpay/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Razorpay connectivity test failed.');
      const result = body as RazorpayTestResponse;
      setRazorpayTestResult(result);
      setRazorpayDiag(result.diagnostics);
      if (result.ok) setNotice(result.message);
      else setError(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Razorpay test failed.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveWhatsAppSettings() {
    setBusyAction('wa-save');
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/whatsapp/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ whatsapp: waNumberInput, whatsappEnabled: waEnabledInput }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not update WhatsApp settings.');
      setNotice(`Storefront WhatsApp saved (+${body.whatsapp}, ${body.whatsappEnabled ? 'enabled' : 'disabled'}).`);
      await loadOverview({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save WhatsApp settings.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSendTestWhatsApp() {
    setBusyAction('wa-test');
    setNotice(null);
    setError(null);
    setWaTestResult(null);
    try {
      const res = await fetch('/api/admin/whatsapp/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: waTestPhone }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'WhatsApp test send failed.');
      const summary = `${body.status} via ${body.providerMode} to ${body.recipient}${body.providerMessageId ? ` (${body.providerMessageId})` : ''}`;
      setWaTestResult(summary);
      if (body.ok) setNotice(`Test WhatsApp logged: ${summary}`);
      else setError(body.lastError || `Test WhatsApp failed (${summary}).`);
      await loadOverview({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send test WhatsApp.');
    } finally {
      setBusyAction(null);
    }
  }

  const integrationEntries = useMemo(() => {
    if (!data?.health?.integrations) return [];
    const map: Array<[string, string, boolean]> = [
      ['PostgreSQL', 'Primary database connection (`SELECT 1`)', data.health.integrations.database],
      ['Razorpay', 'Key ID + secret for live payment checkout', data.health.integrations.razorpay],
      ['Object Storage (S3)', 'Media library & KYC document bucket', data.health.integrations.s3],
      ['Email (Resend / SMTP)', 'Transactional HTML emails', data.health.integrations.email],
      ['WhatsApp Cloud API', 'Booking & KYC alerts to +91 numbers', data.health.integrations.whatsapp],
      ['SMS (MSG91)', 'Fallback SMS gateway hook', data.health.integrations.sms],
      ['Sentry Monitoring', 'Exception capture & release diagnostics', data.health.integrations.sentry],
      ['Cron Secret', 'Authenticated scheduled maintenance runner', data.health.integrations.cron],
    ];
    return map;
  }, [data]);

  const htmlPreview = useMemo(() => {
    if (!selectedLog?.payload) return '';
    return typeof selectedLog.payload.html === 'string' ? selectedLog.payload.html : '';
  }, [selectedLog]);

  const textPreview = useMemo(() => {
    if (!selectedLog?.payload) return '';
    return typeof selectedLog.payload.text === 'string' ? selectedLog.payload.text : selectedLog.subject;
  }, [selectedLog]);

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {error && (
        <div className="form-error" role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="form-success" role="status" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Action toolbar */}
      <div className="panel" style={{ padding: '14px 16px', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Activity size={18} aria-hidden="true" />
          <strong>Live Health &amp; Outbox Operations</strong>
          <InfoTip
            label="System Health & Outbox"
            what="Shows database responsiveness, third-party integration configuration flags, maintenance job controls, and every transactional Email/WhatsApp/SMS log."
            why="Verify live production readiness, trigger expired hold cleanup, or inspect and retry failed alerts without touching server logs."
          />
        </div>
        <div className="actions" style={{ margin: 0 }}>
          <button
            type="button"
            className="button secondary small"
            onClick={() => void loadOverview()}
            disabled={loading || busyAction !== null}
          >
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </button>
          <button
            type="button"
            className="button secondary small"
            onClick={() => void handleRunJobs()}
            disabled={busyAction !== null}
          >
            <Play size={14} aria-hidden="true" />{' '}
            {busyAction === 'jobs' ? 'Running Jobs…' : 'Run Maintenance Jobs Now'}
          </button>
          <button
            type="button"
            className="button small"
            onClick={() => void handleRetryNotifications()}
            disabled={busyAction !== null}
          >
            <RotateCw size={14} aria-hidden="true" />{' '}
            {busyAction === 'retry' ? 'Retrying…' : 'Retry Failed Notifications'}
          </button>
        </div>
      </div>

      {/* Top Health KPIs */}
      <div className="metric-cards" style={{ fontVariantNumeric: 'tabular-nums' }}>
        <article className="panel">
          <span>System Status</span>
          <strong>{data ? (data.health.status === 'ok' ? 'Healthy' : 'Degraded') : 'Checking…'}</strong>
          <small className="muted">Database probe {data?.health.integrations.database ? 'passed' : 'pending'}</small>
        </article>
        <article className="panel">
          <span>Database Latency</span>
          <strong>{data ? `${data.health.dbLatencyMs} ms` : '—'}</strong>
          <small className="muted">PostgreSQL roundtrip</small>
        </article>
        <article className="panel">
          <span>Server Uptime</span>
          <strong>{data ? formatUptime(data.health.uptimeSeconds) : '—'}</strong>
          <small className="muted">Runtime {data?.health.nodeVersion ?? 'Node.js'}</small>
        </article>
        <article className="panel">
          <span>Transactional Outbox</span>
          <strong>{data ? data.counts.total.toLocaleString('en-IN') : '—'}</strong>
          <small className="muted">
            {data
              ? `${data.counts.sent + data.counts.simulatedDev} delivered · ${data.counts.failed} retrying · ${data.counts.deadLetter} dead-letter`
              : 'Loading counts…'}
          </small>
        </article>
      </div>

      {/* Payment Gateway & WhatsApp Diagnostics Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 16,
        }}
      >
        <section className="panel" style={{ padding: '16px 18px', display: 'grid', gap: 12, alignContent: 'start' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <CreditCard size={16} aria-hidden="true" /> Razorpay Payment Gateway
            </h3>
            <span className="tag" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {razorpayDiag ? razorpayDiag.mode.replace('_', ' ') : 'Checking…'}
            </span>
          </div>
          {razorpayDiag && (
            <dl
              style={{
                margin: 0,
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '8px 12px',
                fontSize: 13,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div>
                <dt className="muted" style={{ fontSize: 11 }}>Key ID</dt>
                <dd style={{ margin: 0, fontWeight: 600 }}>{razorpayDiag.keyIdMasked ?? 'Not set'}</dd>
              </div>
              <div>
                <dt className="muted" style={{ fontSize: 11 }}>Key Secret</dt>
                <dd style={{ margin: 0, fontWeight: 600 }}>{razorpayDiag.keySecretConfigured ? 'Configured' : 'Missing'}</dd>
              </div>
              <div>
                <dt className="muted" style={{ fontSize: 11 }}>Webhook Secret</dt>
                <dd style={{ margin: 0, fontWeight: 600 }}>{razorpayDiag.webhookSecretConfigured ? 'Configured' : 'Missing'}</dd>
              </div>
              <div>
                <dt className="muted" style={{ fontSize: 11 }}>Local Sandbox</dt>
                <dd style={{ margin: 0, fontWeight: 600 }}>{razorpayDiag.sandboxAllowed ? 'Enabled (Dev)' : 'Disabled'}</dd>
              </div>
            </dl>
          )}
          <div className="muted" style={{ fontSize: 12 }}>
            Webhook URLs: <code>/api/webhook/razorpay</code> &amp; <code>/api/webhooks/razorpay</code>
          </div>
          {razorpayDiag && razorpayDiag.warnings.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--muted)' }}>
              {razorpayDiag.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {razorpayTestResult && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--color-border, #E5E3DD)',
                fontSize: 12,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <strong>{razorpayTestResult.ok ? 'PASS' : 'FAIL'}</strong> ({razorpayTestResult.latencyMs}ms): {razorpayTestResult.message}
            </div>
          )}
          <div className="actions" style={{ margin: 0 }}>
            <button
              type="button"
              className="button small"
              disabled={busyAction !== null}
              onClick={() => void handleTestRazorpay()}
            >
              <ShieldCheck size={14} aria-hidden="true" />{' '}
              {busyAction === 'razorpay-test' ? 'Testing Razorpay…' : 'Test Razorpay Connection'}
            </button>
          </div>
        </section>

        <section className="panel" style={{ padding: '16px 18px', display: 'grid', gap: 12, alignContent: 'start' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <MessageCircle size={16} aria-hidden="true" /> WhatsApp Business &amp; Alerts
            </h3>
            <span className="tag" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {waStatus ? waStatus.providerMode.replace('_', ' ') : 'Checking…'}
            </span>
          </div>
          {waStatus && (
            <div className="muted" style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
              Graph API {waStatus.apiVersion} · Phone ID: {waStatus.phoneNumberIdMasked ?? 'Not set'} · Outbox: {waStatus.recentCounts.total} total ({waStatus.recentCounts.sent} sent, {waStatus.recentCounts.simulatedDev} dev-outbox, {waStatus.recentCounts.failed} failed)
            </div>
          )}
          <div style={{ display: 'grid', gap: 8 }}>
            <label style={{ margin: 0, fontSize: 12, display: 'grid', gap: 4 }}>
              <span>Storefront WhatsApp Number (with country code, e.g. 919876543210)</span>
              <input
                type="tel"
                value={waNumberInput}
                onChange={(e) => setWaNumberInput(e.target.value)}
                placeholder="919876543210"
              />
            </label>
            <label className="inline-label" style={{ margin: 0, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={waEnabledInput}
                onChange={(e) => setWaEnabledInput(e.target.checked)}
              />
              Show click-to-WhatsApp inquiry buttons across storefront pages
            </label>
            <div className="actions" style={{ margin: 0 }}>
              <button
                type="button"
                className="button secondary small"
                disabled={busyAction !== null || !waNumberInput.trim()}
                onClick={() => void handleSaveWhatsAppSettings()}
              >
                {busyAction === 'wa-save' ? 'Saving…' : 'Save WhatsApp Settings'}
              </button>
            </div>
          </div>

          <div
            style={{
              paddingTop: 10,
              borderTop: '1px solid var(--color-border, #E5E3DD)',
              display: 'grid',
              gap: 8,
            }}
          >
            <label style={{ margin: 0, fontSize: 12, display: 'grid', gap: 4 }}>
              <span>Send Test WhatsApp Message (recipient phone)</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="tel"
                  value={waTestPhone}
                  onChange={(e) => setWaTestPhone(e.target.value)}
                  placeholder="+919876543210"
                  style={{ flex: '1 1 160px' }}
                />
                <button
                  type="button"
                  className="button small"
                  disabled={busyAction !== null || !waTestPhone.trim()}
                  onClick={() => void handleSendTestWhatsApp()}
                >
                  <Send size={14} aria-hidden="true" />{' '}
                  {busyAction === 'wa-test' ? 'Sending…' : 'Send Test WhatsApp'}
                </button>
              </div>
            </label>
            {waTestResult && (
              <div className="muted" style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                Last test: {waTestResult}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Integration Readiness Grid */}
      <section className="panel" style={{ padding: '16px 18px', display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Server size={16} aria-hidden="true" /> Integration Readiness
          </h3>
          <span className="muted" style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            Checked {formatTimestamp(data?.health.timestamp)}
          </span>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 10,
          }}
        >
          {integrationEntries.map(([name, desc, ready]) => (
            <div
              key={name}
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--color-border, #E5E3DD)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 650, fontSize: 13 }}>{name}</div>
                <div className="muted" style={{ fontSize: 11, lineHeight: 1.35 }}>
                  {desc}
                </div>
              </div>
              <span className="tag" style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                {ready ? 'Configured' : 'Local / Off'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Outbox Search & Filter Table */}
      <section className="panel" style={{ padding: '16px 18px', display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ margin: 0 }}>Notification Outbox Logs</h3>
            <p className="muted" style={{ margin: '2px 0 0', fontSize: 13 }}>
              Click any notification row to inspect rendered HTML, text payload, idempotency key, or retry manually.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0 }}>
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search recipient, event, key…"
                aria-label="Search notification logs"
                style={{ minWidth: 200 }}
              />
            </label>
            <select
              aria-label="Filter by channel"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
            >
              <option value="ALL">All channels</option>
              <option value="EMAIL">Email</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="SMS">SMS</option>
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All statuses</option>
              <option value="SENT">Sent</option>
              <option value="SIMULATED_DEV">Simulated Dev</option>
              <option value="FAILED">Failed (Retrying)</option>
              <option value="DEAD_LETTER">Dead Letter</option>
              <option value="PENDING">Pending</option>
            </select>
          </div>
        </div>

        <div className="table-wrap" style={{ fontVariantNumeric: 'tabular-nums' }}>
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Channel</th>
                <th>Event</th>
                <th>Recipient</th>
                <th>Subject</th>
                <th>Status</th>
                <th>Attempts</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {!data || loading ? (
                <tr>
                  <td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 20 }}>
                    Loading notification logs…
                  </td>
                </tr>
              ) : data.logs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 20 }}>
                    No notifications match the current filters yet.
                  </td>
                </tr>
              ) : (
                data.logs.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => {
                      setSelectedLog(row);
                      setPreviewTab('rendered');
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{formatTimestamp(row.createdAt)}</td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600 }}>
                        {channelIcon(row.channel)}
                        {row.channel}
                      </span>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      <code>{row.eventType}</code>
                    </td>
                    <td style={{ fontSize: 12 }}>{row.recipient}</td>
                    <td style={{ fontSize: 12, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {row.subject}
                    </td>
                    <td>
                      <span className="tag">{row.status}</span>
                    </td>
                    <td>{row.attempts}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {['FAILED', 'PENDING', 'DEAD_LETTER'].includes(row.status) ? (
                        <button
                          type="button"
                          className="button secondary small"
                          disabled={busyAction !== null}
                          onClick={() => void handleRetryNotifications(row.id)}
                        >
                          Retry
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="button secondary small"
                          onClick={() => {
                            setSelectedLog(row);
                            setPreviewTab('rendered');
                          }}
                        >
                          Inspect
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Payload Preview Drawer / Modal */}
      {selectedLog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="outbox-drawer-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            background: 'rgba(0,0,0,0.48)',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
          onClick={() => setSelectedLog(null)}
        >
          <aside
            className="panel"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(560px, 100vw)',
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
                <small className="card-meta-inline">{selectedLog.channel} · {selectedLog.eventType}</small>
                <h3 id="outbox-drawer-title" style={{ margin: '4px 0 0' }}>{selectedLog.subject}</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close payload preview"
                onClick={() => setSelectedLog(null)}
              >
                <X size={18} />
              </button>
            </div>

            <dl className="facts" style={{ margin: 0 }}>
              <div><dt>Status</dt><dd>{selectedLog.status}</dd></div>
              <div><dt>Recipient</dt><dd>{selectedLog.recipient}</dd></div>
              <div><dt>Idempotency Key</dt><dd><code>{selectedLog.idempotencyKey}</code></dd></div>
              <div><dt>Attempts</dt><dd>{selectedLog.attempts}</dd></div>
              <div><dt>Created</dt><dd>{formatTimestamp(selectedLog.createdAt)}</dd></div>
              <div><dt>Sent</dt><dd>{formatTimestamp(selectedLog.sentAt)}</dd></div>
              {selectedLog.nextRetryAt && (
                <div><dt>Next Retry</dt><dd>{formatTimestamp(selectedLog.nextRetryAt)}</dd></div>
              )}
              {selectedLog.providerMessageId && (
                <div><dt>Provider Message ID</dt><dd><code>{selectedLog.providerMessageId}</code></dd></div>
              )}
              {selectedLog.lastError && (
                <div><dt>Last Error</dt><dd style={{ wordBreak: 'break-word' }}>{selectedLog.lastError}</dd></div>
              )}
            </dl>

            <div className="actions" style={{ margin: 0 }}>
              <button
                type="button"
                className={`button small ${previewTab === 'rendered' ? '' : 'secondary'}`}
                onClick={() => setPreviewTab('rendered')}
              >
                Message Preview
              </button>
              <button
                type="button"
                className={`button small ${previewTab === 'json' ? '' : 'secondary'}`}
                onClick={() => setPreviewTab('json')}
              >
                Raw JSON Payload
              </button>
              {['FAILED', 'PENDING', 'DEAD_LETTER'].includes(selectedLog.status) && (
                <button
                  type="button"
                  className="button secondary small"
                  disabled={busyAction !== null}
                  onClick={() => void handleRetryNotifications(selectedLog.id)}
                >
                  <RotateCw size={13} aria-hidden="true" /> Retry Now
                </button>
              )}
            </div>

            {previewTab === 'rendered' ? (
              <div style={{ display: 'grid', gap: 10 }}>
                <pre
                  style={{
                    margin: 0,
                    padding: 12,
                    borderRadius: 10,
                    border: '1px solid var(--color-border, #E5E3DD)',
                    whiteSpace: 'pre-wrap',
                    fontSize: 12,
                    lineHeight: 1.5,
                  }}
                >
                  {textPreview}
                </pre>
                {htmlPreview && (
                  <iframe
                    title="Rendered HTML email preview"
                    sandbox=""
                    srcDoc={htmlPreview}
                    style={{
                      width: '100%',
                      height: 360,
                      borderRadius: 10,
                      border: '1px solid var(--color-border, #E5E3DD)',
                      background: '#FFFFFF',
                    }}
                  />
                )}
              </div>
            ) : (
              <pre className="raw-record" style={{ maxHeight: 420, overflow: 'auto', fontSize: 12 }}>
                {JSON.stringify(selectedLog.payload, null, 2)}
              </pre>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
