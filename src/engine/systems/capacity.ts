import { projectById } from '../lookup';
// Plan de charge : capacité de production par métier, charge engagée (contrats récurrents + projets),
// capacité disponible, charge potentielle du pipeline commercial et test « puis-je prendre ce projet ? ».
import type { Employee, GameState, Need, Project } from '../types';
import { workdaysBetween } from '../core';
import { ALL_ROLES, SECTOR_MAP } from '../data/sectors';
import { MAX_MAIN_PROJECTS, MAX_RECURRING, employeeOutput, isActive, planDay, remaining } from './projects';

export const WORKDAYS_PER_MONTH = 21;
export { MAX_MAIN_PROJECTS, MAX_RECURRING };

/** Production mensuelle d'un salarié dans les conditions actuelles (équipement, horaires, motivation, fatigue…) */
export function monthlyOutput(s: GameState, e: Employee) {
  return employeeOutput(s, { ...e, status: 'actif' }) * WORKDAYS_PER_MONTH;
}

export function assignmentLoads(s: GameState, e: Employee) {
  const ps = e.assignments.map(id => projectById(s, id)).filter((p): p is Project => !!p && isActive(p));
  return { main: ps.filter(p => !p.recurring), recurring: ps.filter(p => p.recurring) };
}

function roleRemaining(p: Project, role: string) {
  const w = p.work[role];
  if (!w) return 0;
  const sc = p.subcontracts.filter(x => x.role === role).reduce((a, x) => a + (x.units - x.done), 0);
  return Math.max(0, w.total - w.done - sc);
}

/** Rythme mensuel nécessaire pour finir un projet à l'heure, pour un métier */
export function requiredMonthlyRate(s: GameState, p: Project, role: string) {
  if (p.recurring) return p.work[role]?.total ?? 0;
  const left = roleRemaining(p, role);
  if (left <= 0) return 0;
  const days = Math.max(3, workdaysBetween(s.day, p.dueDay)); // projet en retard : à rattraper sur ~3 jours ouvrés minimum
  return left / days * WORKDAYS_PER_MONTH;
}

/** Charge mensuelle qu'un besoin client ajouterait, par métier */
export function needMonthlyLoad(need: Need, days?: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [r, w] of Object.entries(need.mix)) {
    if (need.recurring) out[r] = need.recurring.monthlyWork * w;
    else out[r] = need.work * w / Math.max(5, (days ?? need.desiredDays) * 5 / 7) * WORKDAYS_PER_MONTH;
  }
  return out;
}

export interface RoleCapacity {
  role: string; name: string; staff: number; arriving: number; absent: number;
  capacity: number;        // u/mois, salariés présents (hors arrivées)
  upcoming: number;        // u/mois apportées par les arrivées
  recurring: number;       // charge des contrats récurrents
  projects: number;        // charge des projets pour tenir les échéances
  demand: number;          // recurring + projects
  free: number;            // capacity - demand
  load: number;            // demand / capacity
  pipeline: number;        // charge supplémentaire si les opportunités ouvertes sont signées
}

export interface CapacityReport {
  roles: RoleCapacity[];
  capacity: number; demand: number; free: number; load: number; pipeline: number;
  freeValue: number;       // capacité libre valorisée au prix moyen du marché (€ / mois)
  verdict: 'disponible' | 'tendu' | 'saturé';
  bottleneck?: RoleCapacity;
  projects: { project: Project; required: number; current: number; late: boolean }[];
}

/** Le dirigeant ne compte dans la capacité que s'il produit réellement : affecté à un projet, ou mis à disposition de la délégation opérations */
export function founderProduces(s: GameState) {
  const f = s.employees.find(e => e.isFounder);
  if (!f) return false;
  if (f.assignments.some(id => { const p = projectById(s, id); return !!p && isActive(p); })) return true;
  const o = s.delegation.operations;
  return o.enabled && o.includeFounder && s.employees.some(e => e.isHead && e.role === 'pm');
}

