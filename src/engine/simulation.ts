// Moteur de simulation quotidienne : orchestre tous les systèmes, jour après jour.
import type { GameState } from './types';
import { clamp, currentMonth, eur, isWorkday, monthIndex, notify, yearOf } from './core';
import { closeMonth, metrics, payLoans, payMonthlyCosts, paySalaries, processInvoices, yearlyTax } from './systems/finance';
import { monthlyRecurring, workProjects } from './systems/projects';
import { dailyStaff } from './systems/hr';
import { dailyCommercial } from './systems/commercial';
import { rollEvents } from './systems/events';
import { checkObjectives, checkTier } from './systems/progression';
import { monthlySubsidiaries, processInitiatives } from './systems/strategy';
import { runDelegation } from './systems/delegation';
import { checkGroupAlerts, runAgencies } from './systems/agencies';
import { compactState } from './compact';
import { dailyWealth, monthlyWealth, yearlyWealth } from './systems/wealth';

export function advanceDay(s: GameState) {
  if (s.gameOver) return;
  const prevMonth = monthIndex(s.day);
  const prevYear = yearOf(s.day);
  // ── clôture du mois précédent (avant de changer de jour) ──
  const nextMonth = monthIndex(s.day + 1);
  if (nextMonth !== prevMonth) {
    paySalaries(s);
    payMonthlyCosts(s);
    payLoans(s);
    monthlyRecurring(s);
    monthlySubsidiaries(s);
    monthlyWealth(s);
    closeMonth(s);
    checkGroupAlerts(s);
    compactState(s);
    const m = s.months[s.months.length - 1];
    notify(s, `Clôture de ${m.label} : CA ${eur(m.revenue)}, résultat ${eur(m.profit)}, trésorerie ${eur(s.cash)}.`, m.profit >= 0 ? 'info' : 'alerte', 'finance', { view: 'finance' });
  }
  s.day += 1;
  currentMonth(s);
  if (yearOf(s.day) !== prevYear) { yearlyTax(s, prevYear); yearlyWealth(s, prevYear); }

  dailyStaff(s);
  runDelegation(s);
  if (s.sites.length && isWorkday(s.day)) runAgencies(s);
  workProjects(s);
  dailyCommercial(s);
  processInvoices(s);
  dailyWealth(s);
  processInitiatives(s);
  rollEvents(s);
  dailyMarket(s);
  checkObjectives(s);
  if (s.day % 7 === 0) checkTier(s);

  // trésorerie & faillite
  s.cashHistory.push({ day: s.day, cash: Math.round(s.cash) });
  if (s.cashHistory.length > 400) s.cashHistory.shift();
  s.stats.bestCash = Math.max(s.stats.bestCash, s.cash);
  const overdraft = 5000 + metrics(s, true).revenue12 * 0.05;
  if (s.cash < -overdraft) {
    s.stats.negativeCashDays++;
    if (s.stats.negativeCashDays === 1 || s.stats.negativeCashDays % 7 === 0)
      notify(s, `⚠️ Découvert dépassé (${eur(s.cash)}) depuis ${s.stats.negativeCashDays} jour(s). Au-delà de 30 jours, c'est la cessation de paiements.`, 'danger', 'finance', { view: 'finance' });
    if (s.stats.negativeCashDays >= 30) s.gameOver = { day: s.day, reason: 'Cessation de paiements : la trésorerie est restée sous le découvert autorisé pendant 30 jours.' };
  } else {
    s.stats.negativeCashDays = 0;
    if (s.cash < s.cashReserve && s.day % 7 === 0) notify(s, `Trésorerie (${eur(s.cash)}) sous la réserve de sécurité (${eur(s.cashReserve)}).`, 'alerte', 'finance');
  }
}

function dailyMarket(s: GameState) {
  // retour progressif à la normale de la conjoncture
  if (s.market.crisisUntil <= s.day) s.market.demand += (1 - s.market.demand) * 0.01;
  s.market.competition += (1 - s.market.competition) * 0.003;
  // réputation : oubli lent, marketing, stabilité financière
  const target = 30 + Math.min(10, s.budgets.marketing / 1500) + s.techBonus.reputation;
  if (s.reputation > target) s.reputation -= 0.004; else s.reputation += Math.min(0.02, s.budgets.marketing / 300000);
  if (s.cash < 0) s.reputation -= 0.03;
  s.reputation = clamp(s.reputation, 0, 100);
}

export function advanceDays(s: GameState, n: number, stopOnEvent = true) {
  for (let i = 0; i < n; i++) {
    advanceDay(s);
    if (s.gameOver) break;
    if (stopOnEvent && s.pendingEvents.length) break;
  }
}
