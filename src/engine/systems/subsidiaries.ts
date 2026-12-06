// Filiales pilotées : dirigeant, stratégie, remontée de dividendes, trésorerie propre, capital.
import type { ActionResult, Employee, GameState, SubCeo, SubStrategy, Subsidiary } from '../types';
import { book, clamp, eur, notify, randRange, round } from '../core';
import { SECTOR_MAP } from '../data/sectors';
import { FIRST_F, FIRST_M, LAST } from '../data/world';
import { employeeById } from '../lookup';
import { removeEmployee } from './hr';

export const SUB_STRATEGIES: Record<SubStrategy, { label: string; desc: string; growth: number; cap: number; drift: number }> = {
  croissance: { label: 'Croissance', desc: 'Conquête commerciale et recrutements : +4 pts de croissance annuelle, marge plafonnée à 14 %.', growth: 0.04, cap: 0.14, drift: 0 },
  équilibre: { label: 'Équilibre', desc: 'Développement régulier, marge jusqu\'à 25 %.', growth: 0, cap: 0.25, drift: 0 },
  rentabilité: { label: 'Rentabilité', desc: 'Maîtrise des coûts : −3 pts de croissance, marge jusqu\'à 30 % et qui progresse plus vite.', growth: -0.03, cap: 0.3, drift: 0.003 },
};

const subStrategy = (sub: Subsidiary) => SUB_STRATEGIES[sub.strategy ?? 'équilibre'];

/** Valeur d'entreprise de la filiale (100 %) : multiple sectoriel du CA, ajusté de la marge, plus sa trésorerie */
export function subValue(sub: Subsidiary) {
  return round(sub.monthlyRevenue * 12 * SECTOR_MAP[sub.sector].valuationMultiple * (1 + sub.margin * 2) + (sub.cash ?? 0), 1000);
}

/** Croissance annuelle effective : base + stratégie + dirigeant + réinvestissement de la trésorerie */
export function subGrowth(sub: Subsidiary) {
  const st = subStrategy(sub);
  const ceo = sub.ceo;
  const ceoBonus = ceo ? (ceo.skill - 50) / 500 + (ceo.style === (sub.strategy ?? 'équilibre') ? 0.015 : 0) : 0;
  const yearly = Math.max(1, sub.monthlyRevenue * 12);
  const reinvest = Math.min(0.05, Math.max(0, sub.cash ?? 0) / yearly * 0.25);
  return sub.growth + st.growth + ceoBonus + reinvest;
}

/** Mois d'une filiale : CA, résultat, remontée au groupe ; renvoie le CA */
export function subsidiaryMonth(s: GameState, sub: Subsidiary) {
  sub.integration = Math.min(100, sub.integration + 10);
  const integ = 0.85 + sub.integration / 700;
  const revenue = sub.monthlyRevenue * s.market.demand * integ;
  const profit = revenue * sub.margin - (sub.ceo ? sub.ceo.salary * 1.45 / 12 : 0);
  const payout = (sub.payoutPct ?? 100) / 100;
  if (profit >= 0) {
    const up = profit * payout;
    if (payout < 1) { sub.cash = (sub.cash ?? 0) + profit - up; sub.retained = (sub.retained ?? 0) + profit - up; }
    if (up) book(s, round(up * sub.ownership), 'Filiales', `${payout < 1 ? 'Dividende' : 'Résultat'} de ${sub.name}`);
  } else {
    // une perte est d'abord absorbée par la trésorerie de la filiale, le reste par le groupe
    const absorbed = Math.min(Math.max(0, sub.cash ?? 0), -profit);
    if (absorbed) { sub.cash = (sub.cash ?? 0) - absorbed; sub.retained = (sub.retained ?? 0) - absorbed; }
    const rest = -profit - absorbed;
    if (rest) book(s, -round(rest * sub.ownership), 'Filiales', `Résultat de ${sub.name}`);
  }
  sub.monthlyRevenue = round(sub.monthlyRevenue * (1 + subGrowth(sub) / 12 * (s.market.demand > 0.9 ? 1 : -0.5)), 100);
  const st = subStrategy(sub);
  const ceoDrift = sub.ceo ? (sub.ceo.skill - 50) / 20000 + (sub.ceo.style === 'rentabilité' && sub.strategy === 'rentabilité' ? 0.001 : 0) : 0;
  sub.margin = clamp(sub.margin + (sub.created ? 0.01 : 0.002) + st.drift + ceoDrift + randRange(s, -0.005, 0.005), -0.15, st.cap);
  sub.headcount = Math.max(5, Math.round(sub.monthlyRevenue / 11000));
  const idx = s.months[s.months.length - 1]?.index ?? 0;
  (sub.history ??= []).push({ index: idx, revenue: round(revenue), profit: round(profit), headcount: sub.headcount, margin: round(sub.margin, 0.001) });
  if (sub.history.length > 36) sub.history.splice(0, sub.history.length - 36);
  return revenue;
}

