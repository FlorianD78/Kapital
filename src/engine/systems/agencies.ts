// Agences : locaux, directeurs d'agence, équipes locales, recrutement autonome et rattachement des projets.
import type { ActionResult, ClientCompany, Employee, GameState, Level, Project, Site, SiteFormat, SitePolicy } from '../types';
import { book, chance, clamp, eur, monthIndex, notify, round, workdaysBetween } from '../core';
import { COMFORT_COST, DESK_COST } from '../data/premises';
import { ALL_ROLES, roleName } from '../data/sectors';

const LEVELS: Level[] = ['junior', 'confirmé', 'senior', 'expert'];
import { employeeById } from '../lookup';
import { can, gateMessage } from './progression';
import { isActive } from './projects';
import { WORKDAYS_PER_MONTH, capacityReport, monthlyOutput } from './capacity';
import { operatingCosts } from './finance';
import { launchCampaign } from './commercial';
import { SIZE_INFO } from '../data/sectors';
import { interviewCandidate, offerCandidate, recruitmentCost, rejectCandidate, startRecruitment } from './hr';

export const SITE_FORMATS: Record<SiteFormat, { label: string; maxDesks: number; rent: number; next: SiteFormat | null; upgradeCost: number }> = {
  bureau: { label: 'Bureau', maxDesks: 30, rent: 3500, next: 'agence', upgradeCost: 0 },
  agence: { label: 'Agence', maxDesks: 60, rent: 7500, next: 'pôle', upgradeCost: 90000 },
  pôle: { label: 'Pôle régional', maxDesks: 120, rent: 15000, next: null, upgradeCost: 220000 },
};

export function defaultSitePolicy(): SitePolicy {
  return { recruit: true, loadMax: 85, level: 'confirmé', channel: 'annonce', international: false, prospect: true, campaignBudget: 2500 };
}

/** Complète une agence issue d'une ancienne sauvegarde */
export function normalizeSite(x: Partial<Site> & { id: string }): Site {
  const site = x as Site;
  site.format ??= 'bureau';
  site.comfort ??= 2;
  site.policy = { ...defaultSitePolicy(), ...(site.policy ?? {}) };
  site.log ??= [];
  return site;
}

export const siteById = (s: GameState, id?: string | null) => (id ? s.sites.find(x => x.id === id) : undefined);
export const siteName = (s: GameState, id?: string | null) => { const x = siteById(s, id); return x ? `Agence de ${x.city}` : `Siège (${s.company.city})`; };
/** Salariés d'un établissement (null = siège) */
export function siteStaff(s: GameState, siteId: string | null) {
  return s.employees.filter(e => (e.siteId ?? null) === siteId);
}
export function director(s: GameState, site: Site) {
  const e = site.directorId ? employeeById(s, site.directorId) : undefined;
  return e && e.siteId === site.id ? e : undefined;
}
/** Le salarié dirige-t-il une agence ? */
export function directs(s: GameState, e: Employee) { return s.sites.find(x => x.directorId === e.id); }

function siteLog(site: Site, day: number, text: string) {
  site.log.unshift({ day, text });
  if (site.log.length > 30) site.log.length = 30;
}

// ── Locaux d'agence ──
export function addSiteDesks(s: GameState, siteId: string, n: number): ActionResult {
  const site = siteById(s, siteId); if (!site) return { ok: false, error: 'Agence introuvable.' };
  const max = SITE_FORMATS[site.format].maxDesks;
  if (n < 1) return { ok: false, error: 'Nombre de postes invalide.' };
  if (site.desks + n > max) return { ok: false, error: `Un ${SITE_FORMATS[site.format].label.toLowerCase()} accueille ${max} postes au plus. Agrandissez l'agence.` };
  const cost = round(n * DESK_COST * (1 + (s.it.equipment - 1) * 0.15));
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Matériel', `${n} poste(s) équipé(s) — agence de ${site.city}`);
  site.desks += n;
  return { ok: true, message: `Agence de ${site.city} : ${site.desks} postes.` };
}

export function siteComfortCost(site: Site) {
  return site.comfort >= 5 ? 0 : round(COMFORT_COST[site.comfort + 1] * Math.max(2, site.desks), 100);
}

