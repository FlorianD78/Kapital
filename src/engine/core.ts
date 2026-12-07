// Utilitaires du moteur : aléatoire déterministe, calendrier, identifiants, journal.
import type { GameState, LedgerCategory, Notification, DeptId } from './types';

// ── RNG déterministe (mulberry32) stocké dans l'état ──
export function rand(s: GameState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randRange = (s: GameState, a: number, b: number) => a + (b - a) * rand(s);
export const randInt = (s: GameState, a: number, b: number) => Math.floor(randRange(s, a, b + 1));
export const chance = (s: GameState, p: number) => rand(s) < p;
export function pick<T>(s: GameState, arr: readonly T[]): T { return arr[Math.floor(rand(s) * arr.length)]; }
export function weighted<T>(s: GameState, items: readonly [T, number][]): T {
  const total = items.reduce((a, [, w]) => a + Math.max(0, w), 0);
  let r = rand(s) * total;
  for (const [it, w] of items) { r -= Math.max(0, w); if (r <= 0) return it; }
  return items[items.length - 1][0];
}
export function gauss(s: GameState, mean: number, sd: number) {
  const u = Math.max(1e-9, rand(s)), v = rand(s);
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
export function poisson(s: GameState, lambda: number): number {
  if (lambda <= 0) return 0;
  if (lambda > 30) return Math.max(0, Math.round(gauss(s, lambda, Math.sqrt(lambda))));
  const L = Math.exp(-lambda); let k = 0, p = 1;
  do { k++; p *= rand(s); } while (p > L);
  return k - 1;
}
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const round = (v: number, step = 1) => Math.round(v / step) * step;

export function uid(s: GameState, prefix: string) { s.idCounter += 1; return `${prefix}${s.idCounter.toString(36)}`; }

// ── Calendrier : jour 0 = lundi 4 janvier 2027 ──
const EPOCH = Date.UTC(2027, 0, 4);
export function dateOf(day: number) { return new Date(EPOCH + day * 86400000); }
export const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const MONTHS_SHORT = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
export const DAYS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export function isWorkday(day: number) { const d = dateOf(day).getUTCDay(); return d !== 0 && d !== 6; }
export function monthIndex(day: number) { const d = dateOf(day); return (d.getUTCFullYear() - 2027) * 12 + d.getUTCMonth(); }
export function yearOf(day: number) { return dateOf(day).getUTCFullYear(); }
export function formatDate(day: number, withWeekday = false) {
  const d = dateOf(day);
  const base = `${d.getUTCDate()} ${MONTHS_FR[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return withWeekday ? `${DAYS_FR[d.getUTCDay()]} ${base}` : base;
}
export function shortDate(day: number) { const d = dateOf(day); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`; }
export function monthLabel(index: number) { return `${MONTHS_SHORT[index % 12]} ${2027 + Math.floor(index / 12)}`; }
/** Ajoute n jours ouvrés */
export function addWorkdays(day: number, n: number) { let d = day, k = 0; while (k < n) { d++; if (isWorkday(d)) k++; } return d; }
export function workdaysBetween(a: number, b: number) { let n = 0; for (let d = a + 1; d <= b; d++) if (isWorkday(d)) n++; return n; }

// ── Format ──
export function eur(v: number, compact = false) {
  if (compact) {
    const a = Math.abs(v);
    if (a >= 1e9) return `${(v / 1e9).toFixed(2).replace('.', ',')} Md€`;
    if (a >= 1e6) return `${(v / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace('.', ',')} M€`;
    if (a >= 1e4) return `${Math.round(v / 1e3)} k€`;
  }
  return `${Math.round(v).toLocaleString('fr-FR').replace(/ | /g, ' ')} €`;
}
export const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits).replace('.', ',')} %`;

// ── Journal financier ──
export function book(s: GameState, amount: number, category: LedgerCategory, label: string) {
  if (!amount) return;
  s.cash += amount;
  s.ledger.push({ day: s.day, amount, category, label });
  if (s.ledger.length > 1500) s.ledger.splice(0, s.ledger.length - 1200);
  const m = currentMonth(s);
  if (amount > 0) m.cashIn += amount; else m.cashOut += -amount;
  m.byCategory[category] = (m.byCategory[category] ?? 0) + amount;
}

/** Compte direct d'un établissement pour le mois en cours (« hq » = siège) */
export function entityMonth(s: GameState, siteId?: string | null) {
  const key = siteId && s.sites.some(x => x.id === siteId) ? siteId : 'hq';
  const m = currentMonth(s);
  m.bySite ??= {};
  return (m.bySite[key] ??= { revenue: 0, salaries: 0, rent: 0, purchases: 0, headcount: 0 });
}

export function currentMonth(s: GameState) {
  const idx = monthIndex(s.day);
  let m = s.months[s.months.length - 1];
  if (!m || m.index !== idx) {
    m = { index: idx, label: monthLabel(idx), revenue: 0, cashIn: 0, cashOut: 0, byCategory: {}, cashEnd: s.cash, headcount: 0, reputation: s.reputation, profit: 0, subsRevenue: 0 };
    s.months.push(m);
  }
  return m;
}

export function notify(s: GameState, text: string, kind: Notification['kind'] = 'info', dept?: Notification['dept'], link?: Notification['link']) {
  s.notifications.unshift({ id: uid(s, 'n'), day: s.day, text, kind, dept, read: false, link });
  if (s.notifications.length > 250) s.notifications.length = 250;
}

export const DEPT_LABEL: Record<DeptId, string> = {
  direction: 'Direction générale', commercial: 'Direction commerciale', rh: 'Ressources humaines',
  finance: 'Direction financière', operations: 'Opérations & projets', it: 'Informatique', accueil: 'Accueil', production: 'Production',
};
