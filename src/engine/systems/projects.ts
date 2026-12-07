import { companyById, employeeById, projectById } from '../lookup';
// Moteur de production : vitesse, qualité, coûts, livraison et satisfaction client.
import type { ActionResult, Employee, GameState, Opportunity, Pace, Project } from '../types';
import { addWorkdays, book, chance, entityMonth, clamp, eur, isWorkday, notify, pick, rand, randInt, randRange, round, uid, workdaysBetween } from '../core';
import { ALL_ROLES, SECTOR_MAP, roleName } from '../data/sectors';
import { EMPLOYER_CHARGES, issueInvoice } from './finance';
import { idealTeamFor } from '../generators';
import { addReputation, gainXp } from './progression';
import { siteForClient } from './agencies';

export const BASE_OUTPUT = 5; // unités / jour pour un salarié compétent
/** Limites d'affectation : projets ponctuels et contrats récurrents sont comptés séparément */
export const MAX_MAIN_PROJECTS = 4;
export const MAX_RECURRING = 6;

export function isProductionRole(role: string) { return !!ALL_ROLES[role]?.production; }

export function hoursFactor(s: GameState) { return s.workHours === 45 ? 1.22 : s.workHours === 39 ? 1.1 : 1; }

export function equipmentFactor(s: GameState) {
  const it = s.it;
  let f = 0.92 + it.equipment * 0.04 + it.automation * 0.03 + it.software * 0.02 + it.servers * 0.01 + s.techBonus.speed;
  if (it.incidentUntil > s.day) f *= 0.55;
  return f;
}

// facteur d'organisation : identique pour tous les salariés d'une même journée, on le mémorise
type OrgKey = { day: number; n: number; b: number; m: number; p: string; d: number; si: number; r: boolean; f: number };
const orgCache = new WeakMap<GameState, OrgKey>();
export function orgFactor(s: GameState) {
  const c = orgCache.get(s);
  if (c && c.day === s.day && c.n === s.employees.length && c.b === s.orgBonusUntil && c.m === s.orgMalusUntil && c.p === s.priority
    && c.d === s.premises.desks && c.si === s.sites.length && c.r === s.remoteWork) return c.f;
  const f = computeOrgFactor(s);
  orgCache.set(s, { day: s.day, n: s.employees.length, b: s.orgBonusUntil, m: s.orgMalusUntil, p: s.priority, d: s.premises.desks, si: s.sites.length, r: s.remoteWork, f });
  return f;
}
function computeOrgFactor(s: GameState) {
  let f = 1;
  if (s.orgBonusUntil > s.day) f *= 1.05;
  if (s.orgMalusUntil > s.day) f *= 0.9;
  if (s.employees.some(e => e.isHead && e.role === 'pm')) f *= 1.03;
  if (s.priority === 'qualité') f *= 0.95;
  if (s.employees.length > s.premises.desks + s.sites.reduce((a, x) => a + x.desks, 0)) f *= s.remoteWork ? 0.97 : 0.85;
  return f;
}

/** Production brute d'un salarié sur une journée complète (avant partage entre projets) */
export function employeeOutput(s: GameState, e: Employee) {
  if (e.status !== 'actif') return 0;
  const skillF = 0.45 + 0.55 * e.skill / 70;
  const expF = clamp(0.85 + 0.15 * Math.min(e.experience, 10) / 5, 0.85, 1.15);
  const motF = 0.7 + 0.6 * e.motivation / 100;
  const fatF = e.fatigue > 50 ? 1 - (e.fatigue - 50) / 110 : 1;
  const digital = 0.95 + e.digital / 1000;
  return BASE_OUTPUT * skillF * expF * motF * fatF * e.productivity * digital * equipmentFactor(s) * hoursFactor(s) * orgFactor(s);
}

export function contributorQuality(e: Employee) {
  return 23 + e.skill * 0.5 + Math.min(e.experience, 15) * 1.2 + e.rigor * 0.15 + (e.motivation - 50) * 0.1 - Math.max(0, e.fatigue - 40) * 0.3 + e.digital * 0.02;
}

export function paceFactors(p: Pace) {
  return p === 'accéléré' ? { speed: 1.25, fatigue: 1.9, quality: -8 } : p === 'qualité' ? { speed: 0.85, fatigue: 0.9, quality: 8 } : { speed: 1, fatigue: 1, quality: 0 };
}

