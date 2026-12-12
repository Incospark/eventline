import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiMessage, setAccessToken } from '../services/api';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [session, setSessionState] = useState(null);
  const [notice, setNotice] = useState('');

  const setSession = useCallback((nextSession) => {
    setAccessToken(nextSession?.token);
    setSessionState(nextSession);
  }, []);

  useEffect(() => () => setAccessToken(null), []);

  const call = useCallback(async (run) => {
    try {
      setNotice('');
      return await run();
    } catch (error) {
      setNotice(apiMessage(error));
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
