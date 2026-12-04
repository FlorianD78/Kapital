import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { migrate } from '../src/engine/newGame';
import { advanceDay } from '../src/engine/simulation';
import { appointHead, changeRole, dailyStaff } from '../src/engine/systems/hr';
import { setDelegation } from '../src/engine/systems/delegation';
import { runSocial, socialClimate } from '../src/engine/systems/social';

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