export function remaining(p: Project) {
  return Object.values(p.work).reduce((a, w) => a + Math.max(0, w.total - w.done), 0);
}
export function totalWork(p: Project) { return Object.values(p.work).reduce((a, w) => a + w.total, 0); }
export function progress(p: Project) {
  if (p.recurring) return p.recurring.monthsDone / p.recurring.months;
  const t = totalWork(p); return t ? 1 - remaining(p) / t : 1;
}
export function isActive(p: Project) { return ['à planifier', 'en cours', 'en retard', 'en difficulté', 'en attente'].includes(p.status); }

/** Part de temps d'un salarié sur chaque projet (pénalité de dispersion) */
export function shareFor(s: GameState, e: Employee, projectId?: string) {
  // un contrat récurrent dont le travail du mois est fait ne consomme plus de temps
  const active = e.assignments.map(id => projectById(s, id)).filter((p): p is Project => !!p && isActive(p) && !(p.recurring && remaining(p) <= 0.01));
  const k = active.length;
  if (!k) return 0;
  const penalty = 1 - 0.08 * (k - 1);
  if (!projectId) return (1 / k) * penalty;
  // répartition du temps pondérée par la priorité des projets (haute 3, normale 2, basse 1)
  const total = active.reduce((a, p) => a + p.priority, 0);
  const mine = active.find(p => p.id === projectId);
  return mine ? (mine.priority / total) * penalty : 0;
}

export interface WorkPlan {
  daily: number; quality: number; byRole: Record<string, number>; contributors: { id: string; units: number; quality: number; role: string }[];
  etaDay: number; ideal: number; teamPenalty: number;
}

/** Calcule la production d'une journée de travail pour un projet (sans l'appliquer) */
export function planDay(s: GameState, p: Project): WorkPlan {
  const pace = paceFactors(p.pace);
  const pm = p.pmId ? s.employees.find(e => e.id === p.pmId && e.status === 'actif') : undefined;
  const contributions: { e: Employee; units: number }[] = [];
  const rem: Record<string, number> = {};
  for (const [r, w] of Object.entries(p.work)) rem[r] = Math.max(0, w.total - w.done);
  for (const id of p.assigned) {
    const e = employeeById(s, id);
    if (!e || e.status !== 'actif') continue;
    const share = shareFor(s, e, p.id);
    if (!share) continue;
    contributions.push({ e, units: employeeOutput(s, e) * share });
  }
  // rendements décroissants au-delà de l'équipe idéale
  contributions.sort((a, b) => b.units - a.units);
  const ideal = p.recurring ? Math.max(1, Math.ceil(p.recurring.monthlyWork / 80)) : p.idealTeam;
  let teamPenalty = 1;
  contributions.forEach((c, i) => { if (i >= ideal) c.units *= Math.pow(0.6, i - ideal + 1); });
  if (contributions.length > 4 && !pm) teamPenalty *= 0.9;
  const pmBoost = pm ? 1.05 + pm.skill / 1000 : 1;
  const issuesMalus = p.issues.filter(i => i.untilDay > s.day).reduce((a, i) => a * (1 - i.speedMalus), 1);
  const diffF = 1.06 - 0.03 * p.difficulty;
  const mult = pace.speed * (1 - 0.05 * p.qaLevel) * (1 + 0.04 * p.tools) * teamPenalty * pmBoost * issuesMalus * diffF;
  const byRole: Record<string, number> = {};
  let daily = 0, qSum = 0;
  const qMods = pace.quality + p.qaLevel * 5 + (pm ? 6 + pm.skill / 20 : 0) + (s.it.equipment - 2) * 2 - (p.difficulty - 2) * 3
    - (p.issues.some(i => i.untilDay > s.day) ? 3 : 0) + s.techBonus.quality + (s.priority === 'qualité' ? 4 : 0);
  const out: WorkPlan['contributors'] = [];
  const give = (e: Employee, role: string, units: number, qFactor: number) => {
    if (units <= 0) return;
    rem[role] -= units;
    byRole[role] = (byRole[role] ?? 0) + units;
    const q = clamp(contributorQuality(e) * qFactor + qMods, 5, 100);
    daily += units; qSum += q * units;
    out.push({ id: e.id, units, quality: q, role });
  };
  // sous-traitance d'abord (elle réserve sa part du reste à faire)
  const scUnits: Record<string, number> = {};
  for (const sc of p.subcontracts) {
    if (sc.done >= sc.units) continue;
    const units = Math.min(sc.units - sc.done, Math.max(2, sc.units / 15), rem[sc.role] ?? 0);
    scUnits[sc.role] = (scUnits[sc.role] ?? 0) + units;
    rem[sc.role] = Math.max(0, (rem[sc.role] ?? 0) - units);
    byRole[sc.role] = (byRole[sc.role] ?? 0) + units; daily += units; qSum += sc.quality * units;
  }
  for (const c of contributions) {
    let amount = c.units * mult;
    const own = c.e.role;
    // 1) son propre métier
    if ((rem[own] ?? 0) > 0) { const g = Math.min(amount, rem[own]); give(c.e, own, g, 1); amount -= g; }
    // 2) polyvalence : le reste de son temps aide les autres métiers du projet
    const eff = c.e.isFounder ? 0.75 : 0.4;
    for (const r of Object.keys(rem).filter(r => rem[r] > 0.01).sort((a, b) => rem[b] - rem[a])) {
      if (amount <= 0.01) break;
      const g = Math.min(amount * eff, rem[r]);
      give(c.e, r, g, 0.9);
      amount -= g / eff;
    }
  }
  void scUnits;
  const quality = daily > 0 ? qSum / daily : 0;
  // estimation de fin
  const left = p.recurring ? 0 : remaining(p);
  const etaDay = daily > 0 ? addWorkdays(s.day, Math.ceil(left / daily)) : 99999;
  return { daily, quality, byRole, contributors: out, etaDay, ideal, teamPenalty };
}

