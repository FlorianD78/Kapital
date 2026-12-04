import { invoiceById } from '../lookup';
// Direction, locaux, informatique, stratégie, filiales, levées de fonds, introduction en bourse.
import type { ActionResult, Budgets, CompanyPriority, GameState, RoomType, SectorId } from '../types';
import { addWorkdays, book, chance, clamp, eur, notify, pick, randInt, randRange, round, uid } from '../core';
import { COMFORT_COST, DESK_COST, PREMISES, PREMISES_MAP, ROOM_INFO } from '../data/premises';
import { SECTOR_MAP } from '../data/sectors';
import { metrics } from './finance';
import { addReputation, can, gainXp, gateMessage } from './progression';
import { competitorReport } from './commercial';
import { makeAcquisitionTarget, resolveTerritory } from '../generators';
import { normalizeSite } from './agencies';

// ── Direction générale ──
export function setPriority(s: GameState, p: CompanyPriority): ActionResult {
  s.priority = p;
  const msg: Record<CompanyPriority, string> = {
    'équilibre': 'Priorité équilibrée.', croissance: 'Cap sur la croissance : plus de prospects et de candidatures, coûts commerciaux en hausse.',
    'rentabilité': 'Cap sur la rentabilité : satisfaction un peu réduite, attention aux coûts.', 'qualité': 'Cap sur la qualité : +4 qualité sur tous les projets, −5 % de vitesse.',
  };
  return { ok: true, message: msg[p] };
}

export function setBudgets(s: GameState, b: Budgets): ActionResult {
  for (const v of Object.values(b)) if (v < 0) return { ok: false, error: 'Budget négatif.' };
  if (b.rd > 0 && !can(s, 'rd')) return { ok: false, error: `Budget R&D : ${gateMessage('rd')}` };
  s.budgets = { ...b };
  return { ok: true, message: `Budgets mensuels mis à jour : ${eur(Object.values(b).reduce((a, x) => a + x, 0))} / mois.` };
}

export function reorganize(s: GameState): ActionResult {
  if (s.orgMalusUntil > s.day) return { ok: false, error: 'Une réorganisation est déjà en cours.' };
  const cost = 1000 + s.employees.length * 300;
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Frais divers', 'Réorganisation de l\'entreprise');
  const heads = new Set(s.employees.filter(e => e.isHead).map(e => e.role)).size;
  s.orgMalusUntil = s.day + 10;
  s.orgBonusUntil = s.day + 10 + 120 + heads * 30;
  return { ok: true, message: `Réorganisation lancée : 10 jours de perturbation puis +5 % d'efficacité pendant ${120 + heads * 30} jours (${heads} responsable(s) nommé(s)).` };
}

export function costReductionPlan(s: GameState): ActionResult {
  if (s.costPlanUntil > s.day) return { ok: false, error: 'Un plan d\'économies est déjà actif.' };
  s.costPlanUntil = s.day + 120;
  s.budgets = { marketing: round(s.budgets.marketing * 0.6), formation: round(s.budgets.formation * 0.6), bienEtre: round(s.budgets.bienEtre * 0.6), it: round(s.budgets.it * 0.6), rd: round(s.budgets.rd * 0.6) };
  for (const e of s.employees) e.motivation = clamp(e.motivation - 5, 0, 100);
  return { ok: true, message: 'Plan d\'économies : budgets −40 %, frais généraux −12 % pendant 4 mois. Motivation −5.' };
}

// ── Locaux ──
export function addDesks(s: GameState, n: number): ActionResult {
  const def = PREMISES_MAP[s.premises.typeId];
  if (s.premises.desks + n > def.maxDesks) return { ok: false, error: `Ces locaux ne peuvent accueillir que ${def.maxDesks} postes. Il faut déménager.` };
  const cost = n * DESK_COST * (1 + (s.it.equipment - 1) * 0.15);
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -round(cost), 'Matériel', `${n} poste(s) de travail équipé(s)`);
  s.premises.desks += n;
  return { ok: true, message: `${n} poste(s) ajouté(s) — capacité ${s.premises.desks}.` };
}

/** Mobilier et aménagements : coût proportionnel au nombre réel de postes */
export function comfortCost(s: GameState) {
  const lvl = s.premises.comfort;
  return lvl >= 5 ? 0 : round(COMFORT_COST[lvl + 1] * Math.max(2, s.premises.desks), 100);
}