export function upgradeSiteComfort(s: GameState, siteId: string): ActionResult {
  const site = siteById(s, siteId); if (!site) return { ok: false, error: 'Agence introuvable.' };
  if (site.comfort >= 5) return { ok: false, error: 'Confort maximal atteint.' };
  const cost = siteComfortCost(site);
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Matériel', `Aménagement de l'agence de ${site.city} (confort ${site.comfort + 1})`);
  site.comfort++;
  return { ok: true, message: `Agence de ${site.city} : confort ${site.comfort}/5.` };
}

export function siteRent(s: GameState, format: SiteFormat, international?: boolean) {
  return round(SITE_FORMATS[format].rent * (international ? 1.6 : 1) * s.market.costIndex, 100);
}

export function enlargeSite(s: GameState, siteId: string): ActionResult {
  const site = siteById(s, siteId); if (!site) return { ok: false, error: 'Agence introuvable.' };
  const next = SITE_FORMATS[site.format].next;
  if (!next) return { ok: false, error: 'Format maximal atteint.' };
  const cost = SITE_FORMATS[next].upgradeCost * (site.international ? 1.4 : 1);
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Investissements', `Agrandissement de l'agence de ${site.city}`);
  site.format = next;
  site.rent = siteRent(s, next, site.international);
  siteLog(site, s.day, `Agrandissement : ${SITE_FORMATS[next].label.toLowerCase()} (jusqu'à ${SITE_FORMATS[next].maxDesks} postes)`);
  return { ok: true, message: `L'agence de ${site.city} devient un ${SITE_FORMATS[next].label.toLowerCase()} : jusqu'à ${SITE_FORMATS[next].maxDesks} postes, loyer ${eur(site.rent)}/mois.` };
}

// ── Directeurs d'agence ──
export function appointDirector(s: GameState, siteId: string, empId: string): ActionResult {
  const site = siteById(s, siteId); if (!site) return { ok: false, error: 'Agence introuvable.' };
  if (!can(s, 'heads')) return { ok: false, error: gateMessage('heads') };
  const e = employeeById(s, empId);
  if (!e || e.isFounder) return { ok: false, error: 'Salarié introuvable.' };
  if (LEVELS.indexOf(e.level) < 1) return { ok: false, error: 'Un directeur d\'agence doit être au moins confirmé.' };
  if (e.isHead) return { ok: false, error: `${e.firstName} est responsable de département au siège : retirez-lui d'abord cette fonction.` };
  const other = directs(s, e);
  if (other && other.id !== site.id) return { ok: false, error: `${e.firstName} dirige déjà l'agence de ${other.city}.` };
  const prev = director(s, site);
  site.directorId = e.id;
  e.siteId = site.id;
  e.satisfaction = clamp(e.satisfaction + 8, 0, 100); e.motivation = clamp(e.motivation + 10, 0, 100);
  e.history.push({ day: s.day, text: `Nommé·e directeur·rice de l'agence de ${site.city}` });
  if (prev && prev.id !== e.id) prev.history.push({ day: s.day, text: `Fin de mandat à la direction de l'agence de ${site.city}` });
  siteLog(site, s.day, `${e.firstName} ${e.lastName} prend la direction de l'agence`);
  return { ok: true, message: `${e.firstName} ${e.lastName} dirige désormais l'agence de ${site.city}${e.managerTrained ? '' : ' (une formation au management l\'aidera)'}.` };
}

export function removeDirector(s: GameState, siteId: string): ActionResult {
  const site = siteById(s, siteId); if (!site?.directorId) return { ok: false, error: 'Pas de directeur.' };
  const e = employeeById(s, site.directorId);
  site.directorId = undefined;
  if (e) { e.history.push({ day: s.day, text: `Fin de mandat à la direction de l'agence de ${site.city}` }); siteLog(site, s.day, `${e.firstName} quitte la direction de l'agence`); }
  return { ok: true, message: 'Direction de l\'agence vacante.' };
}

export function setSitePolicy(s: GameState, siteId: string, patch: Partial<SitePolicy>): ActionResult {
  const site = siteById(s, siteId); if (!site) return { ok: false, error: 'Agence introuvable.' };
  if (patch.international && !s.internationalUnlocked) return { ok: false, error: 'Lancez d\'abord l\'expansion internationale.' };
  site.policy = { ...site.policy, ...patch };
  return { ok: true };
}

