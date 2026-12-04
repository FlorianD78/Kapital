// Patrimoine, bourse & ambitions : ce qu'il reste à piloter quand l'entreprise tourne toute seule.
// Placements financiers, immobilier de rendement, capital-risque, vie boursière après l'IPO,
// fortune du dirigeant, fondation d'entreprise et grandes ambitions.
import type { ActionResult, AssetClass, Building, BuildingKind, BuildingListing, GameState, Venture, VentureDeal, VentureStage, WealthState } from '../types';
import { book, chance, clamp, eur, gauss, monthIndex, notify, pick, randInt, randRange, round, uid } from '../core';
import { investmentsValue, metrics } from './finance';
import { addReputation, gainXp } from './progression';

// ── Paramètres ──────────────────────────────────────────────
export const ASSETS: Record<AssetClass, { name: string; desc: string; risk: 1 | 2 | 3 | 4; fee: number; liquidity: string }> = {
  monetaire: { name: 'Monétaire / comptes à terme', desc: 'Rémunéré au taux directeur, sans risque, disponible immédiatement.', risk: 1, fee: 0, liquidity: 'immédiate' },
  oblig_etat: { name: 'Obligations d\'État', desc: 'Coupon fixé à l\'achat (taux + 0,8 pt). La valeur baisse si les taux montent.', risk: 2, fee: 0.002, liquidity: '2 jours' },
  oblig_corp: { name: 'Obligations d\'entreprises', desc: 'Coupon plus élevé (taux + 2,5 pts), mais un émetteur peut faire défaut.', risk: 3, fee: 0.004, liquidity: '2 jours' },
  actions: { name: 'Fonds actions (indice)', desc: 'Environ 7 %/an en moyenne, dividendes inclus, mais des krachs possibles.', risk: 4, fee: 0.003, liquidity: '2 jours' },
  or: { name: 'Or', desc: 'Ne rapporte rien, mais protège en période de crise.', risk: 3, fee: 0.006, liquidity: '2 jours' },
};
export const PROFILES: Record<WealthState['mandate']['profile'], Partial<Record<AssetClass, number>>> = {
  prudent: { monetaire: 0.5, oblig_etat: 0.35, oblig_corp: 0.1, actions: 0.05 },
  équilibré: { monetaire: 0.2, oblig_etat: 0.25, oblig_corp: 0.15, actions: 0.35, or: 0.05 },
  dynamique: { monetaire: 0.05, oblig_etat: 0.1, oblig_corp: 0.15, actions: 0.6, or: 0.1 },
};
const KIND_INFO: Record<BuildingKind, { label: string; yield: [number, number]; turnover: number }> = {
  bureaux: { label: 'Immeuble de bureaux', yield: [0.045, 0.07], turnover: 0.012 },
  commerce: { label: 'Murs de commerce', yield: [0.05, 0.08], turnover: 0.015 },
  logistique: { label: 'Entrepôt logistique', yield: [0.055, 0.085], turnover: 0.01 },
  résidentiel: { label: 'Immeuble résidentiel', yield: [0.035, 0.055], turnover: 0.02 },
  hôtel: { label: 'Murs d\'hôtel', yield: [0.06, 0.095], turnover: 0.008 },
};
const CITIES = ['Paris', 'Lyon', 'Marseille', 'Bordeaux', 'Lille', 'Nantes', 'Toulouse', 'Rennes', 'Nice', 'Strasbourg', 'Montpellier', 'Grenoble'];
const STREETS = ['Haussmann', 'de la République', 'Victor-Hugo', 'des Halles', 'du Port', 'Gambetta', 'Pasteur', 'de la Gare', 'Foch', 'Saint-Michel'];
const VENTURE_SECTORS = ['IA', 'Fintech', 'Santé', 'Climat', 'Mobilité', 'Proptech', 'Edtech', 'Cybersécurité', 'Agritech', 'Logiciel B2B', 'Énergie', 'Biotech'];
const VENTURE_PREFIX = ['Neo', 'Hexa', 'Lumi', 'Quanti', 'Verd', 'Astra', 'Kairo', 'Nova', 'Zeph', 'Orbi', 'Siga', 'Tilt', 'Volt', 'Mira', 'Pulse'];
const VENTURE_SUFFIX = ['lab', 'ly', 'io', 'flow', 'tech', 'ia', 'sense', 'path', 'grid', 'loop', 'mind', 'ware'];
const PITCH: Record<string, string[]> = {
  'IA': ['agents IA pour les PME', 'détection de fraude par IA', 'IA de planification industrielle'],
  'Fintech': ['néobanque pour indépendants', 'paiement fractionné B2B', 'trésorerie automatisée'],
  'Santé': ['télésurveillance cardiaque', 'gestion des blocs opératoires', 'prévention des chutes'],
  'Climat': ['captage de carbone modulaire', 'mesure d\'empreinte carbone', 'rénovation énergétique pilotée'],
  'Mobilité': ['flottes de vélos-cargos', 'recharge de véhicules partagée', 'logistique du dernier kilomètre'],
  'Proptech': ['gestion locative automatisée', 'jumeau numérique des bâtiments', 'colocation clé en main'],
  'Edtech': ['formation professionnelle immersive', 'soutien scolaire par IA', 'certification des compétences'],
  'Cybersécurité': ['protection des PME clé en main', 'chiffrement post-quantique', 'détection d\'intrusion'],
  'Agritech': ['fermes verticales', 'irrigation de précision', 'traçabilité alimentaire'],
  'Logiciel B2B': ['ERP pour artisans', 'signature et contrats', 'pilotage des achats'],
  'Énergie': ['stockage par batteries', 'autoconsommation collective', 'hydrogène industriel'],
  'Biotech': ['diagnostic rapide', 'thérapies ciblées', 'enzymes industrielles'],
};
const STAGES: VentureStage[] = ['amorçage', 'série A', 'série B', 'croissance'];
const STAGE_INFO: Record<VentureStage, { pre: [number, number]; ask: [number, number]; fail: number }> = {
  amorçage: { pre: [1.5e6, 5e6], ask: [150e3, 800e3], fail: 0.32 },
  'série A': { pre: [8e6, 25e6], ask: [1e6, 4e6], fail: 0.22 },
  'série B': { pre: [30e6, 90e6], ask: [3e6, 12e6], fail: 0.14 },
  croissance: { pre: [120e6, 400e6], ask: [10e6, 40e6], fail: 0.08 },
};
// fondation : causes et effets
export const CAUSES: Record<WealthState['foundation']['cause'], { label: string; effect: string }> = {
  éducation: { label: 'Éducation & insertion', effect: 'Attire les candidats (recrutements plus rapides) et motive les équipes.' },
  environnement: { label: 'Environnement & climat', effect: 'Soutient le cours de bourse (investisseurs ESG) et la réputation.' },
  santé: { label: 'Santé & recherche', effect: 'Réputation forte et satisfaction des salariés.' },
  culture: { label: 'Culture & patrimoine', effect: 'Visibilité : la réputation monte plus vite.' },
};

export function defaultWealth(): WealthState {
  return {
    rate: 2.75, index: 100, gold: 100, history: [], positions: [],
    mandate: { enabled: false, profile: 'équilibré', reserveMonths: 3 },
    listings: [], buildings: [], deals: [], ventures: [], realized: 0, income: 0,
    foundation: { created: false, monthly: 20000, cause: 'éducation', total: 0, yearTotal: 0 },
    founderWealth: 0, founderSold: 0, dividendPct: 0, dividendsPaid: 0, dividendYears: 0,
    guidanceTrack: [], sentiment: 1, board: 60, analyst: 'Conserver', ambitions: {}, opaCooldown: 0, boardVoteCooldown: 0,
  };
}