export function upgradeComfort(s: GameState): ActionResult {
  const lvl = s.premises.comfort;
  if (lvl >= 5) return { ok: false, error: 'Confort maximal atteint.' };
  const cost = comfortCost(s);
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Matériel', `Mobilier et aménagement (confort ${lvl + 1})`);
  s.premises.comfort++;
  return { ok: true, message: `Confort des locaux niveau ${s.premises.comfort} : satisfaction et récupération améliorées.` };
}

export function roomSlots(s: GameState) {
  const def = PREMISES_MAP[s.premises.typeId];
  return def.floors * def.slotsPerFloor;
}

export function addRoom(s: GameState, type: RoomType): ActionResult {
  const def = PREMISES_MAP[s.premises.typeId];
  const used = new Set(s.premises.rooms.map(r => r.floor * 100 + r.slot));
  let free = -1, floor = 0;
  outer: for (let f = 0; f < def.floors; f++) for (let k = 0; k < def.slotsPerFloor; k++) if (!used.has(f * 100 + k)) { free = k; floor = f; break outer; }
  if (free < 0) return { ok: false, error: 'Plus aucun emplacement libre dans ces locaux.' };
  if (def.home && type !== 'stockage') return { ok: false, error: 'À domicile, seul un espace de stockage peut être ajouté.' };
  const cost = ROOM_INFO[type].cost * (1 + s.tier * 0.4);
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -round(cost), 'Matériel', `Aménagement : ${ROOM_INFO[type].name}`);
  s.premises.rooms.push({ id: uid(s, 'r'), type, floor, slot: free, level: 1 });
  if (type === 'openspace') s.premises.desks = Math.min(def.maxDesks, s.premises.desks + Math.max(2, Math.round(def.desks * 0.15)));
  return { ok: true, message: `${ROOM_INFO[type].name} aménagé(e) (${eur(cost)}).` };
}

export function removeRoom(s: GameState, roomId: string): ActionResult {
  const r = s.premises.rooms.find(x => x.id === roomId);
  if (!r) return { ok: false, error: 'Pièce introuvable.' };
  if (r.type === 'direction') return { ok: false, error: 'La direction générale ne peut pas être supprimée.' };
  s.premises.rooms = s.premises.rooms.filter(x => x.id !== roomId);
  return { ok: true, message: `${ROOM_INFO[r.type].name} libéré(e).` };
}

export function swapRooms(s: GameState, a: string, floor: number, slot: number): ActionResult {
  const ra = s.premises.rooms.find(x => x.id === a);
  if (!ra) return { ok: false, error: 'Pièce introuvable.' };
  const def = PREMISES_MAP[s.premises.typeId];
  if (floor >= def.floors || slot >= def.slotsPerFloor) return { ok: false, error: 'Emplacement invalide.' };
  const rb = s.premises.rooms.find(x => x.floor === floor && x.slot === slot);
  if (rb) { rb.floor = ra.floor; rb.slot = ra.slot; }
  ra.floor = floor; ra.slot = slot;
  return { ok: true, message: rb ? 'Pièces échangées.' : 'Pièce déplacée.' };
}

export function installElevator(s: GameState): ActionResult {
  const def = PREMISES_MAP[s.premises.typeId];
  if (def.floors < 2) return { ok: false, error: 'Un seul niveau : pas besoin d\'ascenseur.' };
  if (s.premises.elevator) return { ok: false, error: 'Ascenseur déjà installé.' };
  const cost = 45000 * def.floors;
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Investissements', 'Installation d\'ascenseurs');
  s.premises.elevator = true;
  return { ok: true, message: 'Ascenseurs installés : circulation fluide entre les étages.' };
}

export function moveCost(s: GameState, typeId: number, buy: boolean) {
  const def = PREMISES_MAP[typeId];
  const fees = 2000 + s.employees.length * 450;
  const deposit = buy ? (def.price ?? 0) : def.rent * 2;
  return { fees, deposit, total: fees + deposit };
}

export function movePremises(s: GameState, typeId: number, buy: boolean): ActionResult {
  const def = PREMISES_MAP[typeId];
  if (!def) return { ok: false, error: 'Locaux inconnus.' };
  if (typeId === s.premises.typeId) return { ok: false, error: 'Vous êtes déjà dans ces locaux.' };
  if (s.premises.movingTo) return { ok: false, error: 'Un déménagement est déjà prévu.' };
  if (def.minTier > s.tier) return { ok: false, error: `Locaux trop prestigieux pour votre taille actuelle. ${gateMessage(['', 'eti', 'ge', 'international', 'holding'][def.minTier])}` };
  if (buy && !def.price) return { ok: false, error: 'Ces locaux ne sont pas à vendre.' };
  const c = moveCost(s, typeId, buy);
  if (s.cash < c.total) return { ok: false, error: `Trésorerie insuffisante : ${eur(c.total)} nécessaires (frais ${eur(c.fees)} + ${buy ? 'achat' : 'dépôt de garantie'} ${eur(c.deposit)}).` };
  book(s, -c.fees, 'Frais divers', `Frais de déménagement vers ${def.name}`);
  book(s, -c.deposit, buy ? 'Investissements' : 'Loyers', buy ? `Achat ${def.name}` : `Dépôt de garantie ${def.name}`);
  s.premises.movingTo = { typeId, buy, day: s.day + def.movingDays };
  if (def.movingDays === 0) completeMove(s);
  return { ok: true, message: `Déménagement vers « ${def.name} » prévu dans ${def.movingDays} jours.` };
}

