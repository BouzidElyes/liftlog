// Minimal promise wrapper around IndexedDB (one database per user).
// Stores: records (synced data), outbox (changes waiting to be sent), kv (local settings/cache).
// Falls back to memory if IndexedDB is unavailable (e.g. some private-browsing modes).

export async function openDB(name) {
  try {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        d.createObjectStore('records', { keyPath: 'key' });
        d.createObjectStore('outbox', { keyPath: 'key' });
        d.createObjectStore('kv', { keyPath: 'k' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('blocked'));
    });
    return wrap(db);
  } catch (e) {
    console.warn('IndexedDB unavailable, using memory storage', e);
    return memoryDB();
  }
}

function wrap(db) {
  const run = (store, mode, fn) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    let out;
    if (req) req.onsuccess = () => { out = req.result; };
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  return {
    getAll: (s) => run(s, 'readonly', (st) => st.getAll()),
    get: (s, k) => run(s, 'readonly', (st) => st.get(k)),
    put: (s, v) => run(s, 'readwrite', (st) => st.put(v)),
    putMany: (s, list) => run(s, 'readwrite', (st) => { list.forEach((v) => st.put(v)); }),
    del: (s, k) => run(s, 'readwrite', (st) => st.delete(k)),
    close: () => db.close(),
  };
}

function memoryDB() {
  const stores = { records: new Map(), outbox: new Map(), kv: new Map() };
  const keyOf = (s, v) => (s === 'kv' ? v.k : v.key);
  return {
    getAll: async (s) => [...stores[s].values()],
    get: async (s, k) => stores[s].get(k),
    put: async (s, v) => { stores[s].set(keyOf(s, v), v); },
    putMany: async (s, list) => { list.forEach((v) => stores[s].set(keyOf(s, v), v)); },
    del: async (s, k) => { stores[s].delete(k); },
    close: () => {},
  };
}
