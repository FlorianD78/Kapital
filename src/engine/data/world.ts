// Données du monde : pays, villes, prénoms, noms d'entreprises, formations.
export interface CountryDef { id: string; name: string; regions: { name: string; cities: string[]; costMult: number }[] }

export const COUNTRIES: CountryDef[] = [
  {
    id: 'FR', name: 'France', regions: [
      { name: 'Île-de-France', cities: ['Paris', 'Boulogne-Billancourt', 'Nanterre', 'Saint-Denis', 'Versailles'], costMult: 1.18 },
      { name: 'Auvergne-Rhône-Alpes', cities: ['Lyon', 'Grenoble', 'Clermont-Ferrand', 'Annecy'], costMult: 1.03 },
      { name: 'Provence-Alpes-Côte d\'Azur', cities: ['Marseille', 'Nice', 'Toulon', 'Aix-en-Provence'], costMult: 1.02 },
      { name: 'Occitanie', cities: ['Toulouse', 'Montpellier', 'Nîmes', 'Perpignan'], costMult: 0.98 },
      { name: 'Nouvelle-Aquitaine', cities: ['Bordeaux', 'Limoges', 'Poitiers', 'La Rochelle'], costMult: 0.98 },
      { name: 'Hauts-de-France', cities: ['Lille', 'Amiens', 'Roubaix', 'Dunkerque'], costMult: 0.95 },
      { name: 'Grand Est', cities: ['Strasbourg', 'Reims', 'Metz', 'Nancy'], costMult: 0.95 },
      { name: 'Bretagne', cities: ['Rennes', 'Brest', 'Vannes', 'Saint-Malo'], costMult: 0.96 },
      { name: 'Pays de la Loire', cities: ['Nantes', 'Angers', 'Le Mans', 'Saint-Nazaire'], costMult: 0.97 },
      { name: 'Normandie', cities: ['Rouen', 'Caen', 'Le Havre'], costMult: 0.94 },
    ],
  },
  {
    id: 'BE', name: 'Belgique', regions: [
      { name: 'Bruxelles-Capitale', cities: ['Bruxelles', 'Ixelles', 'Uccle'], costMult: 1.12 },
      { name: 'Wallonie', cities: ['Liège', 'Namur', 'Charleroi', 'Mons'], costMult: 0.95 },
      { name: 'Flandre', cities: ['Anvers', 'Gand', 'Bruges', 'Louvain'], costMult: 1.05 },
    ],
  },
  {
    id: 'CH', name: 'Suisse', regions: [
      { name: 'Genève', cities: ['Genève', 'Carouge'], costMult: 1.45 },
      { name: 'Vaud', cities: ['Lausanne', 'Montreux', 'Nyon'], costMult: 1.38 },
      { name: 'Zurich', cities: ['Zurich', 'Winterthour'], costMult: 1.5 },
    ],
  },
  {
    id: 'CA', name: 'Canada', regions: [
      { name: 'Québec', cities: ['Montréal', 'Québec', 'Laval', 'Gatineau'], costMult: 1.0 },
      { name: 'Ontario', cities: ['Toronto', 'Ottawa'], costMult: 1.12 },
    ],
  },
  {
    id: 'LU', name: 'Luxembourg', regions: [{ name: 'Luxembourg', cities: ['Luxembourg', 'Esch-sur-Alzette'], costMult: 1.3 }],
  },
];

export const INTERNATIONAL_ZONES = ['Europe du Nord', 'Europe du Sud', 'Amérique du Nord', 'Moyen-Orient', 'Asie-Pacifique'];

