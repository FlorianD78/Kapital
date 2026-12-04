// Politique sociale : ce que fait la délégation RH pour garder les équipes motivées
// (révisions salariales, promotions, entretiens annuels, rétention, démissions, qualité de vie).
import type { Employee, GameState, SocialPolicy } from '../types';
import { chance, clamp, eur, notify, round, yearOf } from '../core';
import { marketSalary } from '../generators';
import { EMPLOYER_CHARGES } from './finance';
import { collectiveBonus, evaluate, promote, raiseSalary } from './hr';

export function defaultSocial(): SocialPolicy {
  return {
    enabled: true, raiseBudgetPct: 3, maxRaisePct: 8, autoPromote: true, reviews: true,
    counterOffers: true, counterMaxPct: 15, wellbeingPerHead: 40, moraleBonus: true,
    year: 0, spent: 0, lastMoraleBonus: -999,
  };
}

const PROMO_SKILL = [50, 66, 80];
const LEVELS = ['junior', 'confirmé', 'senior', 'expert'];

export const marketGap = (s: GameState, e: Employee) => e.salary / marketSalary(s, e.role, e.level, e.skill) - 1;
const staff = (s: GameState) => s.employees.filter(e => !e.isFounder && e.status !== 'arrivée');
const lastReview = (e: Employee) => e.history.filter(h => h.text.startsWith('Entretien annuel')).pop()?.day ?? e.hiredDay ?? -999;
export const promotable = (e: Employee) => LEVELS.indexOf(e.level) < 3 && e.skill >= PROMO_SKILL[LEVELS.indexOf(e.level)];

/** Indicateurs du climat social (affichés dans l'onglet RH) */
export function socialClimate(s: GameState) {
  const st = staff(s);
  const p = s.delegation.rh.social;
  const payroll = st.reduce((a, e) => a + e.salary, 0);
  const n = Math.max(1, st.length);
  return {
    headcount: st.length,
    satisfaction: st.reduce((a, e) => a + e.satisfaction, 0) / n,
    motivation: st.reduce((a, e) => a + e.motivation, 0) / n,
    atRisk: st.filter(e => e.satisfaction < 40).length,
    underpaid: st.filter(e => marketGap(s, e) < -0.08).length,
    noRaise: st.filter(e => s.day - e.lastRaiseDay > 365).length,
    promotable: st.filter(promotable).length,
    reviewsDue: st.filter(e => s.day - lastReview(e) > 365).length,
    payroll,
    budget: payroll * p.raiseBudgetPct / 100,
    spent: p.year === yearOf(s.day) ? p.spent : 0,
  };
}

/**
 * Passe quotidienne de la délégation RH. `rate` = capacité du responsable (0-1) : un responsable peu
 * compétent traite moins de dossiers par jour. Renvoie les lignes du journal de délégation.
 */
