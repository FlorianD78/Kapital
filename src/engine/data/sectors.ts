import type { ClientSectorId, ClientSize, DeptId, SectorId } from '../types';

export interface RoleDef { id: string; name: string; dept: DeptId; salary: number; production: boolean; icon: string }

/** Métiers transverses, disponibles dans tous les secteurs */
export const COMMON_ROLES: RoleDef[] = [
  { id: 'sales', name: 'Commercial·e', dept: 'commercial', salary: 42000, production: false, icon: '🤝' },
  { id: 'hr', name: 'Chargé·e RH', dept: 'rh', salary: 40000, production: false, icon: '🧑‍💼' },
  { id: 'finance', name: 'Contrôleur·se de gestion', dept: 'finance', salary: 48000, production: false, icon: '📊' },
  { id: 'pm', name: 'Chef·fe de projet', dept: 'operations', salary: 52000, production: false, icon: '📋' },
  { id: 'it', name: 'Technicien·ne IT', dept: 'it', salary: 40000, production: false, icon: '🖥️' },
  { id: 'assistant', name: 'Assistant·e d\'accueil', dept: 'accueil', salary: 28000, production: false, icon: '☎️' },
];

export interface NeedTemplate {
  id: string; name: string; type: string;
  desc: string[];
  mix: Record<string, number>;
  work: [number, number];          // unités de travail pour un client PME
  priceMult: number;               // multiplicateur du prix unitaire du secteur
  materials: number;               // part matériaux/achats
  difficulty: [number, number];    // 1-5
  recurring?: [number, number];    // durée en mois
  sizes?: ClientSize[];
  clientBoost?: Partial<Record<ClientSectorId, number>>;
}

export interface SectorDef {
  id: SectorId; name: string; short: string; icon: string; color: string;
  pitch: string;
  roles: RoleDef[];                // métiers de production
  unitPrice: number;               // € par unité de travail facturée (moyenne marché)
  opexMult: number;                // coûts de fonctionnement
  startupCost: number;             // équipement spécifique au démarrage
  storage: boolean;
  valuationMultiple: number;       // multiple de CA pour la valorisation
  difficultyNote: string;
  coreClients: ClientSectorId[];
  needs: NeedTemplate[];
}

const r = (id: string, name: string, salary: number, icon: string): RoleDef => ({ id, name, dept: 'production', salary, production: true, icon });