// ── Accès (paliers) ──────────────────────────────────────────
export const WEALTH_GATES = {
  placements: { tier: 2, label: 'PME' },
  immobilier: { tier: 3, label: 'Grande entreprise' },
  capitalRisque: { tier: 3, label: 'Grande entreprise' },
  fondation: { tier: 3, label: 'Grande entreprise' },
};
export const wealthOpen = (s: GameState, k: keyof typeof WEALTH_GATES) => s.tier >= WEALTH_GATES[k].tier;
const listed = (s: GameState) => s.ipo.stage === 'cotée' && !!s.ipo.shares;

// trésorerie disponible pour investir sans entamer la réserve de sécurité
export function investableCash(s: GameState) {
  return Math.max(0, s.cash - s.cashReserve);
}

// ── Placements financiers ───────────────────────────────────
export function buyAsset(s: GameState, asset: AssetClass, amount: number): ActionResult {
  if (!wealthOpen(s, 'placements')) return { ok: false, error: 'Placements disponibles au palier PME.' };
  amount = round(amount, 100);
  if (amount < 10000) return { ok: false, error: 'Montant minimum : 10 000 €.' };
  if (amount > s.cash) return { ok: false, error: 'Trésorerie insuffisante.' };
  const info = ASSETS[asset];
  const fee = round(amount * info.fee);
  const net = amount - fee;
  const rate = asset === 'oblig_etat' ? s.wealth.rate + 0.8 : asset === 'oblig_corp' ? s.wealth.rate + 2.5 : s.wealth.rate;
  book(s, -net, 'Placements', `Achat ${info.name}`);
  if (fee) book(s, -fee, 'Frais divers', `Frais de courtage ${info.name}`);
  const same = s.wealth.positions.find(p => p.asset === asset && (asset === 'monetaire' || asset === 'actions' || asset === 'or'));
  if (same) {
    // ligne fongible : on cumule (taux moyen pondéré)
    same.rate = (same.rate * same.value + rate * net) / (same.value + net);
    same.invested += net; same.value += net;
  } else s.wealth.positions.push({ id: uid(s, 'pos'), asset, invested: net, value: net, rate, boughtDay: s.day });
  return { ok: true, message: `${eur(net)} placés en ${info.name.toLowerCase()}${asset.startsWith('oblig') ? ` (coupon ${rate.toFixed(2).replace('.', ',')} %)` : ''}.` };
}

export function sellPosition(s: GameState, id: string, part = 1): ActionResult {
  const p = s.wealth.positions.find(x => x.id === id);
  if (!p) return { ok: false, error: 'Ligne introuvable.' };
  part = clamp(part, 0.01, 1);
  const info = ASSETS[p.asset];
  const gross = p.value * part;
  const basis = p.invested * part;
  const fee = round(gross * info.fee);
  const gain = round(gross - basis - fee);
  book(s, round(basis), 'Placements', `Vente ${info.name}`);
  if (gain) book(s, gain, 'Plus-values', `${gain >= 0 ? 'Plus-value' : 'Moins-value'} sur ${info.name}`);
  s.wealth.realized += gain;
  p.value -= gross; p.invested -= basis;
  if (part >= 0.999 || p.value < 100) s.wealth.positions = s.wealth.positions.filter(x => x.id !== id);
  return { ok: true, message: `${eur(gross - fee)} récupérés (${gain >= 0 ? '+' : ''}${eur(gain)}).` };
}

/** Vend des placements (les plus liquides d'abord) pour couvrir un besoin de trésorerie */
function raiseCash(s: GameState, need: number): number {
  let got = 0;
  const order: AssetClass[] = ['monetaire', 'oblig_etat', 'or', 'oblig_corp', 'actions'];
  for (const a of order) {
    for (const p of s.wealth.positions.filter(x => x.asset === a)) {
      if (got >= need) return got;
      const part = Math.min(1, (need - got) / Math.max(1, p.value * (1 - ASSETS[a].fee)));
      const before = s.cash;
      sellPosition(s, p.id, part);
      got += s.cash - before;
    }
  }
  return got;
}

export function setMandate(s: GameState, patch: Partial<WealthState['mandate']>): ActionResult {
  if (!wealthOpen(s, 'placements')) return { ok: false, error: 'Disponible au palier PME.' };
  Object.assign(s.wealth.mandate, patch);
  return { ok: true, message: s.wealth.mandate.enabled ? `Mandat de gestion « ${s.wealth.mandate.profile} » actif.` : 'Mandat de gestion suspendu.' };
}

function runMandate(s: GameState) {
  const md = s.wealth.mandate;
  if (!md.enabled) return;
  const m = metrics(s);
  const keep = Math.max(s.cashReserve, md.reserveMonths * m.fixedMonthly);
  const managed = s.wealth.positions.reduce((a, p) => a + p.value, 0);
  // frais de gestion 0,6 %/an
  if (managed > 0) book(s, -round(managed * 0.006 / 12), 'Frais divers', 'Frais du mandat de gestion');
  if (s.cash < keep * 0.7 && managed > 0) {
    const got = raiseCash(s, keep - s.cash);
    if (got > 0) notify(s, `Mandat de gestion : ${eur(got)} de placements vendus pour reconstituer la trésorerie.`, 'info', 'finance');
    return;
  }
  const excess = s.cash - keep;
  if (excess < 50000) return;
  const w = PROFILES[md.profile];
  const total = managed + excess;
  for (const [asset, share] of Object.entries(w) as [AssetClass, number][]) {
    const cur = s.wealth.positions.filter(p => p.asset === asset).reduce((a, p) => a + p.value, 0);
    const want = total * share - cur;
    if (want > 10000) buyAsset(s, asset, Math.min(want, s.cash - keep));
  }
  notify(s, `Mandat de gestion : ${eur(excess, true)} de trésorerie excédentaire placés (profil ${md.profile}).`, 'info', 'finance');
}

// ── Immobilier de rendement ─────────────────────────────────
function makeListing(s: GameState): BuildingListing {
  const kind = pick(s, Object.keys(KIND_INFO) as BuildingKind[]);
  const k = KIND_INFO[kind];
  const city = pick(s, CITIES);
  const budget = Math.max(1.5e6, Math.min(60e6, (s.cash + investmentsValue(s)) * randRange(s, 0.15, 0.9)));
  const price = round(randRange(s, 0.4, 1) * budget, 10000);
  const condition = randInt(s, 35, 95);
  const occupied = chance(s, 0.8);
  const y = randRange(s, k.yield[0], k.yield[1]) + (70 - condition) / 2000 + (occupied ? 0 : 0.01) + (city === 'Paris' ? -0.01 : 0);
  const rent = round(price * y / 12, 100);
  const name = `${k.label} — ${randInt(s, 2, 140)} ${kind === 'logistique' ? 'zone d\'activités' : 'rue'} ${pick(s, STREETS)}`;
  return { id: uid(s, 'lst'), name, city, kind, price, rent, condition, occupied, expiresDay: s.day + randInt(s, 30, 75) };
}

export function refreshListings(s: GameState) {
  if (!wealthOpen(s, 'immobilier')) return;
  s.wealth.listings = s.wealth.listings.filter(l => l.expiresDay > s.day);
  while (s.wealth.listings.length < 4) s.wealth.listings.push(makeListing(s));
}

export const mortgageRate = (s: GameState) => round(s.wealth.rate + 1.4, 0.05);

