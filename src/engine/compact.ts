// Allègement de l'état : une partie de plusieurs années accumule des dizaines de milliers d'objets
// (projets livrés, factures payées, devis clos, prospects convertis, historiques des salariés).
// On garde tout le détail des 12 derniers mois et tout ce qui est encore en cours ;
// au-delà, on ne garde que l'essentiel (montants, dates, qualité) — les totaux restent justes.
import type { GameState } from './types';
import { isActive } from './systems/projects';

export const KEEP_DAYS = 365;
const HISTORY_KEEP = 30;
const LOG_KEEP = 20;

export function compactState(s: GameState): { removed: number } {
  const limit = s.day - KEEP_DAYS;
  let removed = 0;

  // 1. projets clos : journal quotidien retiré au bout d'un mois, projet entier retiré au bout de 6 mois
  //    (le client garde son historique cumulé : nombre de contrats et montant facturé)
  const activeIds = new Set<string>();
  const p0 = s.projects.length;
  s.projects = s.projects.filter(p => {
    if (isActive(p) || p.status === 'en validation') { activeIds.add(p.id); return true; }
    const closed = p.deliveredDay ?? p.dueDay ?? 0;
    if (closed < s.day - 180) return false;
    if (closed < s.day - 30) {
      if (p.dailyLog?.length) p.dailyLog = [];
      if (p.subcontracts?.length) p.subcontracts = [];
      p.assigned = [];
    }
    return true;
  });
  removed += p0 - s.projects.length;
  // les affectations ne pointent que vers des projets existants
  if (removed) { const ids = new Set(s.projects.map(p => p.id)); for (const e of s.employees) if (e.assignments.some(id => !ids.has(id))) e.assignments = e.assignments.filter(id => ids.has(id)); }

  // 2. factures payées depuis plus d'un an, sur des projets terminés
  const before = s.invoices.length;
  const oneOff = new Set(s.projects.filter(p => activeIds.has(p.id) && !p.recurring).map(p => p.id));
  s.invoices = s.invoices.filter(i => i.status !== 'payée' || (i.paidDay ?? i.dueDay) >= s.day - 120 || (i.projectId && oneOff.has(i.projectId)));
  removed += before - s.invoices.length;

  // 3. opportunités closes depuis plus d'un an (le projet signé garde ses montants)
  const openOpp = new Set<string>();
  const o0 = s.opportunities.length;
  s.opportunities = s.opportunities.filter(o => {
    const open = o.status === 'à étudier' || o.status === 'devis envoyé' || o.status === 'négociation';
    if (open) openOpp.add(o.id);
    // devis gagnés : le projet signé garde l'essentiel, on ne conserve que les 2 derniers mois
    return open || (o.responseDay ?? o.expiresDay ?? o.createdDay) >= (o.status === 'gagné' ? s.day - 60 : limit);
  });
  removed += o0 - s.opportunities.length;

  // 4. prospects convertis ou perdus sans contact depuis un an
  const q0 = s.prospects.length;
  s.prospects = s.prospects.filter(p => {
    if (p.opportunityId && openOpp.has(p.opportunityId)) return true;
    if (p.status === 'gagné' || p.status === 'perdu') return (p.lastContactDay ?? p.createdDay) >= s.day - 180;
    return true;
  });
  removed += q0 - s.prospects.length;
  for (const p of s.prospects) if (p.log && p.log.length > LOG_KEEP) p.log = p.log.slice(-LOG_KEEP);

  // 5. entreprises du marché jamais devenues clientes et plus référencées nulle part
  const used = new Set<string>();
  for (const p of s.projects) used.add(p.companyId);
  for (const i of s.invoices) used.add(i.companyId);
  for (const o of s.opportunities) used.add(o.companyId);
  for (const p of s.prospects) used.add(p.companyId);
  for (const x of s.subsidiaries as any[]) if (x.companyId) used.add(x.companyId);
  for (const x of (s as any).acquisitionTargets ?? []) if (x.companyId) used.add(x.companyId);
  const c0 = s.companies.length;
  s.companies = s.companies.filter(c => c.isClient || used.has(c.id) || (c.firstContactDay ?? s.day) >= limit);
  removed += c0 - s.companies.length;

  // 6. historiques des salariés et candidats déjà traités
  for (const e of s.employees) if (e.history && e.history.length > HISTORY_KEEP) { e.history = e.history.slice(-HISTORY_KEEP); removed++; }
  const k0 = s.candidates.length;
  s.candidates = s.candidates.filter(c => c.status === 'disponible' || c.status === 'offre' || c.expiresDay >= s.day - 90);
  removed += k0 - s.candidates.length;
  if (s.recruitments.length > 60) s.recruitments = s.recruitments.filter(r => r.endDay >= s.day - KEEP_DAYS).slice(-60);
  if (s.campaigns.length > 80) s.campaigns = s.campaigns.slice(-80);
  return { removed };
}