export const SECTORS: SectorDef[] = [
  {
    id: 'software', name: 'Développement logiciel', short: 'Logiciel', icon: '💻', color: '#6366f1',
    pitch: 'Logiciels métiers, sites et applications sur mesure. Marges élevées, forte dépendance aux talents.',
    roles: [r('dev', 'Développeur·se', 46000, '👩‍💻'), r('designer', 'Designer UX/UI', 42000, '🎨'), r('qa', 'Testeur·se QA', 38000, '🧪')],
    unitPrice: 120, opexMult: 1, startupCost: 3000, storage: false, valuationMultiple: 3,
    difficultyNote: 'Recrutement tendu, projets à risque de dérive.',
    coreClients: ['realestate', 'retail', 'health', 'finance', 'logistics', 'hospitality', 'public'],
    needs: [
      { id: 'sw_app', name: 'Logiciel de gestion {domain}', type: 'Logiciel', desc: ['Remplacer des tableurs par un outil centralisé', 'Digitaliser un processus interne', 'Outil sur mesure pour les équipes terrain'], mix: { dev: 0.7, designer: 0.15, qa: 0.15 }, work: [140, 320], priceMult: 1, materials: 0.02, difficulty: [2, 4] },
      { id: 'sw_web', name: 'Site internet', type: 'Site internet', desc: ['Refonte du site vitrine', 'Nouveau site avec prise de rendez-vous', 'Site corporate multilingue'], mix: { dev: 0.55, designer: 0.4, qa: 0.05 }, work: [40, 110], priceMult: 0.95, materials: 0.02, difficulty: [1, 2] },
      { id: 'sw_mobile', name: 'Application mobile', type: 'Application mobile', desc: ['Application client iOS/Android', 'Application pour les collaborateurs nomades'], mix: { dev: 0.65, designer: 0.25, qa: 0.1 }, work: [160, 380], priceMult: 1.1, materials: 0.02, difficulty: [3, 4] },
      { id: 'sw_ecom', name: 'Plateforme e-commerce', type: 'Site internet', desc: ['Boutique en ligne avec paiement', 'Portail B2B de commande'], mix: { dev: 0.65, designer: 0.25, qa: 0.1 }, work: [120, 260], priceMult: 1, materials: 0.03, difficulty: [2, 3], clientBoost: { retail: 2, hospitality: 1.3 } },
      { id: 'sw_tma', name: 'Maintenance applicative', type: 'Maintenance', desc: ['Tierce maintenance applicative', 'Support et évolutions mensuelles'], mix: { dev: 0.8, qa: 0.2 }, work: [20, 45], priceMult: 1.05, materials: 0, difficulty: [1, 2], recurring: [6, 18] },
    ],
  },
  {
    id: 'tech', name: 'Technologie & informatique', short: 'Tech & IT', icon: '🖧', color: '#0ea5e9',
    pitch: 'Infogérance, réseaux, parc informatique. Revenus récurrents solides.',
    roles: [r('sysadmin', 'Ingénieur·e systèmes', 47000, '🧰'), r('network', 'Administrateur·rice réseau', 44000, '🔌'), r('support', 'Technicien·ne support', 32000, '🎧')],
    unitPrice: 95, opexMult: 1.05, startupCost: 8000, storage: true, valuationMultiple: 1.8,
    difficultyNote: 'Matériel à avancer, contrats d\'infogérance très disputés.',
    coreClients: ['health', 'finance', 'industry', 'public', 'retail', 'consulting'],
    needs: [
      { id: 'it_infra', name: 'Modernisation de l\'infrastructure', type: 'Prestation technique', desc: ['Migration des serveurs vers le cloud', 'Refonte du réseau de plusieurs sites'], mix: { sysadmin: 0.55, network: 0.35, support: 0.1 }, work: [110, 260], priceMult: 1.1, materials: 0.3, difficulty: [2, 4] },
      { id: 'it_parc', name: 'Renouvellement du parc informatique', type: 'Livraison', desc: ['Déploiement de 80 postes', 'Remplacement des ordinateurs et téléphonie'], mix: { support: 0.7, sysadmin: 0.3 }, work: [60, 150], priceMult: 1, materials: 0.45, difficulty: [1, 2] },
      { id: 'it_secu', name: 'Audit de cybersécurité', type: 'Conseil', desc: ['Test d\'intrusion et plan de remédiation', 'Mise en conformité sécurité'], mix: { sysadmin: 0.5, network: 0.5 }, work: [40, 100], priceMult: 1.3, materials: 0, difficulty: [3, 4], clientBoost: { finance: 1.8, health: 1.6 } },
      { id: 'it_info', name: 'Contrat d\'infogérance', type: 'Contrat récurrent', desc: ['Support utilisateurs et supervision', 'Infogérance complète du système d\'information'], mix: { support: 0.6, sysadmin: 0.3, network: 0.1 }, work: [25, 55], priceMult: 1.05, materials: 0.05, difficulty: [1, 2], recurring: [12, 24] },
    ],
  },
  {
    id: 'ai', name: 'Intelligence artificielle', short: 'IA', icon: '🧠', color: '#a855f7',
    pitch: 'Modèles, automatisation, data. Prix très élevés mais talents rares et projets risqués.',
    roles: [r('ml', 'Ingénieur·e ML', 62000, '🤖'), r('data', 'Data engineer', 55000, '🗄️'), r('dev', 'Développeur·se', 46000, '👩‍💻')],
    unitPrice: 175, opexMult: 1.25, startupCost: 15000, storage: false, valuationMultiple: 5,
    difficultyNote: 'Salaires élevés, projets difficiles, clients exigeants.',
    coreClients: ['finance', 'health', 'retail', 'industry', 'logistics', 'marketing'],
    needs: [
      { id: 'ai_chat', name: 'Assistant conversationnel', type: 'Logiciel', desc: ['Assistant pour le service client', 'Agent interne branché sur la documentation'], mix: { ml: 0.45, dev: 0.4, data: 0.15 }, work: [90, 220], priceMult: 1, materials: 0.08, difficulty: [3, 4] },
      { id: 'ai_pred', name: 'Modèle prédictif pour la gestion {domain}', type: 'Logiciel', desc: ['Prévision de la demande', 'Détection d\'anomalies', 'Scoring de risque'], mix: { ml: 0.55, data: 0.45 }, work: [110, 260], priceMult: 1.15, materials: 0.06, difficulty: [4, 5] },
      { id: 'ai_data', name: 'Plateforme de données', type: 'Prestation technique', desc: ['Entrepôt de données et tableaux de bord', 'Unifier les sources de données'], mix: { data: 0.65, dev: 0.35 }, work: [120, 280], priceMult: 0.95, materials: 0.05, difficulty: [2, 4] },
      { id: 'ai_run', name: 'MLOps et suivi des modèles', type: 'Maintenance', desc: ['Supervision et ré-entraînement des modèles'], mix: { ml: 0.5, data: 0.5 }, work: [18, 40], priceMult: 1.1, materials: 0.05, difficulty: [2, 3], recurring: [6, 12] },
    ],
  },
  {
    id: 'construction', name: 'Bâtiment & construction', short: 'BTP', icon: '🏗️', color: '#f59e0b',
    pitch: 'Chantiers de construction et rénovation. Gros volumes, matériaux coûteux, marges fines.',
    roles: [r('worker', 'Ouvrier·ère qualifié·e', 31000, '👷'), r('electrician', 'Électricien·ne', 34000, '⚡'), r('conductor', 'Conducteur·rice de travaux', 50000, '📐')],
    unitPrice: 105, opexMult: 1.15, startupCost: 25000, storage: true, valuationMultiple: 0.6,
    difficultyNote: 'Matériaux à avancer (40 %), pénalités de retard fréquentes.',
    coreClients: ['realestate', 'public', 'retail', 'hospitality', 'industry', 'health'],
    needs: [
      { id: 'bt_reno', name: 'Rénovation de locaux', type: 'Rénovation', desc: ['Rénovation complète d\'un plateau de bureaux', 'Remise aux normes d\'un bâtiment'], mix: { worker: 0.6, electrician: 0.25, conductor: 0.15 }, work: [120, 300], priceMult: 1, materials: 0.4, difficulty: [2, 3] },
      { id: 'bt_build', name: 'Construction d\'un bâtiment', type: 'Construction', desc: ['Construction d\'un entrepôt', 'Extension d\'un bâtiment existant', 'Résidence de 12 logements'], mix: { worker: 0.65, electrician: 0.15, conductor: 0.2 }, work: [350, 900], priceMult: 1.1, materials: 0.45, difficulty: [3, 5], sizes: ['PME', 'ETI', 'GE', 'ADMIN'] },
      { id: 'bt_elec', name: 'Mise aux normes électriques', type: 'Rénovation', desc: ['Tableau électrique et éclairage LED'], mix: { electrician: 0.8, worker: 0.2 }, work: [40, 100], priceMult: 0.95, materials: 0.35, difficulty: [1, 3] },
      { id: 'bt_maint', name: 'Contrat d\'entretien des bâtiments', type: 'Contrat récurrent', desc: ['Maintenance préventive multi-sites'], mix: { worker: 0.6, electrician: 0.4 }, work: [25, 60], priceMult: 0.95, materials: 0.2, difficulty: [1, 2], recurring: [12, 36] },
    ],
  },
  {
    id: 'realestate', name: 'Immobilier', short: 'Immobilier', icon: '🏢', color: '#14b8a6',
    pitch: 'Transactions, gestion locative et conseil immobilier d\'entreprise.',
    roles: [r('agent', 'Agent·e immobilier', 36000, '🔑'), r('manager_prop', 'Gestionnaire de biens', 38000, '🏘️'), r('legal', 'Juriste immobilier', 48000, '⚖️')],
    unitPrice: 115, opexMult: 1, startupCost: 4000, storage: false, valuationMultiple: 1.2,
    difficultyNote: 'Très sensible à la conjoncture économique.',
    coreClients: ['retail', 'consulting', 'finance', 'tech', 'software', 'hospitality', 'health'],
    needs: [
      { id: 're_search', name: 'Recherche de locaux', type: 'Conseil', desc: ['Trouver un nouveau siège', 'Recherche de surfaces commerciales'], mix: { agent: 0.75, legal: 0.25 }, work: [40, 120], priceMult: 1.1, materials: 0, difficulty: [1, 3] },
      { id: 're_manage', name: 'Gestion d\'un patrimoine', type: 'Contrat récurrent', desc: ['Gestion locative d\'un parc de bureaux'], mix: { manager_prop: 0.8, legal: 0.2 }, work: [20, 50], priceMult: 1, materials: 0, difficulty: [1, 2], recurring: [12, 36] },
      { id: 're_cession', name: 'Cession d\'actifs immobiliers', type: 'Conseil', desc: ['Vente d\'un immeuble', 'Valorisation et cession d\'un portefeuille'], mix: { agent: 0.5, legal: 0.5 }, work: [80, 200], priceMult: 1.3, materials: 0, difficulty: [2, 4], sizes: ['PME', 'ETI', 'GE', 'ADMIN'] },
    ],
  },
  {
    id: 'industry', name: 'Industrie & fabrication', short: 'Industrie', icon: '🏭', color: '#64748b',
    pitch: 'Fabrication de pièces et sous-ensembles. Capital intensif, gros volumes.',
    roles: [r('operator', 'Opérateur·rice de production', 30000, '⚙️'), r('maintenance', 'Technicien·ne de maintenance', 36000, '🔧'), r('methods', 'Ingénieur·e méthodes', 50000, '📏')],
    unitPrice: 100, opexMult: 1.3, startupCost: 40000, storage: true, valuationMultiple: 0.9,
    difficultyNote: 'Investissements lourds, matières premières volatiles.',
    coreClients: ['industry', 'construction', 'energy', 'logistics', 'retail', 'health'],
    needs: [
      { id: 'in_batch', name: 'Fabrication d\'une série de pièces', type: 'Prestation industrielle', desc: ['Série de 5 000 pièces usinées', 'Sous-ensembles assemblés'], mix: { operator: 0.75, methods: 0.15, maintenance: 0.1 }, work: [120, 320], priceMult: 1, materials: 0.42, difficulty: [2, 3] },
      { id: 'in_proto', name: 'Prototype industriel', type: 'Prestation industrielle', desc: ['Industrialisation d\'un nouveau produit'], mix: { methods: 0.55, operator: 0.3, maintenance: 0.15 }, work: [80, 200], priceMult: 1.25, materials: 0.25, difficulty: [3, 5] },
      { id: 'in_supply', name: 'Contrat d\'approvisionnement', type: 'Contrat récurrent', desc: ['Livraison mensuelle de composants'], mix: { operator: 0.8, maintenance: 0.2 }, work: [40, 90], priceMult: 0.95, materials: 0.4, difficulty: [1, 2], recurring: [12, 24] },
    ],
  },
  {
    id: 'retail', name: 'Commerce & distribution', short: 'Distribution', icon: '🛒', color: '#ef4444',
    pitch: 'Distribution B2B, centrales d\'achat et approvisionnement des entreprises.',
    roles: [r('buyer', 'Acheteur·se', 40000, '🧾'), r('logistician', 'Logisticien·ne', 32000, '📦'), r('advisor_sales', 'Vendeur·se conseil', 30000, '🛍️')],
    unitPrice: 85, opexMult: 1.1, startupCost: 12000, storage: true, valuationMultiple: 0.7,
    difficultyNote: 'Marges serrées, beaucoup de petits contrats.',
    coreClients: ['hospitality', 'health', 'construction', 'public', 'industry', 'consulting'],
    needs: [
      { id: 'rt_equip', name: 'Équipement de nouveaux locaux', type: 'Livraison', desc: ['Fourniture de mobilier et équipements', 'Équipement complet d\'un nouveau site'], mix: { buyer: 0.4, logistician: 0.4, advisor_sales: 0.2 }, work: [60, 160], priceMult: 1, materials: 0.5, difficulty: [1, 2] },
      { id: 'rt_supply', name: 'Approvisionnement en consommables', type: 'Contrat récurrent', desc: ['Livraison mensuelle de fournitures'], mix: { logistician: 0.6, buyer: 0.4 }, work: [25, 60], priceMult: 0.95, materials: 0.5, difficulty: [1, 1], recurring: [12, 24] },
      { id: 'rt_sourcing', name: 'Sourcing fournisseurs', type: 'Conseil', desc: ['Réduire les coûts d\'achat de 10 %'], mix: { buyer: 0.8, advisor_sales: 0.2 }, work: [40, 110], priceMult: 1.15, materials: 0, difficulty: [2, 3] },
    ],
  },
  {
    id: 'marketing', name: 'Marketing & communication', short: 'Marketing', icon: '📣', color: '#ec4899',
    pitch: 'Campagnes, contenus, réseaux sociaux. Projets courts et nombreux.',
    roles: [r('strategist', 'Stratège marketing', 44000, '🎯'), r('creative', 'Créatif·ve / graphiste', 36000, '🖌️'), r('media', 'Chargé·e médias & social', 34000, '📱')],
    unitPrice: 105, opexMult: 1, startupCost: 4000, storage: false, valuationMultiple: 1.3,
    difficultyNote: 'Clients volatils, forte concurrence sur les prix.',
    coreClients: ['retail', 'hospitality', 'realestate', 'health', 'software', 'finance'],
    needs: [
      { id: 'mk_campaign', name: 'Campagne marketing', type: 'Campagne marketing', desc: ['Lancement d\'un nouveau produit', 'Campagne de notoriété nationale'], mix: { strategist: 0.3, creative: 0.4, media: 0.3 }, work: [60, 160], priceMult: 1, materials: 0.15, difficulty: [2, 3] },
      { id: 'mk_brand', name: 'Refonte de l\'identité de marque', type: 'Conseil', desc: ['Nouveau logo et charte graphique'], mix: { creative: 0.7, strategist: 0.3 }, work: [40, 100], priceMult: 1.1, materials: 0.02, difficulty: [2, 3] },
      { id: 'mk_social', name: 'Gestion des réseaux sociaux', type: 'Contrat récurrent', desc: ['Animation mensuelle des réseaux'], mix: { media: 0.7, creative: 0.3 }, work: [15, 35], priceMult: 1, materials: 0.05, difficulty: [1, 2], recurring: [6, 12] },
      { id: 'mk_web', name: 'Site internet', type: 'Site internet', desc: ['Site vitrine et contenus'], mix: { creative: 0.6, strategist: 0.2, media: 0.2 }, work: [40, 90], priceMult: 0.95, materials: 0.02, difficulty: [1, 2] },
    ],
  },
  {
    id: 'consulting', name: 'Conseil & services aux entreprises', short: 'Conseil', icon: '💼', color: '#0f766e',
    pitch: 'Missions de conseil en stratégie et organisation. Taux journaliers élevés.',
    roles: [r('consultant', 'Consultant·e', 50000, '💼'), r('analyst', 'Analyste', 42000, '📈'), r('expert', 'Expert·e métier', 65000, '🎓')],
    unitPrice: 150, opexMult: 0.95, startupCost: 2000, storage: false, valuationMultiple: 1.2,
    difficultyNote: 'La réputation fait tout ; dépendance aux seniors.',
    coreClients: ['finance', 'industry', 'public', 'health', 'energy', 'retail', 'logistics'],
    needs: [
      { id: 'cs_strat', name: 'Mission de stratégie', type: 'Conseil', desc: ['Plan stratégique à 3 ans', 'Étude de marché et positionnement'], mix: { consultant: 0.5, analyst: 0.3, expert: 0.2 }, work: [60, 160], priceMult: 1.1, materials: 0, difficulty: [2, 4] },
      { id: 'cs_orga', name: 'Réorganisation de la gestion {domain}', type: 'Conseil', desc: ['Optimisation des processus', 'Accompagnement au changement'], mix: { consultant: 0.6, analyst: 0.4 }, work: [80, 200], priceMult: 1, materials: 0, difficulty: [2, 3] },
      { id: 'cs_audit', name: 'Audit de conformité', type: 'Conseil', desc: ['Audit réglementaire et plan d\'action'], mix: { expert: 0.6, analyst: 0.4 }, work: [40, 110], priceMult: 1.2, materials: 0, difficulty: [3, 4], clientBoost: { finance: 1.6, health: 1.5, public: 1.4 } },
      { id: 'cs_support', name: 'Assistance à maîtrise d\'ouvrage', type: 'Contrat récurrent', desc: ['Accompagnement mensuel d\'un programme'], mix: { consultant: 0.7, analyst: 0.3 }, work: [20, 45], priceMult: 1, materials: 0, difficulty: [2, 3], recurring: [6, 12] },
    ],
  },
  {
    id: 'logistics', name: 'Transport & logistique', short: 'Logistique', icon: '🚚', color: '#84cc16',
    pitch: 'Transport, entreposage, livraison du dernier kilomètre.',
    roles: [r('driver', 'Chauffeur·se', 29000, '🚛'), r('warehouse', 'Préparateur·rice', 27000, '📦'), r('planner', 'Planificateur·rice transport', 40000, '🗺️')],
    unitPrice: 80, opexMult: 1.25, startupCost: 30000, storage: true, valuationMultiple: 0.7,
    difficultyNote: 'Carburant et flotte coûteux, contrats longs.',
    coreClients: ['retail', 'industry', 'health', 'hospitality', 'construction', 'energy'],
    needs: [
      { id: 'lg_transport', name: 'Transport de marchandises', type: 'Livraison', desc: ['Acheminement d\'un stock entre deux sites', 'Opération de transport exceptionnelle'], mix: { driver: 0.7, planner: 0.2, warehouse: 0.1 }, work: [60, 160], priceMult: 1, materials: 0.3, difficulty: [1, 3] },
      { id: 'lg_warehouse', name: 'Entreposage et préparation', type: 'Contrat récurrent', desc: ['Stockage et préparation des commandes'], mix: { warehouse: 0.8, planner: 0.2 }, work: [35, 80], priceMult: 0.95, materials: 0.15, difficulty: [1, 2], recurring: [12, 24] },
      { id: 'lg_move', name: 'Déménagement d\'entreprise', type: 'Livraison', desc: ['Transfert complet d\'un siège social'], mix: { driver: 0.4, warehouse: 0.4, planner: 0.2 }, work: [50, 140], priceMult: 1.05, materials: 0.15, difficulty: [2, 3] },
    ],
  },
  {
    id: 'energy', name: 'Énergie', short: 'Énergie', icon: '⚡', color: '#eab308',
    pitch: 'Efficacité énergétique, installations solaires, audits. Marché porteur.',
    roles: [r('energy_eng', 'Ingénieur·e énergie', 52000, '🔋'), r('installer', 'Technicien·ne installateur', 34000, '🔧'), r('auditor', 'Auditeur·rice énergétique', 42000, '📋')],
    unitPrice: 120, opexMult: 1.2, startupCost: 20000, storage: true, valuationMultiple: 1.5,
    difficultyNote: 'Réglementation changeante, matériel coûteux.',
    coreClients: ['industry', 'public', 'realestate', 'retail', 'logistics', 'hospitality'],
    needs: [
      { id: 'en_solar', name: 'Installation photovoltaïque', type: 'Construction', desc: ['Centrale solaire en toiture', 'Ombrières photovoltaïques de parking'], mix: { installer: 0.65, energy_eng: 0.35 }, work: [120, 300], priceMult: 1.05, materials: 0.45, difficulty: [2, 4] },
      { id: 'en_audit', name: 'Audit énergétique', type: 'Conseil', desc: ['Audit réglementaire et plan de sobriété'], mix: { auditor: 0.8, energy_eng: 0.2 }, work: [30, 80], priceMult: 1.1, materials: 0, difficulty: [1, 2] },
      { id: 'en_maint', name: 'Maintenance des installations', type: 'Maintenance', desc: ['Maintenance des équipements énergétiques'], mix: { installer: 0.7, energy_eng: 0.3 }, work: [20, 45], priceMult: 1, materials: 0.15, difficulty: [1, 2], recurring: [12, 24] },
    ],
  },
  {
    id: 'finance', name: 'Finance', short: 'Finance', icon: '💶', color: '#16a34a',
    pitch: 'Expertise comptable, gestion de trésorerie, conseil en financement.',
    roles: [r('accountant', 'Expert·e-comptable', 52000, '🧮'), r('fin_analyst', 'Analyste financier', 50000, '📉'), r('compliance', 'Chargé·e de conformité', 48000, '🛡️')],
    unitPrice: 140, opexMult: 1, startupCost: 5000, storage: false, valuationMultiple: 1.6,
    difficultyNote: 'Réglementé, la réputation est vitale.',
    coreClients: ['retail', 'industry', 'construction', 'hospitality', 'health', 'software', 'tech'],
    needs: [
      { id: 'fi_books', name: 'Tenue comptable et bilan', type: 'Contrat récurrent', desc: ['Comptabilité mensuelle et liasse fiscale'], mix: { accountant: 0.85, compliance: 0.15 }, work: [18, 40], priceMult: 1, materials: 0, difficulty: [1, 2], recurring: [12, 36] },
      { id: 'fi_raise', name: 'Accompagnement levée de fonds', type: 'Conseil', desc: ['Business plan et recherche d\'investisseurs'], mix: { fin_analyst: 0.8, compliance: 0.2 }, work: [60, 150], priceMult: 1.3, materials: 0, difficulty: [3, 4] },
      { id: 'fi_audit', name: 'Audit financier', type: 'Conseil', desc: ['Audit des comptes et contrôle interne'], mix: { accountant: 0.5, compliance: 0.5 }, work: [50, 140], priceMult: 1.15, materials: 0, difficulty: [2, 4] },
    ],
  },
  {
    id: 'health', name: 'Santé', short: 'Santé', icon: '🩺', color: '#06b6d4',
    pitch: 'Santé au travail, prévention, téléconsultation pour les entreprises.',
    roles: [r('doctor', 'Médecin', 75000, '🩺'), r('nurse', 'Infirmier·ère', 34000, '💉'), r('medtech', 'Technicien·ne médical', 33000, '🔬')],
    unitPrice: 125, opexMult: 1.15, startupCost: 20000, storage: true, valuationMultiple: 1.8,
    difficultyNote: 'Personnel rare et cher, normes strictes.',
    coreClients: ['industry', 'construction', 'logistics', 'public', 'retail', 'hospitality'],
    needs: [
      { id: 'he_campaign', name: 'Campagne de dépistage', type: 'Prestation de santé', desc: ['Bilans de santé de 300 salariés', 'Campagne de vaccination'], mix: { nurse: 0.6, doctor: 0.25, medtech: 0.15 }, work: [60, 160], priceMult: 1, materials: 0.2, difficulty: [1, 3] },
      { id: 'he_occup', name: 'Service de santé au travail', type: 'Contrat récurrent', desc: ['Suivi médical des salariés'], mix: { doctor: 0.5, nurse: 0.5 }, work: [25, 55], priceMult: 1, materials: 0.1, difficulty: [1, 2], recurring: [12, 36] },
      { id: 'he_prev', name: 'Programme de prévention', type: 'Conseil', desc: ['Prévention des TMS et ergonomie'], mix: { doctor: 0.3, nurse: 0.4, medtech: 0.3 }, work: [40, 100], priceMult: 1.1, materials: 0.05, difficulty: [2, 3] },
    ],
  },
  {
    id: 'hospitality', name: 'Restauration & hôtellerie', short: 'Hôtellerie', icon: '🍽️', color: '#f97316',
    pitch: 'Traiteur d\'entreprise, séminaires, restauration collective.',
    roles: [r('chef', 'Cuisinier·ère', 30000, '👨‍🍳'), r('waiter', 'Serveur·se', 25000, '🍷'), r('event', 'Coordinateur·rice événementiel', 38000, '🎪')],
    unitPrice: 75, opexMult: 1.15, startupCost: 18000, storage: true, valuationMultiple: 0.8,
    difficultyNote: 'Matières premières, fatigue élevée des équipes.',
    coreClients: ['consulting', 'finance', 'software', 'public', 'industry', 'realestate'],
    needs: [
      { id: 'ho_seminar', name: 'Organisation d\'un séminaire', type: 'Événementiel', desc: ['Séminaire de 2 jours pour 120 personnes', 'Convention annuelle'], mix: { event: 0.4, chef: 0.35, waiter: 0.25 }, work: [50, 140], priceMult: 1.05, materials: 0.35, difficulty: [2, 3] },
      { id: 'ho_catering', name: 'Prestation traiteur', type: 'Livraison', desc: ['Cocktail d\'inauguration', 'Déjeuners d\'affaires'], mix: { chef: 0.6, waiter: 0.4 }, work: [25, 70], priceMult: 1, materials: 0.4, difficulty: [1, 2] },
      { id: 'ho_canteen', name: 'Restauration collective', type: 'Contrat récurrent', desc: ['Gestion du restaurant d\'entreprise'], mix: { chef: 0.6, waiter: 0.4 }, work: [40, 90], priceMult: 0.95, materials: 0.4, difficulty: [1, 2], recurring: [12, 36], sizes: ['PME', 'ETI', 'GE', 'ADMIN'] },
    ],
  },
];

