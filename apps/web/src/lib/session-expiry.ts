export interface SessionExpiryDetail {
  reason: 'session_expired' | 'session_idle';
  message?: string;
}

type SessionExpiryListener = (detail: SessionExpiryDetail) => void;

const listeners = new Set<SessionExpiryListener>();

export function isSessionExpiryError(status: number, code?: string): boolean {
  if (status === 401) {
    return true;
  }
  return code === 'SESSION_EXPIRED' || code === 'SESSION_IDLE_EXPIRED';
}

export function notifySessionExpired(detail: SessionExpiryDetail): void {
  for (const listener of listeners) {
    listener(detail);
  }
}

export function subscribeSessionExpired(listener: SessionExpiryListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
