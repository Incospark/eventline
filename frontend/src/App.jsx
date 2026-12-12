import React from 'react';
import { Route, Routes } from 'react-router-dom';
import SiteNav from './components/SiteNav';
import RequireSession from './components/RequireSession';
import { AppProvider, useApp } from './context/AppContext';
import AdminPage from './pages/AdminPage';
import AuthPage from './pages/AuthPage';
import BookingsPage from './pages/BookingsPage';
import EventPage from './pages/EventPage';
import EventsPage from './pages/EventsPage';

function Shell() {
  const { notice } = useApp();

  return (
    <>
      <SiteNav />
      <main id="main-content" className="site-main" tabIndex={-1}>
        {notice && <p role="status" className="app-notice">{notice}</p>}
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
          <Route path="*" element={<p className="state-panel">Page not found.</p>} />
        </Routes>
      </main>
    </>
  );
}

export default function App() {
  return <AppProvider><Shell /></AppProvider>;
}
