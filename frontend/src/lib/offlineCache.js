/**
 * Structured IndexedDB local cache for ReGen React web application.
 *
 * MongoDB (`regendb`) remains the sole authoritative permanent database.
 * This IndexedDB cache only stores disposable, user+company-scoped read-only
 * snapshots for faster rendering and offline viewing, and is cleared on logout.
 */

const DB_NAME = 'regen_offline_cache_v1';
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('queryCache')) {
          const store = db.createObjectStore('queryCache', { keyPath: 'id' });
          store.createIndex('scopeKey', 'scopeKey', { unique: false });
        }
        if (!db.objectStoreNames.contains('dmConversations')) {
          const store = db.createObjectStore('dmConversations', { keyPath: 'id' });
          store.createIndex('scopeKey', 'scopeKey', { unique: false });
        }
        if (!db.objectStoreNames.contains('dmMessages')) {
          const store = db.createObjectStore('dmMessages', { keyPath: 'id' });
          store.createIndex('scopeConvo', ['scopeKey', 'conversationId'], { unique: false });
          store.createIndex('convoOrder', ['scopeKey', 'conversationId', 'createdAtMs'], { unique: false });
        }
        if (!db.objectStoreNames.contains('teamMessages')) {
          const store = db.createObjectStore('teamMessages', { keyPath: 'id' });
          store.createIndex('scopeKey', 'scopeKey', { unique: false });
          store.createIndex('scopeOrder', ['scopeKey', 'createdAtMs'], { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export function getActiveCacheScope() {
  if (typeof window === 'undefined') return '';
  try {
    const isSuperAdminPath = window.location.pathname.startsWith('/superadmin');
    const rawUser = isSuperAdminPath
      ? (localStorage.getItem('active_sa_id') || localStorage.getItem('current_user'))
      : localStorage.getItem('current_user');
    if (!rawUser) return '';

    let uid = '';
    let companyId = 'global';
    const trimmed = rawUser.trim();
    if (trimmed.startsWith('{')) {
      const user = JSON.parse(trimmed);
      uid = String(user?.userId || user?.id || user?._id || user?.username || '').trim();
      companyId = String(user?.companyId || 'global').trim();
    } else {
      uid = trimmed;
    }
    if (!uid) return '';

    const env = localStorage.getItem('regen_session_env') || 'default';
    const portal = isSuperAdminPath
      ? 'superadmin'
      : (sessionStorage.getItem('portal_view') === 'ems' ? 'ems' : 'app');
    return `${env}_${portal}_${companyId}_${uid}`;
  } catch {
    return '';
  }
}

export async function putQueryCache(scopeKey, queryKeyStr, data, ttlMs = 24 * 60 * 60 * 1000) {
  if (!scopeKey || !queryKeyStr) return;
  const db = await openDb();
  if (!db) return;
  const now = Date.now();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('queryCache', 'readwrite');
      tx.objectStore('queryCache').put({
        id: `${scopeKey}::${queryKeyStr}`,
        scopeKey,
        queryKeyStr,
        data,
        updatedAt: now,
        expiresAt: now + ttlMs,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getQueryCache(scopeKey, queryKeyStr, { allowExpired = true } = {}) {
  if (!scopeKey || !queryKeyStr) return null;
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('queryCache', 'readonly');
      const req = tx.objectStore('queryCache').get(`${scopeKey}::${queryKeyStr}`);
      req.onsuccess = () => {
        const row = req.result;
        if (!row) return resolve(null);
        if (!allowExpired && row.expiresAt && Date.now() > row.expiresAt) {
          return resolve(null);
        }
        resolve(row);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function replaceDmConversationsCache(scopeKey, conversations) {
  if (!scopeKey || !Array.isArray(conversations)) return;
  const db = await openDb();
  if (!db) return;
  const now = Date.now();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('dmConversations', 'readwrite');
      const store = tx.objectStore('dmConversations');
      const idx = store.index('scopeKey');
      const range = IDBKeyRange.only(scopeKey);
      const cursorReq = idx.openKeyCursor(range);
      cursorReq.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          store.delete(cursor.primaryKey);
          cursor.continue();
        } else {
          for (const c of conversations) {
            const cid = String(c?._id || c?.id || '');
            if (!cid) continue;
            store.put({
              id: `${scopeKey}::${cid}`,
              scopeKey,
              conversationId: cid,
              payload: c,
              updatedAt: now,
            });
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getDmConversationsCache(scopeKey) {
  if (!scopeKey) return [];
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('dmConversations', 'readonly');
      const idx = tx.objectStore('dmConversations').index('scopeKey');
      const req = idx.getAll(IDBKeyRange.only(scopeKey));
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        const convos = rows
          .map((r) => r.payload)
          .filter(Boolean)
          .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
        resolve(convos);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function getMsgTimestampMs(msg) {
  const raw = msg?.createdAt || msg?.timestamp;
  const ms = raw ? new Date(raw).getTime() : NaN;
  return Number.isFinite(ms) ? ms : Date.now();
}

function getMsgId(msg) {
  return String(msg?._id || msg?.id || msg?.messageId || msg?.clientMessageId || '');
}

export async function upsertDmMessagesCache(scopeKey, conversationId, messages) {
  if (!scopeKey || !conversationId || !Array.isArray(messages) || messages.length === 0) return;
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('dmMessages', 'readwrite');
      const store = tx.objectStore('dmMessages');
      for (const m of messages) {
        const mid = getMsgId(m);
        if (!mid) continue;
        store.put({
          id: `${scopeKey}::${conversationId}::${mid}`,
          scopeKey,
          conversationId,
          messageId: mid,
          createdAtMs: getMsgTimestampMs(m),
          payload: m,
        });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getDmMessagesCache(scopeKey, conversationId, { limit = 50, beforeMs = null } = {}) {
  if (!scopeKey || !conversationId) return [];
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('dmMessages', 'readonly');
      const idx = tx.objectStore('dmMessages').index('scopeConvo');
      const req = idx.getAll(IDBKeyRange.only([scopeKey, conversationId]));
      req.onsuccess = () => {
        let rows = Array.isArray(req.result) ? req.result : [];
        if (beforeMs != null) {
          rows = rows.filter((r) => r.createdAtMs < beforeMs);
        }
        rows.sort((a, b) => a.createdAtMs - b.createdAtMs);
        if (limit && rows.length > limit) {
          rows = rows.slice(rows.length - limit);
        }
        resolve(rows.map((r) => r.payload).filter(Boolean));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function upsertTeamMessagesCache(scopeKey, messages) {
  if (!scopeKey || !Array.isArray(messages) || messages.length === 0) return;
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('teamMessages', 'readwrite');
      const store = tx.objectStore('teamMessages');
      for (const m of messages) {
        const mid = getMsgId(m);
        if (!mid) continue;
        store.put({
          id: `${scopeKey}::${mid}`,
          scopeKey,
          messageId: mid,
          createdAtMs: getMsgTimestampMs(m),
          payload: m,
        });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getTeamMessagesCache(scopeKey, { limit = 50, beforeMs = null } = {}) {
  if (!scopeKey) return [];
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('teamMessages', 'readonly');
      const idx = tx.objectStore('teamMessages').index('scopeKey');
      const req = idx.getAll(IDBKeyRange.only(scopeKey));
      req.onsuccess = () => {
        let rows = Array.isArray(req.result) ? req.result : [];
        if (beforeMs != null) {
          rows = rows.filter((r) => r.createdAtMs < beforeMs);
        }
        rows.sort((a, b) => a.createdAtMs - b.createdAtMs);
        if (limit && rows.length > limit) {
          rows = rows.slice(rows.length - limit);
        }
        resolve(rows.map((r) => r.payload).filter(Boolean));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function clearAllOfflineCaches() {
  const db = await openDb();
  if (!db) return;
  const stores = ['queryCache', 'dmConversations', 'dmMessages', 'teamMessages'];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(stores, 'readwrite');
      for (const s of stores) {
        tx.objectStore(s).clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
