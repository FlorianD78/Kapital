// ─────────────────────────────────────────────────────────────
// Kapital — modèle de données (100 % sérialisable JSON)
// ─────────────────────────────────────────────────────────────

export type SectorId =
  | 'tech' | 'software' | 'ai' | 'construction' | 'realestate' | 'industry' | 'retail'
  | 'marketing' | 'consulting' | 'logistics' | 'energy' | 'finance' | 'health' | 'hospitality';

/** Secteurs des clients : les secteurs du joueur + administrations publiques */
export type ClientSectorId = SectorId | 'public';

export type Difficulty = 'facile' | 'normal' | 'difficile' | 'expert';
export type ClientSize = 'TPE' | 'PME' | 'ETI' | 'GE' | 'ADMIN';
export type DeptId = 'direction' | 'commercial' | 'rh' | 'finance' | 'operations' | 'it' | 'accueil' | 'production';
export type RoomType =
  | 'direction' | 'commercial' | 'rh' | 'finance' | 'operations' | 'reunion' | 'it'
  | 'accueil' | 'openspace' | 'repos' | 'stockage';
export type Level = 'junior' | 'confirmé' | 'senior' | 'expert';
export type Pace = 'normal' | 'accéléré' | 'qualité';
export type CompanyPriority = 'équilibre' | 'croissance' | 'rentabilité' | 'qualité';

export interface Logo { initials: string; color: string; shape: 'circle' | 'square' | 'hex' | 'diamond' }

export interface CompanyIdentity {
  name: string; ceo: string; slogan: string; logo: Logo;
  city: string; region: string; country: string;
  sector: SectorId; secondarySectors: SectorId[];
  difficulty: Difficulty; initialCapital: number;
}

// ── Personnel ────────────────────────────────────────────────
export type EmployeeStatus = 'actif' | 'formation' | 'congé' | 'malade' | 'arrivée';

export interface Employee {
  id: string;
  firstName: string; lastName: string; age: number; gender: 'f' | 'm';
  role: string; level: Level;
  skill: number;          // compétence 0-100 dans son métier
  experience: number;     // années
  salary: number;         // brut annuel
  motivation: number;     // 0-100
  productivity: number;   // trait 0.75-1.25
  rigor: number;          // trait qualité 0-100
  fatigue: number;        // 0-100
  satisfaction: number;   // 0-100
  hiredDay: number;
  status: EmployeeStatus; statusUntil: number;
  assignments: string[];  // ids projets
  trainings: string[];
  history: { day: number; text: string }[];
  isFounder?: boolean;
  isHead?: boolean;       // responsable de son département
  lastRaiseDay: number;
  siteId?: string;        // établissement
  digital: number;        // aisance outils numériques 0-100
  accrued: number;        // salaire chargé couru depuis la dernière paie
  lastBonusDay?: number;
  managerTrained?: boolean;
}

export interface Candidate {
  id: string; campaignId: string;
  firstName: string; lastName: string; age: number; gender: 'f' | 'm';
  role: string; level: Level;
  skill: number; experience: number; productivity: number; rigor: number;
  expectedSalary: number;
  interviewed: boolean;
  interviewDay?: number;          // entretien planifié
  offer?: { salary: number; responseDay: number };
  status: 'disponible' | 'entretien' | 'offre' | 'accepté' | 'refusé' | 'parti';
  expiresDay: number;
  noticeDays: number;
  international?: boolean;   // candidat venu de l'étranger (relocalisation)
}

export interface RecruitCampaign {
  id: string; role: string; level: Level; positions: number;
  channel: 'réseau' | 'annonce' | 'jobboard' | 'cabinet';
  startDay: number; endDay: number; cost: number;
  candidatesFound: number; hired: number;
  siteId?: string;           // recrutement pour une agence
  international?: boolean;   // vivier international
}

export interface Training {
  id: string; defId: string; employeeIds: string[]; startDay: number; endDay: number;
}

