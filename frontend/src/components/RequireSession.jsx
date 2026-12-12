import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export default function RequireSession({ admin = false }) {
  const { session } = useApp();
  const location = useLocation();

  if (!session) return <Navigate to="/login" state={{ returnTo: location.pathname }} replace />;
  if (admin && session.user.role !== 'admin') return <h1 className="state-panel">Admin access required.</h1>;
  return <Outlet />;
}
