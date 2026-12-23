import React, { createContext, useContext, useEffect, useState } from 'react';
import { Ed25519KeyIdentity } from '@dfinity/identity';
import {
  apiFetch,
  bindSessionToEnvironment,
  clearEnvironmentAuthSession,
  getActiveBackendMode,
  initBackendConfig,
  isSessionValidForCurrentEnvironment,
} from '../lib/backendConfig';
import { clearAllOfflineCaches } from '../lib/offlineCache';

const CustomAuthContext = createContext(undefined);

export const CustomAuthProvider = ({ children }) => {
  const [identity, setIdentity] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(true);

  // Helper to get auth DB
  const getAuthDb = () => {
    const stored = localStorage.getItem('db_auth_v4');
    return stored ? JSON.parse(stored) : {};
  };

  const saveAuthDb = (db) => {
    localStorage.setItem('db_auth_v4', JSON.stringify(db));
  };

  useEffect(() => {
    const initAuth = async () => {
      await initBackendConfig();
      const currentUsername = localStorage.getItem('current_user');
      const token = localStorage.getItem('auth_token');
      const envValid = isSessionValidForCurrentEnvironment();

      if (token && currentUsername && envValid) {
        let serverSessionValid = false;
        let explicitlyUnauthorized = false;
        try {
          if (getActiveBackendMode() === 'local' && navigator.onLine !== false) {
            const healthRes = await apiFetch('/api/health', { cache: 'no-store' });
            const healthData = await healthRes.json().catch(() => ({}));
            if (healthRes.ok && healthData?.authServerReachable === false) {
              clearEnvironmentAuthSession();
              void clearAllOfflineCaches();
              setIdentity(null);
              setIsAuthenticated(false);
              setIsLoggingIn(false);
              return;
            }
          }
          if (navigator.onLine === false) {
            serverSessionValid = true;
          } else {
            const meRes = await apiFetch('/api/users/me', {
              headers: { Authorization: `Bearer ${token}` },
              cache: 'no-store',
            });
            serverSessionValid = meRes.ok;
            explicitlyUnauthorized = meRes.status === 401 || meRes.status === 403;
          }
        } catch {
          // Network/offline error: preserve existing session for offline read-only viewing
          serverSessionValid = true;
        }

        if (!serverSessionValid && explicitlyUnauthorized) {
          clearEnvironmentAuthSession();
          void clearAllOfflineCaches();
          setIdentity(null);
          setIsAuthenticated(false);
          setIsLoggingIn(false);
          return;
        }

        const sessionKey = currentUsername;
        const db = getAuthDb();
        let userRecord = db[sessionKey];

        if (!userRecord || !userRecord.identityJson) {
          try {
            const newIdentity = Ed25519KeyIdentity.generate();
            db[sessionKey] = { identityJson: newIdentity.toJSON() };
            saveAuthDb(db);
            userRecord = db[sessionKey];
          } catch (e) {
            console.error("Failed to generate identity", e);
          }
        }
        
        if (userRecord && userRecord.identityJson) {
          try {
            const identity = Ed25519KeyIdentity.fromJSON(JSON.stringify(userRecord.identityJson));
            setIdentity(identity);
            setIsAuthenticated(true);
          } catch (e) {
            console.error("Failed to load identity", e);
            clearEnvironmentAuthSession();
            setIdentity(null);
            setIsAuthenticated(false);
          }
        }
      } else {
        clearEnvironmentAuthSession();
        setIdentity(null);
        setIsAuthenticated(false);
      }
      setIsLoggingIn(false);
    };

    initAuth();
  }, []);

  const register = async (username, password) => {
    setIsLoggingIn(true);
    await new Promise(resolve => setTimeout(resolve, 500)); // Simulate delay

    const db = getAuthDb();
    try {
        const response = await apiFetch(`/api/users`);
        if (response.ok) {
            const users = await response.json();
            const exists = users.some(u => u.username === username || u.userId === username || u.id === username);
            if (exists) {
                setIsLoggingIn(false);
                throw new Error("User already exists");
            }
        }
    } catch (e) {
        console.error("Failed to check backend for user", e);
    }

    const newIdentity = Ed25519KeyIdentity.generate();
    
    db[username] = {
        identityJson: newIdentity.toJSON()
    };
    saveAuthDb(db);
    
    // Set as current user
    localStorage.setItem('current_user', username);
    setIdentity(newIdentity);
    setIsAuthenticated(true);
    setIsLoggingIn(false);
    
    return newIdentity;
  };

  const login = async (username, password, portal = 'company') => {
    setIsLoggingIn(true);
    await new Promise(resolve => setTimeout(resolve, 500));

    if (!username || !password) {
        setIsLoggingIn(false);
        throw new Error("Email/ID and password are required");
    }

    const db = getAuthDb();
    let sessionKey = username;
    let loginMeta = null;
    try {
      const response = await apiFetch(`/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-portal-view': portal },
        body: JSON.stringify({ identifier: username, password, portal })
      });
      if (response.status === 503) {
        const err = await response.json().catch(() => ({}));
        if (err?.authServerDown) {
          setIsLoggingIn(false);
          throw new Error(err.message || 'Local Authentication Server is not running or reachable. Start the local authentication server on port 3004.');
        }
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('server-maintenance'));
        setIsLoggingIn(false);
        throw new Error(err?.message || 'Server Under Maintenance');
      }
      if (!response.ok) {
        const err = await response.json().catch(() => ({ message: 'Invalid credentials' }));
        if (err.maintenance || String(err.message || '').toLowerCase().includes('maintenance')) {
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('server-maintenance'));
        }
        setIsLoggingIn(false);
        throw new Error(err.message || 'Invalid credentials');
      }
      const backendUser = await response.json();
      loginMeta = backendUser;
      if (backendUser?.userId) {
        sessionKey = backendUser.userId;
      }
      // Store JWT token bound to the current isolated environment
      if (backendUser?.token) {
        localStorage.setItem('auth_token', backendUser.token);
        bindSessionToEnvironment();
        if (backendUser?.role === 'param') {
          localStorage.setItem('sa_auth_token', backendUser.token);
          localStorage.setItem('active_sa_id', backendUser.userId);
        } else {
          // Normal company owner or employee session
          localStorage.removeItem('sa_auth_token');
          localStorage.removeItem('active_sa_id');
          sessionStorage.removeItem('portal_view');
        }
      }
    } catch (e) {
      setIsLoggingIn(false);
      const msg = String(e?.message || '').toLowerCase();
      if (msg.includes('maintenance') || msg.includes('failed to fetch') || msg.includes('networkerror')) {
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('server-maintenance'));
      }
      throw e;
    }

    let userRecord = db[sessionKey];
    if (!userRecord?.identityJson) {
      const newIdentity = Ed25519KeyIdentity.generate();
      db[sessionKey] = { identityJson: newIdentity.toJSON() };
      saveAuthDb(db);
      userRecord = db[sessionKey];
    }

    try {
        const identity = Ed25519KeyIdentity.fromJSON(JSON.stringify(userRecord.identityJson));
        localStorage.setItem('current_user', sessionKey);
        setIdentity(identity);
        setIsAuthenticated(true);
        setIsLoggingIn(false);
        return { identity, user: loginMeta };
    } catch (e) {
        setIsLoggingIn(false);
        throw new Error("Failed to restore identity");
    }
  };

  const logout = async () => {
    try {
      const token = localStorage.getItem('auth_token') || localStorage.getItem('sa_auth_token');
      if (token) {
        await apiFetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    } catch (_) {}
    clearEnvironmentAuthSession();
    void clearAllOfflineCaches();
    try { sessionStorage.clear(); } catch (_) {}
    setIdentity(null);
    setIsAuthenticated(false);
  };

  const getToken = () => localStorage.getItem('auth_token');

  return (
    <CustomAuthContext.Provider value={{ identity, isAuthenticated, login, register, logout, isLoggingIn, getToken }}>
      {children}
    </CustomAuthContext.Provider>
  );
};

export const useCustomAuth = () => {
  const context = useContext(CustomAuthContext);
  if (context === undefined) {
    throw new Error('useCustomAuth must be used within a CustomAuthProvider');
  }
  return context;
};