// ── Commercial ───────────────────────────────────────────────
export interface ClientCompany {
  id: string; name: string; sector: ClientSectorId; size: ClientSize;
  city: string; region: string; international?: boolean;
  revenue: number; headcount: number;
  budgetFactor: number;      // propension à dépenser
  priceSensitivity: number;  // 0.5-1.5
  paymentDelay: number;      // jours de retard moyen
  unpaidRisk: number;        // probabilité 0-1
  satisfaction: number;      // -1 si jamais servi
  loyalty: number;           // 0-100
  isClient: boolean;
  firstContactDay: number;
  totalBilled: number;
  contracts: string[];       // projets
  nextNeedDay: number;       // -1 = aucun besoin prévu
  potential: number;         // 1-5
  notes: { day: number; text: string }[];
}

export type ProspectStatus =
  | 'nouveau' | 'contacté' | 'rdv' | 'besoin' | 'proposition' | 'gagné' | 'perdu' | 'portefeuille' | 'refusé';

export interface Prospect {
  id: string; companyId: string;
  status: ProspectStatus;
  interest: number;           // 0-100
  quality: 'standard' | 'qualifié' | 'premium';
  source: 'campagne' | 'entrant' | 'recommandation' | 'appel d\'offres' | 'client existant' | 'partenariat';
  campaignId?: string;
  createdDay: number; lastContactDay: number;
  pending?: { kind: 'contact' | 'relance' | 'rdv'; dueDay: number; salesId?: string };
  meetingDay?: number;
  opportunityId?: string;
  needType?: string;
  log: { day: number; text: string }[];
}

export interface ProspectionCampaign {
  id: string; name: string;
  targetSector: ClientSectorId | 'tous';
  territory: string;          // 'local' | 'région' | 'national' | 'international' | nom de région
  sizes: ClientSize[];
  needType: string | 'tous';
  budget: number; spent: number;
  startDay: number; endDay: number;
  salesIds: string[];
  quality: 'standard' | 'qualifié' | 'premium';
  prospectsFound: number;
  leadAcc: number;            // accumulateur fractionnaire
  auto?: boolean;             // lancée par la délégation commerciale
}

export interface Need {
  templateId: string; name: string; type: string; description: string;
  budget: number; urgency: 1 | 2 | 3; difficulty: number; desiredDays: number;
  mix: Record<string, number>; work: number; strategic: 1 | 2 | 3;
  materialsRate: number;      // part du prix en achats/matériaux
  recurring?: { months: number; monthlyFee: number; monthlyWork: number };
}

export interface Quote {
  price: number; days: number; depositPct: number; paymentTerms: number;
  penaltyPct: number; warrantyMonths: number; options: string[];
  sentDay: number;
}

export type OpportunityStatus = 'à étudier' | 'devis envoyé' | 'négociation' | 'gagné' | 'perdu' | 'abandonné' | 'expiré';

export interface Opportunity {
  id: string; companyId: string; prospectId?: string;
  need: Need; status: OpportunityStatus;
  createdDay: number; expiresDay: number;
  quote?: Quote; rounds: number; patience: number;
  responseDay?: number;
  counter?: { price: number; days: number; reason: string };
  isTender?: boolean; competitors?: number; tenderDecisionDay?: number;
  source: Prospect['source'];
  lostReason?: string;
  budgetKnown: boolean;       // étude de marché faite → fourchette précise
  draft?: Omit<Quote, 'sentDay'>; // devis préparé par la direction commerciale, à valider
  draftBy?: string;
  autoSkip?: boolean;          // la délégation a renoncé à chiffrer ce besoin
}

// ── Projets ──────────────────────────────────────────────────
export type ProjectStatus =
  | 'à planifier' | 'en cours' | 'en retard' | 'en difficulté' | 'en validation' | 'livré' | 'terminé' | 'annulé' | 'en attente';