export function estimatedQuality(p: Project, plan?: WorkPlan) {
  if (p.qWeight > 0) return p.qSum / p.qWeight;
  return plan?.quality ?? 0;
}

/** Avancement quotidien de tous les projets */
export function workProjects(s: GameState) {
  const workday = isWorkday(s.day);
  const sector = SECTOR_MAP[s.company.sector];
  const hasStorage = s.premises.rooms.some(r => r.type === 'stockage');
  const storageMult = sector.storage ? (hasStorage ? 0.93 : 1.06) : 1;
  for (const p of s.projects) {
    if (!isActive(p)) continue;
    if (workday) {
      const plan = planDay(s, p);
      // coût du personnel imputé
      for (const id of p.assigned) {
        const e = employeeById(s, id);
        if (!e || e.isFounder || e.status !== 'actif') continue;
        const cost = e.salary * (1 + EMPLOYER_CHARGES) / 253 * shareFor(s, e, p.id);
        p.costs.labor += cost;
        // salarié d'un autre établissement : son coût est refacturé à l'établissement du projet
        if (s.sites.length && (e.siteId ?? '') !== (p.siteId ?? '')) {
          const to = entityMonth(s, p.siteId), from = entityMonth(s, e.siteId);
          if (to !== from) { to.transfer = (to.transfer ?? 0) + cost; from.transfer = (from.transfer ?? 0) - cost; }
        }
      }
      if (plan.daily > 0) {
        // pression des délais
        const pressure = !p.recurring && plan.etaDay > p.dueDay ? -5 : 0;
        for (const c of plan.contributors) {
          const w = p.work[c.role] ?? (p.work[c.role] = { total: 0, done: 0 });
          const add = p.recurring ? Math.min(c.units, Math.max(0, w.total - w.done)) : c.units;
          w.done = Math.min(w.total, w.done + add);
          p.qSum += (c.quality + pressure) * add; p.qWeight += add;
          if (p.recurring) p.recurring.monthDone += add;
          // apprentissage par la pratique
          const e = employeeById(s, c.id)!;
          if (e.skill < 92) e.skill = Math.min(95, e.skill + 0.02 * (1 + p.difficulty / 5));
        }
        for (const sc of p.subcontracts) {
          if (sc.done >= sc.units) continue;
          const units = Math.min(sc.units - sc.done, Math.max(2, sc.units / 15));
          sc.done += units;
          const w = p.work[sc.role];
          if (w) w.done = Math.min(w.total, w.done + units);
          p.qSum += sc.quality * units; p.qWeight += units;
          if (p.recurring) p.recurring.monthDone += units;
        }
        // matériaux consommés au prorata de l'avancement
        if (p.materialsRate > 0 && !p.recurring) {
          const t = totalWork(p);
          const mat = p.contractAmount * p.materialsRate * (plan.daily / t) * storageMult;
          p.costs.materials += mat;
          book(s, -round(mat), 'Matériaux', `Achats ${p.name}`);
          entityMonth(s, p.siteId).purchases += round(mat);
        }
        p.dailyLog.push({ day: s.day, units: round(plan.daily, 0.1), quality: round(plan.quality, 0.1) });
        if (p.dailyLog.length > 60) p.dailyLog.shift();
        // facturation intermédiaire
        if (!p.recurring && p.quote.options.includes('jalons') && !p.invoicedMilestone && progress(p) >= 0.5) {
          p.invoicedMilestone = true;
          issueInvoice(s, p.companyId, p.contractAmount * 0.3, `Jalon 50 % — ${p.name}`, p.quote.paymentTerms, 'Contrats', p.id);
          notify(s, `Jalon atteint sur « ${p.name} » : facture intermédiaire émise.`, 'succès', 'projets');
        }
      }
      if (!p.recurring && remaining(p) <= 0.01) {
        p.status = 'en validation';
        p.validationDay = addWorkdays(s.day, 1 + p.qaLevel);
        notify(s, `« ${p.name} » est terminé : recette interne en cours avant livraison.`, 'succès', 'projets', { view: 'operations', id: p.id });
        continue;
      }
    }
    updateStatus(s, p);
  }
  // auto-livraison si le joueur tarde
  for (const p of s.projects) {
    if (p.status === 'en validation' && p.validationDay !== undefined && s.day >= p.validationDay + 7) deliverProject(s, p.id, true);
  }
}