function completeMove(s: GameState) {
  const m = s.premises.movingTo!; const def = PREMISES_MAP[m.typeId];
  const old = PREMISES_MAP[s.premises.typeId];
  // revente des anciens locaux s'ils étaient possédés
  if (s.premises.owned && old.price) book(s, round(old.price * 0.95), 'Investissements', `Revente ${old.name}`);
  const extra = s.premises.rooms.filter(r => r.type === 'stockage').length ? ['stockage' as RoomType] : [];
  const rooms = [...def.rooms, ...extra];
  const perFloor = def.slotsPerFloor;
  s.premises = {
    typeId: def.id, owned: m.buy, desks: def.desks, comfort: Math.max(def.comfort, Math.min(s.premises.comfort, def.comfort + 1)), elevator: def.floors >= 3,
    rooms: rooms.slice(0, def.floors * perFloor).map((type, i) => ({ id: uid(s, 'r'), type, floor: Math.floor(i / perFloor), slot: i % perFloor, level: 1 })),
  };
  addReputation(s, def.image / 3);
  for (const e of s.employees) e.satisfaction = clamp(e.satisfaction + 6, 0, 100);
  notify(s, `Bienvenue dans vos nouveaux locaux : ${def.name} (${def.desks} postes).`, 'succès', 'direction', { view: 'office' });
}

export function buyCurrentPremises(s: GameState): ActionResult {
  const def = PREMISES_MAP[s.premises.typeId];
  if (s.premises.owned) return { ok: false, error: 'Vous êtes déjà propriétaire.' };
  if (!def.price) return { ok: false, error: 'Ces locaux ne sont pas à vendre.' };
  if (s.cash < def.price) return { ok: false, error: `Trésorerie insuffisante (${eur(def.price)}). Envisagez un prêt.` };
  book(s, -def.price, 'Investissements', `Achat ${def.name}`);
  s.premises.owned = true;
  return { ok: true, message: `Vous êtes propriétaire de vos locaux : plus de loyer (${eur(def.rent)}/mois économisés).` };
}

// ── Informatique ──
export const IT_UPGRADES = {
  equipment: { label: 'Renouveler les ordinateurs', max: 5, cost: (s: GameState, l: number) => (600 + l * 350) * Math.max(3, s.employees.length), effect: '+4 % de productivité par niveau, qualité +2' },
  servers: { label: 'Améliorer les serveurs', max: 3, cost: (_s: GameState, l: number) => [6000, 25000, 90000][l], effect: '+1 % de productivité, moins de pannes' },
  security: { label: 'Renforcer la cybersécurité', max: 3, cost: (s: GameState, l: number) => [3000, 12000, 45000][l] + s.employees.length * 100, effect: 'Réduit fortement le risque de cyberattaque' },
  automation: { label: 'Automatiser certaines tâches', max: 3, cost: (s: GameState, l: number) => [8000, 30000, 120000][l] + s.employees.length * 200, effect: '+3 % de productivité par niveau' },
  software: { label: 'Déployer des logiciels métier', max: 3, cost: (s: GameState, l: number) => [2500, 9000, 30000][l] + s.employees.length * 150, effect: '+2 % de productivité, abonnements en hausse' },
} as const;

export function upgradeIT(s: GameState, key: keyof typeof IT_UPGRADES): ActionResult {
  const u = IT_UPGRADES[key];
  const lvl = s.it[key];
  if (lvl >= u.max) return { ok: false, error: 'Niveau maximal atteint.' };
  const cost = round(u.cost(s, key === 'equipment' ? lvl : lvl), 100);
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, key === 'software' ? 'Logiciels' : 'Matériel', u.label);
  s.it[key] = lvl + 1;
  return { ok: true, message: `${u.label} : niveau ${lvl + 1} (${eur(cost)}). ${u.effect}.` };
}