export const SECTOR_MAP = Object.fromEntries(SECTORS.map(s => [s.id, s])) as Record<SectorId, SectorDef>;

// libellés de domaine pour personnaliser le nom des besoins
const DOMAIN: Record<SectorId, string> = {
  tech: 'informatique', software: 'de projets', ai: 'des données', construction: 'de chantier', realestate: 'immobilière',
  industry: 'de production', retail: 'commerciale', marketing: 'de campagnes', consulting: 'de missions', logistics: 'logistique',
  energy: 'énergétique', finance: 'financière', health: 'médicale', hospitality: 'hôtelière',
};
const CLIENT_DOMAIN: Record<ClientSectorId, string> = { ...DOMAIN, public: 'administrative' };
export function domainOf(id: ClientSectorId) { return CLIENT_DOMAIN[id]; }

export const CLIENT_SECTORS: { id: ClientSectorId; name: string; domain: string; icon: string }[] = [
  ...SECTORS.map(s => ({ id: s.id as ClientSectorId, name: s.name, domain: DOMAIN[s.id], icon: s.icon })),
  { id: 'public', name: 'Administrations & collectivités', domain: 'administrative', icon: '🏛️' },
];



export const ALL_ROLES: Record<string, RoleDef> = Object.fromEntries(
  [...COMMON_ROLES, ...SECTORS.flatMap(s => s.roles)].map(r => [r.id, r]),
);