export function buyBuilding(s: GameState, listingId: string, financed: boolean): ActionResult {
  if (!wealthOpen(s, 'immobilier')) return { ok: false, error: 'Immobilier disponible au palier Grande entreprise.' };
  const l = s.wealth.listings.find(x => x.id === listingId);
  if (!l) return { ok: false, error: 'Annonce expirée.' };
  const fees = round(l.price * 0.07);                 // frais de notaire et d'acquisition
  const loan = financed ? round(l.price * 0.7, 1000) : 0;
  const cashNeed = l.price + fees - loan;
  if (s.cash - cashNeed < 0) return { ok: false, error: `Il faut ${eur(cashNeed)} de trésorerie (prix + 7 % de frais${financed ? ' − 70 % financés' : ''}).` };
  const rate = mortgageRate(s);
  const r = rate / 100 / 12, n = 240;
  const monthly = loan ? round(loan * r / (1 - Math.pow(1 + r, -n))) : 0;
  book(s, -(l.price - loan), 'Immobilier', `Acquisition ${l.name} (${l.city})`);
  book(s, -fees, 'Frais divers', `Frais d'acquisition ${l.name}`);
  const { expiresDay: _e, ...rest } = l;
  s.wealth.buildings.push({ ...rest, value: l.price, boughtDay: s.day, boughtPrice: l.price, vacantSince: l.occupied ? undefined : s.day, loan, loanRate: rate, loanMonthly: monthly });
  s.wealth.listings = s.wealth.listings.filter(x => x.id !== listingId);
  return { ok: true, message: `${l.name} acquis pour ${eur(l.price, true)}${loan ? ` (crédit de ${eur(loan, true)} à ${rate.toFixed(2).replace('.', ',')} % sur 20 ans, ${eur(monthly)}/mois)` : ''}.` };
}

export function renovateBuilding(s: GameState, id: string): ActionResult {
  const b = s.wealth.buildings.find(x => x.id === id);
  if (!b) return { ok: false, error: 'Immeuble introuvable.' };
  if (b.condition >= 85) return { ok: false, error: 'L\'immeuble est déjà en très bon état.' };
  const cost = round(b.value * (0.04 + (85 - b.condition) / 1000), 1000);
  if (s.cash < cost) return { ok: false, error: `Travaux : ${eur(cost)} nécessaires.` };
  book(s, -cost, 'Immobilier', `Rénovation ${b.name}`);
  b.condition = 95; b.value = round(b.value + cost * 1.15, 1000); b.rent = round(b.rent * 1.08, 100);
  return { ok: true, message: `Rénovation lancée : état 95/100, loyer +8 %, valeur +${eur(cost * 1.15, true)}.` };
}

export function relet(s: GameState, id: string): ActionResult {
  const b = s.wealth.buildings.find(x => x.id === id);
  if (!b || b.occupied) return { ok: false, error: 'L\'immeuble est déjà loué.' };
  const cost = round(b.rent * 1.5);
  if (s.cash < cost) return { ok: false, error: 'Trésorerie insuffisante.' };
  book(s, -cost, 'Frais divers', `Commercialisation ${b.name}`);
  b.letBoostUntil = s.day + 60;
  return { ok: true, message: `Mandat de commercialisation confié (${eur(cost)}) : forte probabilité de trouver un locataire sous 2 mois.` };
}

export function sellBuilding(s: GameState, id: string): ActionResult {
  const b = s.wealth.buildings.find(x => x.id === id);
  if (!b) return { ok: false, error: 'Immeuble introuvable.' };
  const price = round(b.value * (b.occupied ? 1 : 0.88), 1000);
  const fees = round(price * 0.03);
  const net = price - fees - b.loan;
  const gain = round(price - fees - b.boughtPrice);
  // le capital récupéré revient en « Immobilier », la différence passe en plus/moins-value
  book(s, round(b.boughtPrice - b.loan), 'Immobilier', `Cession ${b.name} (capital, crédit soldé)`);
  book(s, gain, 'Plus-values', `${gain >= 0 ? 'Plus-value' : 'Moins-value'} de cession ${b.name}`);
  s.wealth.realized += gain;
  s.wealth.buildings = s.wealth.buildings.filter(x => x.id !== id);
  return { ok: true, message: `${b.name} vendu ${eur(price, true)}${b.occupied ? '' : ' (vide : décote de 12 %)'} — ${eur(net, true)} encaissés après remboursement du crédit, ${gain >= 0 ? 'plus' : 'moins'}-value ${eur(gain, true)}.` };
}

function monthlyBuildings(s: GameState, rateDelta: number) {
  const inHouse = s.company.sector === 'realestate' || s.company.secondarySectors.includes('realestate' as any);
  for (const b of s.wealth.buildings) {
    if (b.occupied) {
      book(s, b.rent, 'Loyers perçus', `Loyer ${b.name}`);
      s.wealth.income += b.rent;
      if (!inHouse) book(s, -round(b.rent * 0.07), 'Frais divers', `Gestion locative ${b.name}`);
      const leave = KIND_INFO[b.kind].turnover * (b.condition < 40 ? 2.5 : b.condition < 60 ? 1.4 : 1) * (s.market.crisisUntil > s.day ? 1.6 : 1);
      if (chance(s, leave)) { b.occupied = false; b.vacantSince = s.day; notify(s, `Immobilier : le locataire de ${b.name} (${b.city}) a donné congé.`, 'alerte', 'finance', { view: 'patrimoine' }); }
    } else {
      const p = (b.letBoostUntil && b.letBoostUntil > s.day ? 0.6 : 0.2) * (b.condition > 70 ? 1.2 : b.condition < 40 ? 0.5 : 1) * (s.market.crisisUntil > s.day ? 0.6 : 1);
      if (chance(s, p)) { b.occupied = true; b.vacantSince = undefined; notify(s, `Immobilier : nouveau locataire pour ${b.name} (${eur(b.rent)}/mois).`, 'succès', 'finance', { view: 'patrimoine' }); }
    }
    // charges : taxe foncière (≈ 1 mois de loyer par an), entretien selon l'état
    book(s, -round(b.rent / 12), 'Impôts et taxes', `Taxe foncière ${b.name}`);
    book(s, -round(b.value * 0.0025 / 12 * (b.condition < 50 ? 2 : 1)), 'Entretien', `Entretien ${b.name}`);
    // crédit
    if (b.loan > 0) {
      const interest = round(b.loan * b.loanRate / 100 / 12);
      const principal = Math.min(b.loan, Math.max(0, b.loanMonthly - interest));
      book(s, -interest, 'Intérêts d\'emprunt', `Crédit immobilier ${b.name}`);
      book(s, -principal, 'Remboursement emprunt', `Crédit immobilier ${b.name}`);
      b.loan = round(b.loan - principal);
    }
    b.condition = clamp(b.condition - 0.35, 10, 100);
    // valeur : tendance + taux (une hausse des taux fait baisser les prix) + état + conjoncture
    const drift = 0.0018 - rateDelta / 100 * 1.5 + (s.market.demand - 1) * 0.004 + gauss(s, 0, 0.006);
    b.value = round(b.value * (1 + drift) * (b.condition < 40 ? 0.998 : 1), 1000);
  }
}

// ── Capital-risque ──────────────────────────────────────────
const SYNERGY: Partial<Record<string, string[]>> = {
  realestate: ['Proptech'], construction: ['Proptech', 'Climat'], tech: ['Cybersécurité', 'Logiciel B2B'], software: ['Logiciel B2B', 'IA'],
  ai: ['IA'], energy: ['Énergie', 'Climat'], health: ['Santé', 'Biotech'], finance: ['Fintech'], logistics: ['Mobilité'], industry: ['Énergie', 'Agritech'],
  retail: ['Logiciel B2B'], marketing: ['IA'], consulting: ['Edtech', 'Logiciel B2B'], hospitality: ['Proptech'],
};
/** Votre expertise métier aide les start-ups du même domaine (meilleures chances de succès) */
export const ventureSynergy = (s: GameState, sector: string) => [s.company.sector, ...s.company.secondarySectors].some(x => SYNERGY[x]?.includes(sector));
function makeDeal(s: GameState): VentureDeal {
  const sector = pick(s, VENTURE_SECTORS);
  const r = s.cash + investmentsValue(s);
  const stage: VentureStage = r > 200e6 ? pick(s, STAGES) : r > 40e6 ? pick(s, ['amorçage', 'série A', 'série B'] as VentureStage[]) : pick(s, ['amorçage', 'amorçage', 'série A'] as VentureStage[]);
  const info = STAGE_INFO[stage];
  const preMoney = round(randRange(s, info.pre[0], info.pre[1]), 10000);
  const ask = round(randRange(s, info.ask[0], info.ask[1]), 10000);
  const taken = new Set([...s.wealth.ventures, ...s.wealth.deals].map(v => v.name.toLowerCase()));
  let name = pick(s, VENTURE_PREFIX) + pick(s, VENTURE_SUFFIX);
  for (let i = 0; i < 6 && taken.has(name.toLowerCase()); i++) name = pick(s, VENTURE_PREFIX) + pick(s, VENTURE_SUFFIX);
  return { id: uid(s, 'deal'), name: name.charAt(0).toUpperCase() + name.slice(1), sector, pitch: pick(s, PITCH[sector]), stage, ask, preMoney, quality: clamp(gauss(s, 0.5, 0.2), 0.05, 0.98), expiresDay: s.day + randInt(s, 25, 60) };
}

