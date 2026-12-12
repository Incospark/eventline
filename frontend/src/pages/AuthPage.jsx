import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { usePendingAction } from '../hooks/usePendingAction';
import { api } from '../services/api';
import { eventImage } from '../utils/event-format';

export default function AuthPage({ register = false }) {
  const { call, session, setSession } = useApp();
  const navigate = useNavigate();
  const { state } = useLocation();
  const { pending, run } = usePendingAction();
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const requestedPath = state?.returnTo;
  const destination = ['/bookings', '/admin'].includes(requestedPath) ||
    (typeof requestedPath === 'string' && /^\/events\/[a-f0-9]{24}$/i.test(requestedPath)) ? requestedPath : '/';

  if (session) return <Navigate to={destination} replace />;

  function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (register && new TextEncoder().encode(body.password).length > 72) {
      setPasswordError('Use a password of at most 72 UTF-8 bytes.');
      return;
    }
    setPasswordError('');
    run(() => call(async () => {
      const response = await api.post(register ? '/auth/register' : '/auth/login', body);
      setSession(response.data);
      navigate(destination, { replace: true });
    }));
  }

  return (
    <section className="auth-layout" aria-labelledby="auth-heading">
      <div className="auth-panel">
        <h1 id="auth-heading">{register ? 'Create account' : 'Welcome back'}</h1>
        <form onSubmit={submit} aria-busy={pending}>
          {register && <label>Name<input name="name" autoComplete="name" required /></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required /></label>
          <div className="password-field">
            <label htmlFor="account-password">Password</label>
            <div className="password-control">
              <input id="account-password" name="password" type={showPassword ? 'text' : 'password'}
                minLength={register ? 8 : undefined} autoComplete={register ? 'new-password' : 'current-password'}
                aria-describedby={register ? 'password-guidance' : undefined} aria-invalid={!!passwordError}
                onChange={() => setPasswordError('')} required />
              <button className="button button-outline" type="button" onClick={() => setShowPassword(!showPassword)}>
                {showPassword ? 'Hide password' : 'Show password'}
              </button>
            </div>
            {register && <p id="password-guidance">At least 8 characters. Maximum 72 UTF-8 bytes.</p>}
            {passwordError && <p role="alert">{passwordError}</p>}
          </div>
          <button className="button button-dark" disabled={pending}>{pending ? 'Please wait…' : 'Continue'}</button>
        </form>
        <p>{register ? 'Already have an account?' : 'New to Eventline?'}{' '}
          <Link to={register ? '/login' : '/register'} state={state}>{register ? 'Sign in' : 'Create one'}</Link>
        </p>
      </div>
      <img className="auth-media" src={eventImage(register ? 'Other' : 'Theatre')} alt="" width="1100" height="619" />
    </section>
  );
}
