// Sauvegarde en ligne : quand le jeu tourne comme artefact Claude, chaque sauvegarde est aussi
// écrite dans la base privée du joueur (capacité « db », sous data/users/<id>/), qui survit aux
// mises à jour du jeu, au vidage du navigateur et au changement d'appareil.
// Le stockage local reste utilisé comme cache et comme repli hors ligne.
import type { GameState } from '../engine/types';
import { LocalSaveRepository, type SaveMeta, type SaveRepository } from '../engine/save';
import { migrate } from '../engine/newGame';
import { formatDate } from '../engine/core';

type Doc = { get(): Promise<{ exists: boolean; data(): any }>; set(d: Record<string, unknown>): Promise<void>; delete(): Promise<void> };
type Col = { doc(id: string): Doc };
type DB = { collection(path: string): Col };

export type CloudStatus = 'off' | 'connecting' | 'on' | 'error';

const PART = 180_000; // caractères base64 par document (limite plateforme : 256 Kio)

async function gzip(text: string): Promise<{ enc: 'gz' | 'raw'; data: string }> {
  try {
    if (typeof CompressionStream === 'undefined') throw 0;
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    const buf = new Uint8Array(await new Response(stream).arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { enc: 'gz', data: btoa(bin) };
  } catch { return { enc: 'raw', data: text }; }
}
async function gunzip(enc: string, data: string): Promise<string> {
  if (enc !== 'gz') return data;
  const bin = atob(data);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}

function metaOf(slot: string, state: GameState, savedAt = Date.now()): SaveMeta {
  return { slot, company: state.company.name, day: state.day, dateLabel: formatDate(state.day), cash: state.cash, savedAt, tier: state.tier };
}

export class CloudSaveRepository implements SaveRepository {
  local = new LocalSaveRepository();
  status: CloudStatus = 'off';
  private col: Col | null = null;
  private cloudMetas: SaveMeta[] = [];
  private queue = new Map<string, GameState>();
  private flushing: Promise<void> | null = null;
  private lastWrite = new Map<string, number>();
  onChange: () => void = () => {};

  /** Branche la base en ligne si la page est hébergée comme artefact ; sinon reste en local. */
  async connect() {
    const host = (window as any).claude;
    if (!host?.use) return;
    this.status = 'connecting'; this.onChange();
    try {
      const timeout = new Promise<null>(r => setTimeout(() => r(null), 10_000));
      const [db, user] = await Promise.all([Promise.race([host.use('db'), timeout]), Promise.race([host.use('user'), timeout])]) as [DB | null, any];
      const id: string | null = user ? await user.id() : null;
      if (!db || !id) { this.status = 'off'; this.onChange(); return; }
      this.col = db.collection(`data/users/${id}`);
      const idx = await this.col.doc('index').get();
      this.cloudMetas = idx.exists ? (idx.data()?.saves ?? []) : [];
      this.status = 'on';
      // première connexion : on envoie en ligne les sauvegardes locales plus récentes
      for (const m of await this.local.list()) {
        const c = this.cloudMetas.find(x => x.slot === m.slot);
        if (!c || c.savedAt < m.savedAt) { const st = await this.local.load(m.slot); if (st) this.queue.set(m.slot, st); }
      }
      this.kick();
    } catch { this.status = 'error'; }
    this.onChange();
  }

  async list() {
    const map = new Map<string, SaveMeta>();
    for (const m of [...(await this.local.list()), ...this.cloudMetas]) {
      const cur = map.get(m.slot);
      if (!cur || cur.savedAt < m.savedAt) map.set(m.slot, m);
    }
    return [...map.values()].sort((a, b) => b.savedAt - a.savedAt);
  }

  async save(slot: string, state: GameState) {
    await this.local.save(slot, state);
    if (!this.col) return;
    this.queue.set(slot, state);
    // on garde la meta en ligne à jour tout de suite pour l'affichage
    this.cloudMetas = [...this.cloudMetas.filter(m => m.slot !== slot), metaOf(slot, state)];
    this.kick();
  }

  /** Force l'envoi immédiat (sauvegarde manuelle, retour au menu) */
  async saveNow(slot: string, state: GameState) {
    await this.local.save(slot, state);
    if (!this.col) return;
    this.queue.set(slot, state);
    this.lastWrite.delete(slot);
    await this.kick();
  }

  private kick(): Promise<void> {
    if (!this.flushing) this.flushing = this.flush().finally(() => { this.flushing = null; if (this.queue.size) setTimeout(() => this.kick(), 2000); });
    return this.flushing;
  }

  private async flush() {
    if (!this.col) return;
    for (const [slot, state] of [...this.queue]) {
      // l'auto-sauvegarde part au plus toutes les 20 s ; les autres immédiatement
      const last = this.lastWrite.get(slot) ?? 0;
      if (slot.startsWith('auto') && Date.now() - last < 20_000) continue;
      this.queue.delete(slot);
      try {
        await this.writeSlot(slot, state);
        this.lastWrite.set(slot, Date.now());
        if (this.status !== 'on') { this.status = 'on'; this.onChange(); }
      } catch {
        if (!this.queue.has(slot)) this.queue.set(slot, state);
        this.status = 'error'; this.onChange();
        return;
      }
    }
  }

  private async writeSlot(slot: string, state: GameState) {
    const col = this.col!;
    const { enc, data } = await gzip(JSON.stringify(state));
    const parts = Math.max(1, Math.ceil(data.length / PART));
    for (let i = 1; i < parts; i++) await col.doc(`s.${slot}.p${i}`).set({ z: data.slice(i * PART, (i + 1) * PART) });
    const meta = metaOf(slot, state);
    await col.doc(`s.${slot}`).set({ meta, enc, parts, z: data.slice(0, PART) });
    this.cloudMetas = [...this.cloudMetas.filter(m => m.slot !== slot), meta];
    await col.doc('index').set({ saves: this.cloudMetas });
  }

  private async readSlot(slot: string): Promise<{ meta: SaveMeta; state: GameState } | null> {
    if (!this.col) return null;
    const d = await this.col.doc(`s.${slot}`).get();
    if (!d.exists) return null;
    const body = d.data();
    let data: string = body.z ?? '';
    for (let i = 1; i < (body.parts ?? 1); i++) {
      const p = await this.col.doc(`s.${slot}.p${i}`).get();
      if (!p.exists) return null;
      data += p.data().z;
    }
    return { meta: body.meta, state: migrate(JSON.parse(await gunzip(body.enc, data))) };
  }

  async load(slot: string) {
    const localMeta = (await this.local.list()).find(m => m.slot === slot);
    const cloudMeta = this.cloudMetas.find(m => m.slot === slot);
    const pending = this.queue.get(slot);
    if (pending) return migrate(JSON.parse(JSON.stringify(pending)));
    if (cloudMeta && (!localMeta || cloudMeta.savedAt > localMeta.savedAt)) {
      try {
        const r = await this.readSlot(slot);
        if (r) { await this.local.save(slot, r.state); return r.state; }
      } catch { /* repli local */ }
    }
    return this.local.load(slot);
  }

  async remove(slot: string) {
    await this.local.remove(slot);
    this.queue.delete(slot);
    if (!this.col) return;
    this.cloudMetas = this.cloudMetas.filter(m => m.slot !== slot);
    try {
      const d = await this.col.doc(`s.${slot}`).get();
      const parts = d.exists ? d.data().parts ?? 1 : 1;
      await this.col.doc('index').set({ saves: this.cloudMetas });
      await this.col.doc(`s.${slot}`).delete();
      for (let i = 1; i < parts; i++) await this.col.doc(`s.${slot}.p${i}`).delete();
    } catch { /* ignore */ }
  }
}