/** Effet de l'encadrement d'agence sur la satisfaction d'un salarié (0 au siège) */
export function siteSatisfaction(s: GameState, e: Employee) {
  const site = siteById(s, e.siteId);
  if (!site) return 0;
  const d = director(s, site);
  const staff = siteStaff(s, site.id).length;
  let t = (site.comfort - 3) * 6 - 2;                           // remplace le confort et les pièces du siège
  if (d && d.id !== e.id) t += d.managerTrained ? 3 : 1;
  else if (!d) t -= 3;                                            // agence livrée à elle-même
  if (staff > site.desks && !s.remoteWork) t -= 6;
  return t;
}

// ── Rattachement des clients et des projets ──
/** Agence la plus proche d'un client : même région, ou agence à l'étranger pour un client international */
export function siteForClient(s: GameState, c: Pick<ClientCompany, 'region' | 'international'>) {
  const local = s.sites.filter(x => !!x.international === !!c.international && (x.region === c.region || (c.international && !s.sites.some(y => y.international && y.region === c.region))));
  return local.find(x => x.directorId) ?? local[0];
}

/** Bonus d'intérêt des prospects proches d'une agence (présence locale) */
export function localPresence(s: GameState, c: Pick<ClientCompany, 'region' | 'international'>) {
  const site = siteForClient(s, c);
  return !site ? 0 : director(s, site) ? 6 : 3;
}

// ── Plan de charge d'une agence ──
export interface SiteNeed { role: string; name: string; staff: number; arriving: number; offers: number; needed: number; load: number }

export function siteNeeds(s: GameState, site: Site): SiteNeed[] {
  const projects = s.projects.filter(p => p.siteId === site.id && isActive(p));
  const staff = siteStaff(s, site.id).filter(e => !e.isFounder && ALL_ROLES[e.role]?.production);
  const roles = new Set<string>([...staff.map(e => e.role), ...projects.flatMap(p => Object.keys(p.work).filter(r => ALL_ROLES[r]?.production))]);
  const rep = capacityReport(s);
  const siteCampaigns = new Set(s.recruitments.filter(r => r.siteId === site.id).map(r => r.id));
  const out: SiteNeed[] = [];
  for (const role of roles) {
    let demand = 0;
    for (const p of projects) {
      const w = p.work[role]; if (!w) continue;
      if (p.recurring) { demand += w.total; continue; }
      const sub = p.subcontracts.filter(x => x.role === role).reduce((a, x) => a + Math.max(0, x.units - x.done), 0);
      demand += Math.max(0, w.total - w.done - sub) / Math.max(15, workdaysBetween(s.day, p.dueDay)) * WORKDAYS_PER_MONTH;
    }
    const mine = staff.filter(e => e.role === role);
    const present = mine.filter(e => e.status !== 'arrivée');
    const cap = mine.reduce((a, e) => a + monthlyOutput(s, e), 0);
    const rc = rep.roles.find(r => r.role === role);
    const perHead = mine.length ? cap / mine.length : rc && rc.staff ? rc.capacity / rc.staff : 130;
    const offers = s.candidates.filter(c => c.role === role && c.status === 'offre' && siteCampaigns.has(c.campaignId)).length;
    const needed = demand > 0 ? Math.max(1, Math.ceil(demand / (perHead * site.policy.loadMax / 100))) : 0;
    out.push({ role, name: ALL_ROLES[role]?.name ?? role, staff: present.length, arriving: mine.length - present.length, offers, needed, load: cap > 0 ? demand / cap : demand > 0 ? 9 : 0 });
  }
  // prospection locale : au moins un·e commercial·e sur place (le directeur compte s'il est commercial)
  if (site.policy.prospect && !roles.has('sales')) {
    const sales = siteStaff(s, site.id).filter(e => e.role === 'sales');
    const present = sales.filter(e => e.status !== 'arrivée');
    const offers = s.candidates.filter(c => c.role === 'sales' && c.status === 'offre' && siteCampaigns.has(c.campaignId)).length;
    out.push({ role: 'sales', name: ALL_ROLES.sales.name, staff: present.length, arriving: sales.length - present.length, offers, needed: 1, load: present.length ? 0.5 : 9 });
  }
  return out.sort((a, b) => (b.needed - b.staff - b.arriving) - (a.needed - a.staff - a.arriving));
}

