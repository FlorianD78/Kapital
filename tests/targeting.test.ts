import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { migrate } from '../src/engine/newGame';
import { advanceDay } from '../src/engine/simulation';
import { appointHead, changeRole } from '../src/engine/systems/hr';
import { setDelegation } from '../src/engine/systems/delegation';
import { campaignPlan, runCampaigns, segKey, segmentReport } from '../src/engine/systems/targeting';
import type { GameState } from '../src/engine/types';

const load = () => migrate(JSON.parse(readFileSync(new URL('./fixtures/midgame.json', import.meta.url), 'utf8')));
function withSales(): GameState {
  const s = load();
  const staff = s.employees.filter(e => !e.isFounder).sort((a, b) => b.skill - a.skill);
  changeRole(s, staff[0].id, 'sales'); staff[0].level = 'confirmé'; staff[0].status = 'actif';
  expect(appointHead(s, staff[0].id).ok).toBe(true);
  changeRole(s, staff[1].id, 'sales'); staff[1].status = 'actif';
  s.campaigns = []; s.cash = 1_000_000; s.cashReserve = 0;
  setDelegation(s, 'commercial', { enabled: true, campaignBudget: 3000 } as any);
  return s;
}

describe('ciblage commercial', () => {
  it('migre les anciennes sauvegardes', () => {
    const s = load();
    expect(s.salesStats).toEqual({});
    expect(s.delegation.commercial.targeting).toBe('auto');
    expect(s.delegation.commercial.maxCampaigns).toBe(1);
  });

  it('mesure prospects, coût et signatures par segment', () => {
    const s = withSales();
    for (let i = 0; i < 120; i++) advanceDay(s);
    const stats = Object.values(s.salesStats);
    expect(stats.reduce((a, x) => a + x.leads, 0)).toBeGreaterThan(5);
    expect(stats.reduce((a, x) => a + x.cost, 0)).toBeGreaterThan(0);
    expect(s.campaigns.some(c => c.auto)).toBe(true);
  });

  it('privilégie un segment dont la rentabilité mesurée est meilleure', () => {
    const s = withSales();
    const segs = segmentReport(s);
    const [a, b] = [segs[0], segs[1]];
    // b devient très rentable, a décevant
    s.salesStats[b.key] = { leads: 60, cost: 20000, opps: 30, won: 20, revenue: 2e6, margin: 8e5 };
    s.salesStats[a.key] = { leads: 60, cost: 20000, opps: 5, won: 0, revenue: 0, margin: 0 };
    const after = segmentReport(s);
    expect(after[0].key).toBe(b.key);
    expect(after.findIndex(x => x.key === a.key)).toBeGreaterThan(5);
    expect(after[0].observedRoi!).toBeGreaterThan(30);
  });

  it('respecte le ciblage manuel', () => {
    const s = withSales();
    s.delegation.commercial.targeting = 'manuel';
    s.delegation.commercial.sectors = ['retail']; s.delegation.commercial.sizes = ['PME'];
    const plan = campaignPlan(s);
    expect(plan.plans.length).toBe(1);
    expect(segKey(plan.plans[0].sector, plan.plans[0].size)).toBe('retail|PME');
    runCampaigns(s);
    const c = s.campaigns.find(x => x.auto)!;
    expect(c.targetSector).toBe('retail'); expect(c.sizes).toEqual(['PME']);
  });

  it('mène plusieurs campagnes en parallèle sur des segments distincts', () => {
    const s = withSales();
    s.delegation.commercial.maxCampaigns = 2;
    runCampaigns(s);
    const auto = s.campaigns.filter(c => c.auto);
    expect(auto.length).toBe(2);
    expect(new Set(auto.map(c => c.targetSector + c.sizes[0])).size).toBe(2);
    expect(auto[0].salesIds.some(id => auto[1].salesIds.includes(id))).toBe(false);
  });

  it("s'abstient quand la file de prospects à contacter déborde", () => {
    const s = withSales();
    const p0 = { companyId: s.companies[0].id, status: 'nouveau', interest: 80, quality: 'qualifié', source: 'campagne', createdDay: s.day, lastContactDay: s.day, log: [] } as any;
    for (let i = 0; i < 200; i++) s.prospects.push({ ...p0, id: `t${i}` });
    const plan = campaignPlan(s);
    expect(plan.plans.length).toBe(0);
    expect(plan.blocked).toMatch(/file de prospects/);
  });
});