// ── Dirigeant de filiale ──
export interface CeoCandidate extends SubCeo { id: string; origin: string }

function hashRng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Profils proposés : 3 dirigeants externes (renouvelés chaque mois) et les cadres seniors du groupe */
export function ceoCandidates(s: GameState, sub: Subsidiary): CeoCandidate[] {
  const r = hashRng(`${sub.id}|${Math.floor(s.day / 30)}|${s.seed}`);
  const styles: SubStrategy[] = ['croissance', 'équilibre', 'rentabilité'];
  const scale = Math.sqrt(Math.max(1, sub.monthlyRevenue) / 150000);
  const ext: CeoCandidate[] = styles.map((style, i) => {
    const f = r() < 0.5;
    const first = (f ? FIRST_F : FIRST_M)[Math.floor(r() * (f ? FIRST_F : FIRST_M).length)];
    const last = LAST[Math.floor(r() * LAST.length)];
    const skill = Math.round(55 + r() * 35);
    const salary = round((45000 + skill * 800) * clamp(scale, 0.7, 3), 1000);
    return { id: `ext${i}`, name: `${first} ${last}`, skill, style, salary, since: s.day, origin: 'Externe (cabinet de chasse)' };
  });
  const internal: CeoCandidate[] = s.employees
    .filter(e => !e.isFounder && (e.level === 'senior' || e.level === 'expert') && !s.sites.some(x => x.directorId === e.id))
    .sort((a, b) => Number(!!b.managerTrained) - Number(!!a.managerTrained) || b.skill - a.skill)
    .slice(0, 5)
    .map(e => ({ id: e.id, name: `${e.firstName} ${e.lastName}`, skill: clamp(e.skill - (e.managerTrained ? 0 : 8) + (e.isHead ? 4 : 0), 30, 95), style: (e.role === 'sales' ? 'croissance' : e.role === 'finance' ? 'rentabilité' : 'équilibre') as SubStrategy, salary: round(e.salary * 1.25, 1000), since: s.day, internal: true, origin: `Interne : ${e.isHead ? 'responsable' : 'cadre'} du siège` }));
  return [...ext, ...internal];
}

export function appointSubCeo(s: GameState, subId: string, candId: string): ActionResult {
  const sub = s.subsidiaries.find(x => x.id === subId); if (!sub) return { ok: false, error: 'Filiale introuvable.' };
  const c = ceoCandidates(s, sub).find(x => x.id === candId); if (!c) return { ok: false, error: 'Profil introuvable.' };
  let e: Employee | undefined;
  if (c.internal) {
    e = employeeById(s, c.id); if (!e) return { ok: false, error: 'Salarié introuvable.' };
  } else {
    const fee = round(c.salary * 0.2, 100);
    if (s.cash < fee) return { ok: false, error: `Trésorerie insuffisante (honoraires de chasse : ${eur(fee)}).` };
    book(s, -fee, 'Recrutement', `Chasse du dirigeant de ${sub.name}`);
  }
  const prev = sub.ceo;
  sub.ceo = { name: c.name, skill: c.skill, style: c.style, salary: c.salary, since: s.day, internal: c.internal };
  if (e) { removeEmployee(s, e); notify(s, `${c.name} quitte le siège pour diriger ${sub.name}.`, 'info', 'stratégie'); }
  return { ok: true, message: `${c.name} dirige désormais ${sub.name}${prev ? ` (remplace ${prev.name})` : ''}.` };
}

