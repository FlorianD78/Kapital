import type { RoomType } from '../types';

export interface PremisesDef {
  id: number; name: string; desc: string;
  desks: number; maxDesks: number; rent: number; price: number | null;
  floors: number; slotsPerFloor: number; comfort: number; image: number;
  rooms: RoomType[];          // pièces fournies à l'emménagement
  minTier: number; utilities: number; movingDays: number; home?: boolean;
}

export const PREMISES: PremisesDef[] = [
  { id: 1, name: 'Domicile', desc: 'Le salon fait office de bureau. Gratuit mais peu crédible.', desks: 2, maxDesks: 3, rent: 0, price: null, floors: 1, slotsPerFloor: 4, comfort: 2, image: -6, rooms: ['direction', 'openspace', 'reunion', 'repos'], minTier: 0, utilities: 90, movingDays: 0, home: true },
  { id: 2, name: 'Bureau partagé', desc: 'Postes en coworking avec salle de réunion et accueil mutualisés.', desks: 4, maxDesks: 8, rent: 1400, price: null, floors: 1, slotsPerFloor: 5, comfort: 3, image: -2, rooms: ['direction', 'openspace', 'reunion', 'accueil', 'repos'], minTier: 0, utilities: 0, movingDays: 3 },
  { id: 3, name: 'Petit bureau', desc: 'Un vrai local à votre nom, en centre-ville.', desks: 6, maxDesks: 10, rent: 1900, price: 290000, floors: 1, slotsPerFloor: 6, comfort: 3, image: 0, rooms: ['direction', 'openspace', 'reunion', 'accueil', 'repos'], minTier: 0, utilities: 260, movingDays: 7 },
  { id: 4, name: 'Bureaux de petite entreprise', desc: 'Plusieurs pièces pour structurer les premiers départements.', desks: 16, maxDesks: 24, rent: 4800, price: 780000, floors: 1, slotsPerFloor: 9, comfort: 3, image: 2, rooms: ['direction', 'commercial', 'openspace', 'operations', 'reunion', 'accueil', 'repos'], minTier: 1, utilities: 650, movingDays: 10 },
  { id: 5, name: 'Plateau de bureaux', desc: 'Un plateau complet, tous les départements ont leur espace.', desks: 40, maxDesks: 60, rent: 12500, price: 2400000, floors: 1, slotsPerFloor: 11, comfort: 3, image: 4, rooms: ['direction', 'commercial', 'rh', 'finance', 'operations', 'openspace', 'reunion', 'it', 'accueil', 'repos'], minTier: 1, utilities: 1600, movingDays: 14 },
  { id: 6, name: 'Grand siège d\'entreprise', desc: 'Deux étages, image de marque affirmée.', desks: 120, maxDesks: 170, rent: 36000, price: 8200000, floors: 2, slotsPerFloor: 8, comfort: 4, image: 7, rooms: ['direction', 'commercial', 'rh', 'finance', 'operations', 'openspace', 'reunion', 'it', 'accueil', 'repos', 'openspace', 'reunion'], minTier: 2, utilities: 4500, movingDays: 21 },
  { id: 7, name: 'Siège régional', desc: 'Un immeuble de bureaux sur trois niveaux.', desks: 320, maxDesks: 450, rent: 82000, price: 21000000, floors: 3, slotsPerFloor: 8, comfort: 4, image: 10, rooms: ['direction', 'commercial', 'rh', 'finance', 'operations', 'openspace', 'reunion', 'it', 'accueil', 'repos', 'openspace', 'openspace', 'reunion', 'repos', 'commercial', 'operations'], minTier: 3, utilities: 11000, movingDays: 30 },
  { id: 8, name: 'Siège national', desc: 'Tour de bureaux prestigieuse, quatre niveaux opérationnels.', desks: 850, maxDesks: 1200, rent: 210000, price: 58000000, floors: 4, slotsPerFloor: 8, comfort: 5, image: 14, rooms: ['direction', 'commercial', 'rh', 'finance', 'operations', 'openspace', 'reunion', 'it', 'accueil', 'repos', 'openspace', 'openspace', 'reunion', 'repos', 'commercial', 'operations', 'openspace', 'openspace', 'it', 'reunion'], minTier: 3, utilities: 26000, movingDays: 40 },
  { id: 9, name: 'Campus d\'entreprise', desc: 'Un campus complet : plusieurs bâtiments, services intégrés.', desks: 2200, maxDesks: 3000, rent: 460000, price: 135000000, floors: 5, slotsPerFloor: 8, comfort: 5, image: 18, rooms: ['direction', 'commercial', 'rh', 'finance', 'operations', 'openspace', 'reunion', 'it', 'accueil', 'repos', 'openspace', 'openspace', 'reunion', 'repos', 'commercial', 'operations', 'openspace', 'openspace', 'it', 'reunion', 'openspace', 'openspace', 'repos', 'operations'], minTier: 4, utilities: 60000, movingDays: 60 },
];