// mémorisé tant que la journée, l'effectif, les projets et les opportunités ne changent pas
const capCache = new WeakMap<GameState, { key: string; rep: CapacityReport }>();
export function capacityReport(s: GameState): CapacityReport {
  const key = `${s.day}|${s.employees.length}|${s.projects.length}|${s.opportunities.length}|${founderProduces(s)}`;
  const c = capCache.get(s);
  if (c && c.key === key) return c.rep;
  const rep = computeCapacityReport(s);
  capCache.set(s, { key, rep });
  return rep;
}
function computeCapacityReport(s: GameState): CapacityReport {
  const sectors = [s.company.sector, ...s.company.secondarySectors];
  const roleIds = new Set<string>(sectors.flatMap(id => SECTOR_MAP[id].roles.map(r => r.id)));
  for (const p of s.projects.filter(isActive)) for (const r of Object.keys(p.work)) roleIds.add(r);
  for (const e of s.employees) if (ALL_ROLES[e.role]?.production || e.isFounder) roleIds.add(e.role);

  const roles: RoleCapacity[] = [];
  for (const role of roleIds) {
    const withFounder = founderProduces(s);
    const staff = s.employees.filter(e => e.role === role && (!e.isFounder || withFounder));
    const present = staff.filter(e => e.status !== 'arrivée');
    const rc: RoleCapacity = {
      role, name: ALL_ROLES[role]?.name ?? role, staff: present.length, arriving: staff.length - present.length,
      absent: present.filter(e => e.status !== 'actif').length,
      capacity: present.reduce((a, e) => a + monthlyOutput(s, e), 0),
      upcoming: staff.filter(e => e.status === 'arrivée').reduce((a, e) => a + monthlyOutput(s, e), 0),
      recurring: 0, projects: 0, demand: 0, free: 0, load: 0, pipeline: 0,
    };
    for (const p of s.projects.filter(isActive)) {
      const rate = requiredMonthlyRate(s, p, role);
      if (p.recurring) rc.recurring += rate; else rc.projects += rate;
    }
    for (const o of s.opportunities.filter(o => ['à étudier', 'devis envoyé', 'négociation'].includes(o.status))) {
      rc.pipeline += needMonthlyLoad(o.need, o.quote?.days)[role] ?? 0;
    }
    rc.demand = rc.recurring + rc.projects;
    rc.free = rc.capacity - rc.demand;
    rc.load = rc.capacity > 0 ? rc.demand / rc.capacity : rc.demand > 0 ? 9.99 : 0;
    if (rc.staff || rc.arriving || rc.demand > 0.01 || rc.pipeline > 0.01) roles.push(rc);
  }
  roles.sort((a, b) => b.load - a.load);
  const capacity = roles.reduce((a, r) => a + r.capacity, 0);
  const demand = roles.reduce((a, r) => a + r.demand, 0);
  const free = roles.reduce((a, r) => a + Math.max(0, r.free), 0);
  const pipeline = roles.reduce((a, r) => a + r.pipeline, 0);
  const load = capacity > 0 ? demand / capacity : 0;
  const bottleneck = roles.find(r => r.demand > 0 && r.load > 0.9);
  const verdict = load > 0.95 || roles.some(r => r.load > 1.1 && r.demand > 5) ? 'saturé' : load > 0.8 || bottleneck ? 'tendu' : 'disponible';
  const unitPrice = SECTOR_MAP[s.company.sector].unitPrice * s.market.costIndex;
  const projects = s.projects.filter(isActive).map(project => {
    const required = Object.keys(project.work).reduce((a, r) => a + requiredMonthlyRate(s, project, r), 0) / WORKDAYS_PER_MONTH;
    const current = planDay(s, project).daily;
    return { project, required, current, late: !project.recurring && current < required * 0.95 };
  }).sort((a, b) => (b.required - b.current) - (a.required - a.current));
  return { roles, capacity, demand, free, load, pipeline, freeValue: free * unitPrice, verdict, bottleneck, projects };
}

