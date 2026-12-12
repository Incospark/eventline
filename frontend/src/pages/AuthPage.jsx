import React from 'react';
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
  const requestedPath = state?.returnTo;
  const destination = ['/bookings', '/admin'].includes(requestedPath) ||
    (typeof requestedPath === 'string' && /^\/events\/[a-f0-9]{24}$/i.test(requestedPath)) ? requestedPath : '/';

  if (session) return <Navigate to={destination} replace />;

  function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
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
          <label>Password
            <input name="password" type="password" minLength={8} autoComplete={register ? 'new-password' : 'current-password'} required />
          </label>
          <button className="button button-dark" disabled={pending}>{pending ? 'Please wait…' : 'Continue'}</button>
        </form>
        <p>{register ? 'Already have an account?' : 'New to Eventline?'}{' '}
          <Link to={register ? '/login' : '/register'} state={state}>{register ? 'Sign in' : 'Create one'}</Link>
        </p>
      </div>
      <img className="auth-media" src={eventImage('Theatre')} alt="" width="1100" height="619" />
    </section>
  );
}
