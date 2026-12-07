// État centralisé : la partie (moteur) + l'état d'interface. Toute mutation passe par `act`.
import { create } from 'zustand';
import { produce, setAutoFreeze } from 'immer';
import type { ActionResult, GameState } from '../engine/types';
import { advanceDay } from '../engine/simulation';
import { createGame, type NewGameParams } from '../engine/newGame';
import { type SaveMeta, exportSave, importSave } from '../engine/save';
import { CloudSaveRepository, type CloudStatus } from './cloudSave';

/** Emplacement d'auto-sauvegarde propre à chaque partie (une nouvelle partie n'écrase plus l'ancienne) */
export const autoSlot = (g: GameState) => `auto-${g.seed}`;
import { resolveEvent } from '../engine/systems/events';
import { metrics } from '../engine/systems/finance';
import { eur } from '../engine/core';

setAutoFreeze(false);

export type View =
  | 'office' | 'dashboard' | 'direction' | 'commercial' | 'clients' | 'rh' | 'finance' | 'operations' | 'it' | 'accueil'
  | 'reunion' | 'strategie' | 'patrimoine' | 'groupe' | 'locaux' | 'calendrier' | 'repos' | 'stockage' | 'openspace';

export type Modal =
  | { type: 'campaign'; preset?: any } | { type: 'quote'; id: string } | { type: 'recruit'; preset?: any } | { type: 'employee'; id: string }
  | { type: 'project'; id: string } | { type: 'client'; id: string } | { type: 'prospect'; id: string } | { type: 'saves' } | { type: 'meeting'; meetingType: string }
  | { type: 'confirm'; title: string; text: string; onConfirm: () => void } | { type: 'help' };

export interface Toast { id: number; text: string; kind: 'ok' | 'err' | 'info' }

interface Store {
  game: GameState | null;
  view: View; tab?: string; focusId?: string;
  modals: Modal[];
  speed: 0 | 1 | 2 | 3;
  toasts: Toast[];
  saves: SaveMeta[];
  repo: CloudSaveRepository;
  cloud: CloudStatus;
  lastAutosave: number;
  // actions
  newGame: (p: NewGameParams) => void;
  quit: () => void;
  act: (fn: (s: GameState) => ActionResult | void, opts?: ActOpts) => ActionResult | undefined;
  tick: (n?: number) => void;
  setSpeed: (n: 0 | 1 | 2 | 3) => void;
  open: (view: View, tab?: string, focusId?: string) => void;
  pushModal: (m: Modal) => void;
  popModal: () => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  chooseEvent: (id: string, choice: number) => void;
  refreshSaves: () => Promise<void>;
  saveTo: (slot: string, now?: boolean) => Promise<void>;
  loadFrom: (slot: string) => Promise<boolean>;
  deleteSave: (slot: string) => Promise<void>;
  exportJSON: () => string | null;
  importJSON: (json: string) => boolean;
  markRead: () => void;
}

let toastId = 0;

export interface ActOpts { silent?: boolean; confirmed?: boolean; onOk?: () => void }

/** Une dépense mérite confirmation si elle pèse lourd sur la trésorerie ou réduit dangereusement l'autonomie */
export function spendWarning(before: GameState, after: GameState): string | null {
  const spent = before.cash - after.cash;
  if (spent < 1000) return null;
  const share = before.cash > 0 ? spent / before.cash : 1;
  const rBefore = metrics(before).runwayDays, rAfter = metrics(after).runwayDays;
  const reasons: string[] = [];
  if (share >= 0.25) reasons.push(`elle représente ${Math.round(share * 100)} % de votre trésorerie`);
  if (rAfter < 60 && rBefore >= 60) reasons.push(`votre autonomie passerait de ${Math.round(rBefore)} à ${Math.round(rAfter)} jours`);
  if (after.cash < 0 && before.cash >= 0) reasons.push('votre trésorerie deviendrait négative');
  if (!reasons.length) return null;
  return `Cette dépense de ${eur(spent)} est importante : ${reasons.join(', ')}. Trésorerie après l'opération : ${eur(after.cash)}. Confirmer ?`;
}

let lastAutosaveAt = 0;

/** Nouvelle racine d'état : mêmes objets, mais racine et collections de premier niveau neuves */
function freshRoot(g: GameState): GameState {
  const r: any = { ...g };
  for (const k of Object.keys(r)) {
    const v = r[k];
    if (Array.isArray(v)) r[k] = v.slice();
    else if (v && typeof v === 'object') r[k] = { ...v };
  }
  return r;
}

