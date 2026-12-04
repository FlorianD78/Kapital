// Calculs lourds mémorisés par état affiché. Chaque jour (ou action) publie une nouvelle racine d'état :
// la mémoire est donc valable le temps d'un rendu et partagée entre tous les composants qui l'affichent.
import type { GameState } from '../engine/types';
import { metrics as rawMetrics } from '../engine/systems/finance';
import { capacityReport as rawCapacity, staffingNeeds as rawNeeds } from '../engine/systems/capacity';
import { problems as rawProblems } from './selectors';

function memo<A extends unknown[], R>(fn: (s: GameState, ...a: A) => R) {
  const cache = new WeakMap<GameState, Map<string, R>>();
  return (s: GameState, ...a: A): R => {
    let m = cache.get(s);
    if (!m) { m = new Map(); cache.set(s, m); }
    const k = a.length ? JSON.stringify(a) : '';
    if (!m.has(k)) m.set(k, fn(s, ...a));
    return m.get(k)!;
  };
}

export const metrics = memo(rawMetrics);
export const capacityReport = memo(rawCapacity);
export const staffingNeeds = memo(rawNeeds);
export const problems = memo(rawProblems);
