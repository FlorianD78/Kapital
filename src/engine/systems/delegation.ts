import { companyById, employeeById, projectById } from '../lookup';
// Délégation : les responsables de département automatisent leur service selon les règles fixées par le joueur.
// Leur efficacité dépend de leur compétence ; un responsable absent ne délègue pas ce jour-là.
import type { ActionResult, Employee, GameState, Opportunity, Project } from '../types';
import { chance, clamp, eur, gauss, isWorkday, notify, round } from '../core';
import { ALL_ROLES, roleName } from '../data/sectors';
import { assignEmployee, deliverProject, employeeOutput, isActive, planDay, remaining, setPace, setProjectManager, unassignEmployee } from './projects';
import { departmentHead, interviewCandidate, offerCandidate, rejectCandidate, sendOnLeave, startRecruitment, recruitmentCost } from './hr';
import { acceptCounter, abandonOpportunity, budgetRange, pendingSalesActions, quoteEstimate, salesCapacity, scheduleMeeting, sendQuote, suggestedQuote, contactProspect } from './commercial';
import { collectInvoice, deskCapacity, metrics, remindInvoice } from './finance';
import { can } from './progression';
import { MAX_RECURRING } from './projects';
import { runSocial } from './social';
import { runCampaigns } from './targeting';
import { director, siteNeeds } from './agencies';
import { capacityReport, founderProduces, monthlyOutput, needMonthlyLoad, staffingNeeds } from './capacity';

export type DelegDept = 'operations' | 'rh' | 'commercial' | 'finance';

export const DELEG_INFO: Record<DelegDept, { label: string; role: string; desc: string }> = {
  operations: { label: 'Opérations', role: 'pm', desc: 'Affecte les salariés libres aux projets, rééquilibre la charge, nomme les chefs de projet, accélère les projets en retard et organise les livraisons.' },
  rh: { label: 'Ressources humaines', role: 'hr', desc: 'Recrute selon la charge, fait passer les entretiens et les offres, gère les augmentations, promotions, entretiens annuels, démissions et la qualité de vie, envoie en congé les salariés épuisés.' },
  commercial: { label: 'Commercial', role: 'sales', desc: 'Contacte et relance les prospects, organise les rendez-vous, prépare (ou envoie) les devis et négocie dans vos limites.' },
  finance: { label: 'Finance', role: 'finance', desc: 'Relance les factures échues et confie les impayés au recouvrement.' },
};

/** Responsable actif capable de piloter la délégation */
export function delegationHead(s: GameState, dept: DelegDept): Employee | undefined {
  return departmentHead(s, dept);
}

export function delegationStatus(s: GameState, dept: DelegDept): { active: boolean; reason: string; head?: Employee } {
  const rules = s.delegation[dept];
  const head = delegationHead(s, dept);
  if (!can(s, 'heads')) return { active: false, reason: 'Disponible au palier « Petite entreprise » (responsables de département).' };
  if (!head) {
    const role = DELEG_INFO[dept].role;
    const has = s.employees.some(e => e.role === role && e.level !== 'junior');
    return { active: false, reason: has ? `Nommez votre ${roleName(role)} responsable du département pour déléguer.` : `Aucun·e ${roleName(role)} confirmé·e dans l'équipe : recrutez-en un·e puis nommez-le responsable.` };
  }
  if (head.status === 'arrivée') return { active: false, reason: `${head.firstName} n'est pas encore arrivé·e.`, head };
  if (!rules.enabled) return { active: false, reason: 'Délégation désactivée.', head };
  if (head.status !== 'actif') return { active: false, reason: `${head.firstName} est absent·e (${head.status}) : délégation en pause.`, head };
  return { active: true, reason: `Pilotée par ${head.firstName} ${head.lastName} (compétence ${Math.round(head.skill)}).`, head };
}

/** Débit d'un responsable : probabilité de traiter un dossier donné aujourd'hui */
const throughput = (head: Employee) => clamp(0.45 + head.skill / 180 + (head.managerTrained ? 0.08 : 0), 0.4, 0.98);

function log(s: GameState, dept: DelegDept, items: string[]) {
  if (!items.length) return;
  s.delegationLog.unshift({ day: s.day, dept, text: items.join(' · ') });
  if (s.delegationLog.length > 200) s.delegationLog.length = 200;
}

// ─────────────────────────────────────────────────────────────
// Opérations : affectation automatique
// ─────────────────────────────────────────────────────────────
function activeProjects(s: GameState) {
  const urgency = (p: Project) => (p.status === 'en retard' ? 0 : p.status === 'en difficulté' ? 1 : 2);
  return s.projects.filter(isActive).sort((a, b) => urgency(a) - urgency(b) || b.priority - a.priority || a.dueDay - b.dueDay);
}

