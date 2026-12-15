'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, KeyRound, Mail } from 'lucide-react';

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentMessage, setSentMessage] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSentMessage('');
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not request password reset.');
      setSentMessage(
        body?.message || 'If an account matches that email, a password reset link has been sent.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel form narrow" onSubmit={onSubmit} style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Mail size={18} aria-hidden="true" />
        <h3 style={{ margin: 0 }}>Forgot your password?</h3>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Enter your registered email address and we will send a single-use reset link valid for 30 minutes.
      </p>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {sentMessage && (
        <div className="form-success" role="status" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>{sentMessage}</span>
        </div>
      )}

      <label>
        Email address
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.in"
        />
      </label>

      <button type="submit" className="button" disabled={busy}>
        {busy ? 'Sending reset link…' : 'Send reset link'} <ArrowRight size={16} />
      </button>

      <p style={{ margin: 0 }}>
        <Link className="text-link" href="/login">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}

export function ResetPasswordForm({ initialToken = '' }: { initialToken?: string }) {
  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const hasLength = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const matches = password.length > 0 && password === confirm;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!hasLength || !hasLetter || !hasDigit) {
      setError('Password must be at least 8 characters and include at least 1 letter and 1 number.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not reset password.');
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel form narrow" onSubmit={onSubmit} style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <KeyRound size={18} aria-hidden="true" />
        <h3 style={{ margin: 0 }}>Set a new password</h3>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {done ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="form-success" role="status" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>Password updated cleanly and all previous device sessions have been signed out.</span>
          </div>
          <Link href="/login" className="button">
            Sign in with new password <ArrowRight size={16} />
          </Link>
        </div>
      ) : (
        <>
          {!initialToken && (
            <label>
              Reset token
              <input
                type="text"
                name="token"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste reset token from your email"
              />
            </label>
          )}

          <label>
            New password
            <input
              type="password"
              name="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          <label>
            Confirm new password
            <input
              type="password"
              name="confirm"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </label>

          <ul className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 12, lineHeight: 1.6 }}>
            <li>{hasLength ? '✓' : '○'} At least 8 characters</li>
            <li>{hasLetter ? '✓' : '○'} Contains a letter (A–Z)</li>
            <li>{hasDigit ? '✓' : '○'} Contains a number (0–9)</li>
            <li>{matches ? '✓' : '○'} Passwords match</li>
          </ul>

          <button type="submit" className="button" disabled={busy}>
            {busy ? 'Updating password…' : 'Update password'} <ArrowRight size={16} />
          </button>
        </>
      )}
    </form>
  );
}
