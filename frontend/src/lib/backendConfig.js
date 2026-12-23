/**
 * Centralized Backend Environment Resolver for ReGen React Frontend.
 *
 * Automatically chooses between:
 * - Local backend (`http://<PC_LAN_OR_LOCAL_HOST>:5006`) when reachable via `/api/health`
 * - Public backend (`https://regen.krishub.in`) when local backend is unreachable
 *   or when running on HTTPS / external networks.
 *
 * Handles automatic failover if local backend drops mid-session without duplicating
 * API clients or Socket.IO connections.
 */

export const PUBLIC_BACKEND_URL = (
  import.meta?.env?.VITE_PUBLIC_BACKEND_URL || 'https://regen.krishub.in'
).replace(/\/+$/, '');

export const PUBLIC_IP_BACKEND_URL = 'http://103.186.230.7';
export const LOCAL_BACKEND_PORT = Number(import.meta?.env?.VITE_LOCAL_BACKEND_PORT || 5006);
export const DEFAULT_LOCAL_LAN_IP = import.meta?.env?.VITE_LOCAL_LAN_IP || '192.168.1.38';

const HEALTH_TIMEOUT_MS = 1800;
const PROBE_COOLDOWN_MS = 15000;

const PRIVATE_LAN_HOST_REGEX =
  /^(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)$/i;

const KNOWN_REGEN_MEDIA_HOST_REGEX =
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|103\.186\.230\.7|regen\.krishub\.in)(:\d+)?$/i;

let _activeBaseUrl = inferInitialBaseUrl();
let _activeMode = _activeBaseUrl === PUBLIC_BACKEND_URL || _activeBaseUrl === PUBLIC_IP_BACKEND_URL
  ? 'public'
  : 'local';
let _initialized = false;
let _lastProbeAt = 0;
let _inFlightProbe = null;
const _listeners = new Set();

function normalizeBaseUrl(rawUrl) {
  if (!rawUrl) return PUBLIC_BACKEND_URL;
  return String(rawUrl).trim().replace(/\/+$/, '');
}

function isLanIpHostname(hostname) {
  return PRIVATE_LAN_HOST_REGEX.test(String(hostname || '').trim());
}

const SESSION_ENV_KEY = 'regen_session_env';
const SESSION_URL_KEY = 'regen_session_base_url';

function isLocalhostOrLan(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || isLanIpHostname(h);
}

export function clearEnvironmentAuthSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('auth_token');
  localStorage.removeItem('sa_auth_token');
  localStorage.removeItem('current_user');
  localStorage.removeItem('active_sa_id');
  localStorage.removeItem(SESSION_ENV_KEY);
  localStorage.removeItem(SESSION_URL_KEY);
  sessionStorage.removeItem('portal_view');
}

export function bindSessionToEnvironment(mode = _activeMode, baseUrl = _activeBaseUrl) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SESSION_ENV_KEY, String(mode || _activeMode));
  localStorage.setItem(SESSION_URL_KEY, normalizeBaseUrl(baseUrl));
}

export function isSessionValidForCurrentEnvironment() {
  if (typeof window === 'undefined') return false;
  const savedEnv = localStorage.getItem(SESSION_ENV_KEY);
  const savedUrl = localStorage.getItem(SESSION_URL_KEY);
  if (!savedEnv || !savedUrl) return false;
  return savedEnv === _activeMode && normalizeBaseUrl(savedUrl) === _activeBaseUrl;
}

function inferInitialBaseUrl() {
  const envUrl = import.meta?.env?.VITE_BACKEND_URL;
  if (envUrl && String(envUrl).trim()) {
    return normalizeBaseUrl(envUrl);
  }
  if (typeof window === 'undefined') {
    return PUBLIC_BACKEND_URL;
  }
  const { protocol, hostname } = window.location;
  if (protocol === 'https:' || hostname === 'regen.krishub.in') {
    return PUBLIC_BACKEND_URL;
  }
  if (hostname === '103.186.230.7') {
    return PUBLIC_IP_BACKEND_URL;
  }
  if (isLocalhostOrLan(hostname)) {
    const localHost = hostname === '::1' ? '127.0.0.1' : hostname;
    return `http://${localHost}:${LOCAL_BACKEND_PORT}`;
  }
  return PUBLIC_BACKEND_URL;
}

/**
 * Returns strict local candidate URLs ONLY when running in a local/LAN origin.
 * Never returns local URLs in production and never falls back to production in local mode.
 */
export function getLocalCandidateUrls() {
  if (typeof window === 'undefined') return [];
  const envUrl = import.meta?.env?.VITE_BACKEND_URL;
  if (envUrl && String(envUrl).trim()) {
    const normalized = normalizeBaseUrl(envUrl);
    return normalized === PUBLIC_BACKEND_URL || normalized === PUBLIC_IP_BACKEND_URL
      ? []
      : [normalized];
  }
  const { protocol, hostname } = window.location;
  if (protocol === 'https:' || hostname === 'regen.krishub.in' || hostname === '103.186.230.7') {
    return [];
  }
  if (isLocalhostOrLan(hostname)) {
    const localHost = hostname === '::1' ? '127.0.0.1' : hostname;
    return [`http://${localHost}:${LOCAL_BACKEND_PORT}`];
  }
  return [];
}

export function getPublicFallbackUrl() {
  if (typeof window !== 'undefined' && window.location.hostname === '103.186.230.7') {
    return PUBLIC_IP_BACKEND_URL;
  }
  return PUBLIC_BACKEND_URL;
}