/** Campagne de prospection de l'agence sur sa région, avec ses commerciaux libres */
function localProspection(s: GameState, site: Site): string | null {
  const p = site.policy;
  if (!p.prospect || p.campaignBudget < 300) return null;
  if (s.campaigns.some(c => c.endDay > s.day && c.territory === site.region && c.name.endsWith(site.city))) return null;
  const busy = new Set(s.campaigns.filter(c => c.endDay > s.day).flatMap(c => c.salesIds));
  const sales = siteStaff(s, site.id).filter(e => e.role === 'sales' && e.status === 'actif' && !busy.has(e.id));
  if (!sales.length || s.cash - p.campaignBudget < s.cashReserve) return null;
  const sizes = (['TPE', 'PME', 'ETI', 'GE'] as const).filter(z => SIZE_INFO[z].minTier <= s.tier);
  const res = launchCampaign(s, { name: `Prospection locale — ${site.city}`, targetSector: 'tous', territory: site.region, sizes: [...sizes], needType: 'tous', budget: p.campaignBudget, days: 10, salesIds: sales.map(e => e.id), quality: 'qualifié' });
  return res.ok ? `campagne de prospection locale (${eur(p.campaignBudget, true)})` : null;
}

// ── Pilotage quotidien par les directeurs ──
const dirThroughput = (d: Employee) => clamp(0.4 + d.skill / 200 + (d.managerTrained ? 0.1 : 0), 0.35, 0.95);

export function runAgencies(s: GameState) {
  for (const site of s.sites) {
    const d = director(s, site);
    if (!d) { if (site.directorId && !employeeById(s, site.directorId)) site.directorId = undefined; continue; }
    if (d.status !== 'actif') continue;
    const rate = dirThroughput(d);
    const items: string[] = [];
    const campaigns = new Set(s.recruitments.filter(r => r.siteId === site.id).map(r => r.id));
    const needs = siteNeeds(s, site);
    const made: Record<string, number> = {};   // offres faites pendant cette passe
    const deficit = (role: string) => { const n = needs.find(x => x.role === role); return n ? n.needed - n.staff - n.arriving - n.offers - (made[role] ?? 0) : 0; };
    const headcount = siteStaff(s, site.id).length + s.candidates.filter(c => c.status === 'offre' && campaigns.has(c.campaignId)).length;
    let roomLeft = site.desks - headcount;
    // 1. entretiens et offres sur ses propres campagnes
    for (const c of s.candidates.filter(c => campaigns.has(c.campaignId) && c.status === 'disponible')) {
      if (!c.interviewed) { if (deficit(c.role) > 0 && chance(s, rate)) interviewCandidate(s, c.id); continue; }
      if (deficit(c.role) <= 0 || roomLeft <= 0) { if (s.day - (c.interviewDay ?? s.day) > 3) rejectCandidate(s, c.id); continue; }
      const salary = round(c.expectedSalary * (1 + Math.min(0.06, 0.02 + (100 - d.skill) / 1500)), 100);
      const res = offerCandidate(s, c.id, salary);
      if (res.ok) { made[c.role] = (made[c.role] ?? 0) + 1; roomLeft--; items.push(`offre à ${c.firstName} ${c.lastName} (${roleName(c.role)}, ${eur(salary, true)})`); }
    }
    // 2. campagnes de recrutement pour l'équipe locale
    if (site.policy.recruit && roomLeft > 0) {
      for (const n of needs) {
        const gap = Math.min(deficit(n.role), roomLeft, 2);
        if (gap <= 0 || s.recruitments.some(r => r.siteId === site.id && r.role === n.role && r.endDay >= s.day)) continue;
        if (!chance(s, rate)) continue;
        const international = site.policy.international && s.internationalUnlocked;
        const cost = recruitmentCost(s, site.policy.channel, 15) * (international ? 1.6 : 1);
        if (s.cash - cost < s.cashReserve) { items.push(`recrutement ${roleName(n.role)} reporté (trésorerie)`); continue; }
        const res = startRecruitment(s, n.role, site.policy.level as Level, gap, site.policy.channel, 15, { siteId: site.id, international });
        if (res.ok) items.push(`recrutement de ${gap} ${roleName(n.role)}${international ? ' (international)' : ''} — équipe locale à ${Math.round(n.load * 100)} %`);
        else items.push(res.error.split('.')[0]);
      }
    } else if (site.policy.recruit && roomLeft <= 0 && needs.some(n => deficit(n.role) > 0) && !site.log.some(l => l.text.startsWith('Plus de poste') && s.day - l.day < 30)) {
      items.push(`Plus de poste libre (${site.desks}) : impossible de renforcer l'équipe`);
      notify(s, `Agence de ${site.city} : l'équipe est débordée mais tous les postes (${site.desks}) sont occupés. Ajoutez des postes ou agrandissez l'agence.`, 'alerte', 'stratégie');
    }
    const pr = localProspection(s, site); if (pr) items.push(pr);
    for (const t of items) siteLog(site, s.day, t);
  }
}

