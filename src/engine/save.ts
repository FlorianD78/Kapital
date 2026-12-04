// Sauvegarde : interface abstraite (prête pour un futur stockage serveur) + implémentation locale.
import type { GameState } from './types';
import { migrate } from './newGame';
import { formatDate } from './core';

export interface SaveMeta { slot: string; company: string; day: number; dateLabel: string; cash: number; savedAt: number; tier: number }

export interface SaveRepository {
  list(): Promise<SaveMeta[]>;
  save(slot: string, state: GameState): Promise<void>;
  load(slot: string): Promise<GameState | null>;
  remove(slot: string): Promise<void>;
}

// noms de stockage conservés depuis le premier nom du jeu (« Business Empire ») pour retrouver les sauvegardes existantes
const PREFIX = 'business-empire:save:';
const META = 'business-empire:meta';

function safeStorage(): Storage | null {
  try { const k = '__be_test'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch { return null; }
}

function metaOf(slot: string, state: GameState): SaveMeta {
  return { slot, company: state.company.name, day: state.day, dateLabel: formatDate(state.day), cash: state.cash, savedAt: Date.now(), tier: state.tier };
}

// ── IndexedDB : plusieurs centaines de Mo disponibles, et l'état est stocké tel quel (sans JSON) ──
function idb(): Promise<IDBDatabase> | null {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('business-empire', 1);
    r.onupgradeneeded = () => { const db = r.result; db.createObjectStore('saves'); db.createObjectStore('meta'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function req<T>(r: IDBRequest<T>): Promise<T> { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function done(tx: IDBTransaction): Promise<void> { return new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); }

/** Sauvegardes du navigateur : IndexedDB, avec repli sur localStorage (ou la mémoire) si indisponible */
export class LocalSaveRepository implements SaveRepository {
  private legacy = new LegacyLocalRepository();
  private dbp: Promise<IDBDatabase> | null = null;
  private migrated = false;
  private async db(): Promise<IDBDatabase | null> {
    if (!this.dbp) this.dbp = idb() ?? Promise.reject(new Error('no idb'));
    try { const db = await this.dbp; if (!this.migrated) { this.migrated = true; await this.importLegacy(db); } return db; } catch { this.dbp = Promise.reject(new Error('no idb')); this.dbp.catch(() => {}); return null; }
  }
  /** Les anciennes sauvegardes (localStorage, limité à quelques Mo) passent dans IndexedDB */
  private async importLegacy(db: IDBDatabase) {
    const metas = await this.legacy.list();
    for (const m of metas) {
      const st = await this.legacy.load(m.slot);
      if (!st) continue;
      const tx = db.transaction(['saves', 'meta'], 'readwrite');
      tx.objectStore('saves').put(st, m.slot); tx.objectStore('meta').put(m, m.slot);
      await done(tx);
      await this.legacy.remove(m.slot);
    }
  }
  async list() {
    const db = await this.db();
    if (!db) return this.legacy.list();
    const metas = await req(db.transaction('meta').objectStore('meta').getAll()) as SaveMeta[];
    return metas.sort((a, b) => b.savedAt - a.savedAt);
  }
  async save(slot: string, state: GameState) {
    const db = await this.db();
    if (!db) return this.legacy.save(slot, state);
    const tx = db.transaction(['saves', 'meta'], 'readwrite');
    tx.objectStore('saves').put(state, slot);
    tx.objectStore('meta').put(metaOf(slot, state), slot);
    await done(tx);
  }
  async load(slot: string) {
    const db = await this.db();
    if (!db) return this.legacy.load(slot);
    const st = await req(db.transaction('saves').objectStore('saves').get(slot)) as GameState | undefined;
    return st ? migrate(st) : null;
  }
  async remove(slot: string) {
    const db = await this.db();
    if (!db) return this.legacy.remove(slot);
    const tx = db.transaction(['saves', 'meta'], 'readwrite');
    tx.objectStore('saves').delete(slot); tx.objectStore('meta').delete(slot);
    await done(tx);
  }
}

/** Ancien stockage (localStorage), avec repli en mémoire */
class LegacyLocalRepository implements SaveRepository {
  private mem = new Map<string, string>();
  private store = safeStorage();
  private get(key: string) { return this.store ? this.store.getItem(key) : this.mem.get(key) ?? null; }
  private set(key: string, v: string) { try { if (this.store) this.store.setItem(key, v); else this.mem.set(key, v); } catch { this.mem.set(key, v); } }
  private del(key: string) { try { this.store?.removeItem(key); } catch { /* ignore */ } this.mem.delete(key); }
  private metas(): SaveMeta[] { try { return JSON.parse(this.get(META) ?? '[]'); } catch { return []; } }
  async list() { return this.metas().sort((a, b) => b.savedAt - a.savedAt); }
  async save(slot: string, state: GameState) {
    this.set(PREFIX + slot, JSON.stringify(state));
    this.set(META, JSON.stringify([...this.metas().filter(m => m.slot !== slot), metaOf(slot, state)]));
  }
  async load(slot: string) {
    const raw = this.get(PREFIX + slot);
    if (!raw) return null;
    try { return migrate(JSON.parse(raw)); } catch { return null; }
  }
  async remove(slot: string) { this.del(PREFIX + slot); this.set(META, JSON.stringify(this.metas().filter(m => m.slot !== slot))); }
}

export function exportSave(state: GameState) { return JSON.stringify(state); }
export function importSave(json: string): GameState {
  const s = JSON.parse(json);
  if (!s || typeof s !== 'object' || !s.company || !Array.isArray(s.employees)) throw new Error('Fichier de sauvegarde invalide.');
  return migrate(s);
}
