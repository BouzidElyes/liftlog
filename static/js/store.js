// Offline-first data store.
// Every change is written to IndexedDB immediately and queued in an "outbox".
// When a connection is available the outbox is pushed to /api/sync and the
// server sends back everything changed elsewhere (last write wins).
import { openDB } from './db.js';
import { api } from './api.js';

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const listeners = new Set();
let syncTimer = null;
let dirtyDuringSync = false;

export const store = {
  db: null,
  user: null,
  records: new Map(),
  kv: {},
  foods: [],
  syncing: false,
  pending: 0,
  online: navigator.onLine,

  async init(user) {
    this.user = user;
    this.db = await openDB('liftlog-u' + user.id);
    this.records.clear();
    for (const r of await this.db.getAll('records')) this.records.set(r.key, r);
    this.kv = {};
    for (const { k, v } of await this.db.getAll('kv')) this.kv[k] = v;
    this.foods = this.kv.foods?.list || [];
    this.pending = (await this.db.getAll('outbox')).length;
  },

  close() {
    this.db?.close();
    this.db = null;
    this.user = null;
    this.records.clear();
    this.kv = {};
    this.foods = [];
    this.pending = 0;
  },

  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(reason) { listeners.forEach((fn) => fn(reason)); },

  // ---------------------------------------------------------- records
  list(type) {
    const out = [];
    for (const r of this.records.values()) if (r.type === type && !r.deleted) out.push(r.data);
    return out;
  },
  get(type, id) {
    const r = this.records.get(type + ':' + id);
    return r && !r.deleted ? r.data : null;
  },
  async save(type, data) {
    if (!data.id) data.id = uid();
    await this._write(type, data.id, data, 0);
    return data;
  },
  async remove(type, id) {
    const prev = this.records.get(type + ':' + id);
    await this._write(type, id, prev?.data || { id }, 1);
  },
  async _write(type, id, data, deleted) {
    const key = type + ':' + id;
    const prev = this.records.get(key);
    const rec = {
      key, type, id, data: structuredClone(data), deleted,
      updated_at: Math.max(Date.now(), (prev?.updated_at || 0) + 1),
    };
    this.records.set(key, rec);
    await this.db.put('records', rec);
    await this.db.put('outbox', rec);
    this.pending = (await this.db.getAll('outbox')).length;
    if (this.syncing) dirtyDuringSync = true;
    this.emit('local');
    this.scheduleSync();
  },

  // ---------------------------------------------------------- local key/value
  getKV(k, fallback = null) { return k in this.kv ? this.kv[k] : fallback; },
  async setKV(k, v) {
    if (v === undefined || v === null) {
      delete this.kv[k];
      await this.db?.del('kv', k);
    } else {
      this.kv[k] = v;
      await this.db?.put('kv', { k, v });
    }
  },

  // ---------------------------------------------------------- sync
  scheduleSync(delay = 800) {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => this.sync(), delay);
  },

  async sync() {
    if (this.syncing || !this.db) return;
    if (!navigator.onLine) {
      this.online = false;
      this.emit('status');
      return;
    }
    this.syncing = true;
    dirtyDuringSync = false;
    this.emit('status');
    let changed = 0;
    try {
      const outbox = await this.db.getAll('outbox');
      const res = await api('/api/sync', {
        method: 'POST',
        body: {
          since: this.kv.cursor || 0,
          changes: outbox.map((o) => ({ type: o.type, id: o.id, data: o.data, updated_at: o.updated_at, deleted: o.deleted })),
        },
      });
      // Remove pushed changes, unless they were edited again while the request was in flight.
      for (const o of outbox) {
        const cur = this.records.get(o.key);
        if (!cur || cur.updated_at === o.updated_at) await this.db.del('outbox', o.key);
      }
      const incoming = [];
      for (const ch of res.changes) {
        const key = ch.type + ':' + ch.id;
        const cur = this.records.get(key);
        if (!cur || ch.updated_at > cur.updated_at) {
          const rec = { key, type: ch.type, id: ch.id, data: ch.data, updated_at: ch.updated_at, deleted: ch.deleted };
          this.records.set(key, rec);
          incoming.push(rec);
        }
      }
      if (incoming.length) await this.db.putMany('records', incoming);
      changed = incoming.length;
      await this.setKV('cursor', res.cursor);
      await this.setKV('lastSync', Date.now());
      this.pending = (await this.db.getAll('outbox')).length;
      this.online = true;
    } catch (e) {
      if (e.status === 0) this.online = false;
      else console.warn('sync failed', e);
    } finally {
      this.syncing = false;
      if (changed) this.emit('remote');
      this.emit('status');
      if (dirtyDuringSync) this.scheduleSync(300);
    }
  },

  // ---------------------------------------------------------- shared food database
  async loadFoods(force = false) {
    const cached = this.kv.foods;
    const fresh = cached && Date.now() - cached.at < 24 * 3600 * 1000;
    if (!navigator.onLine || (fresh && !force && cached.list.length)) return;
    try {
      const { foods } = await api('/api/foods');
      this.foods = foods;
      await this.setKV('foods', { at: Date.now(), list: foods });
    } catch (e) {
      console.warn('could not load food database', e);
    }
  },

  async addFoods(list) {
    const ids = new Set(this.foods.map((f) => f.id));
    const added = list.filter((f) => !ids.has(f.id));
    if (!added.length) return;
    this.foods = this.foods.concat(added);
    await this.setKV('foods', { at: this.kv.foods?.at || Date.now(), list: this.foods });
  },
};
