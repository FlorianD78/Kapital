import { unassignEmployee } from '../src/engine/systems/projects';
// La délégation doit faire tourner l'entreprise sans aucune intervention du joueur.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/engine/newGame';
import { advanceDay } from '../src/engine/simulation';
import { resolveEvent } from '../src/engine/systems/events';
import { employeeFromCandidate, makeCandidate } from '../src/engine/generators';
import { autoStaffProject, balanceWorkload, delegationStatus, setDelegation } from '../src/engine/systems/delegation';
import { fire } from '../src/engine/systems/hr';
import { metrics } from '../src/engine/systems/finance';
import type { GameState } from '../src/engine/types';

function hireDirect(s: GameState, role: string, head = false) {
  const c = makeCandidate(s, 'test', role, head ? 'senior' : 'confirmé', 5, 9999);
  const e = employeeFromCandidate(s, c, c.expectedSalary, s.day);
  e.isHead = head;
  s.employees.push(e);
  return e;
}

function play(s: GameState, days: number) {
  for (let d = 0; d < days && !s.gameOver; d++) {
    advanceDay(s);
    for (const ev of [...s.pendingEvents]) resolveEvent(s, ev.id, 0);
  }
}

describe('Délégation aux responsables', () => {
  it('fait tourner commercial, opérations, RH et finance en autonomie', () => {
    const s = createGame({ name: 'Auto', ceo: 'Flo Martin', slogan: '', logo: { initials: 'AU', color: '#000', shape: 'circle' }, city: 'Rennes', region: 'Bretagne', country: 'France', sector: 'software', capital: 500000, difficulty: 'normal', premisesId: 3, seed: 99 });
    s.tier = 1; s.premises.desks = 10; s.cashReserve = 50000;
    for (const r of ['dev', 'dev', 'dev', 'designer', 'qa']) hireDirect(s, r);
    for (const r of ['sales', 'pm', 'hr', 'finance']) hireDirect(s, r, true);
    // sans activation : rien ne se passe
    expect(delegationStatus(s, 'operations').active).toBe(false);
    for (const d of ['operations', 'rh', 'finance'] as const) setDelegation(s, d, { enabled: true });
    setDelegation(s, 'commercial', { enabled: true, quoteMode: 'auto', campaignBudget: 3000 });
    expect(s.delegation.rh.targets.dev).toBe(3);
    for (const d of ['operations', 'rh', 'commercial', 'finance'] as const) expect(delegationStatus(s, d).active).toBe(true);

    play(s, 150);
    const m = metrics(s);
    const depts = new Set(s.delegationLog.map(l => l.dept));
    console.log(`\nDélégation 150 j : ${s.stats.contractsWon} contrats, ${s.stats.projectsDelivered} livrés, CA 12 m ${Math.round(m.revenue12)} €, trésorerie ${Math.round(s.cash)} €, journal ${s.delegationLog.length} entrées (${[...depts].join(', ')})`);
    expect(s.gameOver).toBeUndefined();
    expect(s.stats.contractsWon).toBeGreaterThan(0);
    expect(s.stats.projectsDelivered).toBeGreaterThan(0);
    expect(depts.has('operations')).toBe(true);
    expect(depts.has('commercial')).toBe(true);
    // aucun projet actif ne reste sans équipe alors que des développeurs sont libres
    // aucun projet ne reste durablement sans équipe alors que des développeurs sont libres
    const idleDevs = s.employees.filter(e => e.role === 'dev' && !e.isFounder && e.status === 'actif' && !e.assignments.length);
    const unstaffed = s.projects.filter(p => ['à planifier', 'en attente'].includes(p.status) && p.startDay < s.day - 10 && p.work.dev && p.work.dev.done < p.work.dev.total);
    expect(idleDevs.length > 0 && unstaffed.length > 0).toBe(false);

    // départ d'un développeur → la RH relance un recrutement pour revenir à l'effectif cible
    const dev = s.employees.find(e => e.role === 'dev')!;
    fire(s, dev.id);
    s.cash = Math.max(s.cash, 200000);
    play(s, 45);
    const devs = s.employees.filter(e => e.role === 'dev').length + s.candidates.filter(c => c.role === 'dev' && c.status === 'offre').length;
    expect(s.recruitments.some(r => r.role === 'dev') || devs >= 3).toBe(true);
    expect(devs).toBeGreaterThanOrEqual(3);
  });

  it('propose des actions ponctuelles sans responsable', () => {
    const s = createGame({ name: 'Manuel', ceo: 'Flo Martin', slogan: '', logo: { initials: 'MA', color: '#000', shape: 'circle' }, city: 'Rennes', region: 'Bretagne', country: 'France', sector: 'software', capital: 100000, difficulty: 'normal', premisesId: 3, seed: 5 });
    for (const r of ['dev', 'dev', 'designer']) hireDirect(s, r);
    expect(delegationStatus(s, 'operations').active).toBe(false);
    expect(balanceWorkload(s).ok).toBe(false); // aucun projet
    // un projet fictif minimal via le moteur commercial est long à obtenir : on vérifie l'API sur un projet injecté
    s.projects.push({
      id: 'p1', name: 'Test — Client', companyId: 'x', opportunityId: 'o', description: '', type: 'Logiciel', contractAmount: 20000, estimatedCost: 8000,
      startDay: s.day, dueDay: s.day + 40, difficulty: 2, work: { dev: { total: 140, done: 0 }, designer: { total: 30, done: 0 } }, qSum: 0, qWeight: 0, assigned: [],
      pace: 'normal', priority: 2, qaLevel: 0, tools: 0, subcontracts: [], costs: { labor: 0, materials: 0, subcontract: 0, other: 0 }, status: 'à planifier',
      quote: { price: 20000, days: 40, depositPct: 0, paymentTerms: 30, penaltyPct: 0, warrantyMonths: 0, options: [], sentDay: 0 }, penalties: 0, issues: [],
      materialsRate: 0, dailyLog: [], idealTeam: 4, invoicedMilestone: false,
    });
    const r = autoStaffProject(s, 'p1');
    expect(r.ok).toBe(true);
    // 2 développeurs salariés + le dirigeant (développeur, mis à disposition par défaut) + le designer
    expect(s.projects[0].assigned.length).toBe(4);
    expect(s.projects[0].assigned).toContain(s.employees.find(e => e.isFounder)!.id);
    // sans le dirigeant
    s.delegation.operations.includeFounder = false;
    for (const id of [...s.projects[0].assigned]) unassignEmployee(s, 'p1', id);
    autoStaffProject(s, 'p1');
    expect(s.projects[0].assigned.length).toBe(3);
  });
});
