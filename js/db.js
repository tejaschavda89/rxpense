/* ═══════════════════════════════════
   js/db.js — Local API Storage Layer

   Talks to the local Node/SQLite backend (server/server.js)
   over HTTP. The public interface (put/get/getAll/delete/
   clear/saveMeta/loadMeta/init) intentionally mirrors a
   generic key-value store, so swapping this for a hosted/
   cloud backend later only means changing API_BASE and the
   request plumbing below — no changes needed elsewhere in
   the app.
   ═══════════════════════════════════════════ */

const DB = (() => {
  const API_BASE = '/api';

  async function request(path, opts = {}, retried = false) {
    let res;
    try {
      res = await fetch(API_BASE + path, {
        headers: { 'Content-Type': 'application/json' },
        ...opts,
      });
    } catch (err) {
      throw new Error('We couldn’t reach the server. Please check your internet connection and try again.');
    }
    if (res.status === 401 && !retried) {
      // Session expired: show the lock screen, then retry once signed in again.
      await Auth.handleUnauthorized();
      return request(path, opts, true);
    }
    if (res.status === 404) return null;
    if (res.status === 204) return null;
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Request failed (${res.status})`);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  return {
    /** Put (insert or update) a record */
    put(store, value) {
      if (store === 'expenses') {
        return request(`/expenses/${encodeURIComponent(value.id)}`, {
          method: 'PUT', body: JSON.stringify(value),
        });
      }
      if (store === 'incomes') {
        return request(`/incomes/${encodeURIComponent(value.id)}`, {
          method: 'PUT', body: JSON.stringify(value),
        });
      }
      if (store === 'meta') {
        return request(`/meta/${encodeURIComponent(value.key)}`, {
          method: 'PUT', body: JSON.stringify({ value: value.value }),
        });
      }
      return Promise.reject(new Error(`Unknown store: ${store}`));
    },

    /** Get a single record by key */
    get(store, key) {
      return request(`/${store}/${encodeURIComponent(key)}`);
    },

    /** Get all records from a store */
    getAll(store) {
      return request(`/${store}`).then(r => r || []);
    },

    /** Delete a record by key */
    delete(store, key) {
      return request(`/${store}/${encodeURIComponent(key)}`, { method: 'DELETE' });
    },

    /** Clear all records in a store */
    clear(store) {
      return request(`/${store}`, { method: 'DELETE' });
    },

    /** Save meta key/value */
    saveMeta(key, value) {
      return this.put('meta', { key, value });
    },

    /** Load meta by key, returns value or null */
    async loadMeta(key) {
      const rec = await this.get('meta', key);
      return rec ? rec.value : null;
    },

    /** Verify the server is reachable */
    async init() {
      const health = await request('/health');
      if (!health || !health.ok) throw new Error('The server isn’t responding right now. Please try again in a moment.');
      return health;
    },
  };
})();