export function fixIncident(s: GameState): ActionResult {
  if (s.it.incidentUntil <= s.day) return { ok: false, error: 'Aucun incident en cours.' };
  const cost = 800 + s.employees.length * 80;
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Entretien', 'Résolution d\'incident informatique');
  s.it.incidentUntil = s.day;
  return { ok: true, message: 'Incident résolu, le travail reprend normalement.' };
}

// ── Initiatives stratégiques ──
export function strategyCatalog(s: GameState) {
  const m = metrics(s);
  return {
    activity: { cost: 40000 + s.tier * 30000, days: 45 },
    rd: [
      { id: 'speed', label: 'Outils de productivité internes', cost: 60000 + s.employees.length * 800, days: 60, effect: 'Productivité +5 %' },
      { id: 'quality', label: 'Plateforme qualité & méthodes', cost: 50000 + s.employees.length * 600, days: 50, effect: 'Qualité +4 sur tous les projets' },
      { id: 'innovation', label: 'Innovation produit', cost: 90000 + s.employees.length * 1000, days: 90, effect: 'Réputation +6, budgets clients +5 %' },
    ],
    international: { cost: 180000, days: 60 },
    agency: { cost: 60000 + s.tier * 20000, days: 30, desks: 20, rent: 3500 },
    subsidiary: { cost: 350000, days: 90 },
    offer: { cost: 120000, days: 90 },
    holding: { cost: 90000, days: 30 },
    fundraising: { valuation: m.valuation },
  };
}

function startInitiative(s: GameState, kind: string, label: string, cost: number, days: number, params: Record<string, any>): ActionResult {
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)} nécessaires).` };
  if (s.initiatives.some(i => !i.done && i.kind === kind && JSON.stringify(i.params) === JSON.stringify(params))) return { ok: false, error: 'Cette initiative est déjà en cours.' };
  book(s, -cost, 'Investissements', label);
  s.initiatives.push({ id: uid(s, 'i'), kind, label, startDay: s.day, endDay: s.day + days, cost, params, done: false });
  return { ok: true, message: `${label} lancé(e) : ${eur(cost)}, ${days} jours.` };
}

export function launchActivity(s: GameState, sector: SectorId): ActionResult {
  if (!can(s, 'activity')) return { ok: false, error: gateMessage('activity') };
  if (sector === s.company.sector || s.company.secondarySectors.includes(sector)) return { ok: false, error: 'Activité déjà exercée.' };
  const c = strategyCatalog(s).activity;
  return startInitiative(s, 'activité', `Lancement de l'activité ${SECTOR_MAP[sector].name}`, c.cost, c.days, { sector });
}

export function closeActivity(s: GameState, sector: SectorId): ActionResult {
  if (!s.company.secondarySectors.includes(sector)) return { ok: false, error: 'Seule une activité secondaire peut être fermée.' };
  s.company.secondarySectors = s.company.secondarySectors.filter(x => x !== sector);
  return { ok: true, message: `Activité ${SECTOR_MAP[sector].name} arrêtée : plus de nouvelles opportunités dans ce domaine.` };
}

export function launchRD(s: GameState, id: string): ActionResult {
  if (!can(s, 'rd')) return { ok: false, error: gateMessage('rd') };
  const r = strategyCatalog(s).rd.find(x => x.id === id);
  if (!r) return { ok: false, error: 'Programme inconnu.' };
  return startInitiative(s, 'technologie', `R&D : ${r.label}`, r.cost, r.days, { id });
}

export function launchInternational(s: GameState): ActionResult {
  if (!can(s, 'international')) return { ok: false, error: gateMessage('international') };
  if (s.internationalUnlocked) return { ok: false, error: 'Déjà présent à l\'international.' };
  const c = strategyCatalog(s).international;
  return startInitiative(s, 'marché', 'Expansion internationale', c.cost, c.days, {});
}

export function openAgency(s: GameState, territory: string): ActionResult {
  if (!can(s, 'agency')) return { ok: false, error: gateMessage('agency') };
  const loc = resolveTerritory(s, territory);
  if (loc.international && !s.internationalUnlocked) return { ok: false, error: 'Lancez d\'abord l\'expansion internationale.' };
  const c = strategyCatalog(s).agency;
  return startInitiative(s, 'agence', `Ouverture d'une agence à ${loc.city}`, c.cost, c.days, { city: loc.city, region: loc.region, international: !!loc.international });
}

