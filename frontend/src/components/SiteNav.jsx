import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export default function SiteNav() {
  const { session, setSession } = useApp();

  return (
    <header className="site-header">
      <a className="skip-link" href="#main-content" tabIndex={0}>Skip to content</a>
      <div className="site-nav">
        <Link to="/" className="brand"><span className="brand-mark" aria-hidden="true" />Eventline</Link>
        <nav className="nav-links" aria-label="Main navigation">
          <NavLink to="/" end>Explore</NavLink>
          {session && <NavLink to="/bookings">My bookings</NavLink>}
          {session?.user.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="nav-actions">
          {session ? (
            <>
              <span className="account-name">{session.user.name}</span>
              <button className="button button-outline" type="button" onClick={() => setSession(null)}>Sign out</button>
            </>
          ) : (
            <>
              <Link className="nav-login" to="/login">Login</Link>
              <Link className="button button-dark" to="/register">Register</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