export const FIRST_F = ['Camille', 'Léa', 'Chloé', 'Manon', 'Inès', 'Sarah', 'Emma', 'Julie', 'Lucie', 'Clara', 'Alice', 'Margaux', 'Pauline', 'Anaïs', 'Mathilde', 'Nora', 'Yasmine', 'Élodie', 'Charlotte', 'Laura', 'Sophie', 'Amandine', 'Fatou', 'Lina', 'Zoé', 'Marion', 'Hélène', 'Agathe', 'Salomé', 'Jeanne'];
export const FIRST_M = ['Lucas', 'Hugo', 'Thomas', 'Nicolas', 'Julien', 'Maxime', 'Antoine', 'Karim', 'Mehdi', 'Louis', 'Arthur', 'Théo', 'Paul', 'Romain', 'Kevin', 'Alexandre', 'Mathieu', 'Samuel', 'Yanis', 'Baptiste', 'Quentin', 'Adrien', 'Moussa', 'Victor', 'Simon', 'Florian', 'Damien', 'Bastien', 'Olivier', 'Raphaël'];
export const LAST = ['Martin', 'Bernard', 'Dubois', 'Thomas', 'Robert', 'Richard', 'Petit', 'Durand', 'Leroy', 'Moreau', 'Simon', 'Laurent', 'Lefebvre', 'Michel', 'Garcia', 'David', 'Bertrand', 'Roux', 'Vincent', 'Fournier', 'Morel', 'Girard', 'André', 'Mercier', 'Dupont', 'Lambert', 'Bonnet', 'François', 'Martinez', 'Legrand', 'Garnier', 'Faure', 'Rousseau', 'Blanc', 'Guerin', 'Muller', 'Henry', 'Roussel', 'Nicolas', 'Perrin', 'Morin', 'Mathieu', 'Clément', 'Gauthier', 'Dumont', 'Lopez', 'Fontaine', 'Chevalier', 'Robin', 'Benali', 'Nguyen', 'Diallo', 'Haddad', 'Le Gall', 'Kerboul'];

export const COMPANY_PREFIX = ['Groupe', 'Société', 'Établissements', 'Maison', 'Atelier', '', '', '', '', ''];
export const COMPANY_ROOTS: Record<string, string[]> = {
  tech: ['Numéris', 'Datalys', 'Cybernov', 'Infralink', 'Netvia', 'Systelia'],
  software: ['Codéo', 'Logiciel+', 'Apptitude', 'Kodex', 'Devia', 'Pixelia'],
  ai: ['Neurona', 'Cognit', 'Deepvalue', 'Algora', 'Synapse Labs'],
  construction: ['Bâtisseurs', 'Constructa', 'Maçonnerie', 'Habitat', 'Batiprim', 'Gros Œuvre'],
  realestate: ['Immobilière', 'Résidences', 'Foncière', 'Patrimoine', 'Habitations', 'Agence'],
  industry: ['Mécanique', 'Industries', 'Métallurgie', 'Plasturgie', 'Usinage', 'Composites'],
  retail: ['Distribution', 'Négoce', 'Comptoir', 'Magasins', 'Centrale', 'Marché'],
  marketing: ['Agence', 'Studio', 'Média', 'Création', 'Impact', 'Signal'],
  consulting: ['Conseil', 'Partners', 'Advisory', 'Stratégies', 'Associés'],
  logistics: ['Transports', 'Logistique', 'Fret', 'Express', 'Messagerie'],
  energy: ['Énergies', 'Solaire', 'Watt', 'Hydro', 'Thermique'],
  finance: ['Finance', 'Capital', 'Gestion', 'Assurances', 'Courtage'],
  health: ['Clinique', 'Laboratoires', 'Santé', 'Pharma', 'Médical'],
  hospitality: ['Hôtels', 'Brasserie', 'Restaurants', 'Résidence', 'Réceptions'],
  public: ['Mairie de', 'Communauté d\'agglomération de', 'Conseil départemental de', 'Hôpital de', 'Université de', 'Région'],
};
export const COMPANY_SUFFIX = ['du Parc', 'Vauban', 'Lumière', 'Atlantique', 'des Alpes', 'Horizon', 'Martin & Fils', 'Saint-Michel', 'Océane', 'du Centre', 'Riviera', 'Nord', 'Pasteur', 'Colbert', 'Méridien', 'Concorde', 'Belvédère', 'Armor', 'Lafayette', 'Opale', 'Ventoux', 'Garonne', 'Rhône', 'Iroise', 'Duval', 'Bellecour', 'Montaigne', 'Mistral', 'Émeraude', 'Phénix'];

