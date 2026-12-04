// Génération procédurale : personnes, entreprises clientes, besoins.
import type { ClientCompany, ClientSectorId, ClientSize, GameState, Level, Need, Employee, Candidate } from './types';
import { chance, clamp, gauss, pick, rand, randInt, randRange, round, uid, weighted } from './core';
import { ALL_ROLES, CLIENT_SECTORS, SECTOR_MAP, SIZE_INFO, domainOf, type NeedTemplate } from './data/sectors';
import { COMPANY_PREFIX, COMPANY_ROOTS, COMPANY_SUFFIX, COUNTRIES, DIFFICULTY_INFO, FIRST_F, FIRST_M, INTERNATIONAL_ZONES, LAST, LEVEL_INFO } from './data/world';

export function regionCostMult(s: GameState) {
  const c = COUNTRIES.find(c => c.name === s.company.country);
  return c?.regions.find(r => r.name === s.company.region)?.costMult ?? 1;
}

export function marketSalary(s: GameState, role: string, level: Level, skill?: number) {
  const base = ALL_ROLES[role]?.salary ?? 40000;
  const lv = LEVEL_INFO[level];
  const mid = (lv.skill[0] + lv.skill[1]) / 2;
  const skillAdj = skill === undefined ? 1 : 1 + (skill - mid) / 160;
  return round(base * lv.salaryMult * skillAdj * regionCostMult(s) * s.market.costIndex, 100);
}

export function personName(s: GameState) {
  const gender: 'f' | 'm' = rand(s) < 0.5 ? 'f' : 'm';
  return { gender, firstName: pick(s, gender === 'f' ? FIRST_F : FIRST_M), lastName: pick(s, LAST) };
}

export function makeCandidate(s: GameState, campaignId: string, role: string, level: Level, qualityBonus: number, expires: number): Candidate {
  const lv = LEVEL_INFO[level];
  const n = personName(s);
  const repBonus = (s.reputation - 50) / 10;
  const skill = clamp(Math.round(randRange(s, lv.skill[0], lv.skill[1]) + qualityBonus * 0.6 + repBonus + gauss(s, 0, 4)), 10, 99);
  const experience = randInt(s, lv.exp[0], lv.exp[1]);
  const market = marketSalary(s, role, level, skill);
  return {
    id: uid(s, 'c'), campaignId, ...n, age: clamp(22 + experience + randInt(s, 0, 6), 20, 63), role, level, skill, experience,
    productivity: clamp(gauss(s, 1, 0.1), 0.75, 1.25), rigor: clamp(Math.round(gauss(s, 55 + qualityBonus, 15)), 10, 98),
    expectedSalary: round(market * randRange(s, 0.92, 1.15), 500), interviewed: false, status: 'disponible',
    expiresDay: expires, noticeDays: lv.notice,
  };
}

export function employeeFromCandidate(s: GameState, c: Candidate, salary: number, arrival: number): Employee {
  return {
    id: uid(s, 'e'), firstName: c.firstName, lastName: c.lastName, age: c.age, gender: c.gender, role: c.role, level: c.level,
    skill: c.skill, experience: c.experience, salary, motivation: clamp(65 + (salary / c.expectedSalary - 1) * 100, 40, 95),
    productivity: c.productivity, rigor: c.rigor, fatigue: 5, satisfaction: clamp(65 + (salary / c.expectedSalary - 1) * 120, 40, 95),
    hiredDay: s.day, status: arrival > s.day ? 'arrivée' : 'actif', statusUntil: arrival, assignments: [], trainings: [],
    history: [{ day: s.day, text: `Recrutement (${salary.toLocaleString('fr-FR')} € brut/an)` }], lastRaiseDay: s.day,
    digital: clamp(Math.round(gauss(s, 50, 15)), 10, 95), accrued: 0,
  };
}

// ── Entreprises clientes ──
export function companyName(s: GameState, sector: ClientSectorId, city: string) {
  const roots = COMPANY_ROOTS[sector] ?? COMPANY_ROOTS.consulting;
  if (sector === 'public') return `${pick(s, roots)} ${city}`;
  const prefix = pick(s, COMPANY_PREFIX);
  const name = `${prefix ? prefix + ' ' : ''}${pick(s, roots)} ${pick(s, COMPANY_SUFFIX)}`;
  return s.companies.some(c => c.name === name) ? `${name} ${pick(s, ['SA', 'SAS', '& Cie', 'Groupe', 'International'])}` : name;
}

