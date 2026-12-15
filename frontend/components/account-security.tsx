'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Laptop,
  LogOut,
  MailCheck,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';

interface ActiveSessionDto {
  id: string;
  current: boolean;
  deviceLabel: string;
  maskedIp: string;
  lastActiveAt: string;
  createdAt: string;
  expiresAt: string;
}

export function AccountSecurityCard({
  email,
  emailVerifiedAt,
  phoneVerifiedAt,
  onVerified,
}: {
  email?: string;
  emailVerifiedAt?: string | null;
  phoneVerifiedAt?: string | null;
  onVerified?: (patch: { emailVerifiedAt?: string | null; phoneVerifiedAt?: string | null }) => void;
}) {
  const [sessions, setSessions] = useState<ActiveSessionDto[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Verification badge local state (synced if props omitted)
  const [emailVerified, setEmailVerified] = useState<string | null>(emailVerifiedAt ?? null);
  const [phoneVerified, setPhoneVerified] = useState<string | null>(phoneVerifiedAt ?? null);

  useEffect(() => {
    if (emailVerifiedAt !== undefined) setEmailVerified(emailVerifiedAt);
  }, [emailVerifiedAt]);
  useEffect(() => {
    if (phoneVerifiedAt !== undefined) setPhoneVerified(phoneVerifiedAt);
  }, [phoneVerifiedAt]);

  // Inline OTP drawer state
  const [otpPurpose, setOtpPurpose] = useState<'EMAIL_VERIFY' | 'PHONE_OTP' | null>(null);
  const [otpTargetPhone, setOtpTargetPhone] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  // Change password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res = await fetch('/api/auth/sessions', { cache: 'no-store' });
      if (res.ok) {
        const list = (await res.json()) as ActiveSessionDto[];
        setSessions(list);
      }
    } catch {
      // ignore initial error
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (!otpExpiresAt) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.floor((otpExpiresAt - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [otpExpiresAt]);

  async function requestOtp(e?: FormEvent) {
    if (e) e.preventDefault();
    if (!otpPurpose) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/auth/verify/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: otpPurpose,
          ...(otpPurpose === 'PHONE_OTP' && otpTargetPhone.trim()
            ? { target: otpTargetPhone.trim() }
            : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not send verification code.');
      setOtpRequested(true);
      setOtpExpiresAt(body.expiresAt ? Date.parse(body.expiresAt) : Date.now() + 600_000);
      setNotice(
        otpPurpose === 'EMAIL_VERIFY'
          ? '6-digit verification code dispatched to your email.'
          : '6-digit OTP dispatched to your mobile number.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP request failed.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmOtp(e: FormEvent) {
    e.preventDefault();
    if (!otpPurpose) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/auth/verify/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose: otpPurpose, code: otpCode.trim() }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Verification failed.');
      setEmailVerified(body.emailVerifiedAt ?? null);
      setPhoneVerified(body.phoneVerifiedAt ?? null);
      onVerified?.({
        emailVerifiedAt: body.emailVerifiedAt ?? null,
        phoneVerifiedAt: body.phoneVerifiedAt ?? null,
      });
      setOtpPurpose(null);
      setOtpRequested(false);
      setOtpCode('');
      setNotice('Contact verification completed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify code.');
    } finally {
      setBusy(false);
    }
  }

  async function submitChangePassword(e: FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not update password.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice(
        `Password updated. ${body.otherSessionsRevoked ?? 0} other session(s) signed out automatically.`,
      );
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change password.');
    } finally {
      setBusy(false);
    }
  }

  async function revokeDevice(id: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/auth/sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not sign out device.');
      if (body.revokedCurrent) {
        location.assign('/login');
        return;
      }
      setNotice('Device session signed out immediately.');
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke session.');
    } finally {
      setBusy(false);
    }
  }

  async function revokeOtherDevices() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/auth/sessions/revoke-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ includeCurrent: false }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not sign out other devices.');
      setNotice(`Signed out ${body.revokedCount ?? 0} other active session(s).`);
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke sessions.');
    } finally {
      setBusy(false);
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <section className="panel" style={{ padding: '18px 20px', display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={18} aria-hidden="true" />
          <h3 style={{ margin: 0 }}>Account Security &amp; Active Devices</h3>
        </div>
        {email && <span className="muted" style={{ fontSize: 12 }}>{email}</span>}
      </div>

      {error && (
        <p className="form-error" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
      {notice && (
        <div className="form-success" role="status" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Email & Phone 6-Digit OTP Verification Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 12,
        }}
      >
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 10,
            border: '1px solid var(--color-border, #E5E3DD)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MailCheck size={16} aria-hidden="true" />
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>Email Verification</div>
              <div className="muted" style={{ fontSize: 12 }}>
                {emailVerified ? 'Verified via OTP' : 'Not yet verified'}
              </div>
            </div>
          </div>
          {emailVerified ? (
            <span className="status positive">Verified</span>
          ) : (
            <button
              type="button"
              className="button secondary small"
              onClick={() => {
                setOtpPurpose('EMAIL_VERIFY');
                setOtpRequested(false);
                setOtpCode('');
                setError('');
              }}
            >
              Verify Now
            </button>
          )}
        </div>

        <div
          style={{
            padding: '12px 14px',
            borderRadius: 10,
            border: '1px solid var(--color-border, #E5E3DD)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Smartphone size={16} aria-hidden="true" />
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>Mobile Phone OTP</div>
              <div className="muted" style={{ fontSize: 12 }}>
                {phoneVerified ? 'Verified via OTP' : 'Optional 2FA / WhatsApp alerts'}
              </div>
            </div>
          </div>
          {phoneVerified ? (
            <span className="status positive">Verified</span>
          ) : (
            <button
              type="button"
              className="button secondary small"
              onClick={() => {
                setOtpPurpose('PHONE_OTP');
                setOtpRequested(false);
                setOtpCode('');
                setError('');
              }}
            >
              Verify Now
            </button>
          )}
        </div>
      </div>

      {/* Inline 6-digit OTP Panel */}
      {otpPurpose && (
        <div
          className="panel"
          style={{
            padding: '14px 16px',
            border: '1px solid var(--border, #d4d4d4)',
            display: 'grid',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>
              {otpPurpose === 'EMAIL_VERIFY' ? 'Verify Email with 6-Digit OTP' : 'Verify Mobile Number (+91 OTP)'}
            </strong>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close OTP verification"
              onClick={() => setOtpPurpose(null)}
            >
              <X size={16} />
            </button>
          </div>

          {!otpRequested ? (
            <form onSubmit={requestOtp} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
              {otpPurpose === 'PHONE_OTP' && (
                <label style={{ margin: 0, flex: '1 1 220px' }}>
                  10-digit Indian mobile number
                  <input
                    type="tel"
                    required
                    value={otpTargetPhone}
                    onChange={(e) => setOtpTargetPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                  />
                </label>
              )}
              <button type="submit" className="button small" disabled={busy}>
                {busy ? 'Sending OTP…' : 'Send 6-Digit OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={confirmOtp} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
              <label style={{ margin: 0 }}>
                Enter 6-digit OTP
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  style={{ width: 140, fontVariantNumeric: 'tabular-nums', letterSpacing: '0.18em' }}
                />
              </label>
              <button type="submit" className="button small" disabled={busy || otpCode.length !== 6}>
                Confirm OTP
              </button>
              <button
                type="button"
                className="button secondary small"
                disabled={busy}
                onClick={() => void requestOtp()}
              >
                Resend
              </button>
              <span className="muted" style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                Expires in {mm}:{ss}
              </span>
            </form>
          )}
        </div>
      )}

      {/* Change Password & Active Sessions Grid */}
      <div className="two-col" style={{ gap: 16 }}>
        <form onSubmit={submitChangePassword} className="form" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <KeyRound size={15} aria-hidden="true" />
            <strong>Change Password</strong>
          </div>
          <label>
            Current password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </label>
          <label>
            New password (8+ chars, letter + number)
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </label>
          <label>
            Confirm new password
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </label>
          <button type="submit" className="button small" disabled={busy}>
            {busy ? 'Updating…' : 'Update Password & Revoke Others'}
          </button>
        </form>

        <div style={{ display: 'grid', alignContent: 'start', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <Laptop size={15} aria-hidden="true" /> Active Devices ({sessions.length})
            </span>
            {sessions.some((s) => !s.current) && (
              <button
                type="button"
                className="button secondary small"
                disabled={busy}
                onClick={() => void revokeOtherDevices()}
              >
                <LogOut size={13} aria-hidden="true" /> Sign Out All Other Devices
              </button>
            )}
          </div>

          {loadingSessions ? (
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Loading active sessions…
            </p>
          ) : sessions.length === 0 ? (
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              No active device sessions recorded.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 8, fontVariantNumeric: 'tabular-nums' }}>
              {sessions.map((sess) => (
                <div
                  key={sess.id}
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13 }}>{sess.deviceLabel}</strong>
                      {sess.current && <span className="status positive">Current device</span>}
                    </div>
                    <div className="muted" style={{ fontSize: 11 }}>
                      IP {sess.maskedIp} · Active{' '}
                      {new Date(sess.lastActiveAt).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="button secondary small"
                    disabled={busy}
                    onClick={() => void revokeDevice(sess.id)}
                  >
                    Sign Out
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