function roleRemaining(p: Project, role: string) {
  const w = p.work[role];
  if (!w) return 0;
  if (p.recurring) return Math.max(0, w.total - w.done);
  return Math.max(0, w.total - w.done) - p.subcontracts.filter(x => x.role === role).reduce((a, x) => a + (x.units - x.done), 0);
}

function idealFor(p: Project, maxTeam: number) {
  return p.recurring ? Math.max(1, Math.ceil(p.recurring.monthlyWork / 80)) : Math.min(p.idealTeam, maxTeam);
}

/** Nombre de personnes souhaitées par métier sur un projet */
function wantedByRole(p: Project, maxTeam: number): Record<string, number> {
  const ideal = idealFor(p, maxTeam);
  const rems = Object.keys(p.work).map(r => [r, roleRemaining(p, r)] as [string, number]).filter(([, v]) => v > 0.01);
  const total = rems.reduce((a, [, v]) => a + v, 0);
  const out: Record<string, number> = {};
  for (const [r, v] of rems) out[r] = Math.max(1, Math.round(ideal * v / Math.max(1, total)));
  return out;
}

// plan de charge mémorisé pour la journée (les devis d'une même passe le consultent tous)
let capMemo: { s: GameState; day: number; n: number; rep: ReturnType<typeof capacityReport> } | null = null;
function dayCapacity(s: GameState) {
  if (!capMemo || capMemo.s !== s || capMemo.day !== s.day || capMemo.n !== s.projects.length) capMemo = { s, day: s.day, n: s.projects.length, rep: capacityReport(s) };
  return capMemo.rep;
}

// Contexte d'affectation : pendant une passe de délégation, les salariés par métier et leurs charges
// sont calculés une fois puis mis à jour à chaque affectation (sinon O(projets × salariés × affectations))
let staffCtx: { byRole: Map<string, Employee[]>; loads: Map<string, { main: number; recurring: number }>; rec: Map<string, number> } | null = null;
function withStaffContext<T>(s: GameState, fn: () => T): T {
  if (staffCtx) return fn();
  const byRole = new Map<string, Employee[]>();
  for (const e of s.employees) { if (e.status !== 'actif') continue; let l = byRole.get(e.role); if (!l) byRole.set(e.role, l = []); l.push(e); }
  staffCtx = { byRole, loads: new Map(), rec: new Map() };
  try { return fn(); } finally { staffCtx = null; }
}
function touchStaff(e: Employee, p: Project) {
  if (!staffCtx) return;
  staffCtx.loads.delete(e.id);
  // la charge récurrente est partagée entre les membres du contrat : tous changent
  for (const id of p.assigned) staffCtx.rec.delete(id);
  staffCtx.rec.delete(e.id);
}

function loads(s: GameState, e: Employee) {
  const ps = e.assignments.map(id => projectById(s, id)).filter((p): p is Project => !!p && isActive(p));
  return { main: ps.filter(p => !p.recurring).length, recurring: ps.filter(p => p.recurring).length };
}

/** Salariés disponibles : les contrats récurrents (quelques jours par mois) s'ajoutent au projet principal, jusqu'à 3 */
/** Charge mensuelle récurrente déjà portée par un salarié dans son métier */
function recurringMonthly(s: GameState, e: Employee): number {
  if (staffCtx) { let v = staffCtx.rec.get(e.id); if (v === undefined) { v = recurringMonthlyRaw(s, e); staffCtx.rec.set(e.id, v); } return v; }
  return recurringMonthlyRaw(s, e);
}
function recurringMonthlyRaw(s: GameState, e: Employee) {
  return e.assignments.map(id => projectById(s, id)).filter((p): p is Project => !!p && isActive(p) && !!p.recurring)
    .reduce((a, p) => a + (p.work[e.role]?.total ?? 0) / Math.max(1, p.assigned.length), 0);
}