export interface TrainingDef { id: string; name: string; days: number; cost: number; skill: number; motivation: number; digital: number; collective?: boolean; desc: string }
export const TRAININGS: TrainingDef[] = [
  { id: 'short', name: 'Formation technique courte', days: 2, cost: 900, skill: 4, motivation: 4, digital: 0, desc: 'Mise à niveau rapide sur le métier.' },
  { id: 'cert', name: 'Certification professionnelle', days: 5, cost: 3200, skill: 9, motivation: 8, digital: 0, desc: 'Gain de compétence important, reconnaissance.' },
  { id: 'expert', name: 'Programme expert', days: 10, cost: 7500, skill: 14, motivation: 10, digital: 5, desc: 'Fait passer un profil confirmé au niveau supérieur.' },
  { id: 'mgmt', name: 'Formation au management', days: 3, cost: 2400, skill: 3, motivation: 6, digital: 0, desc: 'Prépare à un rôle de responsable (bonus d\'encadrement).' },
  { id: 'digital', name: 'Outils numériques', days: 1, cost: 350, skill: 1, motivation: 2, digital: 25, desc: 'Productivité accrue avec les outils de l\'entreprise.' },
  { id: 'seminar', name: 'Séminaire d\'équipe', days: 1, cost: 180, skill: 0, motivation: 10, digital: 0, collective: true, desc: 'Cohésion et motivation de toute l\'équipe.' },
  { id: 'collective', name: 'Formation collective métier', days: 3, cost: 600, skill: 5, motivation: 5, digital: 5, collective: true, desc: 'Formation de groupe sur les compétences clés.' },
];

export const LEVEL_INFO = {
  junior: { label: 'Junior', salaryMult: 0.74, skill: [28, 50], exp: [0, 2], notice: 7 },
  'confirmé': { label: 'Confirmé', salaryMult: 1, skill: [45, 70], exp: [3, 6], notice: 14 },
  senior: { label: 'Senior', salaryMult: 1.32, skill: [62, 85], exp: [7, 13], notice: 30 },
  expert: { label: 'Expert', salaryMult: 1.7, skill: [76, 96], exp: [12, 25], notice: 30 },
} as const;

export const CHANNELS = {
  'réseau': { label: 'Réseau & cooptation', fixed: 0, pctSalary: 0, rate: 0.25, qualityBonus: 0, desc: 'Gratuit mais peu de candidatures.' },
  annonce: { label: 'Annonce en ligne', fixed: 1200, pctSalary: 0, rate: 0.6, qualityBonus: 0, desc: 'Volume moyen, profils variés.' },
  jobboard: { label: 'Job boards premium', fixed: 4200, pctSalary: 0, rate: 1.1, qualityBonus: 4, desc: 'Plus de candidatures, de meilleure qualité.' },
  cabinet: { label: 'Cabinet de recrutement', fixed: 0, pctSalary: 0.2, rate: 0.7, qualityBonus: 10, desc: 'Profils présélectionnés, 20 % du salaire annuel par embauche.' },
} as const;

export const DIFFICULTY_INFO = {
  facile: { label: 'Facile', cost: 0.9, budget: 1.12, competition: 0.85, events: 0.7, payDelay: 0.7, desc: 'Clients généreux, peu de concurrence.' },
  normal: { label: 'Normal', cost: 1, budget: 1, competition: 1, events: 1, payDelay: 1, desc: 'L\'équilibre prévu.' },
  difficile: { label: 'Difficile', cost: 1.08, budget: 0.93, competition: 1.15, events: 1.25, payDelay: 1.3, desc: 'Marché tendu, clients exigeants.' },
  expert: { label: 'Expert', cost: 1.15, budget: 0.86, competition: 1.3, events: 1.5, payDelay: 1.6, desc: 'Pour entrepreneurs aguerris.' },
} as const;

export const CAPITAL_OPTIONS = [
  { amount: 10000, label: 'Très difficile' },
  { amount: 50000, label: 'Difficile' },
  { amount: 100000, label: 'Normal' },
  { amount: 500000, label: 'Facile' },
  { amount: 1000000, label: 'Très facile' },
];
