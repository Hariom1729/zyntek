'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Keyboard,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {
  ATTENDANCE_STATUSES,
  formatIstTimeDisplay,
  type AttendanceDashboardData,
  type AttendanceRecordDto,
  type AttendanceStatus,
} from '@shared/employee-attendance-shared';
import { post } from './interactive';
import { pushToast } from './toast-provider';
import { AnimatedCard, AnimatedCardGrid } from './animated-card';

const SCAN_COOLDOWN_MS = 4000;

interface ScanOutcomeBanner {
  action: 'CHECK_IN' | 'CHECK_OUT' | 'ALREADY_CHECKED_IN' | 'ALREADY_CHECKED_OUT' | 'ERROR';
  message: string;
  at: string;
  record?: AttendanceRecordDto;
}

type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

function playScanFeedbackTone(success = true) {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(success ? 880 : 320, ctx.currentTime);
    if (success) osc.frequency.exponentialRampToValueAtTime(1180, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 220);
  } catch {
    // Ignore audio context autoplay errors
  }
}

export function AdminAttendanceView({ initial }: { initial: AttendanceDashboardData }) {
  const [summary, setSummary] = useState(initial.summary);
  const [records, setRecords] = useState<AttendanceRecordDto[]>(initial.records);
  const [warehouses] = useState(initial.warehouses);

  const [workDate, setWorkDate] = useState(initial.workDate);
  const [month, setMonth] = useState('');
  const [warehouseId, setWarehouseId] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cooldownMapRef = useRef<Map<string, number>>(new Map());
  const scanBusyRef = useRef(false);
  const flashTimerRef = useRef<number | null>(null);
  const rowHighlightTimerRef = useRef<number | null>(null);
  const manualPauseRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [devices, setDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [scannerExpanded, setScannerExpanded] = useState(false);
  const [scanFlash, setScanFlash] = useState<{ action: string; name: string; code: string } | null>(null);
  const [highlightedRecordId, setHighlightedRecordId] = useState<string | null>(null);
  const [lastBanner, setLastBanner] = useState<ScanOutcomeBanner | null>(null);

  // Manual code entry
  const [manualCode, setManualCode] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [manualBusy, setManualBusy] = useState(false);

  // Override modal
  const [overrideTarget, setOverrideTarget] = useState<AttendanceRecordDto | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<AttendanceStatus>('PRESENT');
  const [overrideNotes, setOverrideNotes] = useState('');
  const [overrideBusy, setOverrideBusy] = useState(false);

  const refreshLogs = useCallback(
    async (opts?: { date?: string; m?: string; wh?: string; st?: string; q?: string }) => {
      setLoadingLogs(true);
      try {
        const params = new URLSearchParams();
        const d = opts?.date ?? workDate;
        const m = opts?.m ?? month;
        const wh = opts?.wh ?? warehouseId;
        const st = opts?.st ?? statusFilter;
        const q = opts?.q ?? search;
        if (d) params.set('date', d);
        if (m) params.set('month', m);
        if (wh && wh !== 'ALL') params.set('warehouseId', wh);
        if (st && st !== 'ALL') params.set('status', st);
        if (q.trim()) params.set('q', q.trim());
        const res = await fetch(`/api/admin/attendance?${params.toString()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('Could not reload attendance log.');
        const data = (await res.json()) as AttendanceDashboardData;
        setSummary(data.summary);
        setRecords(data.records);
      } catch (err) {
        pushToast({ title: 'Load failed', description: (err as Error).message, tone: 'error' });
      } finally {
        setLoadingLogs(false);
      }
    },
    [workDate, month, warehouseId, statusFilter, search],
  );

  const applyScannedOutcome = useCallback(
    (outcome: {
      action: ScanOutcomeBanner['action'];
      duplicateIgnored: boolean;
      message: string;
      record: AttendanceRecordDto;
    }) => {
      const rec = outcome.record;
      setLastBanner({
        action: outcome.action,
        message: outcome.message,
        at: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        record: rec,
      });

      setScanFlash({ action: outcome.action, name: rec.fullName, code: rec.employeeCode });
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => setScanFlash(null), 1500);

      setHighlightedRecordId(rec.id);
      if (rowHighlightTimerRef.current !== null) window.clearTimeout(rowHighlightTimerRef.current);
      rowHighlightTimerRef.current = window.setTimeout(() => setHighlightedRecordId(null), 2600);

      // Immediately reflect the check-in / check-out at the top of the visible log before background sync completes
      if (!month && (workDate === rec.workDate || !workDate)) {
        setRecords((prev) => {
          const without = prev.filter((item) => item.id !== rec.id);
          return [rec, ...without];
        });
      }
    },
    [month, workDate],
  );

  const submitQrScan = useCallback(
    async (token: string) => {
      const now = Date.now();
      const lastSeen = cooldownMapRef.current.get(token) ?? 0;
      if (now - lastSeen < SCAN_COOLDOWN_MS || scanBusyRef.current) {
        return;
      }
      cooldownMapRef.current.set(token, now);
      scanBusyRef.current = true;
      try {
        const outcome = (await post('admin/attendance/scan', {
          qrToken: token,
          method: 'CAMERA_QR',
        })) as {
          action: ScanOutcomeBanner['action'];
          duplicateIgnored: boolean;
          message: string;
          record: AttendanceRecordDto;
        };
        playScanFeedbackTone(!outcome.duplicateIgnored);
        applyScannedOutcome(outcome);
        pushToast({
          title: outcome.action.replaceAll('_', ' '),
          description: outcome.message,
          tone: outcome.duplicateIgnored ? 'default' : 'success',
        });
        if (month || workDate !== outcome.record.workDate) {
          setMonth('');
          setWorkDate(outcome.record.workDate);
          void refreshLogs({ date: outcome.record.workDate, m: '' });
        } else {
          void refreshLogs();
        }
      } catch (err) {
        playScanFeedbackTone(false);
        const msg = (err as Error).message || 'QR verification failed.';
        setLastBanner({
          action: 'ERROR',
          message: msg,
          at: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        });
        pushToast({ title: 'Scan rejected', description: msg, tone: 'error' });
      } finally {
        scanBusyRef.current = false;
      }
    },
    [applyScannedOutcome, month, refreshLogs, workDate],
  );

  const stopCamera = useCallback((userPaused = false) => {
    if (userPaused) manualPauseRef.current = true;
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (explicitDeviceId?: string) => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('System camera API is unavailable in this browser context. Use HTTPS / localhost or Manual Employee Code below.');
        return;
      }
      manualPauseRef.current = false;
      setCameraStarting(true);
      setCameraError('');
      stopCamera(false);
      try {
        const useId = explicitDeviceId ?? selectedDeviceId;
        const stream = await navigator.mediaDevices.getUserMedia({
          video: useId
            ? { deviceId: { exact: useId }, width: { ideal: 1280, min: 640 }, height: { ideal: 960, min: 480 } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: 1280, min: 640 }, height: { ideal: 960, min: 480 } },
          audio: false,
        });
        streamRef.current = stream;
        const primaryTrack = stream.getVideoTracks()[0];
        if (primaryTrack && typeof primaryTrack.applyConstraints === 'function') {
          void primaryTrack
            .applyConstraints({
              advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet],
            })
            .catch(() => {});
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
        const enumerated = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const cams = enumerated
          .filter((d) => d.kind === 'videoinput')
          .map((d, idx) => ({ deviceId: d.deviceId, label: d.label || `Camera ${idx + 1}` }));
        setDevices(cams);
        if (!useId && cams.length) setSelectedDeviceId(cams[0].deviceId);
      } catch (err) {
        const name = (err as { name?: string }).name ?? '';
        const msg =
          name === 'NotAllowedError'
            ? 'Camera access was denied. Allow camera permission in browser site settings or use Manual Employee Code below.'
            : name === 'NotFoundError'
              ? 'No webcam / camera device detected. Connect a camera or use Manual Employee Code below.'
              : (err as Error).message || 'Could not start camera stream.';
        setCameraError(msg);
        stopCamera(false);
      } finally {
        setCameraStarting(false);
      }
    },
    [selectedDeviceId, stopCamera],
  );

  // Auto-start camera when a camera input device exists and permission is not denied
  useEffect(() => {
    let active = true;
    async function maybeAutoStart() {
      if (manualPauseRef.current) return;
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        const hasVideoInput = list.some((d) => d.kind === 'videoinput');
        if (!hasVideoInput || !active) return;
        if (navigator.permissions?.query) {
          const perm = await navigator.permissions
            .query({ name: 'camera' as PermissionName })
            .catch(() => null);
          if (perm?.state === 'denied' || !active) return;
        }
        if (active && !streamRef.current) {
          await startCamera();
        }
      } catch {
        // Silent fallback to manual Start Camera button
      }
    }
    void maybeAutoStart();
    return () => {
      active = false;
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      if (rowHighlightTimerRef.current !== null) window.clearTimeout(rowHighlightTimerRef.current);
      stopCamera(false);
    };
  }, [startCamera, stopCamera]);

  // Hybrid zero-lag frame decoding loop: Native BarcodeDetector -> full-frame + center-crop jsQR fallback
  useEffect(() => {
    if (!cameraActive) return;
    let cancelled = false;
    let timerId: number | null = null;
    let passIndex = 0;
    const NativeDetector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    const detector = NativeDetector ? new NativeDetector({ formats: ['qr_code'] }) : null;
    type JsQrFn = (
      data: Uint8ClampedArray,
      w: number,
      h: number,
      opts?: { inversionAttempts?: 'dontInvert' | 'onlyInvert' | 'attemptBoth' | 'invertFirst' },
    ) => { data: string } | null;
    let jsQrFn: JsQrFn | null = null;

    // Preload jsQR immediately so close-up / angled fallback scans have zero cold-import delay
    void import('jsqr')
      .then((mod) => {
        if (!cancelled) jsQrFn = mod.default as unknown as JsQrFn;
      })
      .catch(() => {});

    async function ensureJsQr(): Promise<JsQrFn | null> {
      if (jsQrFn) return jsQrFn;
      const mod = await import('jsqr');
      jsQrFn = mod.default as unknown as JsQrFn;
      return jsQrFn;
    }

    async function decodeViaCanvas(video: HTMLVideoElement, centerCrop: boolean): Promise<string | null> {
      const decoder = await ensureJsQr();
      const canvas = canvasRef.current;
      if (!canvas || !decoder) return null;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return null;

      const sx = centerCrop ? Math.floor(vw * 0.14) : 0;
      const sy = centerCrop ? Math.floor(vh * 0.14) : 0;
      const sw = centerCrop ? Math.floor(vw * 0.72) : vw;
      const sh = centerCrop ? Math.floor(vh * 0.72) : vh;

      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const dw = Math.max(120, Math.round(sw * scale));
      const dh = Math.max(120, Math.round(sh * scale));

      if (canvas.width !== dw) canvas.width = dw;
      if (canvas.height !== dh) canvas.height = dh;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
      const imgData = ctx.getImageData(0, 0, dw, dh);
      const decoded = decoder(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'attemptBoth' });
      return decoded?.data?.trim() || null;
    }

    async function tick() {
      if (cancelled) return;
      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 && !scanBusyRef.current) {
        try {
          let raw: string | null = null;
          if (detector) {
            const codes = await detector.detect(video).catch(() => []);
            raw = codes.find((c) => c.rawValue?.trim())?.rawValue?.trim() ?? null;
          }
          // Fall back to jsQR whenever native detector isn't available OR missed an angled/inverted card
          if (!raw) {
            raw = await decodeViaCanvas(video, passIndex % 2 === 1);
          }
          passIndex++;
          if (raw) {
            await submitQrScan(raw);
          }
        } catch {
          // Ignore transient frame decode errors
        }
      }
      if (!cancelled) {
        timerId = window.setTimeout(() => void tick(), 110);
      }
    }

    timerId = window.setTimeout(() => void tick(), 100);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [cameraActive, submitQrScan]);

  async function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    const raw = manualCode.trim();
    if (!raw || manualBusy) return;
    setManualBusy(true);
    try {
      const payload = raw.startsWith('ZEM1.')
        ? { qrToken: raw, method: 'MANUAL', notes: manualNotes.trim() || undefined }
        : { employeeCode: raw.toUpperCase(), method: 'MANUAL', notes: manualNotes.trim() || undefined };
      const outcome = (await post('admin/attendance/scan', payload)) as {
        action: ScanOutcomeBanner['action'];
        duplicateIgnored: boolean;
        message: string;
        record: AttendanceRecordDto;
      };
      setManualCode('');
      setManualNotes('');
      applyScannedOutcome(outcome);
      pushToast({ title: outcome.action.replaceAll('_', ' '), description: outcome.message, tone: 'success' });
      void refreshLogs();
    } catch (err) {
      const msg = (err as Error).message || 'Could not record attendance.';
      setLastBanner({ action: 'ERROR', message: msg, at: new Date().toLocaleTimeString('en-IN') });
      pushToast({ title: 'Attendance failed', description: msg, tone: 'error' });
    } finally {
      setManualBusy(false);
    }
  }

  async function submitOverride(e: FormEvent) {
    e.preventDefault();
    if (!overrideTarget || overrideBusy) return;
    setOverrideBusy(true);
    try {
      await post(`admin/attendance/${overrideTarget.id}/override`, {
        status: overrideStatus,
        notes: overrideNotes.trim() || undefined,
      });
      setOverrideTarget(null);
      pushToast({ title: 'Attendance updated', description: 'Record override logged in Audit Trail.', tone: 'success' });
      await refreshLogs();
    } catch (err) {
      pushToast({ title: 'Override failed', description: (err as Error).message, tone: 'error' });
    } finally {
      setOverrideBusy(false);
    }
  }

  const csvDownloadHref = (() => {
    const p = new URLSearchParams({ format: 'csv' });
    if (workDate) p.set('date', workDate);
    if (month) p.set('month', month);
    if (warehouseId !== 'ALL') p.set('warehouseId', warehouseId);
    if (statusFilter !== 'ALL') p.set('status', statusFilter);
    if (search.trim()) p.set('q', search.trim());
    return `/api/admin/attendance?${p.toString()}`;
  })();

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <AnimatedCardGrid variant="portal" className="ops-metrics">
        <AnimatedCard className="ops-kpi-card panel">
          <div className="ops-kpi-top">
            <span>Present ({summary.workDate})</span>
            <CheckCircle2 size={15} />
          </div>
          <div className="ops-value tabular-nums">{summary.presentCount}</div>
          <span className="ops-kpi-note">On-time IST check-ins</span>
        </AnimatedCard>
        <AnimatedCard className="ops-kpi-card panel">
          <div className="ops-kpi-top">
            <span>Late Arrivals</span>
            <Clock size={15} />
          </div>
          <div className="ops-value tabular-nums">{summary.lateCount}</div>
          <span className="ops-kpi-note">&gt;15 min after shift start</span>
        </AnimatedCard>
        <AnimatedCard className="ops-kpi-card panel">
          <div className="ops-kpi-top">
            <span>Checked Out</span>
            <UserCheck size={15} />
          </div>
          <div className="ops-value tabular-nums">{summary.checkedOutCount}</div>
          <span className="ops-kpi-note">Completed shift out-scan</span>
        </AnimatedCard>
        <AnimatedCard className="ops-kpi-card panel">
          <div className="ops-kpi-top">
            <span>Absent / Pending</span>
            <UserMinus size={15} />
          </div>
          <div className="ops-value tabular-nums">{summary.absentCount}</div>
          <span className="ops-kpi-note">{summary.activeEmployees} active staff total</span>
        </AnimatedCard>
      </AnimatedCardGrid>

      <div className={`att-scanner-grid${scannerExpanded ? ' is-expanded' : ''}`}>
        <section className="panel att-camera-panel">
          <div className="table-toolbar">
            <div>
              <small className="card-meta-inline">Live Wide-Frame QR Terminal</small>
              <h3>QR Badge Camera Scanner</h3>
            </div>
            <div className="actions">
              {devices.length > 1 && (
                <select
                  aria-label="Select camera"
                  value={selectedDeviceId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedDeviceId(nextId);
                    if (cameraActive) void startCamera(nextId);
                  }}
                >
                  {devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="button secondary small"
                onClick={() => setScannerExpanded((v) => !v)}
                aria-pressed={scannerExpanded}
              >
                {scannerExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                {scannerExpanded ? 'Compact View' : 'Expand Scanner'}
              </button>
              {cameraActive ? (
                <button type="button" className="button secondary small" onClick={() => stopCamera(true)}>
                  <CameraOff size={14} /> Pause Camera
                </button>
              ) : (
                <button type="button" className="button small" disabled={cameraStarting} onClick={() => void startCamera()}>
                  <Camera size={14} /> {cameraStarting ? 'Starting Camera…' : 'Start Camera'}
                </button>
              )}
            </div>
          </div>

          <div className={`att-video-stage${scanFlash ? ' is-detected' : ''}`}>
            <video ref={videoRef} playsInline muted autoPlay className="att-video-feed" />
            <canvas ref={canvasRef} style={{ display: 'none' }} />
            <div className="att-scan-reticle" aria-hidden="true">
              <span className="att-corner is-tl" />
              <span className="att-corner is-tr" />
              <span className="att-corner is-bl" />
              <span className="att-corner is-br" />
            </div>
            {cameraActive && !scanFlash && (
              <div className="att-stage-pill" aria-hidden="true">
                AUTO CHECK-IN · HOLD ID ANYWHERE IN FRAME
              </div>
            )}
            {scanFlash && (
              <div className="att-stage-pill is-hit" role="status" aria-live="polite">
                {scanFlash.action.replaceAll('_', ' ')} · {scanFlash.name} ({scanFlash.code})
              </div>
            )}
            {!cameraActive && (
              <div className="att-video-overlay">
                <Camera size={32} aria-hidden="true" />
                <p>{cameraError || 'Click "Start Camera" to scan Employee QR ID badges anywhere inside this window.'}</p>
              </div>
            )}
          </div>
          <small className="muted">
            Full-frame auto-detection checks employees in/out directly as soon as their QR ID card enters the view (4s duplicate cooldown).
          </small>
        </section>

        <section className="panel form" style={{ alignContent: 'start' }}>
          <div>
            <small className="card-meta-inline">Fallback &amp; Instant Status</small>
            <h3>Manual Employee Code</h3>
          </div>
          <form onSubmit={handleManualSubmit} style={{ display: 'grid', gap: 12 }}>
            <label>
              Employee Code
              <input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                placeholder="ZYN-EMP-001"
                required
              />
            </label>
            <label>
              Shift Note (Optional)
              <input
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Door 2 verification, early shift, etc."
              />
            </label>
            <button type="submit" className="button small" disabled={manualBusy}>
              <Keyboard size={14} /> {manualBusy ? 'Recording…' : 'Mark Check-In / Check-Out'}
            </button>
          </form>

          {lastBanner && (
            <div
              className={
                'att-scan-banner ' +
                (lastBanner.action === 'ERROR'
                  ? 'is-error'
                  : lastBanner.action === 'CHECK_OUT' || lastBanner.action === 'CHECK_IN'
                    ? 'is-ok'
                    : '')
              }
              role="status"
              aria-live="polite"
            >
              <strong>
                {lastBanner.action.replaceAll('_', ' ')} · <span className="tabular-nums">{lastBanner.at}</span>
              </strong>
              <p>{lastBanner.message}</p>
            </div>
          )}

          <div className="actions" style={{ marginTop: 6 }}>
            <a className="button secondary small" href="/admin/employees">
              <Users size={14} /> Manage Employee ID Tags
            </a>
          </div>
        </section>
      </div>

      <section className="panel admin-list">
        <div className="filter-bar">
          <label>
            IST Date
            <input
              type="date"
              value={workDate}
              onChange={(e) => {
                const next = e.target.value;
                setWorkDate(next);
                setMonth('');
                void refreshLogs({ date: next, m: '' });
              }}
            />
          </label>
          <label>
            Or Month
            <input
              type="month"
              value={month}
              onChange={(e) => {
                const nextM = e.target.value;
                setMonth(nextM);
                void refreshLogs({ m: nextM });
              }}
            />
          </label>
          <label>
            Hub
            <select
              value={warehouseId}
              onChange={(e) => {
                setWarehouseId(e.target.value);
                void refreshLogs({ wh: e.target.value });
              }}
            >
              <option value="ALL">All Locations</option>
              {warehouses.map((w) => (
                <option key={w.key} value={w.key}>
                  {w.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                void refreshLogs({ st: e.target.value });
              }}
            >
              <option value="ALL">All</option>
              {ATTENDANCE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label style={{ flex: '1 1 180px' }}>
            Search
            <span className="emp-search-input">
              <Search size={14} aria-hidden="true" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void refreshLogs();
                }}
                placeholder="Name or ZYN-EMP..."
              />
            </span>
          </label>
          <div className="actions" style={{ alignSelf: 'flex-end' }}>
            <button type="button" className="button secondary small" disabled={loadingLogs} onClick={() => void refreshLogs()}>
              <RefreshCw size={14} /> Refresh
            </button>
            <a className="button small" href={csvDownloadHref} download>
              <Download size={14} /> Export CSV
            </a>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Dept / Hub</th>
                <th>Date (IST)</th>
                <th>Check-In / Out</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {!records.length ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28 }}>
                    <span className="muted">No attendance scans recorded for this filter.</span>
                  </td>
                </tr>
              ) : (
                records.map((rec) => (
                  <tr key={rec.id} className={highlightedRecordId === rec.id ? 'att-row-highlight' : undefined}>
                    <td>
                      <small className="card-meta-inline tabular-nums">{rec.employeeCode}</small>
                      <div style={{ fontWeight: 700 }}>{rec.fullName}</div>
                      <small className="muted">{rec.roleTitle}</small>
                    </td>
                    <td>
                      <div>{rec.department}</div>
                      <small className="muted">{rec.warehouseId || 'Pan-India / HQ'}</small>
                    </td>
                    <td className="tabular-nums">{rec.workDate}</td>
                    <td className="tabular-nums">
                      <div>In: {formatIstTimeDisplay(rec.checkInAt)}</div>
                      <small className="muted">Out: {formatIstTimeDisplay(rec.checkOutAt)}</small>
                    </td>
                    <td>
                      <span
                        className={
                          'status ' +
                          (rec.status === 'PRESENT' || rec.status === 'CHECKED_OUT'
                            ? 'positive'
                            : 'muted')
                        }
                      >
                        {rec.status}
                      </span>
                      <div>
                        <small className="muted">{rec.scanMethod}</small>
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="button small secondary"
                        onClick={() => {
                          setOverrideTarget(rec);
                          setOverrideStatus(rec.status);
                          setOverrideNotes(rec.notes ?? '');
                        }}
                      >
                        <Edit3 size={13} /> Override
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {overrideTarget && (
        <div
          className="emp-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Override attendance record"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOverrideTarget(null);
          }}
        >
          <form className="emp-badge-modal panel" onSubmit={submitOverride}>
            <div className="emp-badge-modal-head">
              <div>
                <small className="card-meta-inline tabular-nums">
                  {overrideTarget.employeeCode} · {overrideTarget.workDate}
                </small>
                <h3>Adjust {overrideTarget.fullName}</h3>
              </div>
              <button type="button" className="icon-btn" aria-label="Close modal" onClick={() => setOverrideTarget(null)}>
                <X size={16} />
              </button>
            </div>
            <label>
              Status
              <select value={overrideStatus} onChange={(e) => setOverrideStatus(e.target.value as AttendanceStatus)}>
                {ATTENDANCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Audit Notes
              <input
                value={overrideNotes}
                onChange={(e) => setOverrideNotes(e.target.value)}
                placeholder="Reason for manual attendance override"
              />
            </label>
            <div className="actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="button secondary small" onClick={() => setOverrideTarget(null)}>
                Cancel
              </button>
              <button type="submit" className="button small" disabled={overrideBusy}>
                {overrideBusy ? 'Saving…' : 'Save Override'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
