import { useCallback, useEffect, useState } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/backendConfig';

let currentOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
if (typeof window !== 'undefined') {
  window.__regenIsOnline = currentOnline;
}
let lastOnlineTimestamp = currentOnline ? Date.now() : null;
const listeners = new Set();

function notifyListeners() {
  if (typeof window !== 'undefined') {
    window.__regenIsOnline = currentOnline;
  }
  for (const fn of listeners) {
    try {
      fn({ isOnline: currentOnline, lastOnlineAt: lastOnlineTimestamp });
    } catch {}
  }
}

export function getIsOnline() {
  return currentOnline;
}

export async function checkBackendHealth() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    currentOnline = false;
    notifyListeners();
    return false;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await apiFetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    const reachable = res.status >= 200 && res.status < 500;
    currentOnline = reachable;
    if (reachable) lastOnlineTimestamp = Date.now();
    notifyListeners();
    return reachable;
  } catch {
    currentOnline = false;
    notifyListeners();
    return false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void checkBackendHealth();
  });
  window.addEventListener('offline', () => {
    currentOnline = false;
    notifyListeners();
  });
  window.addEventListener('regen:network-error', () => {
    if (currentOnline) {
      void checkBackendHealth();
    }
  });
  if (navigator.onLine !== false) {
    void checkBackendHealth();
  }
}

export function useOnlineStatus({ onReconnect } = {}) {
  const [state, setState] = useState(() => ({
    isOnline: currentOnline,
    lastOnlineAt: lastOnlineTimestamp,
  }));
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    let prev = currentOnline;
    const handler = (next) => {
      setState(next);
      if (!prev && next.isOnline && typeof onReconnect === 'function') {
        onReconnect();
      }
      prev = next.isOnline;
    };
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, [onReconnect]);

  const retry = useCallback(async () => {
    setIsChecking(true);
    const ok = await checkBackendHealth();
    setIsChecking(false);
    return ok;
  }, []);

  return {
    isOnline: state.isOnline,
    lastOnlineAt: state.lastOnlineAt,
    isChecking,
    retry,
  };
}

export function OfflineBanner({ onReconnect }) {
  const { isOnline, lastOnlineAt, isChecking, retry } = useOnlineStatus({ onReconnect });

  if (isOnline) return null;

  const lastSeenText = lastOnlineAt
    ? ` (last synced ${new Date(lastOnlineAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
    : '';

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full bg-amber-600 text-white px-4 py-2 text-xs sm:text-sm font-medium flex flex-wrap items-center justify-between gap-2 shadow-sm z-40"
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-4 h-4 shrink-0" />
        <span className="truncate">
          Offline Mode — Viewing cached read-only data{lastSeenText}. Server actions are disabled until reconnected.
        </span>
      </div>
      <button
        type="button"
        onClick={retry}
        disabled={isChecking}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors disabled:opacity-60 shrink-0"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
        {isChecking ? 'Checking...' : 'Retry'}
      </button>
    </div>
  );
}