function freeProducers(s: GameState, role: string, maxProjects: number, exclude: string[], forRecurring = false, extraMonthly = 0, site?: string) {
  const L = staffCtx?.loads ?? new Map<string, { main: number; recurring: number }>();
  const ld = (e: Employee) => { let v = L.get(e.id); if (!v) { v = loads(s, e); L.set(e.id, v); } return v; };
  const source = staffCtx ? (staffCtx.byRole.get(role) ?? []) : s.employees;
  return source
    .filter(e => {
      if (e.role !== role || e.status !== 'actif' || exclude.includes(e.id)) return false;
      const l = ld(e);
      // le dirigeant : seulement sur des projets ponctuels, 2 au plus, et si on l'a mis à disposition
      if (e.isFounder) return !forRecurring && s.delegation.operations.includeFounder && l.main < Math.min(2, maxProjects);
      // contrats récurrents : on regarde la capacité mensuelle réelle de la personne (85 % max)
      if (forRecurring) return l.recurring < MAX_RECURRING && recurringMonthly(s, e) + extraMonthly <= monthlyOutput(s, e) * 0.85;
      return l.main < maxProjects;
    })
    // multi-sites : l'équipe de l'établissement du projet passe d'abord (un déplacement vaut 1,5 projet de charge)
    .sort((a, b) => {
      const la = ld(a), lb = ld(b);
      const away = (e: Employee) => (s.sites.length && (e.siteId ?? '') !== (site ?? '') ? 1.5 : 0);
      return (la.main + la.recurring + away(a)) - (lb.main + lb.recurring + away(b)) || employeeOutput(s, b) - employeeOutput(s, a);
    });
}

/** Staffe un projet selon ses besoins par métier. Utilisable manuellement (bouton) ou par la délégation. */
export function staffProject(s: GameState, p: Project, maxTeam: number, maxProjects: number, sloppiness = 0): string[] {
  const done: string[] = [];
  const wanted = wantedByRole(p, maxTeam);
  for (const [role, n] of Object.entries(wanted)) {
    let have = p.assigned.filter(id => employeeById(s, id)?.role === role).length;
    if (have >= n) continue;
    const pool = freeProducers(s, role, maxProjects, p.assigned, !!p.recurring, p.recurring ? (p.work[role]?.total ?? 0) : 0, p.siteId);
    while (have < n && pool.length) {
      // un responsable peu compétent choisit parfois une personne moins adaptée
      const pick = sloppiness > 0 && pool.length > 1 && chance(s, sloppiness) ? pool.pop()! : pool.shift()!;
      if (assignEmployee(s, p.id, pick.id).ok) { touchStaff(pick, p); done.push(`${pick.firstName} → ${p.name.split(' — ')[0]}`); have++; }
    }
  }
  return done;
}

/** Libère les salariés dont le métier est terminé sur un projet ou qui sont en surnombre */
function releaseIdleOnProjects(s: GameState, maxTeam: number): string[] {
  const out: string[] = [];
  // projets actifs qui manquent de monde, par métier (calculé une fois, à la demande)
  let gapCache: Map<string, Set<string>> | null = null;
  const gaps = () => {
    if (gapCache) return gapCache;
    gapCache = new Map();
    for (const q of s.projects) {
      if (!isActive(q)) continue;
      const w = wantedByRole(q, maxTeam);
      for (const [role, n] of Object.entries(w)) {
        if (roleRemaining(q, role) <= 0.01) continue;
        const have = q.assigned.filter(x => employeeById(s, x)?.role === role).length;
        if (have < n) { if (!gapCache.has(role)) gapCache.set(role, new Set()); gapCache.get(role)!.add(q.id); }
      }
    }
    return gapCache;
  };
  for (const p of s.projects.filter(isActive)) {
    for (const id of [...p.assigned]) {
      const e = employeeById(s, id);
      if (!e || e.isFounder) continue;
      const roleDone = roleRemaining(p, e.role) <= 0.01 && !p.recurring;
      // métier terminé ici : il ne sert plus qu'à 40 %, mieux vaut le réaffecter si un autre projet a besoin de lui
      if (!roleDone) continue;
      const needed = gaps().has(e.role) && [...gaps().get(e.role)!].some(qid => qid !== p.id);
      if (needed) {
        unassignEmployee(s, p.id, e.id); out.push(`${e.firstName} libéré·e de ${p.name.split(' — ')[0]}`);
      }
    }
    // contrats récurrents sur-staffés
    if (p.recurring) {
      const ideal = idealFor(p, maxTeam);
      while (p.assigned.length > ideal) {
        const id = p.assigned[p.assigned.length - 1];
        const e = employeeById(s, id);
        unassignEmployee(s, p.id, id); if (e) out.push(`${e.firstName} retiré·e (contrat sur-staffé)`);
      }
    }
  }
  return out;
}

