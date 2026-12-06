// Sélecteurs d'interface : tout est calculé depuis l'état réel du jeu.
import type { DeptId, Employee, GameState, RoomType } from '../engine/types';
import { groupAlerts } from '../engine/systems/agencies';
import { ALL_ROLES } from '../engine/data/sectors';
import { metrics } from '../engine/systems/finance';
import { isActive } from '../engine/systems/projects';
import { hrCapacity } from '../engine/systems/hr';
import { pendingSalesActions, salesCapacity } from '../engine/systems/commercial';

export function deptOf(e: Employee): DeptId { return e.isFounder ? 'direction' : (ALL_ROLES[e.role]?.dept ?? 'production'); }

export function staffOfDept(s: GameState, dept: DeptId) {
  return s.employees.filter(e => deptOf(e) === dept);
}

export function headOf(s: GameState, dept: DeptId) {
  if (dept === 'direction') return s.employees.find(e => e.isFounder);
  return s.employees.find(e => e.isHead && deptOf(e) === dept);
}

/** Pièce dans laquelle travaille un salarié */
export function roomOf(s: GameState, e: Employee): RoomType {
  const has = (t: RoomType) => s.premises.rooms.some(r => r.type === t);
  const d = deptOf(e);
  const map: Partial<Record<DeptId, RoomType>> = { direction: 'direction', commercial: 'commercial', rh: 'rh', finance: 'finance', operations: 'operations', it: 'it', accueil: 'accueil' };
  const target = map[d];
  if (target && has(target)) return target;
  if (has('openspace')) return 'openspace';
  return 'direction';
}

export function healthScore(s: GameState) {
  const m = metrics(s);
  const cash = Math.min(100, m.runwayDays / 1.8);
  const profit = m.revenue12 > 0 ? Math.max(0, Math.min(100, 50 + m.netMargin * 250)) : 40;
  const staff = s.employees.filter(e => !e.isFounder);
  const sat = staff.length ? staff.reduce((a, e) => a + e.satisfaction, 0) / staff.length : 70;
  const active = s.projects.filter(isActive);
  const projHealth = active.length ? 100 - active.filter(p => p.status === 'en retard' || p.status === 'en difficulté').length / active.length * 100 : 70;
  return Math.round(cash * 0.3 + profit * 0.25 + s.reputation * 0.15 + sat * 0.15 + projHealth * 0.15);
}

export interface Problem { text: string; level: 'alerte' | 'danger' | 'info'; view?: string }

