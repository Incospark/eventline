import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { apiMessage, onInvalidSession, setAccessToken } from '../services/api';
import { restoreSession, saveSession, tokenExpiresAt } from '../services/session';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [session, setSessionState] = useState(() => restoreSession());
  const [notice, setActiveNotice] = useState(null);
  const setNotice = useCallback((message) => setActiveNotice({ message, tone: 'success' }), []);

  const setSession = useCallback((nextSession) => {
    setAccessToken(nextSession?.token);
    saveSession(nextSession);
    setSessionState(nextSession);
  }, []);

  useLayoutEffect(() => {
    setAccessToken(session?.token);
    if (!session) saveSession(null);
    return () => setAccessToken(null);
  }, [session]);

  useLayoutEffect(() => onInvalidSession(() => {
    setSession(null);
    setActiveNotice({ message: 'Your session expired. Sign in again.', tone: 'error' });
  }), [setSession]);

  useEffect(() => {
    if (!session) return undefined;
    const delay = tokenExpiresAt(session.token) - Date.now();
    const timeout = setTimeout(() => {
      setSession(null);
      setActiveNotice({ message: 'Your session expired. Sign in again.', tone: 'error' });
    }, Math.max(0, delay));
    return () => clearTimeout(timeout);
  }, [session, setSession]);

  const call = useCallback(async (run) => {
    try {
      setActiveNotice(null);
      return await run();
    } catch (error) {
      setActiveNotice({ message: apiMessage(error), tone: 'error' });
      return null;
    }
  }, []);

  return (
    <AppContext.Provider value={{ session, setSession, notice, setNotice, call }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
