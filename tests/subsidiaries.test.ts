import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { migrate } from '../src/engine/newGame';
import { advanceDay } from '../src/engine/simulation';
import { appointSubCeo, buyMinority, ceoCandidates, injectCapital, sellStake, setSubPolicy, subGrowth, subsidiaryMonth, upstreamCash } from '../src/engine/systems/subsidiaries';
import { checkGroupAlerts, entityRanking, groupAlerts, normalizeSite } from '../src/engine/systems/agencies';
import type { GameState, Subsidiary } from '../src/engine/types';

const load = () => migrate(JSON.parse(readFileSync(new URL('./fixtures/midgame.json', import.meta.url), 'utf8')));
const mkSub = (over: Partial<Subsidiary> = {}): Subsidiary => ({ id: 'sub1', name: 'Atlas', sector: 'consulting' as any, headcount: 14, monthlyRevenue: 150000, margin: 0.1, growth: 0.06, ownership: 1, acquiredDay: 0, price: 2e6, integration: 100, history: [], ...over });
function withSub(over: Partial<Subsidiary> = {}): GameState { const s = load(); s.cash = 5e6; s.cashReserve = 0; s.subsidiaries.push(mkSub(over)); return s; }
const filiales = (s: GameState) => s.ledger.filter(l => l.category === 'Filiales').reduce((a, l) => a + l.amount, 0);

describe('filiales pilotées', () => {
  it('par défaut, tout le résultat remonte au groupe comme avant', () => {
    const s = withSub();
    const before = filiales(s);
    subsidiaryMonth(s, s.subsidiaries[0]);
    const h = s.subsidiaries[0].history!.at(-1)!;
    expect(filiales(s) - before).toBe(Math.round(h.profit));
    expect(s.subsidiaries[0].cash ?? 0).toBe(0);
  });

  it('un dividende partiel constitue une trésorerie qui accélère la croissance', () => {
    const s = withSub();
    const sub = s.subsidiaries[0];
    setSubPolicy(s, sub.id, { payoutPct: 30 });
    const g0 = subGrowth(sub);
    for (let i = 0; i < 6; i++) subsidiaryMonth(s, sub);
    expect(sub.cash).toBeGreaterThan(0);
    expect(sub.retained).toBeCloseTo(sub.cash!, 0);
    expect(subGrowth(sub)).toBeGreaterThan(g0);
  });

  it('le capital injecté ne peut pas remonter en dividende', () => {
    const s = withSub();
    const sub = s.subsidiaries[0];
    expect(injectCapital(s, sub.id, 1_000_000).ok).toBe(true);
    expect(upstreamCash(s, sub.id).ok).toBe(false);
  });

  it('ouverture du capital : 51 % minimum, rachat des minoritaires, augmentation de capital relutive', () => {
    const s = withSub();
    const sub = s.subsidiaries[0];
    expect(sellStake(s, sub.id, 0.6).ok).toBe(false);
    const cash = s.cash;
    expect(sellStake(s, sub.id, 0.3).ok).toBe(true);
    expect(sub.ownership).toBeCloseTo(0.7);
    expect(s.cash).toBeGreaterThan(cash);
    injectCapital(s, sub.id, 2_000_000);
    expect(sub.ownership).toBeGreaterThan(0.7);
    expect(buyMinority(s, sub.id).ok).toBe(true);
    expect(sub.ownership).toBe(1);
  });

  it('nommer un dirigeant : externe (honoraires) ou interne (quitte le siège)', () => {
    const s = withSub();
    const sub = s.subsidiaries[0];
    const cands = ceoCandidates(s, sub);
    expect(cands.filter(c => !c.internal).length).toBe(3);
    expect(ceoCandidates(s, sub).map(c => c.name)).toEqual(cands.map(c => c.name));   // stable dans le mois
    const cash = s.cash;
    expect(appointSubCeo(s, sub.id, 'ext0').ok).toBe(true);
    expect(s.cash).toBeLessThan(cash);
    const internal = ceoCandidates(s, sub).find(c => c.internal);
    if (internal) {
      const n = s.employees.length;
      expect(appointSubCeo(s, sub.id, internal.id).ok).toBe(true);
      expect(s.employees.length).toBe(n - 1);
      expect(sub.ceo?.internal).toBe(true);
    }
  });
});

describe('pilotage du groupe', () => {
  it('alerte une seule fois quand une filiale perd de l\'argent 3 mois de suite', () => {
    const s = withSub({ margin: -0.12, growth: -0.05 });
    s.subsidiaries[0].margin = -0.12;
    for (let i = 0; i < 3; i++) { subsidiaryMonth(s, s.subsidiaries[0]); s.subsidiaries[0].margin = -0.12; }
    expect(groupAlerts(s).some(a => a.key === 'sub-loss-sub1')).toBe(true);
    const count = () => s.notifications.filter(n => n.text.includes('en perte 3 mois')).length;
    checkGroupAlerts(s);
    expect(count()).toBe(1);
    checkGroupAlerts(s);
    expect(count()).toBe(1);
  });

  it('signale une agence sans directeur et classe les entités par marge', () => {
    const s = withSub();
    s.sites.push(normalizeSite({ id: 'ag', city: 'Lyon', region: 'Auvergne-Rhône-Alpes', desks: 20, rent: 3500, openedDay: s.day }));
    s.employees.find(e => !e.isFounder)!.siteId = 'ag';
    expect(groupAlerts(s).some(a => a.key === 'ag-nodir-ag')).toBe(true);
    for (let i = 0; i < 100; i++) { advanceDay(s); s.pendingEvents = []; }
    const r = entityRanking(s);
    expect(r.length).toBe(3);
    for (let i = 1; i < r.length; i++) expect(r[i - 1].margin).toBeGreaterThanOrEqual(r[i].margin);
  });
});