export const useGame = create<Store>((set, get) => ({
  game: null, view: 'office', modals: [], speed: 0, toasts: [], saves: [], repo: new CloudSaveRepository(), cloud: 'off', lastAutosave: 0,

  newGame: p => { const g = createGame(p); set({ game: g, view: 'office', modals: [], speed: 0, lastAutosave: 0 }); get().saveTo(autoSlot(g), true); },
  quit: () => { const g = get().game; if (g) get().saveTo(autoSlot(g), true); set({ game: null, speed: 0, modals: [], view: 'office' }); },

  act: (fn, opts) => {
    const g = get().game; if (!g) return;
    let result: ActionResult | undefined;
    const next = produce(g, draft => { const r = fn(draft as GameState); if (r) result = r; });
    // garde-fou : les grosses dépenses demandent confirmation avant d'être appliquées
    const r0 = result as ActionResult | undefined;
    if (!opts?.silent && !opts?.confirmed && r0?.ok) {
      const warn = spendWarning(g, next);
      if (warn) {
        get().pushModal({ type: 'confirm', title: 'Dépense importante', text: warn, onConfirm: () => { get().act(fn, { ...opts, confirmed: true }); } });
        return { ok: false, error: '' };
      }
    }
    set({ game: next });
    if (result?.ok) opts?.onOk?.();
    if (result && !opts?.silent) {
      if (result.ok && result.message) get().toast(result.message, 'ok');
      if (!result.ok && result.error) get().toast(result.error, 'err');
    }
    return result;
  },

  tick: (n = 1) => {
    const g = get().game; if (!g || g.gameOver) return;
    // la simulation travaille directement sur l'état (sans Immer : ~10x plus rapide), puis on publie une
    // nouvelle racine avec des collections copiées en surface pour que React voie le changement
    for (let i = 0; i < n; i++) { advanceDay(g); if (g.pendingEvents.length || g.gameOver) break; }
    const next = freshRoot(g);
    const patch: Partial<Store> = { game: next };
    if (next.pendingEvents.length || next.gameOver) patch.speed = 0;
    set(patch);
    // sauvegarde automatique : chaque semaine de jeu, et au plus toutes les 15 s en temps réel
    // (écrire 2-3 Mo dans le navigateur bloque l'écran quelques dizaines de ms)
    if (next.day - get().lastAutosave >= 7 && Date.now() - lastAutosaveAt >= 15_000) {
      lastAutosaveAt = Date.now(); set({ lastAutosave: next.day }); get().saveTo(autoSlot(next));
    }
  },

  setSpeed: n => {
    // mise en pause : on sauvegarde ce qui a été joué depuis la dernière sauvegarde automatique
    const g = get().game;
    if (n === 0 && get().speed !== 0 && g && g.day > get().lastAutosave) { lastAutosaveAt = Date.now(); set({ lastAutosave: g.day }); get().saveTo(autoSlot(g)); }
    set({ speed: n });
  },
  open: (view, tab, focusId) => set({ view, tab, focusId }),
  pushModal: m => set({ modals: [...get().modals, m] }),
  popModal: () => set({ modals: get().modals.slice(0, -1) }),
  toast: (text, kind = 'info') => {
    const id = ++toastId;
    set({ toasts: [...get().toasts.slice(-3), { id, text, kind }] });
    setTimeout(() => set({ toasts: get().toasts.filter(t => t.id !== id) }), kind === 'err' ? 6000 : 4200);
  },
  chooseEvent: (id, choice) => {
    let msg = '';
    get().act(s => { msg = resolveEvent(s, id, choice); }, { silent: true });
    if (msg) get().toast(msg, 'info');
  },
  refreshSaves: async () => set({ saves: await get().repo.list() }),
  saveTo: async (slot, now) => {
    const g = get().game; if (!g) return;
    const manual = now || !slot.startsWith('auto');
    await (manual ? get().repo.saveNow(slot, g) : get().repo.save(slot, g));
    await get().refreshSaves();
  },
  loadFrom: async slot => {
    const g = await get().repo.load(slot);
    if (!g) { get().toast('Sauvegarde introuvable ou corrompue.', 'err'); return false; }
    set({ game: g, view: 'office', modals: [], speed: 0, lastAutosave: g.day });
    return true;
  },
  deleteSave: async slot => { await get().repo.remove(slot); await get().refreshSaves(); },
  exportJSON: () => { const g = get().game; return g ? exportSave(g) : null; },
  importJSON: json => {
    try { const g = importSave(json); set({ game: g, view: 'office', modals: [], speed: 0, lastAutosave: g.day }); get().saveTo(autoSlot(g), true); return true; }
    catch (e) { get().toast((e as Error).message, 'err'); return false; }
  },
  markRead: () => get().act(s => { for (const n of s.notifications) n.read = true; }, { silent: true }),
}));

/** Raccourci : exécute une action moteur et affiche son résultat */
export const run = (fn: (s: GameState) => ActionResult | void, opts?: ActOpts) => useGame.getState().act(fn, opts);

// Sauvegarde en ligne : connexion au démarrage, envoi de la partie quand l'onglet passe en arrière-plan
{
  const repo = useGame.getState().repo;
  repo.onChange = () => { useGame.setState({ cloud: repo.status }); useGame.getState().refreshSaves(); };
  if (typeof window !== 'undefined') {
    setTimeout(() => repo.connect(), 0);
    document.addEventListener('visibilitychange', () => {
      const g = useGame.getState().game;
      if (document.visibilityState === 'hidden' && g) repo.saveNow(autoSlot(g), g);
    });
  }
}