export function updateStatus(s: GameState, p: Project) {
  if (!isActive(p)) return;
  if (p.recurring) { p.status = p.assigned.length || p.subcontracts.some(x => x.done < x.units) ? 'en cours' : 'en attente'; return; }
  const plan = planDay(s, p);
  if (s.day > p.dueDay) p.status = 'en retard';
  else if (!p.assigned.length && !p.subcontracts.some(x => x.done < x.units)) p.status = p.startDay === s.day ? 'à planifier' : (progress(p) > 0 ? 'en attente' : 'à planifier');
  else if (plan.etaDay > p.dueDay + 3) p.status = 'en difficulté';
  else p.status = 'en cours';
}

// ── Création depuis un contrat signé ──
export function createProjectFromOpportunity(s: GameState, o: Opportunity): Project {
  const q = o.quote!;
  const client = companyById(s, o.companyId)!;
  const n = o.need;
  const work: Project['work'] = {};
  const base = n.recurring ? n.recurring.monthlyWork : n.work;
  for (const [r, w] of Object.entries(n.mix)) work[r] = { total: round(base * w, 0.1), done: 0 };
  const p: Project = {
    id: uid(s, 'p'), name: `${n.name} — ${client.name}`, companyId: client.id, opportunityId: o.id,
    description: n.description, type: n.type, contractAmount: q.price, estimatedCost: estimateCost(s, n.work, n.mix, q.price * n.materialsRate),
    startDay: s.day, dueDay: s.day + q.days, difficulty: n.difficulty, work, qSum: 0, qWeight: 0, assigned: [], pace: 'normal', priority: 2,
    qaLevel: q.options.includes('qualité premium') ? 1 : 0, tools: 0, subcontracts: [], costs: { labor: 0, materials: 0, subcontract: 0, other: 0 },
    siteId: siteForClient(s, client)?.id,
    status: 'à planifier', quote: q, penalties: 0, issues: [], materialsRate: n.materialsRate, dailyLog: [], idealTeam: idealTeamFor(n.work), invoicedMilestone: false,
    recurring: n.recurring ? { ...n.recurring, monthlyFee: round(q.price / n.recurring.months), monthIndex: 0, monthDone: 0, monthsDone: 0, scoreSum: 0 } : undefined,
  };
  s.projects.push(p);
  client.contracts.push(p.id);
  if (!client.isClient) { client.isClient = true; }
  if (!n.recurring && q.depositPct > 0) {
    issueInvoice(s, client.id, q.price * q.depositPct / 100, `Acompte ${q.depositPct} % — ${p.name}`, 15, 'Contrats', p.id);
  }
  return p;
}