export function closeAgency(s: GameState, siteId: string): ActionResult {
  const site = s.sites.find(x => x.id === siteId);
  if (!site) return { ok: false, error: 'Agence introuvable.' };
  book(s, -site.rent * 3, 'Loyers', `Résiliation du bail ${site.city}`);
  s.sites = s.sites.filter(x => x.id !== siteId);
  for (const e of s.employees) if (e.siteId === siteId) e.siteId = undefined;
  for (const p of s.projects) if (p.siteId === siteId) p.siteId = undefined;
  for (const r of s.recruitments) if (r.siteId === siteId) r.siteId = undefined;
  return { ok: true, message: `Agence de ${site.city} fermée (3 mois de loyer de préavis).` };
}

export function createSubsidiary(s: GameState, sector: SectorId): ActionResult {
  if (!can(s, 'subsidiary')) return { ok: false, error: gateMessage('subsidiary') };
  const c = strategyCatalog(s).subsidiary;
  return startInitiative(s, 'filiale', `Création d'une filiale ${SECTOR_MAP[sector].short}`, c.cost, c.days, { sector });
}

export function launchOffer(s: GameState, name: string, price: number): ActionResult {
  if (!can(s, 'offer')) return { ok: false, error: gateMessage('offer') };
  if (price < 20 || price > 5000) return { ok: false, error: 'Prix mensuel entre 20 € et 5 000 €.' };
  const c = strategyCatalog(s).offer;
  return startInitiative(s, 'offre récurrente', `Lancement de l'offre « ${name} »`, c.cost, c.days, { name, price });
}

export function createHolding(s: GameState): ActionResult {
  if (!can(s, 'holding')) return { ok: false, error: gateMessage('holding') };
  if (s.holding) return { ok: false, error: 'La holding existe déjà.' };
  const c = strategyCatalog(s).holding;
  return startInitiative(s, 'holding', 'Création de la holding', c.cost, c.days, {});
}

export function refreshTargets(s: GameState) {
  if (!can(s, 'acquisition')) return;
  s.acquisitionTargets = Array.from({ length: 4 }, () => makeAcquisitionTarget(s));
}

export function acquire(s: GameState, targetId: string, merger = false): ActionResult {
  if (!can(s, merger ? 'merger' : 'acquisition')) return { ok: false, error: gateMessage(merger ? 'merger' : 'acquisition') };
  const t = s.acquisitionTargets.find(x => x.id === targetId);
  if (!t) return { ok: false, error: 'Cible introuvable.' };
  const fees = round(t.price * 0.04);
  const cashPart = merger ? round(t.price * 0.4) : t.price;
  if (s.cash < cashPart + fees) return { ok: false, error: `Trésorerie insuffisante : ${eur(cashPart + fees)} nécessaires (dont ${eur(fees)} de frais d'audit et d'avocats).` };
  book(s, -cashPart, 'Investissements', `${merger ? 'Fusion avec' : 'Acquisition de'} ${t.name}`);
  book(s, -fees, 'Frais divers', `Due diligence ${t.name}`);
  if (merger) {
    const v = metrics(s).valuation;
    const pct = t.price * 0.6 / (v + t.price * 0.6);
    s.capTable.founder *= 1 - pct; s.capTable.investors *= 1 - pct; s.capTable.public *= 1 - pct;
    s.capTable.investors += pct;
    s.capTable.rounds.push({ day: s.day, amount: round(t.price * 0.6), pct, valuation: v, label: `Fusion ${t.name} (échange de titres)` });
  }
  s.subsidiaries.push({ id: uid(s, 'sub'), name: t.name, sector: t.sector, headcount: t.headcount, monthlyRevenue: t.monthlyRevenue, margin: t.margin, growth: t.growth, ownership: 1, acquiredDay: s.day, price: t.price, integration: 20 });
  s.acquisitionTargets = s.acquisitionTargets.filter(x => x.id !== targetId);
  gainXp(s, 300);
  addReputation(s, 2);
  return { ok: true, message: `${t.name} rejoint le groupe (${t.headcount} salariés, ${eur(t.monthlyRevenue * 12, true)} de CA annuel).` };
}

export function sellSubsidiary(s: GameState, id: string): ActionResult {
  const sub = s.subsidiaries.find(x => x.id === id);
  if (!sub) return { ok: false, error: 'Filiale introuvable.' };
  const value = round(sub.monthlyRevenue * 12 * SECTOR_MAP[sub.sector].valuationMultiple * (1 + sub.margin * 2) * sub.ownership * randRange(s, 0.85, 1.1), 1000);
  book(s, value, 'Investissements', `Cession de ${sub.name}`);
  s.subsidiaries = s.subsidiaries.filter(x => x.id !== id);
  return { ok: true, message: `${sub.name} cédée pour ${eur(value)}.` };
}