export function roleName(id: string) { return ALL_ROLES[id]?.name ?? id; }

export const SIZE_INFO: Record<ClientSize, { label: string; workMult: number; budgetMult: number; leadCost: number; revenue: [number, number]; headcount: [number, number]; minTier: number }> = {
  TPE: { label: 'Petites entreprises', workMult: 0.45, budgetMult: 0.95, leadCost: 160, revenue: [150e3, 2e6], headcount: [2, 9], minTier: 0 },
  PME: { label: 'PME', workMult: 1, budgetMult: 1, leadCost: 380, revenue: [2e6, 50e6], headcount: [10, 249], minTier: 0 },
  ETI: { label: 'ETI', workMult: 2.4, budgetMult: 1.08, leadCost: 900, revenue: [50e6, 1.5e9], headcount: [250, 4999], minTier: 1 },
  GE: { label: 'Grandes entreprises', workMult: 5, budgetMult: 1.15, leadCost: 2200, revenue: [1.5e9, 40e9], headcount: [5000, 120000], minTier: 2 },
  ADMIN: { label: 'Administrations', workMult: 3, budgetMult: 0.92, leadCost: 1100, revenue: [20e6, 3e9], headcount: [200, 20000], minTier: 2 },
};

/** Types de besoins (liste du cahier des charges) */
export const NEED_TYPES = ['Site internet', 'Logiciel', 'Application mobile', 'Campagne marketing', 'Construction', 'Rénovation', 'Conseil', 'Livraison', 'Prestation industrielle', 'Prestation technique', 'Prestation de santé', 'Événementiel', 'Maintenance', 'Contrat récurrent'];