export interface Project {
  id: string; name: string; companyId: string; opportunityId: string;
  siteId?: string;           // agence qui porte le projet (siège si absent)
  description: string; type: string;
  contractAmount: number; estimatedCost: number;
  startDay: number; dueDay: number; difficulty: number;
  work: Record<string, { total: number; done: number }>;
  qSum: number; qWeight: number;       // accumulateurs qualité
  assigned: string[]; pmId?: string;
  pace: Pace; priority: 1 | 2 | 3;
  qaLevel: number;                     // 0-2 contrôles qualité
  tools: number;                       // ressources ajoutées (bonus vitesse)
  subcontracts: { role: string; units: number; done: number; cost: number; quality: number }[];
  costs: { labor: number; materials: number; subcontract: number; other: number };
  status: ProjectStatus;
  quote: Quote;
  validationDay?: number; deliveredDay?: number;
  satisfaction?: number; quality?: number; penalties: number;
  issues: { id: string; label: string; speedMalus: number; untilDay: number }[];
  materialsRate: number;
  recurring?: { months: number; monthlyFee: number; monthlyWork: number; monthIndex: number; monthDone: number; monthsDone: number; scoreSum: number };
  dailyLog: { day: number; units: number; quality: number }[];
  idealTeam: number;
  invoicedMilestone: boolean;
}

export interface Invoice {
  id: string; companyId: string; projectId?: string; label: string;
  amount: number; issuedDay: number; dueDay: number;
  expectedPayDay: number; paidDay?: number; paidAmount: number;
  status: 'émise' | 'payée' | 'en retard' | 'impayée' | 'recouvrement' | 'litige';
  reminders: number;
  lastReminder?: number;
}

// ── Finance ──────────────────────────────────────────────────
export type LedgerCategory =
  | 'Contrats' | 'Prestations' | 'Abonnements' | 'Maintenance' | 'Filiales' | 'Autres recettes' | 'Apport en capital' | 'Emprunt'
  | 'Salaires' | 'Charges patronales' | 'Loyers' | 'Électricité' | 'Matériel' | 'Logiciels' | 'Marketing'
  | 'Prospection' | 'Recrutement' | 'Formation' | 'Sous-traitance' | 'Matériaux' | 'Impôts et taxes' | 'Intérêts d\'emprunt'
  | 'Remboursement emprunt' | 'Entretien' | 'Investissements' | 'Primes' | 'Indemnités' | 'Pénalités' | 'Frais divers'
  // patrimoine & bourse
  | 'Placements' | 'Produits financiers' | 'Plus-values' | 'Loyers perçus' | 'Immobilier' | 'Capital-risque'
  | 'Dividendes' | 'Rachat d\'actions' | 'Mécénat';

export interface LedgerEntry { day: number; amount: number; category: LedgerCategory; label: string }

export interface MonthRecord {
  index: number;           // mois depuis le début
  label: string;           // "Jan 2027"
  revenue: number;         // CA facturé
  cashIn: number; cashOut: number;
  byCategory: Partial<Record<LedgerCategory, number>>;
  cashEnd: number; headcount: number; reputation: number;
  profit: number;          // résultat (CA - charges hors capital/emprunt)
  subsRevenue: number;     // CA des filiales (consolidé)
  bySite?: Record<string, EntityMonth>;   // « hq » = siège
}

/** Compte de résultat direct d'un établissement sur un mois */
export interface EntityMonth {
  revenue: number; salaries: number; rent: number; purchases: number; headcount: number;
  transfer?: number;   // salariés mis à disposition : + coût reçu d'un autre établissement, − coût refacturé
}

export interface Loan {
  id: string; principal: number; remaining: number; rate: number;
  months: number; monthsPaid: number; monthly: number; startDay: number; label: string;
}

// ── Locaux ───────────────────────────────────────────────────
export interface Room { id: string; type: RoomType; floor: number; slot: number; level: number }

export interface Premises {
  typeId: number; owned: boolean; desks: number; comfort: number;
  rooms: Room[]; elevator: boolean; movingTo?: { typeId: number; buy: boolean; day: number };
}