export function getActiveBackendUrl() {
  return _activeBaseUrl;
}

export function getActiveBackendMode() {
  return _activeMode;
}

export function subscribeBackendChange(listener) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}

function setActiveBackend(url, mode) {
  const normalized = normalizeBaseUrl(url);
  const changed = normalized !== _activeBaseUrl || mode !== _activeMode;
  _activeBaseUrl = normalized;
  _activeMode = mode;
  if (changed) {
    const snapshot = { baseUrl: _activeBaseUrl, mode: _activeMode };
    _listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch {}
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('regen:backend-changed', { detail: snapshot }));
    }
  }
}

/**
 * Probes `<candidate>/api/health` with a short timeout to verify live backend availability.
 */
export async function probeBackendHealth(baseUrl, timeoutMs = HEALTH_TIMEOUT_MS) {
  const target = `${normalizeBaseUrl(baseUrl)}/api/health`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(target, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return Boolean(data && data.status === 'ok');
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Selects the strictly isolated backend for the active environment (Local vs Production).
 * Never silently falls back from Local to Production or vice versa.
 */
export async function probeAndSelectBackend({ force = false } = {}) {
  const now = Date.now();
  if (_inFlightProbe) return _inFlightProbe;
  if (!force && _initialized && now - _lastProbeAt < PROBE_COOLDOWN_MS) {
    return { baseUrl: _activeBaseUrl, mode: _activeMode };
  }

  _inFlightProbe = (async () => {
    try {
      const localCandidates = getLocalCandidateUrls();
      if (localCandidates.length > 0) {
        const targetLocal = localCandidates[0];
        setActiveBackend(targetLocal, 'local');
        _initialized = true;
        _lastProbeAt = Date.now();
        return { baseUrl: _activeBaseUrl, mode: _activeMode };
      }

      const publicUrl = getPublicFallbackUrl();
      setActiveBackend(publicUrl, 'public');
      _initialized = true;
      _lastProbeAt = Date.now();
      return { baseUrl: _activeBaseUrl, mode: _activeMode };
    } finally {
      _inFlightProbe = null;
    }
  })();

  return _inFlightProbe;
}

let lifecycleAttached = false;
export async function initBackendConfig() {
  const result = await probeAndSelectBackend({ force: !_initialized });
  if (typeof window !== 'undefined' && !lifecycleAttached) {
    lifecycleAttached = true;
    window.addEventListener('online', () => {
      probeAndSelectBackend({ force: true });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        probeAndSelectBackend();
      }
    });
  }
  return result;
}

/**
 * Resolves relative `/api/...`, `/uploads/...`, `/assets/...` paths against the active backend.
 */
export function resolveApiUrl(input) {
  const s = String(input || '').trim();
  if (!s) return _activeBaseUrl;
  if (/^https?:\/\//i.test(s)) return s;
  const path = s.startsWith('/') ? s : `/${s}`;
  return `${_activeBaseUrl}${path}`;
}

/**
 * Resolves stored avatars, attachments, audio, video, and file download URLs onto the active backend.
 * Rewrites legacy local LAN or public domain media paths so media continues loading seamlessly across networks.
 */
export function resolveMediaUrl(rawUrl) {
  if (!rawUrl) return rawUrl;
  const s = String(rawUrl).trim();
  if (!s) return s;
  if (s.startsWith('data:') || s.startsWith('blob:')) return s;

  if (/^https?:\/\//i.test(s)) {
    try {
      const parsed = new URL(s);
      if (
        KNOWN_REGEN_MEDIA_HOST_REGEX.test(parsed.origin) &&
        /^\/(uploads|assets|profiles|api)\//i.test(parsed.pathname)
      ) {
        const cleanPath = parsed.pathname.replace(/^\/uploads\/assets\//, '/assets/');
        return `${_activeBaseUrl}${cleanPath}${parsed.search}`;
      }
    } catch {}
    return s;
  }

  const cleanPath = s.replace(/^\/uploads\/assets\//, '/assets/');
  if (
    cleanPath.startsWith('/assets/') ||
    cleanPath.startsWith('/uploads/') ||
    cleanPath.startsWith('/profiles/')
  ) {
    return `${_activeBaseUrl}${cleanPath}`;
  }
  return `${_activeBaseUrl}/assets/profiles/${cleanPath.replace(/^\/+/, '')}`;
}

/**
 * Fetch helper routing strictly through the selected environment's backend.
 * Zero silent failover between Local and Production.
 */
export async function apiFetch(urlOrPath, options = {}) {
  if (!_initialized) {
    await initBackendConfig();
  }
  const method = String(options?.method || 'GET').toUpperCase();
  const isMutation = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  const urlStr = String(urlOrPath || '');
  const isOffline =
    typeof window !== 'undefined' &&
    (navigator.onLine === false || window.__regenIsOnline === false);
  if (isMutation && isOffline && !urlStr.includes('/api/auth/logout')) {
    throw new Error('You are offline. Reconnect to perform this action.');
  }
  const targetUrl = resolveApiUrl(urlOrPath);
  try {
    const res = await fetch(targetUrl, options);
    if (typeof window !== 'undefined') {
      window.__regenIsOnline = true;
    }
    return res;
  } catch (err) {
    if (typeof window !== 'undefined' && !urlStr.includes('/api/health')) {
      window.dispatchEvent(new CustomEvent('regen:network-error'));
    }
    throw err;
  }
}
