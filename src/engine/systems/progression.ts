// Progression : paliers d'entreprise, réputation, expérience du dirigeant, objectifs.
import type { ActionResult, GameState, Objective } from '../types';
import { clamp, eur, monthIndex, notify, uid } from '../core';
import { metrics } from './finance';

export interface TierDef { id: number; name: string; desc: string; unlocks: string[]; check: (s: GameState) => { ok: boolean; items: { label: string; ok: boolean; value: string }[] } }

const headcount = (s: GameState) => s.employees.length;
const consolidatedHeadcount = (s: GameState) => s.employees.length + s.subsidiaries.reduce((a, x) => a + x.headcount, 0);

export const TIERS: TierDef[] = [
  { id: 0, name: 'Entreprise individuelle', desc: 'Le dirigeant fait tout lui-même.', unlocks: ['Direction générale', 'Prospection TPE/PME', 'Domicile, coworking, petit bureau'], check: () => ({ ok: true, items: [] }) },
  {
    id: 1, name: 'Petite entreprise', desc: 'Une première équipe et des clients réguliers.',
    unlocks: ['Clients ETI', 'Responsables de département', 'Bureaux jusqu\'au plateau', 'Plusieurs campagnes simultanées', 'Prêts jusqu\'à 400 k€'],
    check: s => { const m = metrics(s, true); const items = [
      { label: '3 personnes ou plus', ok: headcount(s) >= 3, value: `${headcount(s)}` },
      { label: '40 k€ de chiffre d\'affaires cumulé', ok: s.stats.totalRevenue >= 40000, value: eur(s.stats.totalRevenue, true) },
    ]; void m; return { ok: items.every(i => i.ok), items }; },
  },
  {
    id: 2, name: 'PME', desc: 'Départements structurés et grands comptes.',
    unlocks: ['Grandes entreprises & administrations', 'Appels d\'offres', 'Levée de fonds', 'Nouvelles agences', 'Nouvelles activités & R&D', 'Grand siège'],
    check: s => { const m = metrics(s, true); const items = [
      { label: '10 salariés ou plus', ok: headcount(s) >= 10, value: `${headcount(s)}` },
      { label: '800 k€ de CA sur 12 mois', ok: m.revenue12 >= 800000, value: eur(m.revenue12, true) },
      { label: 'Réputation ≥ 40', ok: s.reputation >= 40, value: `${Math.round(s.reputation)}` },
    ]; return { ok: items.every(i => i.ok), items }; },
  },
  {
    id: 3, name: 'Grande entreprise', desc: 'Multi-sites, niveaux hiérarchiques, international.',
    unlocks: ['Développement international', 'Acquisitions', 'Création de filiales', 'Sièges régional et national'],
    check: s => { const m = metrics(s, true); const items = [
      { label: '50 salariés ou plus', ok: headcount(s) >= 50, value: `${headcount(s)}` },
      { label: '8 M€ de CA sur 12 mois', ok: m.revenue12 >= 8e6, value: eur(m.revenue12, true) },
      { label: 'Réputation ≥ 55', ok: s.reputation >= 55, value: `${Math.round(s.reputation)}` },
    ]; return { ok: items.every(i => i.ok), items }; },
  },
  {
    id: 4, name: 'Grand groupe', desc: 'Holding, filiales, conseil d\'administration.',
    unlocks: ['Holding', 'Fusions', 'Campus d\'entreprise', 'Conseil d\'administration'],
    check: s => { const m = metrics(s, true); const items = [
      { label: '250 collaborateurs (groupe)', ok: consolidatedHeadcount(s) >= 250, value: `${consolidatedHeadcount(s)}` },
      { label: '40 M€ de CA consolidé', ok: m.consolidated12 >= 40e6, value: eur(m.consolidated12, true) },
      { label: 'Au moins une filiale', ok: s.subsidiaries.length >= 1, value: `${s.subsidiaries.length}` },
    ]; return { ok: items.every(i => i.ok), items }; },
  },
];

export function checkTier(s: GameState) {
  const next = TIERS[s.tier + 1];
  if (next && next.check(s).ok) {
    s.tier = next.id;
    notify(s, `🎉 Votre entreprise devient une ${next.name} ! Débloqué : ${next.unlocks.join(', ')}.`, 'succès', 'direction');
    gainXp(s, 200 * next.id);
    s.pendingEvents.push({ id: uid(s, 'ev'), defId: 'tier_up', day: s.day, title: `Nouveau palier : ${next.name}`, text: `${next.desc}\n\nNouvelles possibilités : ${next.unlocks.join(' · ')}.`, params: {}, choices: [{ label: 'Continuer', detail: '' }], tone: 'positif' });
  }
}

