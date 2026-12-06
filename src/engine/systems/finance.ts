import { companyById, invoiceById, projectById } from '../lookup';
// Moteur économique : facturation, encaissements, prêts, indicateurs, valorisation.
import type { ActionResult, GameState, Invoice, LedgerCategory, MonthRecord } from '../types';
import { book, chance, clamp, currentMonth, entityMonth, eur, gauss, notify, randRange, round, uid } from '../core';
import { PREMISES_MAP } from '../data/premises';
import { SECTOR_MAP } from '../data/sectors';
import { DIFFICULTY_INFO } from '../data/world';

export const EMPLOYER_CHARGES = 0.42;
const NON_PROFIT_CATS: LedgerCategory[] = ['Apport en capital', 'Emprunt', 'Remboursement emprunt', 'Investissements', 'Placements', 'Immobilier', 'Capital-risque', 'Dividendes', 'Rachat d\'actions'];
/** Recettes hors chiffre d'affaires qui entrent dans le résultat */
const OTHER_INCOME: LedgerCategory[] = ['Filiales', 'Autres recettes', 'Produits financiers', 'Plus-values', 'Loyers perçus'];

/** Valeur nette du patrimoine (placements + immeubles − crédits immobiliers + participations) */
export function investmentsValue(s: GameState) {
  const w = s.wealth;
  if (!w) return 0;
  return w.positions.reduce((a, p) => a + p.value, 0)
    + w.buildings.reduce((a, b) => a + b.value - b.loan, 0)
    + w.ventures.filter(v => v.status === 'active').reduce((a, v) => a + v.stake * v.postMoney, 0);
}
const REVENUE_CATS: LedgerCategory[] = ['Contrats', 'Prestations', 'Abonnements', 'Maintenance', 'Filiales', 'Autres recettes'];

// ── Facturation ──
export function issueInvoice(s: GameState, companyId: string, amount: number, label: string, terms: number, category: LedgerCategory = 'Contrats', projectId?: string): Invoice {
  const client = companyById(s, companyId)!;
  amount = round(amount, 1);
  const finStaff = s.employees.filter(e => e.role === 'finance' && e.status !== 'arrivée').length;
  const diff = DIFFICULTY_INFO[s.company.difficulty];
  const delay = Math.max(0, gauss(s, client.paymentDelay, client.paymentDelay * 0.5 + 2)) * (finStaff ? 0.7 : 1) * (s.market.crisisUntil > s.day ? 1.5 : 1);
  const unpaid = chance(s, client.unpaidRisk * (finStaff ? 0.6 : 1) * (s.market.crisisUntil > s.day ? 2 : 1));
  const inv: Invoice = {
    id: uid(s, 'f'), companyId, projectId, label, amount, issuedDay: s.day, dueDay: s.day + terms,
    expectedPayDay: unpaid ? 99999 : s.day + terms + Math.round(delay * (diff.payDelay > 1 ? 1.1 : 1)),
    paidAmount: 0, status: 'émise', reminders: 0,
  };
  s.invoices.push(inv);
  client.totalBilled += amount;
  // chiffre d'affaires = facturation (et non encaissement)
  const m = currentMonth(s);
  m.revenue += amount;
  entityMonth(s, projectId ? projectById(s, projectId)?.siteId : undefined).revenue += amount;
  s.stats.totalRevenue += amount;
  (inv as any).category = category;
  return inv;
}

export function processInvoices(s: GameState) {
  for (const inv of s.invoices) {
    if (inv.status === 'payée') continue;
    if (s.day >= inv.expectedPayDay) {
      const due = inv.amount - inv.paidAmount;
      book(s, due, ((inv as any).category ?? 'Contrats') as LedgerCategory, `Encaissement ${inv.label}`);
      inv.paidAmount = inv.amount; inv.paidDay = s.day; inv.status = 'payée';
      s.stats.totalCashIn += due;
      const late = s.day - inv.dueDay;
      if (late > 10) notify(s, `${clientName(s, inv.companyId)} a réglé avec ${late} jours de retard : ${eur(due)}`, 'info', 'finance');
      continue;
    }
    if (inv.status === 'recouvrement') continue;
    if (s.day > inv.dueDay && inv.status === 'émise') {
      inv.status = 'en retard';
    }
    if (inv.status === 'en retard' && s.day > inv.dueDay + 75 && inv.expectedPayDay >= 99999) {
      inv.status = 'impayée';
      notify(s, `Facture impayée : ${inv.label} (${eur(inv.amount - inv.paidAmount)}). Pensez au recouvrement.`, 'danger', 'finance', { view: 'finance' });
    }
  }
  if (s.invoices.length > 600) s.invoices = s.invoices.filter(i => i.status !== 'payée' || s.day - (i.paidDay ?? 0) < 400);
}

