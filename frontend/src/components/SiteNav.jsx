import React from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export default function SiteNav() {
  const { session, setSession } = useApp();

  return (
    <nav className="bg-white border-b p-4 flex flex-wrap gap-5 items-center">
      <Link to="/" className="text-2xl">
        Eventline
      </Link>

      <Link to="/">Explore</Link>

      {session ? (
        <>
          <Link to="/bookings">My bookings</Link>

          {session.user.role === 'admin' && <Link to="/admin">Admin</Link>}

          <button onClick={() => setSession(null)}>Sign out</button>
        </>
      ) : (
        <>
          <Link to="/login">Login</Link>

          <Link to="/register">Register</Link>
        </>
      )}
    </nav>
  );
}
