import React, { useLayoutEffect, useRef } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import SiteNav from './components/SiteNav';
import RequireSession from './components/RequireSession';
import { AppProvider, useApp } from './context/AppContext';
import AdminPage from './pages/AdminPage';
import AuthPage from './pages/AuthPage';
import BookingsPage from './pages/BookingsPage';
import EventPage from './pages/EventPage';
import EventsPage from './pages/EventsPage';

const titles = { '/': 'Explore events', '/login': 'Sign in', '/register': 'Create account', '/bookings': 'My bookings', '/admin': 'Admin dashboard' };

function Shell() {
  const { notice } = useApp();
  const { pathname } = useLocation();
  const main = useRef(null);
  const previousPath = useRef(pathname);

  useLayoutEffect(() => {
    document.title = (titles[pathname] ?? (pathname.startsWith('/events/') ? 'Event details' : 'Page not found')) + ' | Eventline';
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      main.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [pathname]);

  return (
    <>
      <SiteNav />
      <main id="main-content" className="site-main" tabIndex={-1} ref={main}>
        <div role="status" aria-atomic="true">
          {notice?.tone === 'success' && <p className="app-notice">{notice.message}</p>}
        </div>
        <div role="alert">
          {notice?.tone === 'error' && <p className="app-notice error">{notice.message}</p>}
        </div>
        <div className="route-content" key={pathname}>
          <Routes>
            <Route path="/" element={<EventsPage />} />
            <Route path="/login" element={<AuthPage key="login" />} />
            <Route path="/register" element={<AuthPage key="register" register />} />
            <Route path="/events/:id" element={<EventPage />} />
            <Route element={<RequireSession />}>
              <Route path="/bookings" element={<BookingsPage />} />
            </Route>
            <Route element={<RequireSession admin />}>
              <Route path="/admin" element={<AdminPage />} />
            </Route>
            <Route path="*" element={<h1 className="state-panel">Page not found.</h1>} />
          </Routes>
        </div>
      </main>
      <footer className="site-footer">
        <Link to="/" className="brand"><span className="brand-mark" aria-hidden="true" />Eventline</Link>
        <Link to="/">Explore events</Link>
      </footer>
    </>
  );
}

export default function App() {
  return <AppProvider><Shell /></AppProvider>;
}