/** Coût de revient estimé : main-d'œuvre moyenne + achats */
export function estimateCost(s: GameState, work: number, mix: Record<string, number>, materials: number) {
  let labor = 0;
  for (const [r, w] of Object.entries(mix)) {
    const staff = s.employees.filter(e => e.role === r && !e.isFounder);
    const salary = staff.length ? staff.reduce((a, e) => a + e.salary, 0) / staff.length : (ALL_ROLES[r]?.salary ?? 40000);
    const avgOut = staff.length ? staff.reduce((a, e) => a + employeeOutput(s, { ...e, status: 'actif' }), 0) / staff.length : BASE_OUTPUT * 0.9;
    labor += work * w / Math.max(1, avgOut) * salary * (1 + EMPLOYER_CHARGES) / 253;
  }
  return round(labor + materials);
}

// ── Actions joueur sur les projets ──
export function assignEmployee(s: GameState, projectId: string, employeeId: string): ActionResult {
  const p = projectById(s, projectId);
  const e = employeeById(s, employeeId);
  if (!p || !e) return { ok: false, error: 'Projet ou salarié introuvable.' };
  if (!isActive(p)) return { ok: false, error: 'Ce projet n\'accepte plus d\'affectations.' };
  if (p.assigned.includes(e.id)) return { ok: false, error: 'Déjà affecté.' };
  const act = e.assignments.map(id => projectById(s, id)).filter((x): x is Project => !!x && isActive(x));
  if (p.recurring && act.filter(x => x.recurring).length >= MAX_RECURRING) return { ok: false, error: `${e.firstName} gère déjà ${MAX_RECURRING} contrats récurrents (maximum).` };
  if (!p.recurring && act.filter(x => !x.recurring).length >= MAX_MAIN_PROJECTS) return { ok: false, error: `${e.firstName} est déjà sur ${MAX_MAIN_PROJECTS} projets ponctuels : son temps est saturé.` };
  if (!isProductionRole(e.role) && !e.isFounder) return { ok: false, error: `${roleName(e.role)} n'est pas un métier de production. Nommez-le chef de projet à la place.` };
  p.assigned.push(e.id); e.assignments.push(p.id);
  e.history.push({ day: s.day, text: `Affecté à ${p.name}` });
  if (p.status === 'à planifier' || p.status === 'en attente') { p.status = 'en cours'; if (progress(p) === 0) p.startDay = s.day; }
  updateStatus(s, p);
  const mismatch = !p.work[e.role] && !e.isFounder;
  return { ok: true, message: mismatch ? `${e.firstName} est affecté·e mais son métier ne correspond pas aux besoins du projet (efficacité 40 %).` : `${e.firstName} ${e.lastName} affecté·e au projet.` };
}

export function unassignEmployee(s: GameState, projectId: string, employeeId: string): ActionResult {
  const p = projectById(s, projectId);
  const e = employeeById(s, employeeId);
  if (!p || !e) return { ok: false, error: 'Introuvable.' };
  p.assigned = p.assigned.filter(x => x !== employeeId);
  e.assignments = e.assignments.filter(x => x !== projectId);
  updateStatus(s, p);
  return { ok: true, message: `${e.firstName} retiré·e du projet.` };
}

export function setProjectManager(s: GameState, projectId: string, employeeId: string | null): ActionResult {
  const p = projectById(s, projectId);
  if (!p) return { ok: false, error: 'Projet introuvable.' };
  if (employeeId === null) { p.pmId = undefined; return { ok: true }; }
  const e = employeeById(s, employeeId);
  if (!e) return { ok: false, error: 'Salarié introuvable.' };
  if (e.role !== 'pm' && !e.isFounder && e.level !== 'senior' && e.level !== 'expert') return { ok: false, error: 'Un chef de projet doit être Chef·fe de projet, le dirigeant ou un profil senior.' };
  const load = s.projects.filter(x => x.pmId === e.id && isActive(x)).length;
  if (load >= (e.role === 'pm' ? 4 : 1)) return { ok: false, error: `${e.firstName} encadre déjà ${load} projet(s).` };
  p.pmId = e.id;
  return { ok: true, message: `${e.firstName} ${e.lastName} pilote désormais le projet (+qualité, +coordination).` };
}

export function setPace(s: GameState, projectId: string, pace: Pace): ActionResult {
  const p = projectById(s, projectId);
  if (!p) return { ok: false, error: 'Projet introuvable.' };
  p.pace = pace; updateStatus(s, p);
  return { ok: true, message: pace === 'accéléré' ? 'Rythme accéléré : +25 % de vitesse, fatigue et défauts en hausse.' : pace === 'qualité' ? 'Priorité qualité : −15 % de vitesse, qualité renforcée.' : 'Rythme normal.' };
}