/** Test d'un nouveau besoin : la capacité libre de chaque métier suffit-elle ? */
export function fitNeed(s: GameState, need: Need, days?: number) {
  const rep = capacityReport(s);
  const add = needMonthlyLoad(need, days);
  const rows = Object.entries(add).map(([role, extra]) => {
    const rc = rep.roles.find(r => r.role === role);
    const capacity = (rc?.capacity ?? 0) + (rc?.upcoming ?? 0);
    const demand = (rc?.demand ?? 0) + extra;
    return { role, name: ALL_ROLES[role]?.name ?? role, extra, free: capacity - (rc?.demand ?? 0), loadAfter: capacity > 0 ? demand / capacity : 9.99, missing: !rc || rc.staff + rc.arriving === 0 };
  });
  const worst = Math.max(...rows.map(r => r.loadAfter));
  // délai réaliste : temps pour absorber ce besoin avec la capacité libre de chaque métier
  let realistic: number | null = null;
  if (!need.recurring && rows.every(r => !r.missing)) {
    const wd = Math.max(...rows.map(r => {
      const units = need.work * (need.mix[r.role] ?? 0);
      const freePerDay = Math.max(r.free, (rep.roles.find(x => x.role === r.role)?.capacity ?? 0) * 0.15) / WORKDAYS_PER_MONTH;
      return units / Math.max(0.5, freePerDay);
    }));
    realistic = Math.ceil(wd * 7 / 5) + 2;
  }
  const verdict = rows.some(r => r.missing) ? 'compétence manquante' : worst <= 0.85 ? 'ok' : worst <= 1.05 ? 'tendu' : 'saturé';
  return { rows, verdict, worst, realistic };
}

export function remainingWork(p: Project) { return remaining(p); }

export interface StaffingNeed { role: string; name: string; staff: number; arriving: number; needed: number; load: number; loadWithPipeline: number; surplus: number }

/** Effectif utile par métier de production pour tenir la charge (contrats + projets + moitié du pipeline) sous le seuil visé.
 *  La charge projet est lissée (reste à faire étalé sur au moins 15 jours ouvrés) pour qu'un projet en retard ou une échéance
 *  proche ne déclenche pas d'embauches. */
export function staffingNeeds(s: GameState, loadMax = 0.85): StaffingNeed[] {
  const rep = capacityReport(s);
  return rep.roles.filter(r => ALL_ROLES[r.role]?.production).map(r => {
    let projects = 0;
    for (const p of s.projects.filter(p => isActive(p) && !p.recurring)) {
      const w = p.work[r.role]; if (!w) continue;
      const sub = p.subcontracts.filter(x => x.role === r.role).reduce((a, x) => a + Math.max(0, x.units - x.done), 0);
      projects += Math.max(0, w.total - w.done - sub) / Math.max(15, workdaysBetween(s.day, p.dueDay)) * WORKDAYS_PER_MONTH;
    }
    const demand = r.recurring + projects;
    const want = demand + 0.5 * r.pipeline;
    const heads = r.staff + r.arriving;
    const total = r.capacity + r.upcoming;
    const perHead = heads ? total / heads : 130;
    // projets en retard sur ce métier : l'équipe est en réalité sous-dimensionnée (dispersion, absences)
    const late = rep.projects.some(x => x.late && !x.project.recurring && (x.project.work[r.role]?.total ?? 0) - (x.project.work[r.role]?.done ?? 0) > 1);
    const needed = Math.max(want > 0 ? Math.max(1, Math.ceil(want / (perHead * loadMax))) : 0, late && !r.arriving ? heads + 1 : 0);
    return {
      role: r.role, name: r.name, staff: r.staff, arriving: r.arriving, needed,
      load: total ? demand / total : demand > 0 ? 9 : 0,
      loadWithPipeline: total ? want / total : want > 0 ? 9 : 0,
      surplus: late ? 0 : Math.max(0, heads - Math.max(1, Math.ceil(want / (perHead * 0.75)))),
    };
  });
}