export function clientName(s: GameState, id: string) { return companyById(s, id)?.name ?? 'Client'; }

export function remindInvoice(s: GameState, invoiceId: string): ActionResult {
  const inv = invoiceById(s, invoiceId);
  if (!inv || inv.status === 'payée') return { ok: false, error: 'Facture introuvable ou déjà réglée.' };
  if (s.day <= inv.dueDay) return { ok: false, error: 'La facture n\'est pas encore échue.' };
  inv.reminders++;
  const client = companyById(s, inv.companyId)!;
  if (inv.expectedPayDay >= 99999) {
    if (chance(s, 0.25)) inv.expectedPayDay = s.day + Math.round(randRange(s, 5, 20));
  } else {
    inv.expectedPayDay = Math.max(s.day + 2, Math.round(inv.expectedPayDay - (inv.expectedPayDay - s.day) * 0.45));
  }
  client.satisfaction = client.satisfaction >= 0 ? Math.max(0, client.satisfaction - 1.5) : client.satisfaction;
  return { ok: true, message: `Relance envoyée à ${client.name}.` };
}

export function collectInvoice(s: GameState, invoiceId: string): ActionResult {
  const inv = invoiceById(s, invoiceId);
  if (!inv || (inv.status !== 'impayée' && inv.status !== 'en retard')) return { ok: false, error: 'Seules les factures en retard ou impayées peuvent être confiées au recouvrement.' };
  if (s.day < inv.dueDay + 30) return { ok: false, error: 'Recouvrement possible 30 jours après l\'échéance.' };
  const due = inv.amount - inv.paidAmount;
  const recovered = chance(s, 0.75) ? round(due * randRange(s, 0.6, 0.9)) : 0;
  inv.status = 'recouvrement';
  // l'organisme encaisse dans 30-60 jours et prend 15 %
  s.initiatives.push({ id: uid(s, 'i'), kind: 'recouvrement', label: `Recouvrement ${inv.label}`, startDay: s.day, endDay: s.day + Math.round(randRange(s, 30, 60)), cost: 0, params: { invoiceId, recovered: round(recovered * 0.85) }, done: false });
  const client = companyById(s, inv.companyId)!;
  client.satisfaction = 0; client.loyalty = 0; client.nextNeedDay = -1;
  return { ok: true, message: 'Dossier confié à un organisme de recouvrement (commission 15 %).' };
}

// ── Prêts ──
export function loanOffer(s: GameState, amount: number, months: number) {
  const m = metrics(s);
  const finHead = s.employees.some(e => e.role === 'finance' && e.isHead);
  const debtRatio = (m.debt + amount) / Math.max(1, m.revenue12 + s.company.initialCapital);
  const rate = clamp(0.038 + Math.max(0, debtRatio - 0.3) * 0.06 + (50 - s.reputation) / 1000 + (months > 36 ? 0.006 : 0) - (finHead ? 0.004 : 0) - (s.employees.some(e => e.role === 'finance') ? 0.003 : 0), 0.022, 0.14);
  const r = rate / 12;
  const monthly = round(amount * r / (1 - Math.pow(1 + r, -months)), 1);
  return { rate, monthly, max: maxLoan(s), debtRatio };
}

export function maxLoan(s: GameState) {
  const m = metrics(s);
  const capacity = Math.max(Math.min(60000, s.company.initialCapital * 1.2), m.revenue12 * 0.4 + Math.max(0, m.equity) * 0.5 + m.profit12 * 1.5);
  const tierCap = [80000, 400000, 3e6, 25e6, 250e6][s.tier];
  return Math.max(0, round(Math.min(capacity, tierCap) - m.debt, 1000));
}