export function autoStaffProject(s: GameState, projectId: string): ActionResult {
  const p = projectById(s, projectId);
  if (!p || !isActive(p)) return { ok: false, error: 'Projet introuvable ou clos.' };
  const r = s.delegation.operations;
  const done = staffProject(s, p, r.maxTeam, Math.max(1, r.maxProjectsPerPerson));
  if (!done.length) {
    const missing = Object.keys(wantedByRole(p, r.maxTeam)).filter(role => !freeProducers(s, role, Math.max(1, r.maxProjectsPerPerson), p.assigned, !!p.recurring).length);
    return { ok: false, error: missing.length ? `Personne de disponible pour : ${missing.map(roleName).join(', ')}. Recrutez ou augmentez le nombre de projets par personne.` : 'L\'équipe est déjà complète.' };
  }
  return { ok: true, message: `Équipe complétée : ${done.join(', ')}.` };
}

export function balanceWorkload(s: GameState): ActionResult {
  const r = s.delegation.operations;
  const released = releaseIdleOnProjects(s, r.maxTeam);
  const assigned: string[] = [];
  withStaffContext(s, () => { for (const p of activeProjects(s)) assigned.push(...staffProject(s, p, r.maxTeam, Math.max(1, r.maxProjectsPerPerson))); });
  if (!released.length && !assigned.length) return { ok: false, error: 'Rien à rééquilibrer : chaque salarié disponible est déjà utile.' };
  return { ok: true, message: `Charge rééquilibrée : ${assigned.length} affectation(s), ${released.length} libération(s).` };
}

function runOperations(s: GameState, head: Employee) {
  const r = s.delegation.operations;
  const items: string[] = [];
  const sloppy = clamp((60 - head.skill) / 100, 0, 0.35);
  // livrer d'abord : les équipes libérées sont réaffectées dans la foulée
  if (r.autoDeliver) {
    for (const p of s.projects.filter(p => p.status === 'en validation' && s.day >= (p.validationDay ?? 0))) {
      const res = deliverProject(s, p.id);
      if (res.ok) items.push(`livraison de ${p.name.split(' — ')[0]}`);
    }
  }
  const rel = releaseIdleOnProjects(s, r.maxTeam);
  if (rel.length) items.push(`${rel.length} libération(s)`);
  let n = 0;
  withStaffContext(s, () => {
    for (const p of activeProjects(s)) { if (chance(s, throughput(head))) n += staffProject(s, p, r.maxTeam, Math.max(1, r.maxProjectsPerPerson), sloppy).length; }
  });
  if (n) items.push(`${n} affectation(s)`);
  if (r.autoPM) {
    const pms = s.employees.filter(e => e.role === 'pm' && e.status === 'actif');
    // charge de pilotage de chaque chef de projet, calculée une fois puis tenue à jour
    const pmLoad = new Map<string, number>(pms.map(e => [e.id, 0]));
    const active = activeProjects(s);
    for (const x of active) if (x.pmId && pmLoad.has(x.pmId)) pmLoad.set(x.pmId, pmLoad.get(x.pmId)! + 1);
    for (const p of active.filter(p => !p.pmId)) {
      let best: Employee | undefined, bestLoad = 4;
      for (const e of pms) { const l = pmLoad.get(e.id)!; if (l < bestLoad) { best = e; bestLoad = l; } }
      if (!best) break;
      if (setProjectManager(s, p.id, best.id).ok) { pmLoad.set(best.id, bestLoad + 1); items.push(`${best.firstName} pilote ${p.name.split(' — ')[0]}`); }
    }
  }
  if (r.autoAccelerate) {
    for (const p of s.projects.filter(isActive).filter(p => !p.recurring)) {
      const plan = planDay(s, p);
      const late = plan.etaDay > p.dueDay;
      if (late && p.pace === 'normal' && plan.daily > 0) { setPace(s, p.id, 'accéléré'); items.push(`${p.name.split(' — ')[0]} accéléré`); }
      else if (!late && p.pace === 'accéléré' && plan.etaDay < p.dueDay - 5) { setPace(s, p.id, 'normal'); items.push(`${p.name.split(' — ')[0]} revenu au rythme normal`); }
    }
  }
  log(s, 'operations', items);
}

// ─────────────────────────────────────────────────────────────
// Ressources humaines
// ─────────────────────────────────────────────────────────────
export function headcountByRole(s: GameState) {
  const out: Record<string, number> = {};
  for (const e of s.employees) if (!e.isFounder) out[e.role] = (out[e.role] ?? 0) + 1;
  return out;
}