export function setPriority(s: GameState, projectId: string, priority: 1 | 2 | 3): ActionResult {
  const p = projectById(s, projectId);
  if (!p) return { ok: false, error: 'Projet introuvable.' };
  p.priority = priority; return { ok: true };
}

export function setQA(s: GameState, projectId: string, level: number): ActionResult {
  const p = projectById(s, projectId);
  if (!p) return { ok: false, error: 'Projet introuvable.' };
  p.qaLevel = clamp(level, 0, 2);
  return { ok: true, message: `Contrôles qualité niveau ${p.qaLevel} (+${p.qaLevel * 5} qualité, −${p.qaLevel * 5} % de vitesse).` };
}

export function addTools(s: GameState, projectId: string): ActionResult {
  const p = projectById(s, projectId);
  if (!p || !isActive(p)) return { ok: false, error: 'Projet introuvable.' };
  if (p.tools >= 3) return { ok: false, error: 'Ressources déjà au maximum.' };
  const cost = round(Math.max(800, p.contractAmount * 0.02), 100);
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Matériel', `Ressources supplémentaires ${p.name}`);
  p.tools++; p.costs.other += cost;
  return { ok: true, message: `Ressources ajoutées (${eur(cost)}) : +4 % de vitesse.` };
}

export function subcontractQuote(s: GameState, p: Project, role: string, pctOfRemaining: number) {
  const w = p.work[role];
  const units = w ? Math.max(0, w.total - w.done) * pctOfRemaining : 0;
  const sector = SECTOR_MAP[s.company.sector];
  return { units: round(units, 0.1), cost: round(units * sector.unitPrice * 0.82 * s.market.costIndex, 100) };
}

export function subcontract(s: GameState, projectId: string, role: string, pct: number): ActionResult {
  const p = projectById(s, projectId);
  if (!p || !isActive(p)) return { ok: false, error: 'Projet introuvable.' };
  const q = subcontractQuote(s, p, role, pct);
  if (q.units < 1) return { ok: false, error: 'Rien à sous-traiter sur ce métier.' };
  if (s.cash < q.cost) return { ok: false, error: `Trésorerie insuffisante (${eur(q.cost)}).` };
  book(s, -q.cost, 'Sous-traitance', `Sous-traitance ${roleName(role)} — ${p.name}`);
  entityMonth(s, p.siteId).purchases += q.cost;
  p.costs.subcontract += q.cost;
  p.subcontracts.push({ role, units: q.units, done: 0, cost: q.cost, quality: 52 + rand(s) * 14 });
  p.work[role].total = p.work[role].total; // la sous-traitance contribue directement au reste à faire
  updateStatus(s, p);
  return { ok: true, message: `${q.units} unités de ${roleName(role)} sous-traitées pour ${eur(q.cost)} (qualité moyenne).` };
}

export function renegotiateDeadline(s: GameState, projectId: string, days: number): ActionResult {
  const p = projectById(s, projectId);
  if (!p || !isActive(p)) return { ok: false, error: 'Projet introuvable.' };
  const client = companyById(s, p.companyId)!;
  const accept = 0.75 - days / 100 + (client.loyalty - 30) / 200;
  if (!chance(s, clamp(accept, 0.1, 0.9))) {
    client.satisfaction = client.satisfaction >= 0 ? client.satisfaction - 4 : 50;
    return { ok: false, error: `${client.name} refuse de décaler l'échéance.` };
  }
  p.dueDay += days; client.loyalty = Math.max(0, client.loyalty - days / 3);
  (p as any).deadlineShift = ((p as any).deadlineShift ?? 0) + days;
  updateStatus(s, p);
  return { ok: true, message: `Nouvelle échéance acceptée (+${days} jours). Le client s'en souviendra.` };
}

export function cancelProject(s: GameState, projectId: string): ActionResult {
  const p = projectById(s, projectId);
  if (!p || !isActive(p)) return { ok: false, error: 'Projet introuvable.' };
  const client = companyById(s, p.companyId)!;
  const penalty = round(p.contractAmount * 0.15);
  book(s, -penalty, 'Pénalités', `Résiliation ${p.name}`);
  p.status = 'annulé';
  releaseTeam(s, p);
  client.satisfaction = 5; client.loyalty = 0; client.nextNeedDay = -1;
  addReputation(s, -4, 'Projet abandonné');
  return { ok: true, message: `Projet annulé. Indemnité de résiliation : ${eur(penalty)}. Réputation en baisse.` };
}