export function refreshDeals(s: GameState) {
  if (!wealthOpen(s, 'capitalRisque')) return;
  s.wealth.deals = s.wealth.deals.filter(d => d.expiresDay > s.day);
  while (s.wealth.deals.length < 3) s.wealth.deals.push(makeDeal(s));
}

export function dueDiligence(s: GameState, dealId: string): ActionResult {
  const d = s.wealth.deals.find(x => x.id === dealId);
  if (!d) return { ok: false, error: 'Dossier expiré.' };
  if (d.dd !== undefined) return { ok: false, error: 'Audit déjà réalisé.' };
  const cost = Math.max(8000, round(d.ask * 0.01, 100));
  if (s.cash < cost) return { ok: false, error: 'Trésorerie insuffisante.' };
  book(s, -cost, 'Frais divers', `Audit d'investissement ${d.name}`);
  d.dd = Math.round(clamp(d.quality * 100 + gauss(s, 0, 8), 1, 99));
  return { ok: true, message: `Audit de ${d.name} : note ${d.dd}/100.` };
}

export function investVenture(s: GameState, dealId: string): ActionResult {
  if (!wealthOpen(s, 'capitalRisque')) return { ok: false, error: 'Capital-risque disponible au palier Grande entreprise.' };
  const d = s.wealth.deals.find(x => x.id === dealId);
  if (!d) return { ok: false, error: 'Dossier expiré.' };
  if (s.cash < d.ask) return { ok: false, error: 'Trésorerie insuffisante.' };
  const post = d.preMoney + d.ask;
  const stake = d.ask / post;
  book(s, -d.ask, 'Capital-risque', `Prise de participation ${d.name}`);
  s.wealth.ventures.push({
    id: uid(s, 'vc'), name: d.name, sector: d.sector, pitch: d.pitch, stage: d.stage, quality: d.quality, dd: d.dd,
    invested: d.ask, stake, postMoney: post, nextDay: s.day + randInt(s, 150, 320), status: 'active', proceeds: 0,
    history: [{ day: s.day, text: `Entrée au capital : ${eur(d.ask, true)} pour ${(stake * 100).toFixed(1).replace('.', ',')} % (${d.stage}, valorisation ${eur(post, true)})` }], boughtDay: s.day,
  });
  s.wealth.deals = s.wealth.deals.filter(x => x.id !== dealId);
  return { ok: true, message: `Vous entrez au capital de ${d.name} (${(stake * 100).toFixed(1).replace('.', ',')} %).` };
}

export function followOn(s: GameState, id: string): ActionResult {
  const v = s.wealth.ventures.find(x => x.id === id);
  if (!v || !v.followOn || v.followOn.until < s.day) return { ok: false, error: 'Aucun tour de table ouvert.' };
  if (s.cash < v.followOn.amount) return { ok: false, error: 'Trésorerie insuffisante.' };
  book(s, -v.followOn.amount, 'Capital-risque', `Réinvestissement ${v.name}`);
  v.invested += v.followOn.amount; v.stake = v.followOn.stakeKept;
  v.history.push({ day: s.day, text: `Réinvestissement de ${eur(v.followOn.amount, true)} : participation maintenue à ${(v.stake * 100).toFixed(1).replace('.', ',')} %` });
  v.followOn = undefined;
  return { ok: true, message: `Participation dans ${v.name} maintenue.` };
}

function ventureMilestones(s: GameState) {
  const crisis = s.market.crisisUntil > s.day;
  for (const v of s.wealth.ventures) {
    if (v.followOn && v.followOn.until < s.day) v.followOn = undefined;
    if (v.status !== 'active' || s.day < v.nextDay) continue;
    const st = STAGE_INFO[v.stage];
    const synergy = ventureSynergy(s, v.sector) ? 0.08 : 0;
    const q = clamp(v.quality + synergy, 0, 1);
    const pFail = clamp(st.fail * (1.5 - q) * (crisis ? 1.4 : 1), 0.02, 0.6);
    const pExit = v.stage === 'croissance' ? 0.45 : v.stage === 'série B' ? 0.18 : 0.06;
    const r = randRange(s, 0, 1);
    const label = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')} %`;
    if (r < pFail) {
      v.status = 'faillite';
      book(s, -v.invested, 'Plus-values', `Moins-value : faillite de ${v.name}`);
      book(s, v.invested, 'Capital-risque', `Sortie de ${v.name} (capital)`);
      s.wealth.realized -= v.invested;
      v.history.push({ day: s.day, text: 'Liquidation judiciaire : participation perdue' });
      notify(s, `Capital-risque : ${v.name} est en liquidation. ${eur(v.invested, true)} perdus.`, 'danger', 'finance', { view: 'patrimoine' });
    } else if (r < pFail + pExit * (0.5 + q)) {
      const mult = randRange(s, 1.3, 2.5) * (0.6 + q * 1.4) * (crisis ? 0.7 : 1);
      const proceeds = round(v.stake * v.postMoney * mult, 1000);
      v.status = 'sortie'; v.proceeds = proceeds;
      const gain = proceeds - v.invested;
      book(s, v.invested, 'Capital-risque', `Sortie de ${v.name} (capital)`);
      book(s, gain, 'Plus-values', `${gain >= 0 ? 'Plus-value' : 'Moins-value'} : rachat de ${v.name}`);
      s.wealth.realized += gain;
      v.history.push({ day: s.day, text: `Rachat par un industriel : ${eur(proceeds, true)} encaissés (×${(proceeds / v.invested).toFixed(1).replace('.', ',')})` });
      notify(s, `💰 Capital-risque : ${v.name} est racheté ! Vous encaissez ${eur(proceeds, true)} (×${(proceeds / v.invested).toFixed(1).replace('.', ',')} votre mise).`, 'succès', 'finance', { view: 'patrimoine' });
      if (proceeds >= v.invested * 10) s.wealth.ambitions['_vc10x'] ??= s.day;
    } else {
      // nouveau tour de table : en hausse ou en baisse
      const up = chance(s, 0.35 + q * 0.6 - (crisis ? 0.2 : 0));
      const mult = up ? randRange(s, 1.6, 3.5) * (0.7 + q * 0.6) : randRange(s, 0.45, 0.85);
      const raise = v.postMoney * mult * randRange(s, 0.12, 0.25);
      const pre = v.postMoney * mult;
      const post = pre + raise;
      const diluted = v.stake * pre / post;
      const keepAmount = round(v.stake * raise, 1000);
      const idx = STAGES.indexOf(v.stage);
      if (up && idx < STAGES.length - 1) v.stage = STAGES[idx + 1];
      v.followOn = { amount: keepAmount, until: s.day + 30, postMoney: post, stakeKept: v.stake };
      v.stake = diluted; v.postMoney = post;
      v.nextDay = s.day + randInt(s, 180, 360);
      v.history.push({ day: s.day, text: `${up ? 'Levée en hausse' : 'Levée en baisse'} : valorisation ${eur(post, true)} — participation diluée à ${label(diluted)}` });
      notify(s, `Capital-risque : ${v.name} lève des fonds ${up ? 'en hausse' : 'en baisse'} (valorisation ${eur(post, true)}). Vous pouvez réinvestir ${eur(keepAmount, true)} sous 30 jours pour garder ${label(v.followOn.stakeKept)}.`, up ? 'info' : 'alerte', 'finance', { view: 'patrimoine' });
    }
  }
}

