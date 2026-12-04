// Plan de charge et limites d'affectation (projets ponctuels / contrats récurrents séparés).
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/engine/newGame';
import { capacityReport, fitNeed, MAX_RECURRING } from '../src/engine/systems/capacity';
import { assignEmployee } from '../src/engine/systems/projects';
import { employeeFromCandidate, makeCandidate } from '../src/engine/generators';
import type { GameState, Project } from '../src/engine/types';

function project(id: string, recurring: boolean, work: Record<string, number>, due: number): Project {
  return {
    id, name: `${id} — Client`, companyId: 'x', opportunityId: 'o', description: '', type: 'Test', contractAmount: 10000, estimatedCost: 0, startDay: 0, dueDay: due, difficulty: 2,
    work: Object.fromEntries(Object.entries(work).map(([r, t]) => [r, { total: t, done: 0 }])), qSum: 0, qWeight: 0, assigned: [], pace: 'normal', priority: 2, qaLevel: 0, tools: 0, subcontracts: [],
    costs: { labor: 0, materials: 0, subcontract: 0, other: 0 }, status: 'en cours', quote: { price: 10000, days: due, depositPct: 0, paymentTerms: 30, penaltyPct: 0, warrantyMonths: 0, options: [], sentDay: 0 },
    penalties: 0, issues: [], materialsRate: 0, dailyLog: [], idealTeam: 2, invoicedMilestone: false,
    recurring: recurring ? { months: 12, monthlyFee: 1000, monthlyWork: Object.values(work).reduce((a, b) => a + b, 0), monthIndex: 1, monthDone: 0, monthsDone: 1, scoreSum: 0 } : undefined,
  };
}

describe('Plan de charge', () => {
  it('sépare les limites : 4 projets ponctuels et 6 contrats récurrents', () => {
    const s: GameState = createGame({ name: 'T', ceo: 'A B', slogan: '', logo: { initials: 'T', color: '#000', shape: 'circle' }, city: 'Paris', region: 'Île-de-France', country: 'France', sector: 'realestate', capital: 100000, difficulty: 'normal', premisesId: 3, seed: 3 });
    const c = makeCandidate(s, 't', 'manager_prop', 'confirmé', 0, 999); const e = employeeFromCandidate(s, c, c.expectedSalary, s.day); s.employees.push(e);
    for (let i = 0; i < 7; i++) s.projects.push(project(`r${i}`, true, { manager_prop: 15 }, 400));
    for (let i = 0; i < 5; i++) s.projects.push(project(`m${i}`, false, { manager_prop: 50 }, 60));
    const rec = [0, 1, 2, 3, 4, 5, 6].map(i => assignEmployee(s, `r${i}`, e.id).ok);
    expect(rec.filter(Boolean).length).toBe(MAX_RECURRING);
    const main = [0, 1, 2, 3, 4].map(i => assignEmployee(s, `m${i}`, e.id).ok);
    expect(main.filter(Boolean).length).toBe(4);
  });

  it('mesure capacité, charge et disponibilité par métier', () => {
    const s: GameState = createGame({ name: 'T', ceo: 'A B', slogan: '', logo: { initials: 'T', color: '#000', shape: 'circle' }, city: 'Paris', region: 'Île-de-France', country: 'France', sector: 'realestate', capital: 100000, difficulty: 'normal', premisesId: 3, seed: 3 });
    for (const r of ['manager_prop', 'legal']) { const c = makeCandidate(s, 't', r, 'confirmé', 0, 999); s.employees.push(employeeFromCandidate(s, c, c.expectedSalary, s.day)); }
    s.projects.push(project('r', true, { manager_prop: 40, legal: 10 }, 400));
    const rep = capacityReport(s);
    const mp = rep.roles.find(r => r.role === 'manager_prop')!;
    expect(mp.capacity).toBeGreaterThan(60);
    expect(Math.round(mp.recurring)).toBe(40);
    expect(mp.free).toBeCloseTo(mp.capacity - 40, 5);
    // un besoin trop gros sature l'équipe
    const big = fitNeed(s, { templateId: 'x', name: 'x', type: 'Conseil', description: '', budget: 1, urgency: 1, difficulty: 2, desiredDays: 20, mix: { manager_prop: 1 }, work: 600, strategic: 1, materialsRate: 0 });
    expect(big.verdict).toBe('saturé');
    expect(big.realistic!).toBeGreaterThan(20);
    const small = fitNeed(s, { templateId: 'x', name: 'x', type: 'Conseil', description: '', budget: 1, urgency: 1, difficulty: 2, desiredDays: 30, mix: { manager_prop: 1 }, work: 15, strategic: 1, materialsRate: 0 });
    expect(small.verdict).toBe('ok');
  });

});