export type SiteFormat = 'bureau' | 'agence' | 'pôle';
export interface SitePolicy {
  recruit: boolean;          // le directeur recrute lui-même selon la charge de l'agence
  loadMax: number;           // % de charge visé avant d'embaucher
  level: Level;
  channel: RecruitCampaign['channel'];
  international: boolean;    // recrutement à l'international (si débloqué)
  prospect: boolean;         // l'agence prospecte sa région avec ses commerciaux
  campaignBudget: number;    // budget par campagne locale de 10 jours
}
export interface Site {
  id: string; city: string; region: string; desks: number; rent: number; openedDay: number; international?: boolean;
  format: SiteFormat;
  comfort: number;           // 1-5, comme au siège
  directorId?: string;       // directeur d'agence
  policy: SitePolicy;
  log: { day: number; text: string }[];
}

export interface ITState {
  equipment: number;   // 1-5
  servers: number;     // 0-3
  security: number;    // 0-3
  automation: number;  // 0-3
  software: number;    // 0-3
  incidentUntil: number;
}

// ── Événements & divers ──────────────────────────────────────
export interface PendingEvent {
  id: string; defId: string; day: number; title: string; text: string;
  params: Record<string, any>;
  choices: { label: string; detail: string }[];
  tone: 'positif' | 'négatif' | 'neutre';
}

export interface Notification {
  id: string; day: number; text: string;
  kind: 'info' | 'succès' | 'alerte' | 'danger';
  dept?: DeptId | 'projets' | 'clients' | 'stratégie';
  read: boolean;
  link?: { view: string; id?: string };
}

export interface Objective {
  id: string; period: 'mois' | 'année'; metric: 'ca' | 'contrats' | 'livraisons' | 'effectif' | 'réputation' | 'bénéfice';
  target: number; startDay: number; endDay: number; baseline: number; status: 'en cours' | 'atteint' | 'manqué';
}

export interface Subsidiary {
  id: string; name: string; sector: SectorId; headcount: number;
  monthlyRevenue: number; margin: number; growth: number; ownership: number;
  acquiredDay: number; price: number; integration: number; // 0-100
  created?: boolean;
  history?: { index: number; revenue: number; profit: number; headcount: number; margin: number }[];
  // pilotage par le groupe
  ceo?: SubCeo;
  strategy?: SubStrategy;
  payoutPct?: number;        // part du résultat remontée chaque mois (100 = tout)
  cash?: number;             // trésorerie conservée par la filiale (réinvestie)
  retained?: number;         // part de cette trésorerie issue des résultats (distribuable)
}
export type SubStrategy = 'croissance' | 'équilibre' | 'rentabilité';
export interface SubCeo { name: string; skill: number; style: SubStrategy; salary: number; since: number; internal?: boolean }

export interface AcquisitionTarget {
  id: string; name: string; sector: SectorId; headcount: number;
  monthlyRevenue: number; margin: number; growth: number; price: number; risk: number;
}

export interface StrategicInitiative {
  id: string; kind: string;
  label: string; startDay: number; endDay: number; cost: number;
  params: Record<string, any>; done: boolean; success?: boolean;
}

export interface Offer { id: string; name: string; price: number; customers: number; launchedDay: number; churn: number }

export interface MeetingRecord { day: number; type: string; summary: string }

export interface Budgets { marketing: number; formation: number; bienEtre: number; it: number; rd: number }

export interface CapTable { founder: number; investors: number; public: number; rounds: { day: number; amount: number; pct: number; valuation: number; label: string }[] }

export interface IPOState {
  stage: 'aucune' | 'préparation' | 'audit' | 'cotée';
  startDay?: number; readyDay?: number; sharePrice?: number; shares?: number; listedDay?: number;
  priceHistory: { day: number; price: number }[];
}