function runHR(s: GameState, head: Employee) {
  const r = s.delegation.rh;
  const items: string[] = [];
  const counts = headcountByRole(s);
  // les candidats des campagnes d'agences dirigées sont traités par leur directeur
  const agencyCamps = new Set(s.recruitments.filter(x => x.siteId && s.sites.find(y => y.id === x.siteId)?.directorId).map(x => x.id));
  const ours = (c: { campaignId: string }) => !agencyCamps.has(c.campaignId);
  const pending = (role: string) => s.candidates.filter(c => c.role === role && c.status === 'offre' && ours(c)).length;
  // agences dont le directeur recrute lui-même : leurs équipes, leur charge et leurs postes sortent du périmètre du siège
  const directed = s.sites.filter(x => x.policy.recruit && director(s, x));
  const dirIds = new Set(directed.map(x => x.id));
  // effectif visé : plan de charge pour les métiers de production (mode « charge »), cibles fixées sinon
  const targets: Record<string, number> = { ...r.targets };
  const needs = r.mode === 'charge' ? staffingNeeds(s, r.loadMax / 100) : [];
  for (const n of needs) {
    // on ne recrute que si la surcharge dure (2 semaines de travail) : un pic d'échéance ne justifie pas une embauche
    const over = n.needed > n.staff + n.arriving;
    r.streak[n.role] = over ? (r.streak[n.role] ?? 0) + 1 : 0;
    // le dirigeant compte dans la capacité mais pas dans l'effectif salarié
    const founder = founderProduces(s) && s.employees.some(e => e.isFounder && e.role === n.role) ? 1 : 0;
    targets[n.role] = (over && r.streak[n.role] < 10 ? n.staff + n.arriving : n.needed) - founder;
  }
  if (r.mode === 'charge') for (const site of directed) for (const n of siteNeeds(s, site)) {
    if (targets[n.role] !== undefined) targets[n.role] = Math.max(0, targets[n.role] - n.needed);
    counts[n.role] = (counts[n.role] ?? 0) - n.staff - n.arriving;
  }
  const deficit = (role: string) => (targets[role] ?? 0) - (counts[role] ?? 0) - pending(role);
  // plus de bureau libre : inutile de recruter, on prévient une fois par mois
  const hqDesks = deskCapacity(s) - directed.reduce((a, x) => a + x.desks, 0);
  const noDesk = s.employees.filter(e => !e.siteId || !dirIds.has(e.siteId)).length + s.candidates.filter(c => c.status === 'offre' && ours(c)).length >= hqDesks;
  if (noDesk && Object.keys(targets).some(k => deficit(k) > 0)) {
    if (s.day - (r.lastDeskAlert ?? -99) >= 30) {
      r.lastDeskAlert = s.day;
      items.push(`recrutements bloqués : plus de poste de travail (${deskCapacity(s)} places)`);
      notify(s, `RH (délégation) : des embauches sont nécessaires mais il n'y a plus de bureau libre (${deskCapacity(s)} places). Agrandissez les locaux ou activez le télétravail.`, 'alerte', 'rh');
    }
  }
  // 1. entretiens pour les métiers en déficit
  for (const c of s.candidates.filter(c => !noDesk && ours(c) && c.status === 'disponible' && !c.interviewed && deficit(c.role) > 0)) {
    if (chance(s, throughput(head)) && interviewCandidate(s, c.id).ok) items.push(`entretien ${c.firstName} ${c.lastName}`);
  }
  // 2. offres aux meilleurs candidats évalués (rapport compétence / prétentions)
  const roles = Array.from(new Set(s.candidates.filter(c => ours(c) && c.status === 'disponible' && c.interviewed).map(c => c.role)));
  for (const role of roles) {
    const pool = s.candidates.filter(c => ours(c) && c.role === role && c.status === 'disponible' && c.interviewed).sort((a, b) => b.skill / b.expectedSalary - a.skill / a.expectedSalary);
    for (const c of pool) {
      if (noDesk) break;
      if (deficit(role) <= 0) {
        // candidat non nécessaire : réponse négative pour ne pas encombrer le vivier
        if (s.day - (c.interviewDay ?? s.day) > 3) rejectCandidate(s, c.id);
        continue;
      }
      // un bon RH négocie mieux : il offre juste ce qu'il faut
      const over = Math.min(r.maxOverPct / 100, 0.02 + (100 - head.skill) / 1500);
      const salary = round(c.expectedSalary * (1 + over), 100);
      const res = offerCandidate(s, c.id, salary);
      if (res.ok) items.push(`offre à ${c.firstName} ${c.lastName} (${eur(salary, true)})`);
      else { items.push(res.error.split('.')[0]); break; }
    }
  }
  // 3. campagnes de recrutement pour atteindre l'effectif cible
  if (r.autoRecruit) {
    for (const [role, target] of Object.entries(targets)) {
      const d = Math.min(deficit(role), r.mode === 'charge' ? 2 : 99);
      if (d <= 0 || noDesk || s.recruitments.some(x => x.role === role && x.endDay >= s.day && !agencyCamps.has(x.id))) continue;
      const cost = recruitmentCost(s, r.channel, 15);
      if (s.cash - cost < s.cashReserve) { items.push(`recrutement ${roleName(role)} reporté (réserve de trésorerie)`); continue; }
      if (r.mode === 'charge' && s.cash - cost < s.cashReserve + metrics(s).payrollMonthly * 0.5) { items.push(`recrutement ${roleName(role)} reporté (trésorerie inférieure à la réserve + 2 semaines de salaires)`); continue; }
      const res = startRecruitment(s, role, r.level, d, r.channel, 15);
      if (res.ok) {
        r.streak[role] = 0;
        items.push(`recrutement lancé : ${d} ${roleName(role)}`);
        const n = needs.find(x => x.role === role);
        notify(s, n ? `RH (délégation) : recrutement de ${d} ${roleName(role)} — l'équipe tourne à ${Math.round(n.loadWithPipeline * 100)} % de sa capacité avec le pipeline (seuil ${r.loadMax} %).` : `RH (délégation) : recrutement lancé pour ${d} ${roleName(role)} (effectif cible ${target}).`, 'info', 'rh');
      }
    }
  }
  // 4. alerte de sureffectif (une fois par mois) : le RH ne licencie jamais seul
  if (r.mode === 'charge' && s.day - r.lastStaffAlert >= 30) {
    const extra = needs.filter(n => n.surplus > 0 && n.staff >= 2);
    if (extra.length) {
      r.lastStaffAlert = s.day;
      const txt = extra.map(n => `${n.surplus} ${n.name.toLowerCase()}${n.surplus > 1 ? 's' : ''} (équipe à ${Math.round(n.loadWithPipeline * 100)} %)`).join(', ');
      items.push(`sureffectif : ${txt}`);
      notify(s, `RH (délégation) : sureffectif — ${txt}. Développez les ventes, reconvertissez ou réduisez l'équipe.`, 'alerte', 'rh');
    }
  }
  // 5. politique sociale : augmentations, promotions, entretiens, qualité de vie
  items.push(...runSocial(s, throughput(head)));
  // 6. congés pour les salariés épuisés (pas plus de 15 % de l'effectif absent)
  const absent = () => s.employees.filter(e => e.status === 'congé').length;
  for (const e of s.employees.filter(e => !e.isFounder && e.status === 'actif' && e.fatigue >= r.fatigueLeave).sort((a, b) => b.fatigue - a.fatigue)) {
    if (absent() >= Math.max(1, Math.floor(s.employees.length * 0.15))) break;
    if (sendOnLeave(s, e.id, 5).ok) items.push(`congés pour ${e.firstName} (fatigue ${Math.round(e.fatigue)})`);
  }
  log(s, 'rh', items);
}

