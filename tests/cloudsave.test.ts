import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { CloudSaveRepository } from '../src/store/cloudSave';
import { createGame } from '../src/engine/newGame';

function fakeDb() {
  const store = new Map<string, any>();
  const writes: string[] = [];
  const col = (path: string) => ({ doc: (id: string) => {
    const k = `${path}/${id}`;
    return {
      get: async () => ({ exists: store.has(k), data: () => store.get(k) }),
      set: async (d: any) => { const sz = JSON.stringify(d).length; if (sz > 256 * 1024) throw { code: 'invalid_argument' }; writes.push(k); store.set(k, JSON.parse(JSON.stringify(d))); },
      delete: async () => { store.delete(k); },
    };
  } });
  return { store, writes, db: { collection: col } };
}

describe('sauvegarde en ligne', () => {
  it('écrit, découpe et relit une grosse partie, puis la retrouve depuis un autre appareil', async () => {
    const f = fakeDb();
    (globalThis as any).window = { claude: { use: async (n: string) => n === 'db' ? f.db : { id: async () => 'u1' } } };
    const big = JSON.parse(readFileSync(new URL('./fixtures/midgame.json', import.meta.url), 'utf8'));
    const a = new CloudSaveRepository();
    await a.connect();
    expect(a.status).toBe('on');
    await a.saveNow('auto-42', big);
    expect([...f.store.keys()].some(k => k.endsWith('/s.auto-42'))).toBe(true);
    for (const [, v] of f.store) expect(JSON.stringify(v).length).toBeLessThan(256 * 1024);

    // nouvel appareil : stockage local vide
    const b = new CloudSaveRepository();
    (b as any).local = new (a.local.constructor as any)();
    (b.local as any).store = null;
    await b.connect();
    const list = await b.list();
    expect(list.map(m => m.slot)).toContain('auto-42');
    const s = await b.load('auto-42');
    expect(s?.company.name).toBe(big.company.name);
    expect(s?.day).toBe(big.day);
  });

  it('envoie en ligne les sauvegardes locales existantes à la première connexion', async () => {
    const f = fakeDb();
    (globalThis as any).window = { claude: { use: async (n: string) => n === 'db' ? f.db : { id: async () => 'u2' } } };
    const r = new CloudSaveRepository();
    (r.local as any).store = null;
    const g = createGame({ name: 'T', ceo: 'A B', slogan: '', logo: { initials: 'T', color: '#000', shape: 'circle' }, city: 'Paris', region: 'Île-de-France', country: 'France', sector: 'realestate', capital: 100000, difficulty: 'normal', premisesId: 3, seed: 3 } as any);
    await r.local.save('1', g);
    await r.connect();
    await new Promise(res => setTimeout(res, 50));
    expect(f.store.has('data/users/u2/s.1')).toBe(true);
  });
});