// ── Bourse (après l'introduction) ───────────────────────────
export function marketCap(s: GameState) { return listed(s) ? s.ipo.sharePrice! * s.ipo.shares! : 0; }

export const GUIDANCE = {
  prudente: { factor: 0.97, beat: 0.02, miss: -0.1, board: [3, -8] },
  réaliste: { factor: 1.05, beat: 0.05, miss: -0.08, board: [6, -10] },
  ambitieuse: { factor: 1.15, beat: 0.1, miss: -0.15, board: [12, -18] },
} as const;

const quarterOf = (mi: number) => Math.floor(mi / 3);
export function lastQuarterRevenue(s: GameState) {
  const cur = monthIndex(s.day);
  const q = quarterOf(cur) - 1;
  return s.months.filter(m => quarterOf(m.index) === q).reduce((a, m) => a + m.revenue + (m.subsRevenue ?? 0), 0);
}

export function setGuidance(s: GameState, level: keyof typeof GUIDANCE): ActionResult {
  if (!listed(s)) return { ok: false, error: 'Réservé aux sociétés cotées.' };
  const cur = monthIndex(s.day);
  const quarterEnd = (quarterOf(cur) + 1) * 3 - 1;
  if (s.wealth.guidance && s.wealth.guidance.quarterEnd === quarterEnd) return { ok: false, error: 'Les objectifs du trimestre sont déjà publiés.' };
  if (cur % 3 === 2) return { ok: false, error: 'Trop tard pour ce trimestre : publiez vos objectifs dans les deux premiers mois.' };
  const base = lastQuarterRevenue(s);
  const target = round(base * GUIDANCE[level].factor, 1000);
  s.wealth.guidance = { level, target, quarterEnd };
  return { ok: true, message: `Objectifs publiés : CA trimestriel de ${eur(target, true)} (prévision ${level}).` };
}

function quarterClose(s: GameState) {
  if (!listed(s)) return;
  const w = s.wealth;
  const mi = s.months[s.months.length - 1]?.index ?? 0;
  const q = quarterOf(mi);
  const actual = s.months.filter(m => quarterOf(m.index) === q).reduce((a, m) => a + m.revenue + (m.subsRevenue ?? 0), 0);
  let move = 0;
  if (w.guidance && w.guidance.quarterEnd === mi) {
    const g = GUIDANCE[w.guidance.level];
    const ratio = actual / Math.max(1, w.guidance.target);
    w.guidanceTrack = [...w.guidanceTrack.slice(-7), ratio];
    if (ratio >= 1) { move = g.beat + Math.min(0.05, (ratio - 1) * 0.3); w.board = clamp(w.board + g.board[0], 0, 100); }
    else if (ratio >= 0.97) { move = -0.02; w.board = clamp(w.board - 3, 0, 100); }
    else { move = g.miss; w.board = clamp(w.board + g.board[1], 0, 100); }
    notify(s, `Résultats trimestriels : CA ${eur(actual, true)} pour un objectif de ${eur(w.guidance.target, true)} (${ratio >= 1 ? 'objectif dépassé' : 'objectif manqué'}). Le cours ${move >= 0 ? 'monte' : 'chute'} de ${Math.abs(move * 100).toFixed(0)} %.`, move >= 0 ? 'succès' : 'alerte', 'finance', { view: 'patrimoine' });
  } else {
    move = -0.02; w.board = clamp(w.board - 4, 0, 100);
    notify(s, `Résultats trimestriels publiés sans objectifs annoncés (CA ${eur(actual, true)}) : le marché sanctionne le manque de visibilité. Publiez vos prévisions dans Patrimoine › Bourse.`, 'alerte', 'finance', { view: 'patrimoine' });
  }
  w.guidance = undefined;
  s.ipo.sharePrice = round(Math.max(0.5, s.ipo.sharePrice! * (1 + move)), 0.01);
  s.ipo.priceHistory.push({ day: s.day, price: s.ipo.sharePrice });
}

export function setDividendPolicy(s: GameState, pctOfProfit: number): ActionResult {
  s.wealth.dividendPct = clamp(pctOfProfit, 0, 0.8);
  return { ok: true, message: `Politique de dividende : ${Math.round(s.wealth.dividendPct * 100)} % du résultat annuel distribué.` };
}

function payDividend(s: GameState, year: number) {
  const w = s.wealth;
  if (w.dividendPct <= 0) return;
  const profit = s.months.filter(m => 2027 + Math.floor(m.index / 12) === year).reduce((a, m) => a + m.profit, 0);
  if (profit <= 0) { w.dividendYears = 0; notify(s, `Pas de dividende au titre de ${year} : l'exercice est en perte.`, 'alerte', 'finance'); return; }
  const amount = round(profit * 0.75 * w.dividendPct, 1000);
  if (s.cash - amount < s.cashReserve) { w.board = clamp(w.board - 6, 0, 100); notify(s, `Dividende ${year} reporté : la trésorerie ne le permet pas. Le conseil d'administration s'inquiète.`, 'alerte', 'finance'); return; }
  book(s, -amount, 'Dividendes', `Dividende versé au titre de ${year}`);
  const founderShare = round(amount * s.capTable.founder);
  w.founderWealth += founderShare; w.dividendsPaid += amount; w.dividendYears += 1;
  w.board = clamp(w.board + 5, 0, 100);
  if (listed(s)) w.sentiment = clamp(w.sentiment + 0.03 + w.dividendPct * 0.05, 0.6, 1.4);
  notify(s, `Dividende ${year} : ${eur(amount, true)} versés aux actionnaires, dont ${eur(founderShare, true)} pour vous.`, 'succès', 'finance', { view: 'patrimoine' });
}

/** Rachat d'actions : réduit le nombre de titres (les parts de chacun augmentent) et soutient le cours */
export function buyback(s: GameState, amount: number): ActionResult {
  if (!listed(s)) return { ok: false, error: 'Réservé aux sociétés cotées.' };
  amount = round(amount, 1000);
  if (amount < 100000) return { ok: false, error: 'Minimum 100 000 €.' };
  if (s.cash - amount < s.cashReserve) return { ok: false, error: 'Le rachat entamerait la réserve de trésorerie.' };
  const N = s.ipo.shares!, price = s.ipo.sharePrice! * 1.02;
  const bought = Math.floor(amount / price);
  const publicShares = s.capTable.public * N;
  if (bought > publicShares * 0.5) return { ok: false, error: `Au plus la moitié du flottant (${eur(publicShares * 0.5 * price, true)}).` };
  const N2 = N - bought;
  s.capTable.founder = s.capTable.founder * N / N2;
  s.capTable.investors = s.capTable.investors * N / N2;
  s.capTable.public = (publicShares - bought) / N2;
  s.ipo.shares = N2;
  s.ipo.sharePrice = round(s.ipo.sharePrice! * (1 + bought / N * 0.6), 0.01);
  book(s, -round(bought * price), 'Rachat d\'actions', 'Programme de rachat d\'actions');
  s.wealth.board = clamp(s.wealth.board + 3, 0, 100);
  return { ok: true, message: `${bought.toLocaleString('fr-FR')} actions rachetées et annulées : votre part passe à ${(s.capTable.founder * 100).toFixed(1).replace('.', ',')} %.` };
}