export function releaseTeam(s: GameState, p: Project) {
  for (const id of p.assigned) { const e = employeeById(s, id); if (e) e.assignments = e.assignments.filter(x => x !== p.id); }
  p.assigned = []; p.pmId = undefined;
}

export function deliverProject(s: GameState, projectId: string, auto = false): ActionResult {
  const p = projectById(s, projectId);
  if (!p) return { ok: false, error: 'Projet introuvable.' };
  if (p.status !== 'en validation') return { ok: false, error: 'Le projet doit être terminé (en validation) avant livraison.' };
  if (!auto && p.validationDay !== undefined && s.day < p.validationDay) return { ok: false, error: `Recette interne en cours jusqu'au ${p.validationDay - s.day} jour(s).` };
  const client = companyById(s, p.companyId)!;
  const quality = clamp(estimatedQuality(p), 0, 100);
  const late = Math.max(0, s.day - p.dueDay);
  let sat = 58 + (quality - 60) * 0.85 - Math.min(40, late * 1.8) + (late === 0 ? 5 : 0) + (p.quote.options.includes('garantie étendue') ? 3 : 0) + randRange(s, -5, 5);
  if (p.quote.options.includes('qualité premium') && quality < 72) sat -= 10;
  if ((p as any).deadlineShift) sat -= 4;
  sat = clamp(Math.round(sat), 0, 100);
  // pénalités de retard contractuelles
  const penalties = late > 0 && p.quote.penaltyPct > 0 ? round(Math.min(0.1, late * p.quote.penaltyPct / 100) * p.contractAmount) : 0;
  p.penalties = penalties;
  const invoiced = s.invoices.filter(i => i.projectId === p.id).reduce((a, i) => a + i.amount, 0);
  let balance = p.contractAmount - invoiced - penalties;
  // client insatisfait : refuse de payer une partie
  let dispute = 0;
  if (sat < 35 && chance(s, 0.6)) { dispute = round(balance * randRange(s, 0.1, 0.3)); balance -= dispute; }
  if (balance > 0) issueInvoice(s, client.id, balance, `Solde — ${p.name}`, p.quote.paymentTerms, 'Contrats', p.id);
  p.status = 'livré'; p.deliveredDay = s.day; p.satisfaction = sat; p.quality = Math.round(quality);
  releaseTeam(s, p);
  // relation client
  client.satisfaction = client.satisfaction < 0 ? sat : Math.round(client.satisfaction * 0.4 + sat * 0.6);
  client.loyalty = clamp(client.loyalty + (sat - 50) / 3, 0, 100);
  s.stats.projectsDelivered++; if (late) s.stats.lateDeliveries++;
  s.stats.avgSatisfaction = (s.stats.avgSatisfaction * s.stats.satisfactionCount + sat) / (s.stats.satisfactionCount + 1); s.stats.satisfactionCount++;
  const sizeW = { TPE: 0.7, PME: 1, ETI: 1.3, GE: 1.6, ADMIN: 1.4 }[client.size];
  addReputation(s, (sat - 58) / 7 * sizeW, `Livraison ${p.name}`);
  gainXp(s, 30 + p.contractAmount / 2000);
  for (const e of s.employees) if (p.dailyLog.length && e.assignments.length === 0 && sat > 70) e.motivation = Math.min(100, e.motivation + 1);
  // suite commerciale : nouveau besoin, recommandation
  if (sat >= 55 && chance(s, 0.35 + sat / 160)) client.nextNeedDay = s.day + randInt(s, 15, 90);
  if (sat >= 72 && chance(s, (sat - 60) / 60)) {
    s.pendingReferrals.push(client.id);
  }
  const msg = `« ${p.name} » livré${late ? ` avec ${late} j de retard` : ' dans les délais'} — qualité ${Math.round(quality)}/100, satisfaction client ${sat}/100${penalties ? `, pénalités ${eur(penalties)}` : ''}${dispute ? `, ${eur(dispute)} contestés par le client` : ''}.`;
  notify(s, msg, sat >= 60 ? 'succès' : sat >= 40 ? 'info' : 'alerte', 'projets', { view: 'operations', id: p.id });
  if (dispute) notify(s, `Réclamation de ${client.name} : qualité jugée insuffisante, ${eur(dispute)} retenus sur la facture.`, 'danger', 'clients');
  return { ok: true, message: msg };
}