export function problems(s: GameState, dept?: DeptId | 'all'): Problem[] {
  const out: (Problem & { dept: DeptId })[] = [];
  const m = metrics(s);
  if (m.runwayDays < 45) out.push({ dept: 'finance', text: `Trésorerie critique : ${Math.round(m.runwayDays)} jours d'autonomie`, level: 'danger', view: 'finance' });
  else if (m.runwayDays < 90) out.push({ dept: 'finance', text: `Trésorerie à surveiller : ${Math.round(m.runwayDays)} jours d'autonomie`, level: 'alerte', view: 'finance' });
  const overdue = s.invoices.filter(i => i.status === 'en retard' || i.status === 'impayée');
  if (overdue.length) out.push({ dept: 'finance', text: `${overdue.length} facture(s) en retard de paiement`, level: 'alerte', view: 'finance' });
  const late = s.projects.filter(p => isActive(p) && (p.status === 'en retard' || p.status === 'en difficulté'));
  if (late.length) out.push({ dept: 'operations', text: `${late.length} projet(s) en retard ou en difficulté`, level: 'danger', view: 'operations' });
  const unstaffed = s.projects.filter(p => isActive(p) && !p.assigned.length && !p.subcontracts.some(x => x.done < x.units));
  if (unstaffed.length) out.push({ dept: 'operations', text: `${unstaffed.length} projet(s) sans équipe affectée`, level: 'alerte', view: 'operations' });
  const valid = s.projects.filter(p => p.status === 'en validation' && s.day >= (p.validationDay ?? 0));
  if (valid.length) out.push({ dept: 'operations', text: `${valid.length} projet(s) prêt(s) à être livré(s)`, level: 'info', view: 'operations' });
  const drafts = s.opportunities.filter(o => o.status === 'à étudier' && o.draft);
  if (drafts.length) out.push({ dept: 'commercial', text: `${drafts.length} devis préparé(s) à valider`, level: 'alerte', view: 'commercial' });
  const toQuote = s.opportunities.filter(o => o.status === 'à étudier' && !o.draft);
  if (toQuote.length) out.push({ dept: 'commercial', text: `${toQuote.length} besoin(s) client en attente de devis`, level: 'alerte', view: 'commercial' });
  const counters = s.opportunities.filter(o => o.status === 'négociation');
  if (counters.length) out.push({ dept: 'commercial', text: `${counters.length} contre-proposition(s) à traiter`, level: 'alerte', view: 'commercial' });
  if (pendingSalesActions(s) >= salesCapacity(s)) out.push({ dept: 'commercial', text: 'Équipe commerciale saturée', level: 'alerte', view: 'commercial' });
  const neverContacted = s.prospects.filter(p => p.status === 'nouveau' && !p.pending).length;
  if (neverContacted >= 5) out.push({ dept: 'commercial', text: `${neverContacted} prospects jamais contactés`, level: 'info', view: 'commercial' });
  const cands = s.candidates.filter(c => c.status === 'disponible');
  if (cands.length) out.push({ dept: 'rh', text: `${cands.length} candidature(s) à examiner`, level: 'info', view: 'rh' });
  const tired = s.employees.filter(e => e.fatigue > 70);
  if (tired.length) out.push({ dept: 'rh', text: `${tired.length} salarié(s) épuisé(s)`, level: 'alerte', view: 'rh' });
  const unhappy = s.employees.filter(e => !e.isFounder && e.satisfaction < 40);
  if (unhappy.length) out.push({ dept: 'rh', text: `${unhappy.length} salarié(s) très insatisfait(s)`, level: 'danger', view: 'rh' });
  const idle = s.employees.filter(e => e.status === 'actif' && ALL_ROLES[e.role]?.production && !e.isFounder && !e.assignments.length);
  if (idle.length) out.push({ dept: 'operations', text: `${idle.length} salarié(s) de production sans projet`, level: 'info', view: 'operations' });
  for (const a of (s.sites.length || s.subsidiaries.length) ? groupAlerts(s) : []) out.push({ dept: 'direction', text: a.text, level: a.level, view: 'groupe' });
  if (s.employees.length >= m.capacity) out.push({ dept: 'direction', text: `Locaux complets (${s.employees.length}/${m.capacity} postes)`, level: 'alerte', view: 'locaux' });
  if (s.it.incidentUntil > s.day) out.push({ dept: 'it', text: 'Incident informatique en cours', level: 'danger', view: 'it' });
  if (s.it.security === 0 && s.employees.length > 6) out.push({ dept: 'it', text: 'Aucune protection cybersécurité', level: 'alerte', view: 'it' });
  if (s.pendingEvents.length) out.push({ dept: 'direction', text: `${s.pendingEvents.length} décision(s) en attente`, level: 'alerte' });
  if (s.recruitments.filter(r => r.endDay >= s.day).length >= hrCapacity(s)) out.push({ dept: 'rh', text: 'Capacité de recrutement saturée', level: 'info', view: 'rh' });
  const unique = out.filter((p, i) => out.findIndex(o => o.text === p.text) === i);
  return dept && dept !== 'all' ? unique.filter(p => p.dept === dept) : unique;
}

export function newsFor(s: GameState, dept: string, n = 6) {
  const map: Record<string, string[]> = {
    direction: ['direction', 'stratégie'], commercial: ['commercial', 'clients'], rh: ['rh'], finance: ['finance'], operations: ['projets'], it: ['it'], accueil: [],
  };
  const keys = map[dept] ?? [];
  return s.notifications.filter(n => !keys.length || (n.dept && keys.includes(n.dept))).slice(0, n);
}

export function roomProblemCount(s: GameState, type: RoomType) {
  const dept: Partial<Record<RoomType, DeptId>> = { direction: 'direction', commercial: 'commercial', rh: 'rh', finance: 'finance', operations: 'operations', it: 'it' };
  const d = dept[type];
  if (!d) return 0;
  return problems(s, d).filter(p => p.level !== 'info').length;
}

export const ROOM_VIEW: Record<RoomType, string> = {
  direction: 'direction', commercial: 'commercial', rh: 'rh', finance: 'finance', operations: 'operations', reunion: 'reunion',
  it: 'it', accueil: 'accueil', openspace: 'openspace', repos: 'repos', stockage: 'stockage',
};