/** Projet rattaché à une agence ? (projets créés avant la mise à jour : siège) */
export function projectSite(s: GameState, p: Project) { return siteById(s, p.siteId); }

// ── Comptes par établissement et par filiale ──
/** Mois clos tenus par établissement (les mois antérieurs à cette version n'ont pas de détail). À la clôture, le mois qui se termine compte. */
export function closedMonths(s: GameState, includeCurrent = false) {
  const cur = monthIndex(s.day);
  return s.months.filter(m => m.bySite && (includeCurrent ? m.index <= cur : m.index < cur));
}

export interface EntityRow {
  key: string; name: string; kind: 'siège' | 'agence' | 'filiale';
  revenue: number; salaries: number; rent: number; purchases: number; overhead: number;
  transfer: number;          // mises à disposition de personnel entre établissements (net)
  result: number;            // contribution directe (établissement) ou résultat (filiale)
  margin: number;            // résultat / CA
  headcount: number; ownership?: number;
  series: { label: string; revenue: number; result: number }[];
  lastRevenue: number; lastResult: number;
}

/** Comptes des n derniers mois clos : contribution directe des établissements, frais de structure au siège, résultat des filiales */
export function entityReport(s: GameState, n = 12): { rows: EntityRow[]; total: { revenue: number; result: number }; months: number } {
  // mois clos tenus par établissement (les mois antérieurs à cette version n'ont pas de détail)
  const closed = closedMonths(s).slice(-n);
  const keys = ['hq', ...s.sites.map(x => x.id)];
  const rows: EntityRow[] = keys.map(k => {
    const site = k === 'hq' ? undefined : siteById(s, k);
    const series = closed.map(m => { const e = m.bySite?.[k]; const rev = e?.revenue ?? 0; return { label: m.label, revenue: rev, result: rev - (e ? e.salaries + e.rent + e.purchases + (e.transfer ?? 0) : 0) }; });
    const sum = (f: 'revenue' | 'salaries' | 'rent' | 'purchases' | 'transfer') => closed.reduce((a, m) => a + (m.bySite?.[k]?.[f] ?? 0), 0);
    const revenue = sum('revenue'), salaries = sum('salaries'), rent = sum('rent'), purchases = sum('purchases'), transfer = sum('transfer');
    const result = revenue - salaries - rent - purchases - transfer;
    return {
      key: k, name: site ? `Agence de ${site.city}` : `Siège (${s.company.city})`, kind: site ? 'agence' : 'siège',
      revenue, salaries, rent, purchases, transfer, overhead: 0, result, margin: revenue ? result / revenue : 0,
      headcount: siteStaff(s, site ? site.id : null).length, series,
      lastRevenue: series.at(-1)?.revenue ?? 0, lastResult: series.at(-1)?.result ?? 0,
    };
  });
  // frais de structure (marketing, informatique, énergie, impôts locaux…) : portés par le siège
  const costs = closed.reduce((a, m) => a + operatingCosts(m), 0);
  const direct = rows.reduce((a, r) => a + r.salaries + r.rent + r.purchases, 0);
  const hq = rows[0];
  hq.overhead = Math.max(0, costs - direct);
  hq.result -= hq.overhead; hq.margin = hq.revenue ? hq.result / hq.revenue : 0;
  for (const sub of s.subsidiaries) {
    const h = (sub.history ?? []).slice(-n);
    const revenue = h.reduce((a, x) => a + x.revenue, 0), result = h.reduce((a, x) => a + x.profit, 0);
    rows.push({
      key: sub.id, name: sub.name, kind: 'filiale', revenue, salaries: 0, rent: 0, purchases: 0, transfer: 0, overhead: 0, result,
      margin: revenue ? result / revenue : sub.margin, headcount: sub.headcount, ownership: sub.ownership,
      series: h.map(x => ({ label: String(x.index), revenue: x.revenue, result: x.profit })),
      lastRevenue: h.at(-1)?.revenue ?? 0, lastResult: h.at(-1)?.profit ?? 0,
    });
  }
  return { rows, total: { revenue: rows.reduce((a, r) => a + r.revenue, 0), result: rows.reduce((a, r) => a + r.result * (r.ownership ?? 1), 0) }, months: closed.length };
}