/** Augmentation de capital : lever de l'argent frais en émettant de nouvelles actions */
export function capitalIncrease(s: GameState, pct: number): ActionResult {
  if (!listed(s)) return { ok: false, error: 'Réservé aux sociétés cotées.' };
  pct = clamp(pct, 0.03, 0.25);
  const N = s.ipo.shares!, issued = Math.round(N * pct);
  const price = s.ipo.sharePrice! * 0.92;
  const raised = round(issued * price * 0.97, 1000);
  const N2 = N + issued;
  s.capTable.founder *= N / N2; s.capTable.investors *= N / N2; s.capTable.public = (s.capTable.public * N + issued) / N2;
  s.ipo.shares = N2; s.ipo.sharePrice = round(s.ipo.sharePrice! * (1 - pct * 0.35), 0.01);
  s.capTable.rounds.push({ day: s.day, amount: raised, pct: issued / N2, valuation: price * N, label: 'Augmentation de capital' });
  book(s, raised, 'Apport en capital', 'Augmentation de capital');
  s.wealth.board = clamp(s.wealth.board - 3, 0, 100);
  return { ok: true, message: `${eur(raised, true)} levés. Votre part est diluée à ${(s.capTable.founder * 100).toFixed(1).replace('.', ',')} %.` };
}

/** Le dirigeant vend une partie de ses actions : sa fortune personnelle augmente, son contrôle baisse */
export function founderSell(s: GameState, partOfStake: number): ActionResult {
  if (!listed(s)) return { ok: false, error: 'Vos titres ne sont cessibles qu\'une fois la société cotée.' };
  if (s.ipo.listedDay !== undefined && s.day - s.ipo.listedDay < 180) return { ok: false, error: `Engagement de conservation : pas de cession avant ${180 - (s.day - s.ipo.listedDay)} jours.` };
  partOfStake = clamp(partOfStake, 0.01, 0.5);
  const N = s.ipo.shares!;
  const sold = s.capTable.founder * partOfStake;
  const proceeds = round(sold * N * s.ipo.sharePrice! * 0.96, 1000);
  s.capTable.founder -= sold; s.capTable.public += sold;
  s.wealth.founderWealth += proceeds; s.wealth.founderSold += proceeds;
  s.ipo.sharePrice = round(s.ipo.sharePrice! * (1 - partOfStake * 0.12), 0.01);
  s.wealth.board = clamp(s.wealth.board - partOfStake * 30, 0, 100);
  const warn = s.capTable.founder < 0.5 ? ' Vous ne détenez plus la majorité : le conseil peut vous révoquer et une OPA hostile devient possible.' : '';
  return { ok: true, message: `Vous cédez ${(sold * 100).toFixed(1).replace('.', ',')} % du capital pour ${eur(proceeds, true)}.${warn}` };
}

function monthlyBoard(s: GameState) {
  if (!listed(s)) return;
  const w = s.wealth, m = metrics(s);
  // l'opinion du conseil dérive vers ce que justifient les résultats
  const target = 50 + (m.profit12 > 0 ? 10 : -20) + clamp(m.growth * 60, -20, 20) + (w.dividendPct > 0 ? 5 : 0) + (w.guidanceTrack.slice(-2).every(r => r >= 1) && w.guidanceTrack.length ? 8 : 0);
  w.board = clamp(w.board + (target - w.board) * 0.08, 0, 100);
  // analystes
  const track = w.guidanceTrack.slice(-4);
  const credibility = track.length ? track.filter(r => r >= 1).length / track.length : 0.5;
  const pe = m.profit12 > 0 ? marketCap(s) / m.profit12 : 99;
  const score = m.growth * 3 + credibility - (pe > 30 ? 0.4 : pe < 12 ? -0.3 : 0);
  w.analyst = score > 0.75 ? 'Achat' : score < 0.2 ? 'Vente' : 'Conserver';
  const targetSent = 1 + (w.analyst === 'Achat' ? 0.06 : w.analyst === 'Vente' ? -0.06 : 0) + (w.foundation.created && w.foundation.cause === 'environnement' ? 0.03 : 0);
  w.sentiment = clamp(w.sentiment + (targetSent - w.sentiment) * 0.15, 0.6, 1.4);
  // OPA hostile : actionnaire minoritaire, cours décoté par rapport à la valeur
  const intrinsic = m.valuation / s.ipo.shares!;
  if (s.capTable.founder < 0.5 && s.ipo.sharePrice! < intrinsic * 0.85 && s.day > w.opaCooldown && chance(s, 0.06) && !s.pendingEvents.some(e => e.defId === 'opa')) {
    w.opaCooldown = s.day + 360;
    const premium = randRange(s, 1.25, 1.45);
    const raider = pick(s, ['Vantor Capital', 'Groupe Arcadia', 'Helix Partners', 'Bertin Industries', 'Atlas Holding']);
    s.pendingEvents.push({
      id: uid(s, 'ev'), defId: 'opa', day: s.day, tone: 'négatif', title: `OPA hostile de ${raider}`,
      text: `${raider} lance une offre publique d'achat à ${(s.ipo.sharePrice! * premium).toFixed(2).replace('.', ',')} € par action (+${Math.round((premium - 1) * 100)} %). Vous ne détenez que ${(s.capTable.founder * 100).toFixed(1).replace('.', ',')} % du capital.`,
      params: { premium, raider },
      choices: [
        { label: 'Céder l\'entreprise', detail: `Vous empochez ${eur(s.capTable.founder * s.ipo.shares! * s.ipo.sharePrice! * premium, true)} — fin de la partie` },
        { label: 'Défendre par un rachat d\'actions', detail: `Coût ≈ ${eur(marketCap(s) * 0.06, true)}, 70 % de chances de repousser l'offre` },
        { label: 'Faire entrer un chevalier blanc', detail: 'Un investisseur ami prend 12 % : dilution, mais l\'offre échoue presque sûrement' },
      ],
    });
  }
  // vote de défiance
  if (s.capTable.founder < 0.5 && w.board < 22 && s.day > w.boardVoteCooldown && !s.pendingEvents.some(e => e.defId === 'board_vote')) {
    w.boardVoteCooldown = s.day + 180;
    s.pendingEvents.push({
      id: uid(s, 'ev'), defId: 'board_vote', day: s.day, tone: 'négatif', title: 'Le conseil d\'administration demande votre départ',
      text: `La confiance du conseil est tombée à ${Math.round(w.board)}/100. Plusieurs administrateurs veulent mettre votre mandat de PDG au vote.`,
      params: {},
      choices: [
        { label: 'Présenter un plan de redressement', detail: `Coût ${eur(Math.max(200000, metrics(s).fixedMonthly), true)}, confiance +20` },
        { label: 'Verser un dividende exceptionnel', detail: `${eur(marketCap(s) * 0.02, true)} distribués, confiance +25` },
        { label: 'Affronter le vote', detail: 'Environ 50 % de chances d\'être révoqué (fin de partie)' },
      ],
    });
  }
}