export function takeLoan(s: GameState, amount: number, months: number): ActionResult {
  amount = round(amount, 1000);
  if (amount < 5000) return { ok: false, error: 'Montant minimum : 5 000 €.' };
  const max = maxLoan(s);
  if (amount > max) return { ok: false, error: `La banque refuse : capacité d'emprunt actuelle ${eur(max)}. Augmentez votre chiffre d'affaires ou vos fonds propres.` };
  if (s.reputation < 15) return { ok: false, error: 'La banque refuse : réputation trop faible.' };
  const o = loanOffer(s, amount, months);
  s.loans.push({ id: uid(s, 'l'), principal: amount, remaining: amount, rate: o.rate, months, monthsPaid: 0, monthly: o.monthly, startDay: s.day, label: `Prêt ${eur(amount, true)} sur ${months} mois` });
  book(s, amount, 'Emprunt', `Déblocage prêt ${months} mois`);
  return { ok: true, message: `Prêt accordé à ${(o.rate * 100).toFixed(2).replace('.', ',')} % — mensualité ${eur(o.monthly)}.` };
}

export function repayLoan(s: GameState, loanId: string): ActionResult {
  const l = s.loans.find(l => l.id === loanId);
  if (!l) return { ok: false, error: 'Prêt introuvable.' };
  const fee = round(l.remaining * 0.03);
  if (s.cash < l.remaining + fee) return { ok: false, error: `Trésorerie insuffisante (${eur(l.remaining + fee)} nécessaires, dont 3 % d'indemnité).` };
  book(s, -l.remaining, 'Remboursement emprunt', `Remboursement anticipé ${l.label}`);
  book(s, -fee, 'Intérêts d\'emprunt', 'Indemnité de remboursement anticipé');
  s.loans = s.loans.filter(x => x.id !== loanId);
  return { ok: true, message: 'Prêt remboursé par anticipation.' };
}

export function payLoans(s: GameState) {
  for (const l of s.loans) {
    const interest = round(l.remaining * l.rate / 12, 1);
    const principal = Math.min(l.remaining, l.monthly - interest);
    book(s, -interest, 'Intérêts d\'emprunt', `Intérêts ${l.label}`);
    book(s, -principal, 'Remboursement emprunt', `Échéance ${l.label}`);
    l.remaining = round(l.remaining - principal, 1); l.monthsPaid++;
  }
  s.loans = s.loans.filter(l => l.remaining > 1 && l.monthsPaid < l.months);
}

// ── Charges mensuelles ──
export function monthlyFixedCosts(s: GameState) {
  const p = PREMISES_MAP[s.premises.typeId];
  const heads = s.employees.length;
  const sector = SECTOR_MAP[s.company.sector];
  const ci = s.market.costIndex * DIFFICULTY_INFO[s.company.difficulty].cost;
  const costPlan = s.costPlanUntil > s.day ? 0.88 : 1;
  const rent = (s.premises.owned ? 0 : p.rent) * ci + s.sites.reduce((a, x) => a + x.rent, 0);
  const maintenance = s.premises.owned && p.price ? p.price * 0.0012 : 0;
  const utilities = (p.utilities + heads * 28) * sector.opexMult * ci * costPlan;
  const software = (heads * (38 + s.it.software * 22) + s.it.servers * 450 + s.it.security * 300 + s.it.automation * 400) * ci * costPlan;
  const misc = (150 + heads * 18) * sector.opexMult * ci * costPlan;
  const taxes = 60 + metrics(s, true).revenue12 * 0.0008;
  const budgets = s.budgets.marketing + s.budgets.formation + s.budgets.bienEtre + s.budgets.it + s.budgets.rd;
  return { rent, maintenance, utilities, software, misc, taxes, budgets, total: rent + maintenance + utilities + software + misc + taxes + budgets };
}