/** Clôture mensuelle des contrats récurrents */
export function monthlyRecurring(s: GameState) {
  for (const p of s.projects) {
    if (!p.recurring || !isActive(p)) continue;
    const r = p.recurring;
    const client = companyById(s, p.companyId)!;
    // premier mois : attentes et facturation au prorata des jours depuis la signature
    const frac = r.monthIndex === 0 ? clamp((s.day - p.startDay + 1) / 30, 0.1, 1) : 1;
    const score = clamp(r.monthDone / Math.max(1, r.monthlyWork * frac), 0, 1);
    const q = p.qWeight > 0 ? p.qSum / p.qWeight : 50;
    r.scoreSum += score; r.monthsDone++; r.monthIndex++;
    // le client ne paie que le service réellement rendu (plein tarif à partir de 90 %)
    const due = r.monthlyFee * frac;
    const billed = round(due * Math.min(1, score / 0.9), 1);
    if (billed > 0) issueInvoice(s, client.id, billed, `${p.name} — mois ${r.monthsDone}/${r.months}${billed < due - 1 ? ` (service ${Math.round(score * 100)} %)` : ''}`, p.quote.paymentTerms, p.type === 'Maintenance' ? 'Maintenance' : 'Prestations', p.id);
    const monthSat = clamp(10 + score * 60 + (q - 55) * 0.5, 0, 100);
    client.satisfaction = client.satisfaction < 0 ? monthSat : Math.round(client.satisfaction * 0.6 + monthSat * 0.4);
    if (score < 0.6) {
      addReputation(s, -(0.6 - score) * 2.5, 'Service récurrent insuffisant');
      notify(s, `Contrat « ${p.name} » : seulement ${Math.round(score * 100)} % du service assuré ce mois-ci. Facturation réduite à ${eur(billed)} au lieu de ${eur(due)}, client mécontent.`, 'alerte', 'projets', { view: 'operations', id: p.id });
    }
    // remise à zéro du travail du mois
    for (const w of Object.values(p.work)) w.done = 0;
    r.monthDone = 0; p.qSum *= 0.5; p.qWeight *= 0.5;
    if (client.satisfaction < 35 && r.monthsDone >= 2 && chance(s, 0.5)) {
      p.status = 'annulé'; releaseTeam(s, p);
      notify(s, `${client.name} résilie le contrat « ${p.name} » pour qualité de service insuffisante.`, 'danger', 'clients');
      addReputation(s, -3, 'Résiliation client');
      continue;
    }
    if (r.monthsDone >= r.months) {
      p.status = 'terminé'; p.deliveredDay = s.day; p.satisfaction = client.satisfaction; p.quality = Math.round(q); releaseTeam(s, p);
      s.stats.projectsDelivered++;
      addReputation(s, (client.satisfaction - 58) / 6, `Fin de contrat ${p.name}`);
      gainXp(s, 40);
      if (client.satisfaction >= 55) client.nextNeedDay = s.day + randInt(s, 5, 40);
      notify(s, `Contrat récurrent « ${p.name} » arrivé à terme (satisfaction ${client.satisfaction}/100). Le client peut le renouveler.`, 'succès', 'clients');
    }
  }
}

export function workloadOf(s: GameState, e: Employee) {
  return e.assignments.filter(id => { const p = projectById(s, id); return p && isActive(p); }).length;
}

export function projectMargin(s: GameState, p: Project) {
  const cost = p.costs.labor + p.costs.materials + p.costs.subcontract + p.costs.other;
  const prog = Math.max(0.05, progress(p));
  const forecastCost = isActive(p) ? cost / prog : cost;
  return { cost, forecastCost, margin: p.contractAmount - p.penalties - forecastCost, marginPct: (p.contractAmount - p.penalties - forecastCost) / Math.max(1, p.contractAmount) };
}

export function randomIssue(s: GameState) {
  const active = s.projects.filter(p => isActive(p) && !p.recurring && p.assigned.length);
  if (!active.length) return null;
  const p = pick(s, active);
  const label = pick(s, ['Problème technique imprévu', 'Spécifications modifiées par le client', 'Fournisseur en retard', 'Bug bloquant découvert', 'Intempéries sur site', 'Dépendance externe indisponible']);
  p.issues.push({ id: uid(s, 'is'), label, speedMalus: randRange(s, 0.2, 0.45), untilDay: s.day + randInt(s, 4, 12) });
  return p;
}

export function workdaysLeft(s: GameState, p: Project) { return workdaysBetween(s.day, p.dueDay); }
