import React from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { usePendingAction } from '../hooks/usePendingAction';
import { api } from '../services/api';

export default function AuthPage({ register = false }) {
  const { call, session, setSession } = useApp();
  const navigate = useNavigate();
  const { state } = useLocation();
  const { pending, run } = usePendingAction();
  const requestedPath = state?.returnTo;
  const destination = ['/bookings', '/admin'].includes(requestedPath) ||
    (typeof requestedPath === 'string' && /^\/events\/[a-f0-9]{24}$/i.test(requestedPath)) ? requestedPath : '/';

  if (session) return <Navigate to={destination} replace />;

  const handleSubmit = (event) => {
    event.preventDefault();

    const body = Object.fromEntries(new FormData(event.target));

    run(() => call(async () => {
      const response = await api.post(`/auth/${register ? 'register' : 'login'}`, body);

      setSession(response.data);

      navigate(destination, { replace: true });
    }));
  };

  return (
    <form className="bg-white p-6 rounded-xl max-w-md mx-auto grid gap-4" onSubmit={handleSubmit} aria-busy={pending}>
      <h1 className="text-2xl font-bold">{register ? 'Create account' : 'Welcome back'}</h1>

      {/* Registration Name Field */}

      {register && (
        <label>
          Name
          <input name="name" autoComplete="name" required />
        </label>
      )}

      {/* Email Field */}

      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>

      {/* Password Field */}

      <label>
        Password
        <input name="password" type="password" minLength={8} autoComplete={register ? 'new-password' : 'current-password'} required />
      </label>

      <button disabled={pending}>{pending ? 'Please wait…' : 'Continue'}</button>
    </form>
  );
}