export function fundraising(s: GameState, amount: number): ActionResult {
  if (!can(s, 'fundraising')) return { ok: false, error: gateMessage('fundraising') };
  if (s.initiatives.some(i => i.kind === 'levée' && !i.done)) return { ok: false, error: 'Une levée de fonds est déjà en cours.' };
  const v = metrics(s).valuation;
  const pct = amount / (v + amount);
  if (pct > 0.35) return { ok: false, error: `Dilution trop forte (${Math.round(pct * 100)} %). Les investisseurs ne prendront pas plus de 35 % en un tour.` };
  if (s.capTable.founder - pct * s.capTable.founder < 0.3) return { ok: false, error: 'Vous passeriez sous 30 % du capital : opération refusée.' };
  const fees = round(15000 + amount * 0.03);
  if (s.cash < fees) return { ok: false, error: `Frais de levée : ${eur(fees)}.` };
  book(s, -fees, 'Frais divers', 'Frais de levée de fonds (avocats, banque)');
  s.initiatives.push({ id: uid(s, 'i'), kind: 'levée', label: `Levée de fonds de ${eur(amount, true)}`, startDay: s.day, endDay: s.day + randInt(s, 30, 60), cost: fees, params: { amount, valuation: v }, done: false });
  return { ok: true, message: `Roadshow lancé auprès des investisseurs (valorisation pré-money ${eur(v, true)}, dilution ~${Math.round(pct * 100)} %).` };
}

// ── Introduction en bourse ──
export function ipoConditions(s: GameState) {
  const m = metrics(s);
  const items = [
    { label: 'CA consolidé ≥ 50 M€ sur 12 mois', ok: m.consolidated12 >= 50e6, value: eur(m.consolidated12, true) },
    { label: 'Résultat net positif sur 12 mois', ok: m.profit12 > 0, value: eur(m.profit12, true) },
    { label: 'Marge nette ≥ 3 %', ok: m.netMargin >= 0.03, value: `${(m.netMargin * 100).toFixed(1)} %` },
    { label: 'Dette < 60 % du CA', ok: m.debt < m.consolidated12 * 0.6, value: eur(m.debt, true) },
    { label: 'Réputation ≥ 60', ok: s.reputation >= 60, value: `${Math.round(s.reputation)}` },
    { label: 'Palier Grande entreprise', ok: s.tier >= 3, value: `${s.tier}` },
  ];
  return { ok: items.every(i => i.ok), items };
}

export function prepareIPO(s: GameState): ActionResult {
  if (s.ipo.stage !== 'aucune') return { ok: false, error: 'Processus déjà engagé.' };
  const c = ipoConditions(s);
  if (!c.ok) return { ok: false, error: 'Conditions non remplies : ' + c.items.filter(i => !i.ok).map(i => i.label).join(', ') + '.' };
  const cost = 1500000;
  if (s.cash < cost) return { ok: false, error: `Audits et frais juridiques : ${eur(cost)} nécessaires.` };
  book(s, -cost, 'Frais divers', 'Préparation de l\'introduction en bourse (audits, juristes, banques)');
  s.ipo.stage = 'préparation'; s.ipo.startDay = s.day; s.ipo.readyDay = s.day + 120;
  return { ok: true, message: 'Préparation de l\'IPO lancée : audits des comptes, gouvernance, prospectus (120 jours).' };
}

export function launchIPO(s: GameState, floatPct: number): ActionResult {
  if (s.ipo.stage !== 'audit') return { ok: false, error: 'Les audits doivent être terminés.' };
  if (floatPct < 0.1 || floatPct > 0.35) return { ok: false, error: 'Flottant entre 10 % et 35 %.' };
  const v = metrics(s).valuation * randRange(s, 0.9, 1.15);
  const raised = round(v * floatPct * 0.94);
  book(s, raised, 'Apport en capital', 'Introduction en bourse');
  s.capTable.founder *= 1 - floatPct; s.capTable.investors *= 1 - floatPct; s.capTable.public += floatPct;
  s.capTable.rounds.push({ day: s.day, amount: raised, pct: floatPct, valuation: v, label: 'Introduction en bourse' });
  const shares = 10_000_000;
  s.ipo = { stage: 'cotée', listedDay: s.day, shares, sharePrice: round(v / shares, 0.01), priceHistory: [{ day: s.day, price: round(v / shares, 0.01) }], startDay: s.ipo.startDay, readyDay: s.ipo.readyDay };
  addReputation(s, 10); gainXp(s, 2000);
  notify(s, `🔔 Votre entreprise est cotée en bourse ! ${eur(raised, true)} levés, cours d'introduction ${s.ipo.sharePrice!.toFixed(2)} €.`, 'succès', 'direction');
  return { ok: true, message: `Introduction réussie : ${eur(raised, true)} levés.` };
}

