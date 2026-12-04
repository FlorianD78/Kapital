import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { migrate } from '../src/engine/newGame';
import { advanceDay } from '../src/engine/simulation';
import { appointHead, changeRole, dailyStaff } from '../src/engine/systems/hr';
import { setDelegation } from '../src/engine/systems/delegation';
import { runSocial, socialClimate, trainingFor } from '../src/engine/systems/social';

const load = () => migrate(JSON.parse(readFileSync(new URL('./fixtures/midgame.json', import.meta.url), 'utf8')));
function withHrHead() {
  const s = load();
  const hr = s.employees.filter(e => !e.isFounder).sort((a, b) => b.skill - a.skill)[0];
  changeRole(s, hr.id, 'hr'); hr.level = 'confirmé';
  expect(appointHead(s, hr.id).ok).toBe(true);
  setDelegation(s, 'rh', { enabled: true, autoRecruit: false } as any);
  return s;
}

describe('politique sociale (délégation RH)', () => {
  it('augmente ceux qui n\'ont pas été augmentés depuis un an, sans dépasser l\'enveloppe', () => {
    const s = withHrHead();
    for (const e of s.employees) e.lastRaiseDay = s.day - 400;
    const before = socialClimate(s).noRaise;
    expect(before).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) runSocial(s, 1);
    const c = socialClimate(s);
    expect(c.noRaise).toBeLessThan(before);
    expect(c.spent).toBeLessThanOrEqual(c.budget + 1);
  });

  it('enveloppe à 0 % : aucune augmentation', () => {
    const s = withHrHead();
    s.delegation.rh.social.raiseBudgetPct = 0; s.delegation.rh.social.autoPromote = false;
    for (const e of s.employees) e.lastRaiseDay = s.day - 400;
    const payroll = s.employees.reduce((a, e) => a + e.salary, 0);
    for (let i = 0; i < 10; i++) runSocial(s, 1);
    expect(s.employees.reduce((a, e) => a + e.salary, 0)).toBe(payroll);
  });

  it('traite les démissions sans solliciter le joueur', () => {
    const s = withHrHead();
    const e = s.employees.find(x => !x.isFounder && x.role !== 'hr')!;
    let handled = false;
    for (let i = 0; i < 4000 && !handled; i++) {
      e.satisfaction = 0;
      const first = s.notifications[0];
      dailyStaff(s);
      const fresh = s.notifications.slice(0, Math.max(0, s.notifications.indexOf(first)));
      handled = fresh.some(x => x.text.startsWith('RH (délégation)') && x.text.includes(e.lastName));
      expect(s.pendingEvents.some(p => p.defId === 'resignation')).toBe(false);
      if (!s.employees.includes(e)) break;
    }
    expect(handled).toBe(true);
  });

  it('une année de jeu tourne sans erreur avec la politique active', () => {
    const s = withHrHead();
    for (let i = 0; i < 365; i++) { advanceDay(s); s.pendingEvents = s.pendingEvents.filter(p => p.defId !== 'resignation'); }
    expect(Number.isFinite(s.cash)).toBe(true);
  });
});

describe('plan de formation (délégation RH)', () => {
  function trainingOnly() {
    const s = withHrHead();
    Object.assign(s.delegation.rh.social, { raiseBudgetPct: 0, autoPromote: false, reviews: false, wellbeingPerHead: 0, moraleBonus: false });
    s.cash = 5_000_000; s.cashReserve = 0;
    return s;
  }
  const payroll = (s: any) => s.employees.reduce((a: number, e: any) => a + (e.isFounder ? 0 : e.salary), 0);

  it('respecte le budget annuel', () => {
    const s = trainingOnly();
    s.delegation.rh.social.trainingMaxAbsentPct = 100;
    for (const e of s.employees) e.digital = 10;
    for (let i = 0; i < 200; i++) runSocial(s, 1);
    const c = socialClimate(s);
    expect(c.trainingSpent).toBeGreaterThan(0);
    expect(c.trainingSpent).toBeLessThanOrEqual(payroll(s) * s.delegation.rh.social.trainingBudgetPct / 100 + 1);
  });

  it('forme d\'abord les responsables au management', () => {
    const s = trainingOnly();
    const head = s.employees.find(e => e.isHead && e.role === 'hr')!;
    head.managerTrained = false; head.fatigue = 0; head.assignments = [];
    expect(trainingFor(head)?.id).toBe('mgmt');
    for (let i = 0; i < 20 && head.status !== 'formation'; i++) runSocial(s, 1);
    expect(head.status).toBe('formation');
  });

  it('n\'envoie personne en formation depuis un projet en retard', () => {
    const s = trainingOnly();
    s.delegation.rh.social.trainingMaxAbsentPct = 100;
    for (const e of s.employees) e.digital = 10;
    const late = s.projects.filter(p => p.assigned.length && p.status !== 'terminé' && p.status !== 'annulé');
    for (const p of late) p.status = 'en retard';
    const lateStaff = new Set(late.flatMap(p => p.assigned));
    expect(lateStaff.size).toBeGreaterThan(0);
    const before = new Map(s.employees.map(e => [e.id, e.status]));
    for (let i = 0; i < 50; i++) runSocial(s, 1);
    for (const id of lateStaff) {
      const e = s.employees.find(x => x.id === id);
      if (e && before.get(id) !== 'formation') expect(e.status).not.toBe('formation');
    }
  });

  it('plafonne le nombre d\'absents simultanés', () => {
    const s = trainingOnly();
    s.delegation.rh.social.trainingBudgetPct = 50; s.delegation.rh.social.trainingMaxAbsentPct = 5;
    for (const e of s.employees) e.digital = 10;
    const cap = Math.max(1, Math.floor(s.employees.filter(e => !e.isFounder).length * 0.05));
    const already = s.employees.filter(e => e.status === 'formation').length;
    for (let i = 0; i < 50; i++) runSocial(s, 1);
    expect(s.employees.filter(e => e.status === 'formation').length).toBeLessThanOrEqual(Math.max(cap, already));
  });
});
