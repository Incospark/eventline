import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';

export default function AuthPage({ register = false }) {
  const { call, setSession } = useApp();

  const navigate = useNavigate();

  const handleSubmit = (event) => {
    event.preventDefault();

    const body = Object.fromEntries(new FormData(event.target));

    call(async () => {
      const response = await api.post(`/auth/${register ? 'register' : 'login'}`, body);

      setSession(response.data);

      navigate('/');
    });
  };

  return (
    <form className="bg-white p-6 rounded-xl max-w-md mx-auto grid gap-4" onSubmit={handleSubmit}>
      <h1 className="text-2xl font-bold">{register ? 'Create account' : 'Welcome back'}</h1>

      {/* Registration Name Field */}

      {register && (
        <label>
          Name
          <input name="name" required />
        </label>
      )}

      {/* Email Field */}

      <label>
        Email
        <input name="email" type="email" required />
      </label>

      {/* Password Field */}

      <label>
        Password
        <input name="password" type="password" minLength={8} required />
      </label>

      <button>Continue</button>
    </form>
  );
}