// ── Traitement quotidien des initiatives et filiales ──
export function processInitiatives(s: GameState) {
  for (const i of s.initiatives) {
    if (i.done || s.day < i.endDay) continue;
    i.done = true;
    switch (i.kind) {
      case 'étude':
        s.market.studies[i.params.needType] = s.day + 150;
        for (const o of s.opportunities) if (o.need.type === i.params.needType) o.budgetKnown = true;
        notify(s, `Étude de prix « ${i.params.needType} » disponible : fourchettes budgétaires affinées (±8 %) pendant 5 mois.`, 'succès', 'commercial');
        break;
      case 'veille': {
        s.market.competitorIntelUntil = s.day + 120;
        const rep = competitorReport(s);
        notify(s, `Analyse concurrentielle : ${rep.map(c => `${c.name} (prix ${c.priceIndex}, réputation ${c.reputation})`).join(' · ')}. Vos argumentaires sont affûtés (+6 % d'acceptation pendant 4 mois).`, 'succès', 'commercial');
        break;
      }
      case 'recouvrement': {
        const inv = invoiceById(s, i.params.invoiceId);
        if (inv) {
          if (i.params.recovered > 0) book(s, i.params.recovered, 'Contrats', `Recouvrement ${inv.label}`);
          inv.status = 'payée'; inv.paidDay = s.day; inv.paidAmount = inv.amount;
          notify(s, i.params.recovered > 0 ? `Recouvrement : ${eur(i.params.recovered)} récupérés sur « ${inv.label} ».` : `Recouvrement infructueux pour « ${inv.label} ». Créance passée en perte.`, i.params.recovered > 0 ? 'info' : 'alerte', 'finance');
        }
        break;
      }
      case 'activité':
        s.company.secondarySectors.push(i.params.sector);
        notify(s, `Nouvelle activité opérationnelle : ${SECTOR_MAP[i.params.sector as SectorId].name}. Recrutez les métiers correspondants.`, 'succès', 'stratégie');
        break;
      case 'technologie': {
        const ok = chance(s, 0.7 + Math.min(0.2, s.budgets.rd / 50000));
        i.success = ok;
        if (ok) {
          if (i.params.id === 'speed') s.techBonus.speed += 0.05;
          if (i.params.id === 'quality') s.techBonus.quality += 4;
          if (i.params.id === 'innovation') { addReputation(s, 6); s.techBonus.reputation += 6; s.market.demand = Math.min(1.3, s.market.demand + 0.05); }
          notify(s, `Programme de R&D réussi : ${i.label}.`, 'succès', 'stratégie');
        } else notify(s, `Programme de R&D en échec : ${i.label}. L'investissement est perdu.`, 'danger', 'stratégie');
        break;
      }
      case 'marché':
        s.internationalUnlocked = true; addReputation(s, 3);
        notify(s, 'Expansion internationale opérationnelle : vous pouvez prospecter à l\'étranger (budgets clients +25 %).', 'succès', 'stratégie');
        break;
      case 'agence': {
        const c = strategyCatalog(s).agency;
        s.sites.push(normalizeSite({ id: uid(s, 'site'), city: i.params.city, region: i.params.region, desks: c.desks, rent: c.rent * (i.params.international ? 1.6 : 1), openedDay: s.day, international: i.params.international, log: [{ day: s.day, text: 'Ouverture de l\'agence' }] }));
        addReputation(s, 1.5);
        notify(s, `Agence de ${i.params.city} ouverte (+${c.desks} postes).`, 'succès', 'stratégie');
        break;
      }
      case 'filiale':
        s.subsidiaries.push({ id: uid(s, 'sub'), name: `${s.company.name} ${SECTOR_MAP[i.params.sector as SectorId].short}`, sector: i.params.sector, headcount: 12, monthlyRevenue: 70000, margin: -0.06, growth: 0.06, ownership: 1, acquiredDay: s.day, price: i.cost, integration: 100, created: true });
        notify(s, 'Votre nouvelle filiale démarre son activité.', 'succès', 'stratégie');
        break;
      case 'offre récurrente':
        s.offers.push({ id: uid(s, 'of'), name: i.params.name, price: i.params.price, customers: Math.round(5 + s.reputation / 5), launchedDay: s.day, churn: 0.03 });
        notify(s, `L'offre « ${i.params.name} » est commercialisée.`, 'succès', 'stratégie');
        break;
      case 'holding':
        s.holding = true; notify(s, 'Holding créée : fiscalité du groupe optimisée, conseil d\'administration installé.', 'succès', 'stratégie');
        break;
      case 'levée': {
        const m = metrics(s);
        const p = clamp(0.45 + m.growth + (s.reputation - 50) / 100 + (m.profit12 > 0 ? 0.15 : -0.1), 0.1, 0.92);
        if (chance(s, p)) {
          const amount = i.params.amount as number; const v = i.params.valuation as number;
          const pct = amount / (v + amount);
          s.capTable.founder *= 1 - pct; s.capTable.public *= 1 - pct; s.capTable.investors = s.capTable.investors * (1 - pct) + pct;
          s.capTable.rounds.push({ day: s.day, amount, pct, valuation: v, label: 'Levée de fonds' });
          book(s, amount, 'Apport en capital', 'Levée de fonds');
          notify(s, `Levée de fonds réussie : ${eur(amount)} pour ${(pct * 100).toFixed(1)} % du capital.`, 'succès', 'finance');
        } else notify(s, 'Levée de fonds échouée : les investisseurs jugent la croissance insuffisante.', 'danger', 'finance');
        break;
      }
    }
  }
  if (s.premises.movingTo && s.day >= s.premises.movingTo.day) completeMove(s);
  if (s.ipo.stage === 'préparation' && s.ipo.readyDay !== undefined && s.day >= s.ipo.readyDay) {
    s.ipo.stage = 'audit';
    notify(s, 'Audits terminés : vous pouvez fixer le flottant et lancer l\'introduction en bourse.', 'succès', 'finance');
  }
  s.initiatives = s.initiatives.filter(i => !i.done || s.day - i.endDay < 120);
}

