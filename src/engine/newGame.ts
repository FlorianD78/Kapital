// Création d'une nouvelle partie.
import { defaultWealth } from './systems/wealth';
import { normalizeSite } from './systems/agencies';
import { defaultSocial } from './systems/social';
import { compactState } from './compact';
import type { CompanyIdentity, DelegationRules, Difficulty, Employee, GameState, Logo, SectorId } from './types';
import { book, currentMonth, notify, uid } from './core';
import { PREMISES_MAP } from './data/premises';
import { SECTOR_MAP } from './data/sectors';

export interface NewGameParams {
  name: string; ceo: string; slogan: string; logo: Logo; city: string; region: string; country: string;
  sector: SectorId; capital: number; difficulty: Difficulty; premisesId: number; seed?: number;
}

export const SAVE_VERSION = 1;

export function createGame(p: NewGameParams): GameState {
  const seed = p.seed ?? Math.floor(Math.random() * 2 ** 31);
  const company: CompanyIdentity = {
    name: p.name.trim() || 'Ma Société', ceo: p.ceo.trim() || 'Dirigeant', slogan: p.slogan, logo: p.logo,
    city: p.city, region: p.region, country: p.country, sector: p.sector, secondarySectors: [], difficulty: p.difficulty, initialCapital: p.capital,
  };
  const prem = PREMISES_MAP[p.premisesId] ?? PREMISES_MAP[1];
  const s: GameState = {
    version: SAVE_VERSION, seed, rng: seed, day: 0, company, cash: 0, reputation: 25, ceoXp: 0, lastUpsell: {}, pendingReferrals: [], tier: 0,
    priority: 'équilibre', workHours: 35, remoteWork: false, budgets: { marketing: 0, formation: 0, bienEtre: 0, it: 0, rd: 0 }, cashReserve: Math.round(p.capital * 0.2),
    premises: { typeId: prem.id, owned: false, desks: prem.desks, comfort: prem.comfort, elevator: false, rooms: [] },
    sites: [], it: { equipment: 1, servers: 0, security: 0, automation: 0, software: 0, incidentUntil: -1 },
    employees: [], candidates: [], recruitments: [], trainings: [], companies: [], prospects: [], campaigns: [], opportunities: [], projects: [],
    invoices: [], loans: [], ledger: [], months: [], cashHistory: [], pendingEvents: [], notifications: [], objectives: [], meetings: [], meetingCooldowns: {},
    initiatives: [], subsidiaries: [], offers: [], techBonus: { speed: 0, quality: 0, reputation: 0 }, acquisitionTargets: [],
    capTable: { founder: 1, investors: 0, public: 0, rounds: [] }, wealth: defaultWealth(), ipo: { stage: 'aucune', priceHistory: [] }, holding: false, internationalUnlocked: false,
    market: { demand: 1, competition: 1, costIndex: 1, studies: {}, competitorIntelUntil: -1, crisisUntil: -1 },
    orgBonusUntil: -1, orgMalusUntil: -1, costPlanUntil: -1,
    stats: { totalRevenue: 0, totalCashIn: 0, contractsWon: 0, contractsLost: 0, projectsDelivered: 0, prospectsFound: 0, hires: 0, departures: 0, lateDeliveries: 0, avgSatisfaction: 0, satisfactionCount: 0, yearProfit: 0, negativeCashDays: 0, bestCash: p.capital },
    lastTaxYear: 2026, idCounter: 0, salesStats: {}, delegation: defaultDelegation(), delegationLog: [],
  };
  s.premises.rooms = prem.rooms.map((type, i) => ({ id: uid(s, 'r'), type, floor: Math.floor(i / prem.slotsPerFloor), slot: i % prem.slotsPerFloor, level: 1 }));
  if (prem.rent && !prem.home) s.premises.comfort = prem.comfort;
  currentMonth(s);
  book(s, p.capital, 'Apport en capital', 'Capital social initial');
  const sector = SECTOR_MAP[p.sector];
  book(s, -sector.startupCost, 'Matériel', `Équipement de démarrage (${sector.short})`);
  if (prem.rent) book(s, -prem.rent * 2, 'Loyers', `Dépôt de garantie — ${prem.name}`);
  const [first, ...rest] = company.ceo.split(' ');
  const founder: Employee = {
    id: uid(s, 'e'), firstName: first, lastName: rest.join(' ') || '', age: 34, gender: 'm', role: sector.roles[0].id, level: 'senior',
    skill: 62, experience: 8, salary: 0, motivation: 85, productivity: 1.05, rigor: 60, fatigue: 0, satisfaction: 100, hiredDay: 0, status: 'actif', statusUntil: 0,
    assignments: [], trainings: [], history: [{ day: 0, text: `Fonde ${company.name}` }], isFounder: true, lastRaiseDay: 0, digital: 60, accrued: 0,
  };
  s.employees.push(founder);
  s.stats.bestCash = s.cash;
  s.cashHistory.push({ day: 0, cash: s.cash });
  notify(s, `Bienvenue ${first} ! ${company.name} vient d'être immatriculée à ${company.city}. Commencez par prospecter depuis la direction commerciale.`, 'succès', 'direction');
  notify(s, 'Astuce : cliquez sur les pièces de vos locaux pour ouvrir chaque département et ses actions.', 'info');
  return s;
}

export function defaultTargeting() {
  return { campaignBudget: 0, maxCampaigns: 1, targeting: 'auto' as const, sectors: [], sizes: [], territory: 'région', needFocus: 'capacité' as const, quality: 'auto' as const };
}

export function defaultDelegation(): DelegationRules {
  return {
    operations: { enabled: false, maxTeam: 6, maxProjectsPerPerson: 1, includeFounder: true, autoAccelerate: true, autoDeliver: true, autoPM: true },
    rh: { enabled: false, mode: 'charge', loadMax: 85, streak: {}, lastStaffAlert: -99, targets: {}, maxOverPct: 8, fatigueLeave: 75, autoRecruit: true, channel: 'annonce', level: 'confirmé', social: defaultSocial() },
    commercial: { enabled: false, minInterest: 25, quoteMode: 'validation', pricePct: 97, minMargin: 0.2, maxDiscount: 0.1, ...defaultTargeting() },
    finance: { enabled: false, remindAfter: 7, autoCollect: true, collectAfter: 45 },
  };
}

export function migrate(raw: any): GameState {
  // point d'extension : migrations de sauvegardes futures
  const s = raw as GameState;
  s.pendingReferrals ??= []; s.lastUpsell ??= {}; s.offers ??= []; s.techBonus ??= { speed: 0, quality: 0, reputation: 0 };
  for (const m of s.months) m.subsRevenue ??= 0;
  s.sites = (s.sites ?? []).map(normalizeSite); for (const sub of s.subsidiaries ?? []) sub.history ??= [];
  s.delegation ??= defaultDelegation(); s.delegationLog ??= [];
  s.wealth = { ...defaultWealth(), ...(s.wealth ?? {}) };
  { const rh = s.delegation.rh as any; rh.mode ??= Object.keys(rh.targets ?? {}).length ? 'cibles' : 'charge'; rh.loadMax ??= 85; rh.streak ??= {}; rh.lastStaffAlert ??= -99; rh.social = { ...defaultSocial(), ...(rh.social ?? {}) }; }
  (s.delegation.operations as any).includeFounder ??= true; (s.delegation.commercial as any).pricePct ??= 97; s.delegation.commercial = { ...defaultTargeting(), ...s.delegation.commercial }; s.salesStats ??= {};
  compactState(s);
  return s;
}