export function removeSubCeo(s: GameState, subId: string): ActionResult {
  const sub = s.subsidiaries.find(x => x.id === subId); if (!sub?.ceo) return { ok: false, error: 'Pas de dirigeant.' };
  const cost = round(sub.ceo.salary * 0.5, 100);   // indemnités
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (indemnités : ${eur(cost)}).` };
  book(s, -cost, 'Frais divers', `Départ du dirigeant de ${sub.name}`);
  const name = sub.ceo.name; sub.ceo = undefined;
  return { ok: true, message: `${name} quitte la direction de ${sub.name} (${eur(cost)} d'indemnités).` };
}

export function setSubPolicy(s: GameState, subId: string, patch: { strategy?: SubStrategy; payoutPct?: number }): ActionResult {
  const sub = s.subsidiaries.find(x => x.id === subId); if (!sub) return { ok: false, error: 'Filiale introuvable.' };
  if (patch.strategy) sub.strategy = patch.strategy;
  if (patch.payoutPct !== undefined) sub.payoutPct = clamp(Math.round(patch.payoutPct), 0, 100);
  return { ok: true };
}

// ── Capital ──
export function injectCapital(s: GameState, subId: string, amount: number): ActionResult {
  const sub = s.subsidiaries.find(x => x.id === subId); if (!sub) return { ok: false, error: 'Filiale introuvable.' };
  amount = round(amount, 1000);
  if (amount < 10000) return { ok: false, error: 'Montant minimal : 10 000 €.' };
  if (s.cash - amount < s.cashReserve) return { ok: false, error: `La trésorerie passerait sous la réserve de sécurité (${eur(s.cashReserve)}).` };
  const v = subValue(sub);
  book(s, -amount, 'Investissements', `Augmentation de capital de ${sub.name}`);
  // les minoritaires ne suivent pas : la part du groupe augmente
  if (sub.ownership < 1) sub.ownership = clamp((sub.ownership * v + amount) / (v + amount), 0, 1);
  sub.cash = (sub.cash ?? 0) + amount;
  return { ok: true, message: `${eur(amount)} injectés dans ${sub.name} : trésorerie de la filiale ${eur(sub.cash)}, croissance ${Math.round(subGrowth(sub) * 100)} %/an${sub.ownership < 1 ? `, participation ${Math.round(sub.ownership * 100)} %` : ''}.` };
}

/** Ouvre le capital à un investisseur minoritaire (le groupe garde au moins 51 %) */
export function sellStake(s: GameState, subId: string, pct: number): ActionResult {
  const sub = s.subsidiaries.find(x => x.id === subId); if (!sub) return { ok: false, error: 'Filiale introuvable.' };
  pct = Math.round(pct * 100) / 100;
  if (pct <= 0) return { ok: false, error: 'Part invalide.' };
  if (sub.ownership - pct < 0.51 - 1e-9) return { ok: false, error: 'Le groupe doit garder au moins 51 % pour contrôler la filiale. Pour sortir entièrement, cédez-la.' };
  const price = round(subValue(sub) * pct * 0.95, 1000);   // décote de minorité
  book(s, price, 'Investissements', `Cession de ${Math.round(pct * 100)} % de ${sub.name}`);
  sub.ownership = Math.round((sub.ownership - pct) * 1000) / 1000;
  return { ok: true, message: `${Math.round(pct * 100)} % de ${sub.name} cédés pour ${eur(price)}. Participation du groupe : ${Math.round(sub.ownership * 100)} %.` };
}

export function buyMinority(s: GameState, subId: string): ActionResult {
  const sub = s.subsidiaries.find(x => x.id === subId); if (!sub) return { ok: false, error: 'Filiale introuvable.' };
  if (sub.ownership >= 1) return { ok: false, error: 'Le groupe détient déjà 100 %.' };
  const price = round(subValue(sub) * (1 - sub.ownership) * 1.1, 1000);   // prime de contrôle
  if (s.cash - price < s.cashReserve) return { ok: false, error: `Trésorerie insuffisante : ${eur(price)} nécessaires.` };
  book(s, -price, 'Investissements', `Rachat des minoritaires de ${sub.name}`);
  sub.ownership = 1;
  return { ok: true, message: `Le groupe détient 100 % de ${sub.name} (${eur(price)}).` };
}

/** Récupère la trésorerie excédentaire de la filiale (dividende exceptionnel) */
export function upstreamCash(s: GameState, subId: string): ActionResult {
  const sub = s.subsidiaries.find(x => x.id === subId); if (!sub) return { ok: false, error: 'Filiale introuvable.' };
  // seuls les résultats accumulés se distribuent (pas le capital injecté), et la filiale garde un mois de CA
  const amount = round(Math.min(Math.max(0, (sub.cash ?? 0) - sub.monthlyRevenue), Math.max(0, sub.retained ?? 0)), 1000);
  if (amount <= 0) return { ok: false, error: 'Rien à distribuer : la filiale garde un mois de CA, et seuls ses bénéfices mis en réserve peuvent remonter.' };
  sub.cash = (sub.cash ?? 0) - amount; sub.retained = (sub.retained ?? 0) - amount;
  book(s, round(amount * sub.ownership), 'Filiales', `Dividende exceptionnel de ${sub.name}`);
  return { ok: true, message: `${eur(amount * sub.ownership)} remontés de ${sub.name}.` };
}