export function payMonthlyCosts(s: GameState) {
  const c = monthlyFixedCosts(s);
  book(s, -round(c.rent), 'Loyers', 'Loyers des locaux');
  for (const x of s.sites) entityMonth(s, x.id).rent += x.rent;
  entityMonth(s).rent += Math.max(0, round(c.rent) - s.sites.reduce((a, x) => a + x.rent, 0));
  book(s, -round(c.maintenance), 'Entretien', 'Entretien des locaux');
  book(s, -round(c.utilities), 'Électricité', 'Énergie et charges');
  book(s, -round(c.software), 'Logiciels', 'Abonnements logiciels et hébergement');
  book(s, -round(c.misc), 'Frais divers', 'Assurances, télécoms, fournitures');
  book(s, -round(c.taxes), 'Impôts et taxes', 'CFE et taxes locales');
  if (s.budgets.marketing) book(s, -s.budgets.marketing, 'Marketing', 'Budget marketing mensuel');
  if (s.budgets.formation) book(s, -s.budgets.formation, 'Formation', 'Budget formation continue');
  if (s.budgets.bienEtre) book(s, -s.budgets.bienEtre, 'Frais divers', 'Budget qualité de vie au travail');
  if (s.budgets.it) book(s, -s.budgets.it, 'Entretien', 'Maintenance informatique');
  if (s.budgets.rd) book(s, -s.budgets.rd, 'Investissements', 'Budget R&D');
}

export function paySalaries(s: GameState) {
  let gross = 0;
  for (const e of s.employees) { if (e.isFounder) { e.accrued = 0; continue; } gross += e.accrued; entityMonth(s, e.siteId).salaries += e.accrued; e.accrued = 0; }
  gross = round(gross);
  if (gross > 0) {
    book(s, -round(gross / (1 + EMPLOYER_CHARGES)), 'Salaires', 'Salaires du mois');
    book(s, -round(gross - gross / (1 + EMPLOYER_CHARGES)), 'Charges patronales', 'Cotisations patronales');
  }
}

export function yearlyTax(s: GameState, year: number) {
  const months = s.months.filter(m => 2027 + Math.floor(m.index / 12) === year);
  const profit = months.reduce((a, m) => a + m.profit, 0);
  if (profit <= 0) { notify(s, `Exercice ${year} clos avec un résultat de ${eur(profit)} : pas d'impôt sur les sociétés.`, 'info', 'finance'); return; }
  const low = Math.min(profit, 42500) * 0.15;
  const high = Math.max(0, profit - 42500) * (s.holding ? 0.22 : 0.25);
  const tax = round(low + high);
  book(s, -tax, 'Impôts et taxes', `Impôt sur les sociétés ${year}`);
  notify(s, `Exercice ${year} : bénéfice ${eur(profit)}, impôt sur les sociétés ${eur(tax)}.`, 'info', 'finance');
}

/** Charges d'exploitation d'un mois (hors capital, emprunts, investissements et résultat des filiales) */
export function operatingCosts(m: MonthRecord) {
  let costs = 0;
  for (const [cat, v] of Object.entries(m.byCategory) as [LedgerCategory, number][]) if (v < 0 && !NON_PROFIT_CATS.includes(cat) && cat !== 'Filiales') costs += -v;
  return costs;
}

export function closeMonth(s: GameState) {
  const m = currentMonth(s);
  let costs = 0;
  for (const [cat, v] of Object.entries(m.byCategory) as [LedgerCategory, number][]) {
    if (v < 0 && !NON_PROFIT_CATS.includes(cat)) costs += -v;
  }
  const otherRev = OTHER_INCOME.reduce((a, c) => a + Math.max(0, m.byCategory[c] ?? 0), 0);
  m.profit = round(m.revenue + otherRev - costs);
  m.cashEnd = s.cash; m.headcount = s.employees.length; m.reputation = s.reputation;
  if (s.sites.length) { entityMonth(s).headcount = 0; for (const x of s.sites) entityMonth(s, x.id).headcount = 0; for (const e of s.employees) entityMonth(s, e.siteId).headcount++; }
}

// ── Indicateurs (calculés à partir des vraies données) ──
export interface Metrics {
  revenue12: number; revenueMonth: number; revenuePrevMonth: number; consolidated12: number;
  profit12: number; profitMonth: number; costs12: number; payrollMonthly: number; fixedMonthly: number;
  burnMonthly: number; runwayDays: number; receivables: number; overdue: number; debt: number; equity: number;
  grossMargin: number; netMargin: number; variable12: number; valuation: number; growth: number; headcount: number;
  capacity: number; cashIn3: number;
}