export function monthlySubsidiaries(s: GameState) {
  let subsRevenue = 0;
  for (const sub of s.subsidiaries) {
    sub.integration = Math.min(100, sub.integration + 10);
    const integ = 0.85 + sub.integration / 700;
    const revenue = sub.monthlyRevenue * s.market.demand * integ;
    const profit = revenue * sub.margin;
    subsRevenue += revenue;
    book(s, round(profit * sub.ownership), 'Filiales', `Résultat de ${sub.name}`);
    sub.monthlyRevenue = round(sub.monthlyRevenue * (1 + sub.growth / 12 * (s.market.demand > 0.9 ? 1 : -0.5)), 100);
    sub.margin = clamp(sub.margin + (sub.created ? 0.01 : 0.002) + randRange(s, -0.005, 0.005), -0.15, 0.25);
    sub.headcount = Math.max(5, Math.round(sub.monthlyRevenue / 11000));
    const idx = s.months[s.months.length - 1]?.index ?? 0;
    (sub.history ??= []).push({ index: idx, revenue: round(revenue), profit: round(profit), headcount: sub.headcount, margin: round(sub.margin, 0.001) });
    if (sub.history.length > 36) sub.history.splice(0, sub.history.length - 36);
  }
  const m = s.months[s.months.length - 1];
  if (m) m.subsRevenue += round(subsRevenue);
  // offres récurrentes (abonnements)
  for (const o of s.offers) {
    const growth = 0.06 + s.reputation / 1000 + Math.min(0.06, s.budgets.marketing / 100000);
    o.customers = Math.max(0, Math.round(o.customers * (1 + growth - o.churn) + randInt(s, 0, 3)));
    const amount = o.customers * o.price;
    if (amount > 0) { book(s, amount, 'Abonnements', `Abonnements ${o.name}`); if (m) m.revenue += amount; s.stats.totalRevenue += amount; }
  }
  // cours de bourse
  if (s.ipo.stage === 'cotée' && s.ipo.shares) {
    const v = metrics(s).valuation;
    const target = v / s.ipo.shares * (s.wealth?.sentiment ?? 1);
    const price = round(Math.max(0.5, s.ipo.sharePrice! * 0.6 + target * 0.4) * randRange(s, 0.93, 1.07), 0.01);
    s.ipo.sharePrice = price; s.ipo.priceHistory.push({ day: s.day, price });
  }
  if (can(s, 'acquisition') && (s.acquisitionTargets.length < 2 || chance(s, 0.25))) refreshTargets(s);
}

export function pickCity(s: GameState) { return pick(s, ['Lyon', 'Lille', 'Nantes']); }
export const PREMISES_LIST = PREMISES;
export { addWorkdays };