// ── Pilotage du groupe : alertes et classement ──
export interface GroupAlert { key: string; level: 'danger' | 'alerte' | 'info'; text: string; entity: string }

/** Résultats directs mensuels d'un établissement sur les mois clos détaillés */
function siteResults(s: GameState, key: string, includeCurrent = false) {
  return closedMonths(s, includeCurrent).map(m => {
    const e = m.bySite![key];
    return e ? e.revenue - e.salaries - e.rent - e.purchases - (e.transfer ?? 0) : 0;
  });
}

export function groupAlerts(s: GameState, atClose = false): GroupAlert[] {
  const out: GroupAlert[] = [];
  for (const site of s.sites) {
    const name = `Agence de ${site.city}`;
    const r = siteResults(s, site.id, atClose).slice(-3);
    if (r.length === 3 && r.every(x => x < 0)) out.push({ key: `ag-loss-${site.id}`, level: 'alerte', entity: name, text: `${name} : contribution négative 3 mois de suite (${eur(r.reduce((a, x) => a + x, 0), true)})` });
    const staff = siteStaff(s, site.id).length;
    if (!director(s, site) && staff > 0) out.push({ key: `ag-nodir-${site.id}`, level: 'alerte', entity: name, text: `${name} sans directeur (${staff} salarié${staff > 1 ? 's' : ''})` });
    if (staff > site.desks && !s.remoteWork) out.push({ key: `ag-full-${site.id}`, level: 'alerte', entity: name, text: `${name} : ${staff} salariés pour ${site.desks} postes` });
  }
  for (const sub of s.subsidiaries) {
    const h = (sub.history ?? []).slice(-3);
    if (h.length === 3 && h.every(x => x.profit < 0)) out.push({ key: `sub-loss-${sub.id}`, level: 'alerte', entity: sub.name, text: `${sub.name} : en perte 3 mois de suite (${eur(h.reduce((a, x) => a + x.profit, 0), true)})` });
    if (!sub.ceo) out.push({ key: `sub-noceo-${sub.id}`, level: 'info', entity: sub.name, text: `${sub.name} n'a pas de dirigeant nommé` });
  }
  return out;
}

/** Signale chaque nouvelle alerte de groupe une fois, à la clôture du mois */
export function checkGroupAlerts(s: GameState) {
  if (!s.sites.length && !s.subsidiaries.length) { s.groupAlertKeys = undefined; return; }
  const alerts = groupAlerts(s, true).filter(a => a.level !== 'info');
  const known = new Set(s.groupAlertKeys ?? []);
  for (const a of alerts) if (!known.has(a.key)) notify(s, a.text, 'alerte', 'stratégie');
  s.groupAlertKeys = alerts.map(a => a.key);
}

export interface EntityRank {
  key: string; name: string; kind: EntityRow['kind'];
  revenue: number; result: number; margin: number; growth: number | null; headcount: number; ownership?: number;
  revenuePerHead: number;
}

/** Classement des entités sur le dernier trimestre clos : marge, croissance du CA par rapport au trimestre précédent */
export function entityRanking(s: GameState): EntityRank[] {
  const q = entityReport(s, 3).rows;
  const six = entityReport(s, 6).rows;
  return q.map(r => {
    const ser = six.find(x => x.key === r.key)?.series ?? [];
    const last = ser.slice(-3).reduce((a, x) => a + x.revenue, 0), prev = ser.length >= 6 ? ser.slice(-6, -3).reduce((a, x) => a + x.revenue, 0) : 0;
    return {
      key: r.key, name: r.name, kind: r.kind, revenue: r.revenue, result: r.result, margin: r.margin, headcount: r.headcount, ownership: r.ownership,
      growth: prev > 0 ? last / prev - 1 : null, revenuePerHead: r.headcount ? r.revenue * 4 / r.headcount : 0,
    };
  }).sort((a, b) => b.margin - a.margin);
}
