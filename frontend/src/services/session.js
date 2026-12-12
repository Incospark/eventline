export const sessionKey = 'eventline.session';

export function tokenExpiresAt(token) {
  try {
    const segment = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(segment));
    return Number.isSafeInteger(exp) && exp > 0 ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

export function restoreSession(storage, now = Date.now()) {
  try {
    const session = JSON.parse((storage ?? sessionStorage).getItem(sessionKey));
    if (typeof session?.user?.id === 'string' && ['user', 'admin'].includes(session.user.role) &&
        typeof session.token === 'string' && tokenExpiresAt(session.token) > now) {
      return session;
    }
  } catch {
    // The app can still authenticate with browser storage disabled.
  }
  return null;
}

export function saveSession(session) {
  try {
    if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // Keep the active session in memory if storage is unavailable.
  }
}