export const PREMISES_MAP = Object.fromEntries(PREMISES.map(p => [p.id, p])) as Record<number, PremisesDef>;

export const ROOM_INFO: Record<RoomType, { name: string; color: string; floor: string; accent: string; weight: number; cost: number; desc: string; icon: string }> = {
  direction: { name: 'Direction générale', color: '#ede9fe', floor: '#f5f3ff', accent: '#7c3aed', weight: 1.2, cost: 6000, desc: 'Décisions stratégiques, objectifs et budgets.', icon: '👔' },
  commercial: { name: 'Direction commerciale', color: '#dcfce7', floor: '#f0fdf4', accent: '#16a34a', weight: 1.3, cost: 5000, desc: 'Prospection, devis et négociation.', icon: '🤝' },
  rh: { name: 'Ressources humaines', color: '#fce7f3', floor: '#fdf2f8', accent: '#db2777', weight: 1, cost: 4000, desc: 'Recrutement, formation, gestion du personnel.', icon: '🧑‍💼' },
  finance: { name: 'Direction financière', color: '#fef9c3', floor: '#fefce8', accent: '#ca8a04', weight: 1, cost: 4000, desc: 'Trésorerie, budgets, financements.', icon: '💶' },
  operations: { name: 'Opérations & projets', color: '#ffedd5', floor: '#fff7ed', accent: '#ea580c', weight: 1.2, cost: 5000, desc: 'Pilotage des projets et des équipes.', icon: '📋' },
  reunion: { name: 'Salle de réunion', color: '#e0f2fe', floor: '#f0f9ff', accent: '#0284c7', weight: 1, cost: 7000, desc: 'Réunions, rapports et décisions collectives.', icon: '🗣️' },
  it: { name: 'Informatique & SI', color: '#e0e7ff', floor: '#eef2ff', accent: '#4f46e5', weight: 0.9, cost: 9000, desc: 'Matériel, serveurs, cybersécurité.', icon: '🖥️' },
  accueil: { name: 'Accueil', color: '#f1f5f9', floor: '#f8fafc', accent: '#475569', weight: 0.9, cost: 3500, desc: 'Visiteurs, courrier, notifications.', icon: '🛎️' },
  openspace: { name: 'Espace de travail', color: '#f8fafc', floor: '#ffffff', accent: '#334155', weight: 2.2, cost: 8000, desc: 'Postes des équipes de production.', icon: '🪑' },
  repos: { name: 'Salle de repos', color: '#ecfccb', floor: '#f7fee7', accent: '#65a30d', weight: 0.9, cost: 5000, desc: 'Récupération et convivialité (fatigue ↓).', icon: '☕' },
  stockage: { name: 'Stockage', color: '#e7e5e4', floor: '#f5f5f4', accent: '#78716c', weight: 0.9, cost: 6000, desc: 'Stock et matériel (coût matériaux ↓).', icon: '📦' },
};

export const DESK_COST = 1400;
export const COMFORT_COST = [0, 0, 400, 1000, 2500, 6000]; // coût par poste pour atteindre le niveau n
