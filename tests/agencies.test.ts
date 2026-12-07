import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { migrate } from '../src/engine/newGame';
import { advanceDay } from '../src/engine/simulation';
import { appointHead, satisfactionTarget, startRecruitment } from '../src/engine/systems/hr';
import { appointDirector, entityReport, normalizeSite, runAgencies, siteForClient, siteNeeds } from '../src/engine/systems/agencies';
import { isActive } from '../src/engine/systems/projects';
import { operatingCosts } from '../src/engine/systems/finance';
import type { GameState } from '../src/engine/types';

const load = () => migrate(JSON.parse(readFileSync(new URL('./fixtures/midgame.json', import.meta.url), 'utf8')));

function withAgency(): GameState {
  const s = load();
  s.tier = 2; s.cash = 2_000_000; s.cashReserve = 0;
  s.sites.push(normalizeSite({ id: 'site_lyon', city: 'Lyon', region: 'Auvergne-Rhône-Alpes', desks: 20, rent: 3500, openedDay: s.day }));
  return s;
}

describe('agences', () => {
  it('migre les anciennes agences avec des valeurs par défaut', () => {
    const raw = JSON.parse(readFileSync(new URL('./fixtures/midgame.json', import.meta.url), 'utf8'));
    raw.sites = [{ id: 'x', city: 'Lille', region: 'Hauts-de-France', desks: 20, rent: 3500, openedDay: 0 }];
    const s = migrate(raw);
    expect(s.sites[0].format).toBe('bureau');
    expect(s.sites[0].comfort).toBe(2);
    expect(s.sites[0].policy.recruit).toBe(true);
  });

  it('rattache les clients de la région à l\'agence', () => {
    const s = withAgency();
    expect(siteForClient(s, { region: 'Auvergne-Rhône-Alpes' })?.id).toBe('site_lyon');
    expect(siteForClient(s, { region: 'Bretagne' })).toBeUndefined();
    expect(siteForClient(s, { region: 'Auvergne-Rhône-Alpes', international: true })).toBeUndefined();
  });

  it('nomme un directeur selon les règles', () => {
    const s = withAgency();
    const junior = s.employees.find(e => e.level === 'junior')!;
    expect(appointDirector(s, 'site_lyon', junior.id).ok).toBe(false);
    const pm = s.employees.find(e => e.role === 'pm')!;
    expect(appointHead(s, pm.id).ok).toBe(true);
    expect(appointDirector(s, 'site_lyon', pm.id).ok).toBe(false);   // responsable de département au siège
    const sales = s.employees.find(e => e.role === 'sales')!;
    expect(appointDirector(s, 'site_lyon', sales.id).ok).toBe(true);
    expect(sales.siteId).toBe('site_lyon');
    expect(s.sites[0].directorId).toBe(sales.id);
  });

  it('le directeur recrute son équipe pour la charge de l\'agence', () => {
    const s = withAgency();
    const sales = s.employees.find(e => e.role === 'sales')!;
    appointDirector(s, 'site_lyon', sales.id);
    // les projets en cours passent à l'agence, sans équipe locale
    for (const p of s.projects.filter(isActive)) p.siteId = 'site_lyon';
    expect(siteNeeds(s, s.sites[0]).some(n => n.needed > n.staff)).toBe(true);
    for (let i = 0; i < 60; i++) { advanceDay(s); s.pendingEvents = []; }
    expect(s.recruitments.some(r => r.siteId === 'site_lyon')).toBe(true);
    expect(s.employees.some(e => e.siteId === 'site_lyon' && e.id !== sales.id)).toBe(true);
    expect(s.sites[0].log.length).toBeGreaterThan(1);
  });

  it('n\'embauche pas au-delà des postes de l\'agence', () => {
    const s = withAgency();
    s.sites[0].desks = 1;
    const sales = s.employees.find(e => e.role === 'sales')!;
    appointDirector(s, 'site_lyon', sales.id);
    for (const p of s.projects.filter(isActive)) p.siteId = 'site_lyon';
    for (let i = 0; i < 20; i++) runAgencies(s);
    expect(s.recruitments.some(r => r.siteId === 'site_lyon')).toBe(false);
  });

  it('un directeur formé améliore la satisfaction de l\'équipe locale', () => {
    const s = withAgency();
    const dev = s.employees.find(e => e.role === 'dev' && e.level === 'junior')!;
    dev.siteId = 'site_lyon';
    const without = satisfactionTarget(s, dev);
    const sales = s.employees.find(e => e.role === 'sales')!;
    sales.managerTrained = true;
    appointDirector(s, 'site_lyon', sales.id);
    expect(satisfactionTarget(s, dev)).toBeGreaterThan(without + 4);
  });

  it('recrutement international : réservé à l\'expansion, plus cher, profils marqués', () => {
    const s = withAgency();
    expect(startRecruitment(s, 'dev', 'confirmé', 2, 'annonce', 15, { international: true }).ok).toBe(false);
    s.internationalUnlocked = true;
    const cash = s.cash;
    expect(startRecruitment(s, 'dev', 'confirmé', 2, 'annonce', 15, { international: true }).ok).toBe(true);
    const camp = s.recruitments[s.recruitments.length - 1];
    expect(camp.international).toBe(true);
    expect(cash - s.cash).toBe(camp.cost);
    for (let i = 0; i < 15; i++) { advanceDay(s); s.pendingEvents = []; }
    const cands = s.candidates.filter(c => c.campaignId === camp.id);
    expect(cands.length).toBeGreaterThan(0);
    expect(cands.every(c => c.international)).toBe(true);
  });

  it('tient des comptes par établissement cohérents avec le compte de résultat', () => {
    const s = withAgency();
    const dev = s.employees.find(e => e.role === 'dev' && !e.isFounder)!;
    dev.siteId = 'site_lyon';
    const p = s.projects.find(isActive)!; p.siteId = 'site_lyon';
    for (let i = 0; i < 70; i++) { advanceDay(s); s.pendingEvents = []; }
    const rep = entityReport(s, 2);
    const lyon = rep.rows.find(r => r.key === 'site_lyon')!;
    expect(lyon.salaries).toBeGreaterThan(0);
    expect(lyon.rent).toBeGreaterThan(0);
    const closed = s.months.slice(0, -1).slice(-2);
    const costs = closed.reduce((a, m) => a + operatingCosts(m), 0);
    const direct = rep.rows.filter(r => r.kind !== 'filiale').reduce((a, r) => a + r.salaries + r.rent + r.purchases, 0);
    const hq = rep.rows[0];
    expect(Math.round(direct + hq.overhead)).toBe(Math.round(costs));
    const revenue = closed.reduce((a, m) => a + m.revenue, 0);
    expect(Math.round(rep.rows.filter(r => r.kind !== 'filiale').reduce((a, r) => a + r.revenue, 0))).toBe(Math.round(revenue));
  });
});
