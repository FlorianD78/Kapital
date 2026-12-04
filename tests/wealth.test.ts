import { describe, it, expect } from 'vitest';
import { createGame } from '../src/engine/newGame';
import { advanceDay } from '../src/engine/simulation';
import { metrics } from '../src/engine/systems/finance';
import { resolveEvent } from '../src/engine/systems/events';
import {
  buyAsset, buyBuilding, buyback, capitalIncrease, dueDiligence, founderSell, investVenture, refreshDeals, refreshListings,
  sellPosition, setDividendPolicy, setFoundation, setGuidance, setMandate, wealthSummary, AMBITIONS,
} from '../src/engine/systems/wealth';

function richGame() {
  const s = createGame({ name: 'Test', ceo: 'A B', slogan: '', logo: { initials: 'T', color: '#000', shape: 'circle' }, city: 'Paris', region: 'Île-de-France', country: 'France', sector: 'realestate', capital: 100000, difficulty: 'normal', premisesId: 3, seed: 7 } as any);
  s.tier = 4; s.cash = 80e6; s.reputation = 80;
  return s;
}
const run = (s: any, n: number) => { for (let i = 0; i < n; i++) { advanceDay(s); for (const e of [...s.pendingEvents]) resolveEvent(s, e.id, e.defId === 'opa' ? 2 : 0); if (s.gameOver) break; } };

describe('patrimoine', () => {
  it('placements : achat, revenus, vente avec plus/moins-value, sans création d\'argent', () => {
    const s = richGame();
    const cash0 = s.cash;
    expect(buyAsset(s, 'monetaire', 5e6).ok).toBe(true);
    expect(buyAsset(s, 'actions', 10e6).ok).toBe(true);
    expect(s.cash).toBeCloseTo(cash0 - 15e6, -2);
    expect(metrics(s).valuation).toBeGreaterThan(s.cash);
    run(s, 120);
    expect(s.wealth.income).toBeGreaterThan(0);
    const pos = s.wealth.positions.find(p => p.asset === 'actions')!;
    const before = s.cash; const v = pos.value;
    expect(sellPosition(s, pos.id).ok).toBe(true);
    expect(s.cash - before).toBeCloseTo(v * (1 - 0.003), -2);
    expect(Number.isFinite(s.cash)).toBe(true);
  });

  it('immobilier : achat à crédit, loyers, crédit remboursé', () => {
    const s = richGame();
    refreshListings(s);
    const l = s.wealth.listings[0];
    expect(buyBuilding(s, l.id, true).ok).toBe(true);
    const b = s.wealth.buildings[0];
    expect(b.loan).toBeGreaterThan(0);
    const loan0 = b.loan;
    run(s, 200);
    expect(s.wealth.buildings[0].loan).toBeLessThan(loan0);
    expect(wealthSummary(s).realEstate).toBeGreaterThan(0);
  });

  it('capital-risque : les participations finissent par bouger', () => {
    const s = richGame();
    refreshDeals(s);
    for (const d of [...s.wealth.deals]) { dueDiligence(s, d.id); expect(investVenture(s, d.id).ok).toBe(true); }
    run(s, 800);
    expect(s.wealth.ventures.some(v => v.history.length > 1)).toBe(true);
  });

  it('bourse : objectifs trimestriels, dividende, rachat, cession du dirigeant', () => {
    const s = richGame();
    s.ipo = { stage: 'cotée', listedDay: s.day - 400, shares: 10_000_000, sharePrice: 20, priceHistory: [] };
    s.capTable = { founder: 0.7, investors: 0.05, public: 0.25, rounds: [] };
    run(s, 40);
    const g = setGuidance(s, 'prudente');
    expect(g.ok || /Trop tard|déjà/.test((g as any).error)).toBe(true);
    expect(setDividendPolicy(s, 0.3).ok).toBe(true);
    const f0 = s.capTable.founder;
    expect(buyback(s, 2e6).ok).toBe(true);
    expect(s.capTable.founder).toBeGreaterThan(f0);
    const sum = s.capTable.founder + s.capTable.investors + s.capTable.public;
    expect(sum).toBeCloseTo(1, 6);
    expect(founderSell(s, 0.1).ok).toBe(true);
    expect(s.wealth.founderWealth).toBeGreaterThan(0);
    expect(capitalIncrease(s, 0.05).ok).toBe(true);
    expect(s.capTable.founder + s.capTable.investors + s.capTable.public).toBeCloseTo(1, 6);
    run(s, 400);
    expect(s.wealth.guidanceTrack.length + (s.notifications.some(n => /sans objectifs/.test(n.text)) ? 1 : 0)).toBeGreaterThan(0);
  });

  it('mandat de gestion et fondation', () => {
    const s = richGame();
    expect(setMandate(s, { enabled: true, profile: 'dynamique' }).ok).toBe(true);
    expect(setFoundation(s, { created: true, cause: 'éducation', monthly: 50000 }).ok).toBe(true);
    run(s, 70);
    expect(s.wealth.positions.length).toBeGreaterThan(0);
    expect(s.wealth.foundation.total).toBeGreaterThan(150000);
    expect(AMBITIONS.length).toBeGreaterThan(15);
  });
});