export function resolveTerritory(s: GameState, territory: string): { city: string; region: string; international?: boolean } {
  const country = COUNTRIES.find(c => c.name === s.company.country) ?? COUNTRIES[0];
  const ownRegion = country.regions.find(r => r.name === s.company.region) ?? country.regions[0];
  if (territory === 'local') return { city: s.company.city, region: ownRegion.name };
  if (territory === 'région') return { city: pick(s, ownRegion.cities), region: ownRegion.name };
  if (territory === 'international' || INTERNATIONAL_ZONES.includes(territory)) {
    const zone = INTERNATIONAL_ZONES.includes(territory) ? territory : pick(s, INTERNATIONAL_ZONES);
    const cities: Record<string, string[]> = { 'Europe du Nord': ['Londres', 'Amsterdam', 'Berlin', 'Copenhague'], 'Europe du Sud': ['Madrid', 'Milan', 'Lisbonne', 'Barcelone'], 'Amérique du Nord': ['New York', 'Montréal', 'Chicago', 'Toronto'], 'Moyen-Orient': ['Dubaï', 'Doha', 'Riyad'], 'Asie-Pacifique': ['Singapour', 'Tokyo', 'Sydney', 'Séoul'] };
    return { city: pick(s, cities[zone]), region: zone, international: true };
  }
  const region = territory === 'national' ? pick(s, country.regions) : (country.regions.find(r => r.name === territory) ?? ownRegion);
  return { city: pick(s, region.cities), region: region.name };
}

export function makeCompany(s: GameState, sector: ClientSectorId, size: ClientSize, territory: string): ClientCompany {
  const loc = resolveTerritory(s, territory);
  if (size === 'ADMIN') sector = 'public';
  const info = SIZE_INFO[size];
  const revenue = round(Math.exp(randRange(s, Math.log(info.revenue[0]), Math.log(info.revenue[1]))), 10000);
  const headcount = Math.round(Math.exp(randRange(s, Math.log(info.headcount[0]), Math.log(info.headcount[1]))));
  const diff = DIFFICULTY_INFO[s.company.difficulty];
  const c: ClientCompany = {
    id: uid(s, 'co'), name: companyName(s, sector, loc.city), sector, size, city: loc.city, region: loc.region, international: loc.international,
    revenue, headcount, budgetFactor: clamp(gauss(s, 1, 0.12), 0.7, 1.4), priceSensitivity: clamp(gauss(s, 1, 0.18), 0.55, 1.5),
    paymentDelay: Math.round(clamp(gauss(s, size === 'ADMIN' ? 18 : size === 'TPE' ? 10 : 6, 7), 0, 50) * diff.payDelay),
    unpaidRisk: clamp((size === 'TPE' ? 0.05 : size === 'PME' ? 0.03 : 0.01) * diff.payDelay * randRange(s, 0.3, 1.8), 0, 0.15),
    satisfaction: -1, loyalty: 30, isClient: false, firstContactDay: s.day, totalBilled: 0, contracts: [], nextNeedDay: -1,
    potential: clamp(Math.round(({ TPE: 1, PME: 2, ETI: 3, GE: 4, ADMIN: 3 }[size]) + randRange(s, -0.6, 1.4)), 1, 5), notes: [],
  };
  s.companies.push(c);
  return c;
}

/** Choisit un modèle de besoin compatible avec le client et le secteur du joueur (et ses activités secondaires) */
export function pickTemplate(s: GameState, client: ClientCompany, needType?: string): { tpl: NeedTemplate; sectorId: string } | null {
  const sectors = [s.company.sector, ...s.company.secondarySectors];
  const pool: [{ tpl: NeedTemplate; sectorId: string }, number][] = [];
  for (const sid of sectors) {
    for (const tpl of SECTOR_MAP[sid].needs) {
      if (needType && needType !== 'tous' && tpl.type !== needType) continue;
      if (tpl.sizes && !tpl.sizes.includes(client.size)) continue;
      let w = tpl.clientBoost?.[client.sector] ?? 1;
      if (tpl.recurring && client.size === 'TPE') w *= 0.5;
      pool.push([{ tpl, sectorId: sid }, w * (sid === s.company.sector ? 1 : 0.7)]);
    }
  }
  if (!pool.length) return null;
  return weighted(s, pool);
}