export function resolveWealthEvent(s: GameState, defId: string, params: Record<string, any>, choice: number): string {
  const w = s.wealth;
  if (defId === 'opa') {
    if (choice === 0) {
      const proceeds = round(s.capTable.founder * s.ipo.shares! * s.ipo.sharePrice! * params.premium, 1000);
      w.founderWealth += proceeds;
      s.gameOver = { day: s.day, reason: `Vous avez cédé ${s.company.name} à ${params.raider}. Vous empochez ${eur(proceeds, true)} : votre fortune personnelle atteint ${eur(w.founderWealth, true)}. Belle sortie !` };
      return 'Vous cédez l\'entreprise.';
    }
    if (choice === 1) {
      const cost = round(marketCap(s) * 0.06, 1000);
      const r = buyback(s, Math.min(cost, Math.max(100000, s.cash - s.cashReserve)));
      if (!r.ok) { w.board = clamp(w.board - 15, 0, 100); return 'Trésorerie insuffisante pour racheter des actions : l\'offre échoue de justesse, mais le raider garde une participation et le conseil vous en veut.'; }
      if (chance(s, 0.7)) { w.board = clamp(w.board + 8, 0, 100); return 'Défense réussie : l\'OPA échoue.'; }
      w.board = clamp(w.board - 12, 0, 100);
      return 'L\'OPA échoue de peu, mais le raider entre au capital et réclame des sièges au conseil.';
    }
    // chevalier blanc
    const pct = 0.12;
    const N = s.ipo.shares!, issued = Math.round(N * pct / (1 - pct));
    const N2 = N + issued;
    const raised = round(issued * s.ipo.sharePrice! * 1.05, 1000);
    s.capTable.founder *= N / N2; s.capTable.public *= N / N2; s.capTable.investors = (s.capTable.investors * N + issued) / N2;
    s.ipo.shares = N2;
    book(s, raised, 'Apport en capital', 'Entrée d\'un investisseur ami (chevalier blanc)');
    w.board = clamp(w.board + 10, 0, 100);
    return `L'offre échoue. Un investisseur ami entre au capital (${eur(raised, true)} apportés).`;
  }
  if (defId === 'board_vote') {
    if (choice === 0) {
      const cost = Math.max(200000, round(metrics(s).fixedMonthly, 1000));
      book(s, -cost, 'Frais divers', 'Plan de redressement (conseil, audit)');
      w.board = clamp(w.board + 20, 0, 100);
      return 'Le conseil vous accorde un sursis.';
    }
    if (choice === 1) {
      const amount = round(marketCap(s) * 0.02, 1000);
      book(s, -amount, 'Dividendes', 'Dividende exceptionnel');
      w.founderWealth += round(amount * s.capTable.founder); w.dividendsPaid += amount;
      w.board = clamp(w.board + 25, 0, 100);
      return 'Les actionnaires apprécient : le vote est retiré.';
    }
    if (chance(s, 0.5)) {
      s.gameOver = { day: s.day, reason: `Le conseil d'administration vous a révoqué de la présidence de ${s.company.name}. Vous repartez avec vos actions (${(s.capTable.founder * 100).toFixed(1).replace('.', ',')} %) et une fortune personnelle de ${eur(w.founderWealth, true)}.` };
      return 'Vous êtes révoqué.';
    }
    w.board = clamp(w.board + 30, 0, 100);
    return 'Vous remportez le vote de justesse : votre autorité sort renforcée.';
  }
  return '';
}

// ── Fondation d'entreprise ──────────────────────────────────
export function setFoundation(s: GameState, patch: Partial<WealthState['foundation']>): ActionResult {
  if (!wealthOpen(s, 'fondation')) return { ok: false, error: 'Fondation disponible au palier Grande entreprise.' };
  const f = s.wealth.foundation;
  if (!f.created && patch.created) {
    const cost = 150000;
    if (s.cash < cost) return { ok: false, error: `Dotation initiale : ${eur(cost)}.` };
    book(s, -cost, 'Mécénat', 'Dotation initiale de la fondation');
    f.total += cost; f.yearTotal += cost; f.createdDay = s.day;
    addReputation(s, 3);
  }
  Object.assign(f, patch);
  return { ok: true, message: patch.created ? `Fondation ${s.company.name} créée (${CAUSES[f.cause].label}).` : 'Fondation mise à jour.' };
}

function monthlyFoundation(s: GameState) {
  const f = s.wealth.foundation;
  if (!f.created || f.monthly <= 0) return;
  book(s, -f.monthly, 'Mécénat', `Fondation ${s.company.name} (${CAUSES[f.cause].label})`);
  f.total += f.monthly; f.yearTotal += f.monthly;
  const rev12 = Math.max(1, metrics(s, true).revenue12);
  const intensity = clamp(f.monthly * 12 / rev12 / 0.005, 0, 2); // 0,5 % du CA = intensité 1
  addReputation(s, (f.cause === 'culture' ? 0.35 : f.cause === 'santé' ? 0.3 : 0.2) * intensity);
  const mot = (f.cause === 'éducation' || f.cause === 'santé' ? 0.8 : 0.4) * intensity;
  for (const e of s.employees) { e.motivation = clamp(e.motivation + mot, 0, 100); if (f.cause === 'santé') e.satisfaction = clamp(e.satisfaction + mot * 0.5, 0, 100); }
}

/** Réduction d'impôt mécénat : 60 % des dons, plafonnée à 0,5 % du CA (ou 20 k€) */
function foundationTaxCredit(s: GameState, year: number) {
  const f = s.wealth.foundation;
  if (f.yearTotal <= 0) return;
  const rev = s.months.filter(m => 2027 + Math.floor(m.index / 12) === year).reduce((a, m) => a + m.revenue, 0);
  const credit = round(Math.min(f.yearTotal * 0.6, Math.max(20000, rev * 0.005)));
  book(s, credit, 'Impôts et taxes', `Réduction d'impôt mécénat ${year}`);
  notify(s, `Mécénat ${year} : ${eur(f.yearTotal, true)} donnés, ${eur(credit, true)} de réduction d'impôt.`, 'info', 'finance');
  f.yearTotal = 0;
}

// ── Ambitions ───────────────────────────────────────────────
export interface AmbitionDef { id: string; group: string; label: string; desc: string; progress: (s: GameState) => [number, number]; reward: number }
const fmt = (v: number) => eur(v, true);
export function founderFortune(s: GameState) {
  const stakeValue = listed(s) ? marketCap(s) * s.capTable.founder : metrics(s).valuation * s.capTable.founder;
  return { cash: s.wealth.founderWealth, stake: stakeValue, total: s.wealth.founderWealth + stakeValue };
}
export const FORTUNE_RANKS: [number, string][] = [[1e6, 'Millionnaire'], [10e6, 'Fortune régionale'], [150e6, 'Top 500 des fortunes françaises'], [1e9, 'Milliardaire'], [5e9, 'Top 50 français'], [20e9, 'Top 10 français'], [80e9, 'Top 3 mondial... presque']];
export function fortuneRank(total: number) { let r = 'En construction'; for (const [v, l] of FORTUNE_RANKS) if (total >= v) r = l; return r; }

export const AMBITIONS: AmbitionDef[] = [
  { id: 'ca10', group: 'Croissance', label: 'Dix millions', desc: '10 M€ de CA consolidé sur 12 mois', progress: s => [metrics(s, true).consolidated12, 10e6], reward: 4 },
  { id: 'ca100', group: 'Croissance', label: 'Cent millions', desc: '100 M€ de CA consolidé sur 12 mois', progress: s => [metrics(s, true).consolidated12, 100e6], reward: 6 },
  { id: 'ca1000', group: 'Croissance', label: 'Le milliard', desc: '1 Md€ de CA consolidé sur 12 mois', progress: s => [metrics(s, true).consolidated12, 1e9], reward: 10 },
  { id: 'staff1000', group: 'Croissance', label: 'Mille collaborateurs', desc: '1 000 personnes dans le groupe', progress: s => [s.employees.length + s.subsidiaries.reduce((a, x) => a + x.headcount, 0), 1000], reward: 5 },
  { id: 'subs5', group: 'Croissance', label: 'Conglomérat', desc: '5 filiales', progress: s => [s.subsidiaries.length, 5], reward: 4 },
  { id: 'ipo', group: 'Bourse', label: 'Le son de la cloche', desc: 'Être coté en bourse', progress: s => [listed(s) ? 1 : 0, 1], reward: 5 },
  { id: 'cap1b', group: 'Bourse', label: 'Licorne cotée', desc: 'Capitalisation boursière d\'1 Md€', progress: s => [marketCap(s), 1e9], reward: 6 },
  { id: 'cap15b', group: 'Bourse', label: 'Entrée au CAC 40', desc: 'Capitalisation de 15 Md€', progress: s => [marketCap(s), 15e9], reward: 10 },
  { id: 'guid8', group: 'Bourse', label: 'Parole tenue', desc: '8 trimestres d\'objectifs atteints de suite', progress: s => { let n = 0; for (const r of [...s.wealth.guidanceTrack].reverse()) { if (r >= 1) n++; else break; } return [n, 8]; }, reward: 5 },
  { id: 'div5', group: 'Bourse', label: 'Valeur de rendement', desc: '5 années de dividende consécutives', progress: s => [s.wealth.dividendYears, 5], reward: 4 },
  { id: 'port10', group: 'Patrimoine', label: 'Trésorier avisé', desc: '10 M€ de placements financiers', progress: s => [s.wealth.positions.reduce((a, p) => a + p.value, 0), 10e6], reward: 3 },
  { id: 're5', group: 'Patrimoine', label: 'Foncière', desc: '5 immeubles de rendement', progress: s => [s.wealth.buildings.length, 5], reward: 4 },
  { id: 're100', group: 'Patrimoine', label: 'Empire immobilier', desc: '100 M€ de patrimoine immobilier', progress: s => [s.wealth.buildings.reduce((a, b) => a + b.value, 0), 100e6], reward: 6 },
  { id: 'vc10x', group: 'Patrimoine', label: 'Flair d\'investisseur', desc: 'Une start-up revendue plus de 10 fois la mise', progress: s => [s.wealth.ambitions['_vc10x'] ? 1 : 0, 1], reward: 5 },
  { id: 'realized10', group: 'Patrimoine', label: 'Plus-values', desc: '10 M€ de plus-values réalisées', progress: s => [s.wealth.realized, 10e6], reward: 4 },
  { id: 'fortune1b', group: 'Dirigeant', label: 'Milliardaire', desc: 'Fortune personnelle d\'1 Md€ (actions comprises)', progress: s => [founderFortune(s).total, 1e9], reward: 8 },
  { id: 'cash100', group: 'Dirigeant', label: 'À l\'abri', desc: '100 M€ de fortune personnelle liquide', progress: s => [s.wealth.founderWealth, 100e6], reward: 5 },
  { id: 'control', group: 'Dirigeant', label: 'Seul maître à bord', desc: 'Garder plus de 50 % du capital après l\'IPO', progress: s => [listed(s) && s.capTable.founder > 0.5 ? 1 : 0, 1], reward: 3 },
  { id: 'found10', group: 'Impact', label: 'Philanthrope', desc: '10 M€ donnés par la fondation', progress: s => [s.wealth.foundation.total, 10e6], reward: 6 },
  { id: 'rep100', group: 'Impact', label: 'Marque préférée', desc: 'Réputation de 100', progress: s => [s.reputation, 100], reward: 3 },
];