// ─────────────────────────────────────────────────────────────
// Commercial
// ─────────────────────────────────────────────────────────────
/** Délai réaliste compte tenu de la charge actuelle des équipes concernées */
// capacité et carnet de commandes par combinaison de métiers, mémorisés pour la journée
const cdMemo = new WeakMap<GameState, { key: string; m: Map<string, { cap: number; backlog: number } | null> }>();
export function capacityDays(s: GameState, o: Opportunity) {
  const n = o.need;
  const roles = Object.keys(n.mix);
  const key = `${s.day}|${s.employees.length}|${s.projects.length}`;
  let memo = cdMemo.get(s);
  if (!memo || memo.key !== key) { memo = { key, m: new Map() }; cdMemo.set(s, memo); }
  const rk = roles.slice().sort().join(',');
  if (!memo.m.has(rk)) memo.m.set(rk, capacityBase(s, roles));
  const b = memo.m.get(rk);
  if (!b) return null;
  return Math.ceil((b.backlog + n.work) / Math.max(1, b.cap) * 1.45) + 3;
}
function capacityBase(s: GameState, roles: string[]) {
  const staff = s.employees.filter(e => roles.includes(e.role) && e.status !== 'arrivée' && !e.isFounder);
  if (!staff.length) return null;
  const cap = staff.reduce((a, e) => a + employeeOutput(s, { ...e, status: 'actif' }), 0);
  const backlog = s.projects.filter(p => isActive(p) && !p.recurring).reduce((a, p) => a + roles.reduce((b, r) => b + roleRemaining(p, r), 0), 0);
  return { cap, backlog };
}

