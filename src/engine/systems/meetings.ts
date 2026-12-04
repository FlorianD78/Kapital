// Réunions : rapports générés à partir des données réelles et décisions associées.
import type { ActionResult, GameState } from '../types';
import { clamp, dateOf, eur, formatDate, pct } from '../core';
import { ALL_ROLES, roleName } from '../data/sectors';
import { metrics } from './finance';
import { isActive, planDay, progress, estimatedQuality } from './projects';
import { hrCapacity } from './hr';
import { salesCapacity, pendingSalesActions } from './commercial';

export type MeetingType = 'générale' | 'commerciale' | 'financière' | 'rh' | 'projet' | 'crise' | 'stratégique';
export const MEETING_TYPES: { id: MeetingType; label: string; dept: string; icon: string }[] = [
  { id: 'générale', label: 'Réunion générale', dept: 'all', icon: '🏢' },
  { id: 'commerciale', label: 'Réunion commerciale', dept: 'commercial', icon: '🤝' },
  { id: 'financière', label: 'Réunion financière', dept: 'finance', icon: '💶' },
  { id: 'rh', label: 'Réunion RH', dept: 'rh', icon: '🧑‍💼' },
  { id: 'projet', label: 'Réunion de projets', dept: 'operations', icon: '📋' },
  { id: 'crise', label: 'Réunion de crise', dept: 'all', icon: '🚨' },
  { id: 'stratégique', label: 'Réunion stratégique', dept: 'direction', icon: '🎯' },
];

export interface Decision { label: string; detail: string; action: { type: string; payload?: any } }
export interface MeetingReport { title: string; paragraphs: string[]; kpis: { label: string; value: string; tone?: 'bon' | 'mauvais' | 'neutre' }[]; problems: string[]; decisions: Decision[] }