export function makeNeed(s: GameState, client: ClientCompany, needType?: string): Need | null {
  const picked = pickTemplate(s, client, needType);
  if (!picked) return null;
  const { tpl, sectorId } = picked;
  const sec = SECTOR_MAP[sectorId as keyof typeof SECTOR_MAP];
  const size = SIZE_INFO[client.size];
  const diff = DIFFICULTY_INFO[s.company.difficulty];
  const difficulty = randInt(s, tpl.difficulty[0], tpl.difficulty[1]);
  const intl = client.international ? 1.25 : 1;
  const name = tpl.name.replace('{domain}', domainOf(client.sector));
  const unitValue = sec.unitPrice * tpl.priceMult * size.budgetMult * diff.budget * client.budgetFactor * intl * (0.92 + difficulty * 0.04) * s.market.costIndex;
  const urgency = weighted(s, [[1, 5], [2, 3], [3, 1.5]] as [1 | 2 | 3, number][]);
  const strategic = weighted(s, [[1, 5], [2, 3], [3, client.size === 'GE' || client.size === 'ADMIN' ? 2 : 0.6]] as [1 | 2 | 3, number][]);
  if (tpl.recurring) {
    const months = randInt(s, tpl.recurring[0], tpl.recurring[1]);
    const monthlyWork = Math.round(randRange(s, tpl.work[0], tpl.work[1]) * Math.sqrt(size.workMult));
    const monthlyFee = round(monthlyWork * unitValue * randRange(s, 0.9, 1.15), 50);
    return {
      templateId: tpl.id, name, type: tpl.type, description: pick(s, tpl.desc), budget: monthlyFee * months, urgency, difficulty,
      desiredDays: 15, mix: { ...tpl.mix }, work: monthlyWork * months, strategic, materialsRate: tpl.materials,
      recurring: { months, monthlyFee, monthlyWork },
    };
  }
  const work = Math.round(randRange(s, tpl.work[0], tpl.work[1]) * size.workMult * intl);
  const budget = round(work * unitValue * randRange(s, 0.88, 1.22), 100);
  // délai souhaité : en jours calendaires, pour une équipe raisonnable
  const team = idealTeamFor(work);
  const workdays = work / (team * 4.2);
  // jours ouvrés → jours calendaires (×7/5), avec une marge de sécurité
  const desiredDays = Math.max(10, Math.round(workdays * 1.35 * 1.4 * (urgency === 3 ? 0.85 : urgency === 1 ? 1.2 : 1) + randInt(s, 4, 12)));
  return { templateId: tpl.id, name, type: tpl.type, description: pick(s, tpl.desc), budget, urgency, difficulty, desiredDays, mix: { ...tpl.mix }, work, strategic, materialsRate: tpl.materials };
}

export function idealTeamFor(work: number) { return clamp(Math.round(Math.sqrt(work / 12)), 1, 25); }

/** Secteur client cohérent avec l'activité du joueur */
export function pickClientSector(s: GameState, target: ClientSectorId | 'tous'): ClientSectorId {
  if (target !== 'tous') return target;
  const core = SECTOR_MAP[s.company.sector].coreClients;
  return weighted(s, CLIENT_SECTORS.map(c => [c.id, core.includes(c.id) ? 3 : 1] as [ClientSectorId, number]));
}

export function sectorAffinity(s: GameState, target: ClientSectorId) {
  const sectors = [s.company.sector, ...s.company.secondarySectors];
  return sectors.some(id => SECTOR_MAP[id].coreClients.includes(target)) ? 1.2 : 0.75;
}

export function makeAcquisitionTarget(s: GameState) {
  const sec = chance(s, 0.6) ? s.company.sector : pick(s, Object.keys(SECTOR_MAP)) as keyof typeof SECTOR_MAP;
  const headcount = randInt(s, 8, 240);
  const monthlyRevenue = round(headcount * randRange(s, 8000, 16000), 1000);
  const margin = clamp(gauss(s, 0.08, 0.06), -0.08, 0.25);
  const growth = clamp(gauss(s, 0.04, 0.05), -0.08, 0.2);
  const mult = SECTOR_MAP[sec].valuationMultiple * (1 + growth * 3) * (1 + margin * 2);
  return {
    id: uid(s, 'tg'), name: companyName(s, sec, pick(s, ['Lyon', 'Nantes', 'Lille', 'Bordeaux', 'Toulouse', 'Rennes', 'Strasbourg'])),
    sector: sec, headcount, monthlyRevenue, margin, growth, price: round(monthlyRevenue * 12 * Math.max(0.4, mult), 10000), risk: clamp(gauss(s, 0.3, 0.15), 0.05, 0.8),
  };
}