/** Devis que préparerait la direction commerciale (null si hors des limites fixées) */
export function draftQuote(s: GameState, o: Opportunity, head?: Employee): { quote: Omit<Quote, 'sentDay'>; note: string } | { error: string } {
  const r = s.delegation.commercial;
  const base = suggestedQuote(s, o);
  const [lo, hi] = budgetRange(s, o);
  // estimation du budget : plus le responsable est compétent, plus elle est juste
  const noise = head ? gauss(s, 0, (100 - head.skill) / 900) : 0;
  let price = round((lo + hi) / 2 * ((r.pricePct ?? 97) / 100 + noise), 100);
  let note = `prix à ${r.pricePct ?? 97} % du budget estimé`;
  const minPrice = (() => { const est = quoteEstimate(s, o, price); return round(est.cost / Math.max(0.05, 1 - r.minMargin), 100); })();
  if (price < minPrice) {
    if (minPrice > hi * 1.2) return { error: `marge minimale de ${Math.round(r.minMargin * 100)} % impossible dans le budget du client` };
    price = minPrice; note = `prix relevé pour tenir ${Math.round(r.minMargin * 100)} % de marge`;
  }
  let days = base.days;
  if (o.need.recurring) {
    // ne pas signer plus de contrats récurrents que l'équipe ne peut en servir
    const roles = Object.keys(o.need.mix);
    const staff = s.employees.filter(e => roles.includes(e.role) && e.status !== 'arrivée' && !e.isFounder);
    if (!staff.length) return { error: 'aucun salarié ne possède les compétences requises' };
    // plan de charge par métier : jusqu'à 85 %, ou 100 % si la délégation RH recrute selon la charge
    const rhAuto = s.delegation.rh.enabled && s.delegation.rh.mode === 'charge' && s.delegation.rh.autoRecruit && delegationStatus(s, 'rh').active;
    const ceiling = rhAuto ? 1 : 0.85;
    const rep = dayCapacity(s);
    const extra = needMonthlyLoad(o.need);
    for (const role of roles) {
      const rc = rep.roles.find(x => x.role === role);
      const cap = (rc?.capacity ?? 0) + (rc?.upcoming ?? 0);
      const after = (rc?.demand ?? 0) + (extra[role] ?? 0);
      if (cap <= 0 || after > cap * ceiling) return { error: `${roleName(role)} : charge ${Math.round(after / Math.max(1, cap) * 100)} % après signature (plafond ${Math.round(ceiling * 100)} %${rhAuto ? '' : ' — activez le recrutement RH selon la charge pour aller plus loin'})` };
    }
  } else {
    const cd = capacityDays(s, o);
    if (cd === null) return { error: 'aucun salarié ne possède les compétences requises' };
    if (cd > Math.max(60, o.need.desiredDays * 2.5)) return { error: `carnet de commandes plein (délai réaliste ${cd} jours)` };
    days = Math.max(o.need.desiredDays, cd);
    if (cd > o.need.desiredDays) note += `, délai allongé à ${days} j selon la charge actuelle`;
  }
  return { quote: { ...base, price, days }, note };
}

type Quote = import('../types').Quote;