export function addReputation(s: GameState, delta: number, _reason?: string) {
  // plus difficile de progresser quand la réputation est déjà élevée
  const d = delta > 0 ? delta * (1.15 - s.reputation / 120) : delta;
  s.reputation = clamp(s.reputation + d, 0, 100);
}

export function gainXp(s: GameState, xp: number) {
  const before = ceoLevel(s);
  s.ceoXp += xp;
  const after = ceoLevel(s);
  if (after > before) notify(s, `Le dirigeant gagne en expérience : niveau ${after} (négociation et prospection améliorées).`, 'succès', 'direction');
}
export function ceoLevel(s: GameState) { return Math.floor(Math.sqrt(s.ceoXp / 120)) + 1; }

/** Fonctionnalités soumises au palier */
export const GATES: Record<string, number> = {
  eti: 1, heads: 1, multiCampaign: 1, ge: 2, admin: 2, tenders: 2, fundraising: 2, agency: 2, activity: 2, rd: 2, offer: 2,
  international: 3, acquisition: 3, subsidiary: 3, holding: 4, merger: 4, board: 4,
};
export function can(s: GameState, feature: keyof typeof GATES | string) { return s.tier >= (GATES[feature] ?? 0); }
export function gateMessage(feature: string) { const t = TIERS[GATES[feature] ?? 0]; return `Disponible au palier « ${t.name} ».`; }

// ── Objectifs ──
export const OBJ_LABEL: Record<Objective['metric'], string> = {
  ca: 'Chiffre d\'affaires facturé', contrats: 'Nouveaux contrats signés', livraisons: 'Projets livrés', effectif: 'Effectif', 'réputation': 'Réputation', 'bénéfice': 'Bénéfice',
};

export function objectiveValue(s: GameState, o: Objective) {
  switch (o.metric) {
    case 'ca': return s.stats.totalRevenue - o.baseline;
    case 'contrats': return s.stats.contractsWon - o.baseline;
    case 'livraisons': return s.stats.projectsDelivered - o.baseline;
    case 'effectif': return s.employees.length;
    case 'réputation': return s.reputation;
    case 'bénéfice': return s.months.filter(m => m.index >= monthIndex(o.startDay)).reduce((a, m) => a + m.profit, 0);
  }
}

export function setObjective(s: GameState, period: Objective['period'], metric: Objective['metric'], target: number): ActionResult {
  if (target <= 0) return { ok: false, error: 'Objectif invalide.' };
  if (s.objectives.filter(o => o.status === 'en cours' && o.period === period).length >= 3) return { ok: false, error: `3 objectifs ${period === 'mois' ? 'mensuels' : 'annuels'} au maximum en même temps.` };
  const baseline = metric === 'ca' ? s.stats.totalRevenue : metric === 'contrats' ? s.stats.contractsWon : metric === 'livraisons' ? s.stats.projectsDelivered : 0;
  s.objectives.push({ id: uid(s, 'o'), period, metric, target, startDay: s.day, endDay: s.day + (period === 'mois' ? 30 : 365), baseline, status: 'en cours' });
  return { ok: true, message: 'Objectif fixé et communiqué aux équipes.' };
}

export function checkObjectives(s: GameState) {
  for (const o of s.objectives) {
    if (o.status !== 'en cours') continue;
    const v = objectiveValue(s, o);
    if (v >= o.target) {
      o.status = 'atteint';
      gainXp(s, o.period === 'mois' ? 60 : 300);
      for (const e of s.employees) e.motivation = Math.min(100, e.motivation + (o.period === 'mois' ? 3 : 8));
      addReputation(s, o.period === 'mois' ? 0.5 : 2);
      notify(s, `Objectif atteint : ${OBJ_LABEL[o.metric]} (${o.period}). Les équipes sont motivées !`, 'succès', 'direction');
    } else if (s.day >= o.endDay) {
      o.status = 'manqué';
      for (const e of s.employees) e.motivation = Math.max(0, e.motivation - 2);
      notify(s, `Objectif manqué : ${OBJ_LABEL[o.metric]} (${Math.round(v)} / ${o.target}).`, 'alerte', 'direction');
    }
  }
}