export function runSocial(s: GameState, rate: number): string[] {
  const p = s.delegation.rh.social;
  const out: string[] = [];
  if (!p.enabled) return out;
  const year = yearOf(s.day);
  if (p.year !== year) { p.year = year; p.spent = 0; }
  const st = staff(s);
  const payroll = st.reduce((a, e) => a + e.salary, 0);
  const budget = payroll * p.raiseBudgetPct / 100;
  const left = () => budget - p.spent;
  let actions = Math.max(1, Math.round(rate * (2 + st.length / 25)));   // dossiers traités aujourd'hui

  const grant = (e: Employee, pct: number, why: string) => {
    pct = Math.round(clamp(pct, 1, p.maxRaisePct));
    const cost = e.salary * pct / 100;
    if (cost > left()) return false;
    if (!raiseSalary(s, e.id, pct).ok) return false;
    p.spent += cost; actions--;
    out.push(`${e.firstName} +${pct} % (${why})`);
    return true;
  };

  // 1. rétention : salariés prêts à partir et sous-payés, du plus fragile au moins fragile
  for (const e of st.filter(e => e.status === 'actif' && e.satisfaction < 45 && marketGap(s, e) < -0.03 && s.day - e.lastRaiseDay > 60).sort((a, b) => a.satisfaction - b.satisfaction)) {
    if (actions <= 0) break;
    grant(e, -marketGap(s, e) * 100 + 2, 'rétention');
  }

  // 2. promotions dès que la compétence le permet (le salaire suit)
  if (p.autoPromote) {
    for (const e of st.filter(promotable).sort((a, b) => b.skill - a.skill)) {
      if (actions <= 0) break;
      const before = e.salary;
      const next = LEVELS[LEVELS.indexOf(e.level) + 1] as Employee['level'];
      const estimate = Math.max(e.salary * 1.08, marketSalary(s, e.role, next, e.skill) * 0.95) - e.salary;
      if (estimate > left() || !chance(s, rate)) continue;
      const lvl = e.level;
      if (promote(s, e.id).ok) {
        const cost = e.salary - before;
        p.spent += cost; actions--;
        out.push(`promotion de ${e.firstName} (${lvl} → ${e.level})`);
      }
    }
  }

  // 3. révision annuelle : personne ne reste plus d'un an sans augmentation (la satisfaction s'érode ensuite)
  for (const e of st.filter(e => s.day - e.lastRaiseDay > 365).sort((a, b) => marketGap(s, a) - marketGap(s, b))) {
    if (actions <= 0 || left() <= 0) break;
    const gap = marketGap(s, e);
    grant(e, gap < 0 ? -gap * 100 : 2, gap < 0 ? 'révision annuelle, rattrapage du marché' : 'révision annuelle');
  }

  // 4. entretiens annuels
  if (p.reviews) {
    for (const e of st.filter(e => e.status === 'actif' && s.day - lastReview(e) > 365)) {
      if (actions <= 0) break;
      if (chance(s, rate) && evaluate(s, e.id).ok) { actions--; out.push(`entretien annuel de ${e.firstName}`); }
    }
  }

  // 5. qualité de vie au travail : budget par salarié (ajusté quand l'effectif change de plus de 10 %)
  if (p.wellbeingPerHead > 0 && st.length) {
    const want = round(p.wellbeingPerHead * st.length, 100);
    if (Math.abs(s.budgets.bienEtre - want) > want * 0.1) {
      s.budgets.bienEtre = want;
      out.push(`budget qualité de vie ajusté à ${eur(want)}/mois`);
    }
  }

  // 6. moral en chute : prime collective (au plus une fois par semestre, si la trésorerie le permet)
  if (p.moraleBonus && st.length && s.day - p.lastMoraleBonus > 180) {
    const avg = st.reduce((a, e) => a + e.motivation, 0) / st.length;
    const each = round(Math.min(1500, payroll / st.length / 12 * 0.25), 50);
    const cost = each * st.length * (1 + EMPLOYER_CHARGES);
    if (avg < 45 && s.cash - cost > s.cashReserve * 1.5 && collectiveBonus(s, each).ok) {
      p.lastMoraleBonus = s.day;
      out.push(`prime collective de ${eur(each)} (moral moyen ${Math.round(avg)})`);
      notify(s, `RH (délégation) : le moral est bas (${Math.round(avg)}/100), prime collective de ${eur(each)} par salarié.`, 'info', 'rh');
    }
  }
  return out;
}

/**
 * Démission avec délégation RH active : le responsable décide seul.
 * Contre-proposition aux éléments clés (responsables, seniors, meilleurs du métier) si l'écart reste raisonnable.
 * Renvoie null si le joueur doit décider lui-même.
 */
export function handleResignation(s: GameState, e: Employee): { keep: boolean; pct: number } | null {
  const p = s.delegation.rh.social;
  if (!p.enabled || !p.counterOffers) return null;
  const peers = s.employees.filter(x => x.role === e.role && !x.isFounder);
  const rank = peers.filter(x => x.skill > e.skill).length / Math.max(1, peers.length);
  const key = e.isHead || LEVELS.indexOf(e.level) >= 2 || rank < 0.34;
  const pct = Math.round(clamp(-marketGap(s, e) * 100 + 8, 8, p.counterMaxPct));
  return { keep: key && pct <= p.counterMaxPct, pct };
}