function runCommercial(s: GameState, head: Employee) {
  const r = s.delegation.commercial;
  const items: string[] = [];
  // 1. prospects : contact, rendez-vous, relances
  const room = () => pendingSalesActions(s) < salesCapacity(s);
  let contacted = 0, meetings = 0;
  for (const p of s.prospects.filter(p => !p.pending && p.status === 'contacté').sort((a, b) => b.interest - a.interest)) {
    if (!room()) break;
    if (chance(s, throughput(head)) && scheduleMeeting(s, p.id).ok) meetings++;
  }
  for (const p of s.prospects.filter(p => !p.pending && p.status === 'nouveau' && p.interest >= r.minInterest).sort((a, b) => b.interest - a.interest)) {
    if (!room()) break;
    if (chance(s, throughput(head)) && contactProspect(s, p.id).ok) contacted++;
  }
  if (contacted) items.push(`${contacted} prospect(s) contacté(s)`);
  if (meetings) items.push(`${meetings} demande(s) de RDV`);
  // 2. devis
  for (const o of s.opportunities.filter(o => o.status === 'à étudier' && !o.draft && !o.autoSkip)) {
    if (!chance(s, throughput(head))) continue;
    const company = companyById(s, o.companyId)!;
    const d = draftQuote(s, o, head);
    if ('error' in d) {
      o.autoSkip = true;
      notify(s, `Commercial (délégation) : pas de devis pour « ${o.need.name} » (${company.name}) — ${d.error}. À vous de décider.`, 'alerte', 'commercial', { view: 'commercial', id: o.id });
      continue;
    }
    if (r.quoteMode === 'auto' && !o.isTender) {
      const res = sendQuote(s, o.id, d.quote);
      if (res.ok) items.push(`devis envoyé à ${company.name} (${eur(d.quote.price, true)})`);
    } else {
      o.draft = d.quote; o.draftBy = `${head.firstName} ${head.lastName}`;
      items.push(`devis préparé pour ${company.name}`);
      notify(s, `${head.firstName} a préparé un devis pour « ${o.need.name} » (${company.name}) : ${eur(d.quote.price)}, ${d.quote.days} j — ${d.note}. À valider.`, 'info', 'commercial', { view: 'commercial', id: o.id });
    }
  }
  // 3. négociation (mode automatique uniquement)
  if (r.quoteMode === 'auto') {
    for (const o of s.opportunities.filter(o => o.status === 'négociation' && o.counter && o.quote)) {
      const floor = o.quote!.price * (1 - r.maxDiscount);
      const margin = quoteEstimate(s, o, o.counter!.price).marginPct;
      const company = companyById(s, o.companyId)!;
      if (o.counter!.price >= floor && margin >= r.minMargin) {
        if (acceptCounter(s, o.id).ok) items.push(`contre-offre acceptée : ${company.name} (${eur(o.quote!.price, true)})`);
      } else if (o.patience > 0) {
        const price = round(Math.max(floor, (o.counter!.price + o.quote!.price) / 2), 100);
        if (sendQuote(s, o.id, { ...o.quote!, price, days: Math.max(o.counter!.days, Math.min(o.quote!.days, o.counter!.days + 5)) }).ok) items.push(`nouvelle proposition à ${company.name} (${eur(price, true)})`);
      } else {
        abandonOpportunity(s, o.id); items.push(`négociation abandonnée avec ${company.name} (hors limites)`);
      }
    }
  }
  // 4. campagne de prospection permanente
  if (r.campaignBudget > 0) items.push(...runCampaigns(s));
  log(s, 'commercial', items);
}

// ─────────────────────────────────────────────────────────────
// Finance
// ─────────────────────────────────────────────────────────────
function runFinance(s: GameState, head: Employee) {
  const r = s.delegation.finance;
  const items: string[] = [];
  // jamais de recouvrement contre un client sous contrat récurrent : il résilierait
  const contracted = new Set(s.projects.filter(p => p.recurring && isActive(p)).map(p => p.companyId));
  for (const i of s.invoices.filter(i => i.status === 'en retard' || i.status === 'impayée')) {
    const late = s.day - i.dueDay;
    const underContract = contracted.has(i.companyId);
    if (r.autoCollect && !underContract && i.status === 'impayée' && late >= r.collectAfter) {
      if (collectInvoice(s, i.id).ok) { items.push(`recouvrement : ${i.label}`); continue; }
    }
    if (late >= r.remindAfter && s.day - (i.lastReminder ?? -999) >= 7 && chance(s, throughput(head))) {
      if (remindInvoice(s, i.id).ok) { i.lastReminder = s.day; items.push(`relance ${i.label.split(' — ')[0]}`); }
    }
  }
  log(s, 'finance', items);
}

/** Exécutée chaque jour ouvré par le moteur de simulation */
export function runDelegation(s: GameState) {
  if (!isWorkday(s.day)) return;
  const runners: Record<DelegDept, (s: GameState, h: Employee) => void> = { operations: runOperations, rh: runHR, commercial: runCommercial, finance: runFinance };
  for (const dept of Object.keys(runners) as DelegDept[]) {
    const st = delegationStatus(s, dept);
    if (st.active && st.head) runners[dept](s, st.head);
  }
}

export function setDelegation<D extends DelegDept>(s: GameState, dept: D, patch: Partial<GameState['delegation'][D]>): ActionResult {
  const before = s.delegation[dept].enabled;
  s.delegation[dept] = { ...s.delegation[dept], ...patch };
  if (dept === 'rh' && patch.enabled && !before && !Object.keys(s.delegation.rh.targets).length) {
    // première activation : l'effectif actuel devient la cible
    s.delegation.rh.targets = headcountByRole(s);
  }
  if (patch.enabled !== undefined && patch.enabled !== before) {
    const st = delegationStatus(s, dept);
    return { ok: true, message: patch.enabled ? `Délégation ${DELEG_INFO[dept].label} activée. ${st.reason}` : `Délégation ${DELEG_INFO[dept].label} désactivée : vous reprenez la main.` };
  }
  return { ok: true };
}

export function isProduction(role: string) { return !!ALL_ROLES[role]?.production; }
export { remaining };