// ── Patrimoine, bourse & ambitions (fin de partie) ──
export type AssetClass = 'monetaire' | 'oblig_etat' | 'oblig_corp' | 'actions' | 'or';
export interface Position { id: string; asset: AssetClass; invested: number; value: number; rate: number; boughtDay: number }
export type BuildingKind = 'bureaux' | 'commerce' | 'logistique' | 'résidentiel' | 'hôtel';
export interface BuildingListing { id: string; name: string; city: string; kind: BuildingKind; price: number; rent: number; condition: number; occupied: boolean; expiresDay: number }
export interface Building extends Omit<BuildingListing, 'expiresDay'> {
  value: number; boughtDay: number; boughtPrice: number; vacantSince?: number; letBoostUntil?: number;
  loan: number; loanRate: number; loanMonthly: number;
}
export type VentureStage = 'amorçage' | 'série A' | 'série B' | 'croissance';
export interface VentureDeal { id: string; name: string; sector: string; pitch: string; stage: VentureStage; ask: number; preMoney: number; quality: number; dd?: number; expiresDay: number }
export interface Venture {
  id: string; name: string; sector: string; pitch: string; stage: VentureStage; quality: number; dd?: number;
  invested: number; stake: number; postMoney: number; nextDay: number; status: 'active' | 'sortie' | 'faillite';
  proceeds: number; followOn?: { amount: number; until: number; postMoney: number; stakeKept: number };
  history: { day: number; text: string }[]; boughtDay: number;
}
export type AmbitionId = string;
export interface WealthState {
  rate: number; index: number; gold: number;
  history: { day: number; index: number; gold: number; rate: number }[];
  positions: Position[];
  mandate: { enabled: boolean; profile: 'prudent' | 'équilibré' | 'dynamique'; reserveMonths: number };
  listings: BuildingListing[]; buildings: Building[];
  deals: VentureDeal[]; ventures: Venture[];
  realized: number; income: number;
  foundation: { created: boolean; monthly: number; cause: 'éducation' | 'environnement' | 'santé' | 'culture'; total: number; yearTotal: number; createdDay?: number };
  founderWealth: number; founderSold: number;
  dividendPct: number; dividendsPaid: number; dividendYears: number;
  guidance?: { level: 'prudente' | 'réaliste' | 'ambitieuse'; target: number; quarterEnd: number };
  guidanceTrack: number[];      // écarts réalisés / annoncés des derniers trimestres
  sentiment: number;            // multiplicateur boursier 0,6-1,4
  board: number;                // confiance du conseil 0-100
  analyst: 'Achat' | 'Conserver' | 'Vente';
  ambitions: Record<AmbitionId, number>;
  opaCooldown: number; boardVoteCooldown: number;
}

/** Politique sociale appliquée par la délégation RH */
export interface SocialPolicy {
  enabled: boolean;
  raiseBudgetPct: number;      // enveloppe annuelle d'augmentations, en % de la masse salariale
  maxRaisePct: number;         // augmentation maximale par personne et par an
  autoPromote: boolean;        // promouvoir dès que la compétence le permet
  reviews: boolean;            // entretiens annuels
  counterOffers: boolean;      // traiter les démissions (contre-proposition aux bons éléments)
  counterMaxPct: number;
  wellbeingPerHead: number;    // budget qualité de vie au travail, € par salarié et par mois (0 = laisser tel quel)
  moraleBonus: boolean;        // prime collective si le moral s'effondre
  year: number; spent: number; // consommation de l'enveloppe de l'année en cours (€ de salaire annuel)
  lastMoraleBonus: number;
  // plan de formation
  training: boolean;           // le RH inscrit lui-même les salariés aux formations
  trainingBudgetPct: number;   // budget annuel, en % de la masse salariale
  trainingMaxAbsentPct: number;// part maximale de l'effectif en formation en même temps
  trainingSpent: number;       // consommé sur l'année en cours
}

/** Rendement de la prospection par segment (secteur client × taille), cumulé sur toute la partie */
export interface SegmentStat { leads: number; cost: number; opps: number; won: number; revenue: number; margin: number }

export interface MarketState {
  demand: number;          // multiplicateur conjoncture 0.6-1.3
  competition: number;     // 0.8-1.4
  costIndex: number;       // inflation coûts
  studies: Record<string, number>; // type besoin → jour fin de validité étude de marché
  competitorIntelUntil: number;
  crisisUntil: number;
}