function checkAmbitions(s: GameState) {
  for (const a of AMBITIONS) {
    if (s.wealth.ambitions[a.id]) continue;
    const [v, t] = a.progress(s);
    if (v >= t) {
      s.wealth.ambitions[a.id] = s.day;
      addReputation(s, a.reward * 0.5); gainXp(s, a.reward * 400);
      notify(s, `🏆 Ambition accomplie : « ${a.label} » — ${a.desc}.`, 'succès', 'direction', { view: 'patrimoine' });
    }
  }
}

// ── Boucles mensuelle et annuelle ───────────────────────────
function moveMarkets(s: GameState): number {
  const w = s.wealth;
  const crisis = s.market.crisisUntil > s.day;
  const prevRate = w.rate;
  w.rate = clamp(w.rate + gauss(s, 0, 0.12) + (2.75 - w.rate) * 0.04 + (crisis ? -0.15 : 0), 0, 7);
  const rEq = 0.0055 + gauss(s, 0, 0.042) + (crisis ? -0.035 : 0) + (s.market.demand - 1) * 0.03;
  const rGold = 0.0025 + gauss(s, 0, 0.028) + (crisis ? 0.02 : 0);
  // krach rare (indépendant de la conjoncture de l'entreprise)
  const crash = chance(s, 0.008) ? -randRange(s, 0.12, 0.25) : 0;
  w.index = Math.max(20, w.index * (1 + rEq + crash));
  w.gold = Math.max(30, w.gold * (1 + rGold - crash * 0.3));
  w.history.push({ day: s.day, index: round(w.index, 0.1), gold: round(w.gold, 0.1), rate: round(w.rate, 0.01) });
  if (w.history.length > 240) w.history.shift();
  if (crash && w.positions.some(p => p.asset === 'actions')) notify(s, `📉 Krach boursier : les marchés actions perdent ${Math.round(-crash * 100)} % ce mois-ci.`, 'danger', 'finance', { view: 'patrimoine' });
  const dRate = w.rate - prevRate;
  for (const p of w.positions) {
    switch (p.asset) {
      case 'monetaire': { const inc = round(p.value * w.rate / 100 / 12); book(s, inc, 'Produits financiers', 'Intérêts monétaires'); w.income += inc; break; }
      case 'oblig_etat':
      case 'oblig_corp': {
        const inc = round(p.invested * p.rate / 100 / 12); book(s, inc, 'Produits financiers', `Coupons ${ASSETS[p.asset].name}`); w.income += inc;
        p.value = Math.max(0, p.value * (1 - 4 * dRate / 100));
        // les obligations reviennent vers leur valeur de remboursement
        p.value += (p.invested - p.value) * 0.02;
        if (p.asset === 'oblig_corp' && chance(s, crisis ? 0.006 : 0.0015)) {
          const loss = round(p.value * 0.15);
          p.value -= loss; p.invested -= loss;
          book(s, -loss, 'Plus-values', 'Défaut d\'un émetteur obligataire'); book(s, loss, 'Placements', 'Défaut obligataire (sortie du capital investi)');
          s.wealth.realized -= loss;
          notify(s, `Un émetteur de votre fonds obligataire fait défaut : ${eur(loss)} perdus.`, 'alerte', 'finance', { view: 'patrimoine' });
        }
        break;
      }
      case 'actions': {
        p.value *= 1 + rEq + crash;
        if (monthIndex(s.day) % 3 === 2) { const div = round(p.value * 0.025 / 4); book(s, div, 'Produits financiers', 'Dividendes du fonds actions'); w.income += div; }
        break;
      }
      case 'or': p.value *= 1 + rGold - crash * 0.3; break;
    }
    p.value = round(p.value);
  }
  return dRate;
}

/** À la clôture de chaque mois (avant le calcul du résultat) */
export function monthlyWealth(s: GameState) {
  // les marchés n'existent pour le joueur qu'à partir du palier PME (et le tirage aléatoire reste identique avant)
  const dRate = s.tier >= WEALTH_GATES.placements.tier || s.wealth.positions.length ? moveMarkets(s) : 0;
  monthlyBuildings(s, dRate);
  ventureMilestones(s);
  monthlyFoundation(s);
  runMandate(s);
  refreshListings(s);
  refreshDeals(s);
  if (listed(s)) {
    monthlyBoard(s);
    if (monthIndex(s.day) % 3 === 2) quarterClose(s);
  }
  checkAmbitions(s);
}

/** Au changement d'année, après l'impôt sur les sociétés */
export function yearlyWealth(s: GameState, year: number) {
  foundationTaxCredit(s, year);
  payDividend(s, year);
}

/** Chaque jour : le mandat de gestion vend des placements plutôt que de laisser le compte à découvert */
export function dailyWealth(s: GameState) {
  if (s.cash < 0 && s.wealth.mandate.enabled && s.wealth.positions.length) {
    const got = raiseCash(s, -s.cash + Math.max(10000, s.cashReserve * 0.5));
    if (got > 0) notify(s, `Mandat de gestion : ${eur(got)} de placements vendus pour éviter le découvert.`, 'alerte', 'finance');
  }
}

export function wealthSummary(s: GameState) {
  const w = s.wealth;
  const financial = w.positions.reduce((a, p) => a + p.value, 0);
  const realEstate = w.buildings.reduce((a, b) => a + b.value, 0);
  const reDebt = w.buildings.reduce((a, b) => a + b.loan, 0);
  const venture = w.ventures.filter(v => v.status === 'active').reduce((a, v) => a + v.stake * v.postMoney, 0);
  const rents = w.buildings.filter(b => b.occupied).reduce((a, b) => a + b.rent, 0);
  return { financial, realEstate, reDebt, venture, net: financial + realEstate - reDebt + venture, rents, invested: w.positions.reduce((a, p) => a + p.invested, 0) };
}