export function metrics(s: GameState, light = false): Metrics {
  const last12 = s.months.slice(-12);
  const revenue12 = last12.reduce((a, m) => a + m.revenue, 0);
  const subs12 = last12.reduce((a, m) => a + (m.subsRevenue ?? 0), 0);
  const profit12 = last12.reduce((a, m) => a + m.profit, 0);
  const cur = s.months[s.months.length - 1];
  const prev = s.months[s.months.length - 2];
  const debt = s.loans.reduce((a, l) => a + l.remaining, 0);
  const receivables = s.invoices.filter(i => i.status !== 'payée').reduce((a, i) => a + i.amount - i.paidAmount, 0);
  const base = { revenue12, consolidated12: revenue12 + subs12, profit12, debt, receivables } as Metrics;
  if (light) return base;
  const payrollMonthly = s.employees.filter(e => !e.isFounder).reduce((a, e) => a + e.salary / 12 * (1 + EMPLOYER_CHARGES), 0);
  const fixed = monthlyFixedCosts(s).total + s.loans.reduce((a, l) => a + l.monthly, 0);
  const fixedMonthly = payrollMonthly + fixed;
  const recent = s.months.slice(-4, -1);
  const burn = recent.length ? recent.reduce((a, m) => a + m.cashOut, 0) / recent.length : fixedMonthly;
  const burnMonthly = Math.max(fixedMonthly, burn * 0.5 + fixedMonthly * 0.5);
  const variable12 = last12.reduce((a, m) => a - (m.byCategory['Matériaux'] ?? 0) - (m.byCategory['Sous-traitance'] ?? 0) - (m.byCategory['Prospection'] ?? 0), 0);
  const costs12 = last12.reduce((a, m) => a + Object.entries(m.byCategory).reduce((b, [k, v]) => b + (v! < 0 && !NON_PROFIT_CATS.includes(k as LedgerCategory) ? -v! : 0), 0), 0);
  const r3 = s.months.slice(-3).reduce((a, m) => a + m.revenue, 0);
  const p3 = s.months.slice(-6, -3).reduce((a, m) => a + m.revenue, 0);
  const growth = p3 > 0 ? r3 / p3 - 1 : 0;
  const wealthNet = investmentsValue(s);
  const equity = s.cash + receivables - debt + wealthNet + (s.premises.owned ? (PREMISES_MAP[s.premises.typeId].price ?? 0) : 0);
  const sector = SECTOR_MAP[s.company.sector];
  const revenueBased = revenue12 * sector.valuationMultiple * clamp(1 + growth, 0.6, 2);
  const profitBased = Math.max(0, profit12) * 9;
  const subsValue = s.subsidiaries.reduce((a, x) => a + (x.monthlyRevenue * 12 * SECTOR_MAP[x.sector].valuationMultiple + (x.cash ?? 0)) * x.ownership, 0);
  const offersValue = s.offers.reduce((a, o) => a + o.customers * o.price * 12 * 4, 0);
  const valuation = Math.max(s.cash - debt + wealthNet, (revenueBased * 0.6 + profitBased * 0.4) * (0.8 + s.reputation / 250) + subsValue + offersValue + s.cash - debt + wealthNet);
  return {
    ...base, revenueMonth: cur?.revenue ?? 0, revenuePrevMonth: prev?.revenue ?? 0, profitMonth: cur?.profit ?? 0, costs12,
    payrollMonthly, fixedMonthly, burnMonthly, runwayDays: burnMonthly > 0 ? Math.max(0, s.cash) / burnMonthly * 30 : 999,
    overdue: s.invoices.filter(i => i.status === 'en retard' || i.status === 'impayée').reduce((a, i) => a + i.amount - i.paidAmount, 0),
    equity, grossMargin: revenue12 > 0 ? (revenue12 - variable12) / revenue12 : 0, netMargin: revenue12 > 0 ? profit12 / revenue12 : 0,
    variable12, valuation: round(valuation, 1000), growth, headcount: s.employees.length, capacity: deskCapacity(s),
    cashIn3: s.months.slice(-3).reduce((a, m) => a + m.cashIn, 0),
  };
}

export function deskCapacity(s: GameState) {
  const base = s.premises.desks + s.sites.reduce((a, x) => a + x.desks, 0);
  return s.remoteWork ? Math.floor(base * 1.35) + 2 : base;
}

export function isRevenueCategory(c: LedgerCategory) { return REVENUE_CATS.includes(c); }