export interface GameState {
  version: number;
  seed: number; rng: number;
  day: number;
  company: CompanyIdentity;
  cash: number;
  reputation: number;
  ceoXp: number;
  lastUpsell: Record<string, number>;
  pendingReferrals: string[];
  tier: number;
  priority: CompanyPriority;
  workHours: 35 | 39 | 45;
  remoteWork: boolean;
  budgets: Budgets;
  cashReserve: number;
  premises: Premises;
  sites: Site[];
  groupAlertKeys?: string[];   // alertes de groupe déjà signalées
  it: ITState;
  employees: Employee[];
  candidates: Candidate[];
  recruitments: RecruitCampaign[];
  trainings: Training[];
  companies: ClientCompany[];
  prospects: Prospect[];
  campaigns: ProspectionCampaign[];
  opportunities: Opportunity[];
  projects: Project[];
  invoices: Invoice[];
  loans: Loan[];
  ledger: LedgerEntry[];
  months: MonthRecord[];
  cashHistory: { day: number; cash: number }[];
  pendingEvents: PendingEvent[];
  notifications: Notification[];
  objectives: Objective[];
  meetings: MeetingRecord[];
  meetingCooldowns: Record<string, number>;
  initiatives: StrategicInitiative[];
  subsidiaries: Subsidiary[];
  offers: Offer[];
  techBonus: { speed: number; quality: number; reputation: number };
  acquisitionTargets: AcquisitionTarget[];
  capTable: CapTable;
  ipo: IPOState;
  holding: boolean;
  internationalUnlocked: boolean;
  market: MarketState;
  orgBonusUntil: number; orgMalusUntil: number;
  costPlanUntil: number;
  salesStats: Record<string, SegmentStat>;   // clé « secteur|taille »
  stats: {
    totalRevenue: number; totalCashIn: number; contractsWon: number; contractsLost: number;
    projectsDelivered: number; prospectsFound: number; hires: number; departures: number;
    lateDeliveries: number; avgSatisfaction: number; satisfactionCount: number;
    yearProfit: number; negativeCashDays: number; bestCash: number;
  };
  lastTaxYear: number;
  gameOver?: { day: number; reason: string };
  idCounter: number;
  delegation: DelegationRules;
  wealth: WealthState;
  delegationLog: { day: number; dept: 'operations' | 'rh' | 'commercial' | 'finance'; text: string }[];
}

export type ActionResult = { ok: true; message?: string; id?: string } | { ok: false; error: string };

// ── Délégation aux responsables de département ──
export interface DelegationRules {
  operations: { enabled: boolean; maxTeam: number; maxProjectsPerPerson: number; includeFounder: boolean; autoAccelerate: boolean; autoDeliver: boolean; autoPM: boolean };
  rh: { enabled: boolean; mode: 'charge' | 'cibles'; loadMax: number; streak: Record<string, number>; lastStaffAlert: number; lastDeskAlert?: number; targets: Record<string, number>; maxOverPct: number; fatigueLeave: number; autoRecruit: boolean; channel: RecruitCampaign['channel']; level: Level;
    social: SocialPolicy };
  commercial: {
    enabled: boolean; minInterest: number; quoteMode: 'validation' | 'auto'; pricePct: number; minMargin: number; maxDiscount: number;
    // prospection automatique
    campaignBudget: number;                 // budget par campagne de 10 jours (0 = aucune)
    maxCampaigns: number;                   // campagnes automatiques menées en parallèle
    targeting: 'auto' | 'manuel';           // auto : segments choisis sur la rentabilité observée
    sectors: ClientSectorId[];              // ciblage manuel (vide = tous)
    sizes: ClientSize[];                    // ciblage manuel (vide = toutes les tailles accessibles)
    territory: string;
    needFocus: 'capacité' | 'tous';         // capacité : besoins qui occupent les équipes disponibles
    quality: 'auto' | ProspectionCampaign['quality'];
  };
  finance: { enabled: boolean; remindAfter: number; autoCollect: boolean; collectAfter: number };
}