export function buildReport(s: GameState, type: MeetingType): MeetingReport {
  const m = metrics(s);
  const since = s.day - 30;
  const prospects30 = s.prospects.filter(p => p.createdDay >= since);
  const contacted = prospects30.filter(p => p.status !== 'nouveau').length;
  const meetings = s.prospects.filter(p => p.log.some(l => l.day >= since && l.text.startsWith('Rendez-vous fixé'))).length;
  const negotiating = s.opportunities.filter(o => ['devis envoyé', 'négociation'].includes(o.status)).length;
  const toStudy = s.opportunities.filter(o => o.status === 'à étudier');
  const won30 = s.opportunities.filter(o => o.status === 'gagné' && (o.quote?.sentDay ?? 0) >= since).length;
  const active = s.projects.filter(isActive);
  const late = active.filter(p => p.status === 'en retard' || p.status === 'en difficulté');
  const unstaffed = active.filter(p => !p.assigned.length && !p.recurring);
  const staff = s.employees.filter(e => !e.isFounder);
  const busy = s.employees.filter(e => e.assignments.length > 0).length;
  const prodStaff = s.employees.filter(e => ALL_ROLES[e.role]?.production || e.isFounder);
  const occupation = prodStaff.length ? busy / prodStaff.length : 0;
  const tired = s.employees.filter(e => e.fatigue > 65);
  const unhappy = staff.filter(e => e.satisfaction < 45);
  const avgSat = staff.length ? staff.reduce((a, e) => a + e.satisfaction, 0) / staff.length : 0;
  const payrollShare = m.costs12 > 0 ? -s.months.slice(-12).reduce((a, x) => a + (x.byCategory['Salaires'] ?? 0) + (x.byCategory['Charges patronales'] ?? 0), 0) / m.costs12 : 0;
  const growthMonth = m.revenuePrevMonth > 0 ? m.revenueMonth / m.revenuePrevMonth - 1 : 0;
  const r: MeetingReport = { title: '', paragraphs: [], kpis: [], problems: [], decisions: [] };

  const commercial = () => {
    r.paragraphs.push(`La prospection des 30 derniers jours a permis d'identifier ${prospects30.length} prospect(s). ${contacted} ont été contactés, ${meetings} rendez-vous ont été obtenus et ${negotiating} proposition(s) sont en cours de négociation. ${won30} contrat(s) signé(s) sur la période.`);
    if (toStudy.length) r.problems.push(`${toStudy.length} besoin(s) client attendent un devis — le plus ancien expire le ${formatDate(Math.min(...toStudy.map(o => o.expiresDay)))}.`);
    const fresh = s.prospects.filter(p => p.status === 'nouveau' && !p.pending).length;
    if (fresh > 5) r.problems.push(`${fresh} prospects n'ont jamais été contactés.`);
    if (pendingSalesActions(s) >= salesCapacity(s)) r.problems.push('L\'équipe commerciale est saturée.');
    const sales = s.employees.filter(e => e.role === 'sales').length;
    r.kpis.push({ label: 'Prospects (30 j)', value: `${prospects30.length}` }, { label: 'En négociation', value: `${negotiating}` }, { label: 'Commerciaux', value: `${sales}` });
    if (!s.campaigns.some(c => c.endDay > s.day)) r.decisions.push({ label: 'Lancer une campagne de prospection', detail: 'Ouvre le formulaire de campagne', action: { type: 'open', payload: { view: 'commercial', modal: 'campaign' } } });
    if (sales < 2 || pendingSalesActions(s) >= salesCapacity(s) - 1) r.decisions.push({ label: 'Recruter un·e commercial·e', detail: 'Campagne de recrutement 15 jours', action: { type: 'recruit', payload: { role: 'sales', level: 'confirmé' } } });
    r.decisions.push({ label: 'Augmenter le budget marketing de 1 000 €/mois', detail: 'Plus de demandes entrantes', action: { type: 'budget', payload: { key: 'marketing', delta: 1000 } } });
  };
  const finance = () => {
    const closed = s.months.length >= 2 ? s.months[s.months.length - 2] : undefined;
    const before = s.months.length >= 3 ? s.months[s.months.length - 3] : undefined;
    const dayOfMonth = dateOf(s.day).getUTCDate();
    if (dayOfMonth < 10 && closed) {
      const g = before && before.revenue > 0 ? closed.revenue / before.revenue - 1 : 0;
      r.paragraphs.push(`Le chiffre d'affaires de ${closed.label} s'est élevé à ${eur(closed.revenue)}${before && before.revenue > 0 ? ` (${g >= 0 ? '+' : ''}${pct(g)} par rapport au mois précédent)` : ''}, pour un résultat de ${eur(closed.profit)}. Ce mois-ci : ${eur(m.revenueMonth)} facturés à ce jour. Sur 12 mois : ${eur(m.revenue12)} de CA pour un résultat de ${eur(m.profit12)}.`);
    } else {
      r.paragraphs.push(`Le chiffre d'affaires du mois s'élève à ${eur(m.revenueMonth)}${m.revenuePrevMonth ? ` (${growthMonth >= 0 ? '+' : ''}${pct(growthMonth)} par rapport au mois précédent à date)` : ''}. Sur 12 mois : ${eur(m.revenue12)} de CA pour un résultat de ${eur(m.profit12)}.`);
    }
    r.paragraphs.push(`Les charges salariales représentent ${pct(payrollShare)} des dépenses. La trésorerie de ${eur(s.cash)} permet de financer environ ${Math.round(m.runwayDays)} jours d'activité au rythme actuel. Créances clients : ${eur(m.receivables)}${m.overdue ? `, dont ${eur(m.overdue)} en retard` : ''}.`);
    if (m.runwayDays < 60) r.problems.push(`Trésorerie tendue : moins de ${Math.round(m.runwayDays)} jours d'autonomie.`);
    if (m.overdue > 0) r.problems.push(`${eur(m.overdue)} de factures en retard de paiement.`);
    if (s.cash < s.cashReserve) r.problems.push(`Trésorerie sous la réserve fixée (${eur(s.cashReserve)}).`);
    r.kpis.push({ label: 'Trésorerie', value: eur(s.cash, true), tone: s.cash > 0 ? 'bon' : 'mauvais' }, { label: 'Autonomie', value: `${Math.round(m.runwayDays)} j`, tone: m.runwayDays > 90 ? 'bon' : 'mauvais' }, { label: 'Marge nette 12 m', value: pct(m.netMargin, 1), tone: m.netMargin > 0 ? 'bon' : 'mauvais' });
    if (m.runwayDays < 90) r.decisions.push({ label: 'Négocier un prêt bancaire', detail: 'Ouvre la direction financière', action: { type: 'open', payload: { view: 'finance', tab: 'prêts' } } });
    if (m.overdue > 0) r.decisions.push({ label: 'Relancer toutes les factures en retard', detail: 'Accélère les encaissements', action: { type: 'remindAll' } });
    if (m.runwayDays < 45) r.decisions.push({ label: 'Lancer un plan de réduction des coûts', detail: 'Budgets −40 %, frais −12 %', action: { type: 'costPlan' } });
    r.decisions.push({ label: 'Reporter les investissements (budgets R&D et IT à 0)', detail: 'Préserve la trésorerie', action: { type: 'freezeBudgets' } });
  };
  const hr = () => {
    r.paragraphs.push(`L'entreprise compte ${s.employees.length} personne(s), dont ${s.employees.filter(e => e.status === 'arrivée').length} en cours d'arrivée. Le taux d'occupation des équipes de production est de ${pct(occupation)}. Satisfaction moyenne : ${Math.round(avgSat)}/100.`);
    const demand: Record<string, number> = {};
    for (const p of active) for (const [role, w] of Object.entries(p.work)) if (w.total - w.done > 0 && !s.employees.some(e => e.role === role && p.assigned.includes(e.id))) demand[role] = (demand[role] ?? 0) + 1;
    const top = Object.entries(demand).sort((a, b) => b[1] - a[1])[0];
    if (top) { r.paragraphs.push(`Les opérations signalent un besoin en ${roleName(top[0])} sur ${top[1]} projet(s).`); r.decisions.push({ label: `Recruter des ${roleName(top[0])}`, detail: 'Campagne de recrutement', action: { type: 'recruit', payload: { role: top[0], level: 'confirmé' } } }); }
    if (tired.length) r.problems.push(`${tired.length} salarié(s) en fatigue élevée : ${tired.slice(0, 3).map(e => e.firstName).join(', ')}${tired.length > 3 ? '…' : ''}.`);
    if (unhappy.length) r.problems.push(`${unhappy.length} salarié(s) insatisfait(s), risque de démission.`);
    if (s.employees.length >= m.capacity) r.problems.push('Tous les postes de travail sont occupés.');
    r.kpis.push({ label: 'Effectif', value: `${s.employees.length}` }, { label: 'Occupation', value: pct(occupation) }, { label: 'Satisfaction', value: `${Math.round(avgSat)}`, tone: avgSat >= 55 ? 'bon' : 'mauvais' });
    if (tired.length) r.decisions.push({ label: 'Envoyer les salariés épuisés en congés (5 j)', detail: 'Récupération rapide', action: { type: 'restTired' } });
    if (unhappy.length) r.decisions.push({ label: 'Verser une prime collective (500 €)', detail: 'Motivation et satisfaction en hausse', action: { type: 'collectiveBonus', payload: 500 } });
    r.decisions.push({ label: 'Organiser un séminaire d\'équipe', detail: 'Motivation +10', action: { type: 'seminar' } });
    void hrCapacity;
  };
  const projects = () => {
    r.paragraphs.push(`${active.length} projet(s) en cours. ${late.length ? `${late.length} présentent un risque de retard.` : 'Aucun retard signalé.'}`);
    for (const p of late.slice(0, 3)) {
      const plan = planDay(s, p);
      const delay = plan.etaDay >= 99999 ? 'aucune équipe affectée' : `${Math.max(0, plan.etaDay - p.dueDay)} jour(s) de retard prévu(s)`;
      const q = Math.round(estimatedQuality(p, plan));
      r.paragraphs.push(`${p.name} : ${Math.round(progress(p) * 100)} % réalisé, ${delay}${q ? `, qualité estimée ${q}/100` : ''}.`);
      r.decisions.push({ label: `Accélérer « ${p.name.split(' — ')[0]} »`, detail: 'Passe le projet en rythme accéléré', action: { type: 'pace', payload: { id: p.id, pace: 'accéléré' } } });
    }
    if (unstaffed.length) r.problems.push(`${unstaffed.length} projet(s) sans équipe : ${unstaffed.slice(0, 2).map(p => p.name.split(' — ')[0]).join(', ')}.`);
    const avgQ = s.projects.filter(p => p.quality !== undefined).slice(-10);
    r.kpis.push({ label: 'Projets actifs', value: `${active.length}` }, { label: 'En risque', value: `${late.length}`, tone: late.length ? 'mauvais' : 'bon' }, { label: 'Qualité moyenne', value: avgQ.length ? `${Math.round(avgQ.reduce((a, p) => a + (p.quality ?? 0), 0) / avgQ.length)}` : '—' });
    if (late.length || unstaffed.length) r.decisions.push({ label: 'Ouvrir le pilotage des projets', detail: 'Affecter les équipes', action: { type: 'open', payload: { view: 'operations' } } });
    const bottleneck = Object.entries(active.reduce((acc, p) => { for (const [role, w] of Object.entries(p.work)) acc[role] = (acc[role] ?? 0) + Math.max(0, w.total - w.done); return acc; }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1])[0];
    if (bottleneck && bottleneck[1] > 0) r.decisions.push({ label: `Recruter deux ${roleName(bottleneck[0])}`, detail: `${Math.round(bottleneck[1])} unités restantes sur ce métier`, action: { type: 'recruit', payload: { role: bottleneck[0], level: 'confirmé', positions: 2 } } });
  };
  switch (type) {
    case 'commerciale': r.title = 'Réunion commerciale'; commercial(); break;
    case 'financière': r.title = 'Réunion financière'; finance(); break;
    case 'rh': r.title = 'Réunion RH'; hr(); break;
    case 'projet': r.title = 'Réunion de projets'; projects(); break;
    case 'crise': r.title = 'Réunion de crise'; finance(); projects(); r.decisions.unshift({ label: 'Plan de réduction des coûts', detail: 'Mesure d\'urgence', action: { type: 'costPlan' } }); break;
    case 'stratégique': r.title = 'Réunion stratégique';
      r.paragraphs.push(`Valorisation estimée : ${eur(m.valuation, true)}. Croissance trimestrielle : ${pct(m.growth)}. Réputation ${Math.round(s.reputation)}/100. ${s.subsidiaries.length ? `${s.subsidiaries.length} filiale(s).` : ''}`);
      r.kpis.push({ label: 'Valorisation', value: eur(m.valuation, true) }, { label: 'CA 12 mois', value: eur(m.revenue12, true) }, { label: 'Croissance', value: pct(m.growth), tone: m.growth >= 0 ? 'bon' : 'mauvais' });
      r.decisions.push({ label: 'Ouvrir le menu stratégique', detail: 'Expansion, R&D, acquisitions', action: { type: 'open', payload: { view: 'strategy' } } });
      r.decisions.push({ label: 'Fixer un objectif annuel de CA (+30 %)', detail: 'Mobilise les équipes', action: { type: 'objective', payload: { period: 'année', metric: 'ca', target: Math.max(50000, Math.round(m.revenue12 * 1.3 / 1000) * 1000) } } });
      break;
    default: r.title = 'Réunion générale'; commercial(); finance(); hr(); projects();
      r.decisions = r.decisions.slice(0, 6);
  }
  return r;
}

export function holdMeeting(s: GameState, type: MeetingType): ActionResult & { report?: MeetingReport } {
  const cd = s.meetingCooldowns[type] ?? -99;
  const report = buildReport(s, type);
  if (s.day - cd >= 5) {
    s.meetingCooldowns[type] = s.day;
    const info = MEETING_TYPES.find(x => x.id === type)!;
    for (const e of s.employees) {
      const dept = ALL_ROLES[e.role]?.dept;
      if (info.dept === 'all' || dept === info.dept || (info.dept === 'operations' && ALL_ROLES[e.role]?.production)) e.motivation = clamp(e.motivation + (type === 'crise' ? 4 : 2), 0, 100);
    }
    s.meetings.unshift({ day: s.day, type, summary: [...report.paragraphs, ...report.problems.map(p => '⚠ ' + p)].join(' ') });
    if (s.meetings.length > 60) s.meetings.length = 60;
  }
  return { ok: true, report };
}
