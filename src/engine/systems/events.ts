import { companyById, employeeById, invoiceById, projectById } from '../lookup';
// Événements aléatoires contextualisés, avec choix et conséquences.
import type { GameState, PendingEvent } from '../types';
import { book, chance, clamp, eur, isWorkday, notify, pick, randInt, randRange, round, uid } from '../core';
import { DIFFICULTY_INFO } from '../data/world';
import { roleName } from '../data/sectors';
import { metrics } from './finance';
import { addRandomTalent, fullName, resignEmployee } from './hr';
import { isActive, randomIssue, releaseTeam } from './projects';
import { addReputation } from './progression';
import { createOpportunity } from './commercial';
import { resolveWealthEvent } from './wealth';
import { makeCompany, makeNeed, pickClientSector } from '../generators';

interface EventDef {
  id: string; weight: (s: GameState) => number;
  create: (s: GameState) => Omit<PendingEvent, 'id' | 'day' | 'defId'> | null; // null = rien
  resolve?: (s: GameState, ev: PendingEvent, choice: number) => string;
}

const active = (s: GameState) => s.employees.filter(e => !e.isFounder && e.status === 'actif');

export const EVENTS: EventDef[] = [
  {
    id: 'big_prospect', weight: s => 0.6 + s.reputation / 60,
    create: s => {
      const size = s.tier >= 2 ? pick(s, ['ETI', 'GE'] as const) : s.tier >= 1 ? 'ETI' : 'PME';
      const company = makeCompany(s, pickClientSector(s, 'tous'), size, 'national');
      const need = makeNeed(s, company);
      if (!need) return null;
      return { title: 'Un prospect important vous contacte', text: `${company.name} (${size}, ${company.headcount.toLocaleString('fr-FR')} salariés) a entendu parler de vous et souhaite vous rencontrer pour « ${need.name} » (budget estimé ${eur(need.budget, true)}).`, params: { companyId: company.id, need }, choices: [{ label: 'Organiser un rendez-vous', detail: 'Une opportunité est créée' }, { label: 'Décliner poliment', detail: 'Aucun effet' }], tone: 'positif' };
    },
    resolve: (s, ev, c) => {
      if (c !== 0) return 'Vous déclinez.';
      const company = companyById(s, ev.params.companyId)!;
      const o = createOpportunity(s, company, ev.params.need, 'entrant');
      return `Opportunité créée avec ${company.name}. Préparez votre devis (${o.need.name}).`;
    },
  },
  {
    id: 'competitor_price', weight: s => 0.7,
    create: s => ({ title: 'Un concurrent casse ses prix', text: 'Un concurrent direct annonce une baisse de 15 % de ses tarifs. Vos clients et prospects risquent d\'être tentés.', params: {}, choices: [{ label: 'Aligner nos prix (veille concurrentielle)', detail: 'Coût 3 000 €, acceptation des devis +6 % pendant 90 jours' }, { label: 'Miser sur la qualité', detail: 'Concurrence renforcée pendant 60 jours' }], tone: 'négatif' }),
    resolve: (s, _e, c) => {
      if (c === 0) { book(s, -3000, 'Marketing', 'Riposte tarifaire'); s.market.competitorIntelUntil = s.day + 90; return 'Vous ajustez vos argumentaires commerciaux.'; }
      s.market.competition = Math.min(1.4, s.market.competition + 0.1); return 'La concurrence s\'intensifie.';
    },
  },
  {
    id: 'it_outage', weight: s => 0.8 - s.it.security * 0.15 - s.it.servers * 0.1 - (s.employees.some(e => e.role === 'it') ? 0.3 : 0),
    create: s => ({ title: 'Panne informatique', text: `Une panne ${s.it.servers ? 'des serveurs' : 'du réseau'} paralyse le travail. Sans intervention, la productivité chute pendant plusieurs jours.`, params: {}, choices: [{ label: 'Intervention d\'urgence', detail: `Coût ${eur(1500 + s.employees.length * 120)}, 1 jour de perturbation` }, { label: 'Attendre la réparation', detail: 'Productivité −45 % pendant 4 jours' }], tone: 'négatif' }),
    resolve: (s, _e, c) => {
      if (c === 0) { book(s, -(1500 + s.employees.length * 120), 'Entretien', 'Intervention informatique d\'urgence'); s.it.incidentUntil = s.day + 1; return 'Le prestataire rétablit le système en une journée.'; }
      s.it.incidentUntil = s.day + 4; return 'L\'équipe travaille en mode dégradé.';
    },
  },
  {
    id: 'cyberattack', weight: s => s.employees.length > 8 ? Math.max(0.05, 0.4 - s.it.security * 0.13) : 0,
    create: s => ({ title: 'Cyberattaque', text: 'Un rançongiciel a chiffré une partie des postes. Les données clients sont peut-être exposées.', params: {}, choices: [{ label: 'Faire appel à des experts', detail: `Coût ${eur(8000 + s.employees.length * 300)}, réputation −2` }, { label: 'Restaurer nous-mêmes', detail: 'Productivité −45 % pendant 8 jours, réputation −5' }], tone: 'négatif' }),
    resolve: (s, _e, c) => {
      if (c === 0) { book(s, -(8000 + s.employees.length * 300), 'Entretien', 'Réponse à incident cyber'); s.it.incidentUntil = s.day + 2; addReputation(s, -2); return 'Crise contenue.'; }
      s.it.incidentUntil = s.day + 8; addReputation(s, -5); return 'La reprise est longue et des clients s\'inquiètent.';
    },
  },
  {
    id: 'supplier_price', weight: s => 0.5,
    create: s => ({ title: 'Hausse des tarifs fournisseurs', text: 'Vos principaux fournisseurs (énergie, matériel, logiciels) augmentent leurs prix de 4 %.', params: {}, choices: [{ label: 'Accepter', detail: 'Coûts +4 %' }, { label: 'Renégocier (temps du dirigeant)', detail: '50 % de chances de limiter la hausse à 1 %' }], tone: 'négatif' }),
    resolve: (s, _e, c) => {
      const inc = c === 1 && chance(s, 0.5) ? 0.01 : 0.04;
      s.market.costIndex = round(s.market.costIndex * (1 + inc), 0.001);
      return `Indice des coûts +${inc * 100} %.`;
    },
  },
  {
    id: 'late_payer', weight: s => s.invoices.some(i => i.status === 'en retard') ? 0.8 : 0,
    create: s => {
      const inv = s.invoices.find(i => i.status === 'en retard')!;
      return { title: 'Facture en souffrance', text: `${companyById(s, inv.companyId)?.name} tarde à régler ${eur(inv.amount - inv.paidAmount)} (« ${inv.label} »).`, params: { invoiceId: inv.id }, choices: [{ label: 'Relance ferme', detail: 'Accélère le paiement, satisfaction client −3' }, { label: 'Proposer un échéancier', detail: 'Paiement garanti mais étalé' }], tone: 'neutre' };
    },
    resolve: (s, ev, c) => {
      const inv = invoiceById(s, ev.params.invoiceId); if (!inv) return '';
      const client = companyById(s, inv.companyId)!;
      if (c === 0) { inv.expectedPayDay = inv.expectedPayDay >= 99999 ? (chance(s, 0.5) ? s.day + randInt(s, 5, 15) : 99999) : s.day + randInt(s, 2, 6); client.satisfaction = Math.max(0, client.satisfaction - 3); return 'Relance envoyée.'; }
      inv.expectedPayDay = s.day + randInt(s, 20, 40); return 'Échéancier accepté.';
    },
  },
  {
    id: 'star_candidate', weight: s => 0.5 + s.reputation / 120,
    create: s => {
      const c = addRandomTalent(s);
      return { title: 'Candidature spontanée remarquable', text: `${c.firstName} ${c.lastName}, ${roleName(c.role)} senior (${c.experience} ans d'expérience, compétence ${c.skill}/100), souhaite vous rejoindre. Prétentions : ${eur(c.expectedSalary)}.`, params: { candidateId: c.id }, choices: [{ label: 'Voir la candidature (RH)', detail: 'Le candidat est déjà évalué' }, { label: 'Ignorer', detail: '' }], tone: 'positif' };
    },
    resolve: (s, ev, c) => { if (c === 1) { const x = s.candidates.find(k => k.id === ev.params.candidateId); if (x) x.status = 'refusé'; return 'Candidature ignorée.'; } return 'La candidature vous attend dans le module RH.'; },
  },
  {
    id: 'sick_wave', weight: s => active(s).length >= 4 ? 0.4 : 0,
    create: s => ({ title: 'Épidémie de grippe', text: 'Une vague de grippe touche l\'entreprise.', params: {}, choices: [{ label: 'Encourager le télétravail et le repos', detail: 'Moins d\'absents, productivité un peu réduite' }, { label: 'Ne rien changer', detail: 'Plusieurs arrêts maladie' }], tone: 'négatif' }),
    resolve: (s, _e, c) => {
      const staff = active(s); const n = c === 0 ? Math.ceil(staff.length * 0.1) : Math.ceil(staff.length * 0.3);
      for (let i = 0; i < n; i++) { const e = pick(s, staff); e.status = 'malade'; e.statusUntil = s.day + randInt(s, 3, 7); }
      return `${n} salarié(s) en arrêt maladie.`;
    },
  },
  {
    id: 'cancel_contract', weight: s => s.projects.some(p => isActive(p) && !p.recurring && (companyById(s, p.companyId)?.loyalty ?? 50) < 40) ? 0.25 * DIFFICULTY_INFO[s.company.difficulty].events : 0,
    create: s => {
      const p = s.projects.find(p => isActive(p) && !p.recurring)!;
      const c = companyById(s, p.companyId)!;
      return { title: 'Un client veut annuler', text: `${c.name} traverse des difficultés et souhaite annuler « ${p.name} ».`, params: { projectId: p.id }, choices: [{ label: 'Proposer une remise de 10 %', detail: '60 % de chances de maintenir le projet' }, { label: 'Accepter l\'annulation', detail: 'Le client paie le travail réalisé' }], tone: 'négatif' };
    },
    resolve: (s, ev, c) => {
      const p = projectById(s, ev.params.projectId); if (!p || !isActive(p)) return '';
      if (c === 0 && chance(s, 0.6)) { p.contractAmount = round(p.contractAmount * 0.9); return 'Le client maintient le projet avec la remise.'; }
      const done = Object.values(p.work).reduce((a, w) => a + w.done, 0) / Math.max(1, Object.values(p.work).reduce((a, w) => a + w.total, 0));
      const already = s.invoices.filter(i => i.projectId === p.id).reduce((a, i) => a + i.amount, 0);
      const due = Math.max(0, round(p.contractAmount * done - already));
      if (due > 0) s.invoices.push({ id: uid(s, 'f'), companyId: p.companyId, projectId: p.id, label: `Indemnité d'annulation — ${p.name}`, amount: due, issuedDay: s.day, dueDay: s.day + 30, expectedPayDay: s.day + 40, paidAmount: 0, status: 'émise', reminders: 0 });
      if (due > 0) { const m = s.months[s.months.length - 1]; m.revenue += due; s.stats.totalRevenue += due; }
      p.status = 'annulé'; releaseTeam(s, p);
      return `Projet annulé. ${eur(due)} facturés pour le travail réalisé.`;
    },
  },
  {
    id: 'tech_problem', weight: s => s.projects.some(p => isActive(p) && p.assigned.length) ? 0.9 : 0,
    create: s => {
      const p = randomIssue(s); if (!p) return null;
      const issue = p.issues[p.issues.length - 1];
      return { title: 'Problème sur un projet', text: `« ${p.name} » : ${issue.label}. La progression est ralentie (−${Math.round(issue.speedMalus * 100)} %) pendant ${issue.untilDay - s.day} jours.`, params: { projectId: p.id, issueId: issue.id }, choices: [{ label: 'Mobiliser un expert externe', detail: `Coût ${eur(Math.max(1500, round(p.contractAmount * 0.03, 100)))}, problème résolu` }, { label: 'Gérer en interne', detail: 'Le ralentissement persiste' }], tone: 'négatif' };
    },
    resolve: (s, ev, c) => {
      const p = projectById(s, ev.params.projectId); if (!p) return '';
      if (c === 0) { const cost = Math.max(1500, round(p.contractAmount * 0.03, 100)); book(s, -cost, 'Sous-traitance', `Expertise externe ${p.name}`); p.costs.subcontract += cost; p.issues = p.issues.filter(i => i.id !== ev.params.issueId); return 'L\'expert débloque la situation.'; }
      return 'L\'équipe s\'en occupe.';
    },
  },
  {
    id: 'big_tender', weight: s => s.tier >= 1 ? 0.35 : 0,
    create: s => {
      const company = makeCompany(s, 'public', s.tier >= 2 ? 'ADMIN' : 'PME', 'région');
      const need = makeNeed(s, company);
      if (!need || need.recurring) return null;
      need.budget = round(need.budget * 1.5, 1000); need.work = Math.round(need.work * 1.4); need.strategic = 3;
      const o = createOpportunity(s, company, need, 'appel d\'offres', undefined, true);
      return { title: 'Grand appel d\'offres publié', text: `${company.name} lance un appel d'offres : « ${need.name} » (~${eur(need.budget, true)}). Réponse attendue sous 12 jours.`, params: { oppId: o.id }, choices: [{ label: 'Étudier l\'appel d\'offres', detail: 'Disponible dans la direction commerciale' }], tone: 'positif' };
    },
  },
  {
    id: 'partnership', weight: s => 0.3 + s.reputation / 200,
    create: s => ({ title: 'Proposition de partenariat', text: 'Une entreprise complémentaire propose un partenariat d\'apport d\'affaires : elle vous enverra des clients en échange d\'une commission.', params: {}, choices: [{ label: 'Accepter', detail: '2 à 4 prospects chauds dans les prochaines semaines, commission 5 %' }, { label: 'Refuser', detail: '' }], tone: 'positif' }),
    resolve: (s, _e, c) => {
      if (c === 1) return 'Partenariat décliné.';
      const n = randInt(s, 2, 4);
      for (let i = 0; i < n; i++) {
        const company = makeCompany(s, pickClientSector(s, 'tous'), pick(s, s.tier >= 1 ? ['PME', 'ETI'] as const : ['TPE', 'PME'] as const), 'national');
        s.prospects.push({ id: uid(s, 'pr'), companyId: company.id, status: 'contacté', interest: randInt(s, 55, 80), quality: 'premium', source: 'partenariat', createdDay: s.day, lastContactDay: s.day, log: [{ day: s.day, text: 'Apporté par un partenaire' }] });
      }
      book(s, -round(500 + s.tier * 500), 'Marketing', 'Frais de partenariat');
      return `${n} prospects qualifiés ajoutés au pipeline.`;
    },
  },
  {
    id: 'crisis', weight: s => s.day > 200 && s.market.crisisUntil < s.day ? 0.15 * DIFFICULTY_INFO[s.company.difficulty].events : 0,
    create: s => ({ title: 'Crise économique', text: 'Le ralentissement économique fait chuter la demande : les clients réduisent leurs budgets et paient plus tard.', params: {}, choices: [{ label: 'Lancer un plan d\'économies', detail: 'Charges fixes −12 % pendant 4 mois, motivation −5' }, { label: 'Investir à contre-cycle', detail: 'Marketing +2 000 €/mois, demande moins affectée' }], tone: 'négatif' }),
    resolve: (s, _e, c) => {
      s.market.crisisUntil = s.day + randInt(s, 90, 180); s.market.demand = 0.72;
      if (c === 0) { s.costPlanUntil = s.day + 120; for (const e of s.employees) e.motivation = clamp(e.motivation - 5, 0, 100); return 'Plan d\'économies engagé.'; }
      s.budgets.marketing += 2000; s.market.demand = 0.82; return 'Vous maintenez votre visibilité.';
    },
  },
  {
    id: 'regulation', weight: s => 0.25,
    create: s => ({ title: 'Nouvelle réglementation', text: 'Une nouvelle norme impose des mises en conformité dans votre secteur.', params: {}, choices: [{ label: 'Se conformer immédiatement', detail: `Coût ${eur(2000 + s.employees.length * 250)}, réputation +2` }, { label: 'Reporter', detail: 'Risque d\'amende de 3 % du CA annuel' }], tone: 'négatif' }),
    resolve: (s, _e, c) => {
      if (c === 0) { book(s, -(2000 + s.employees.length * 250), 'Impôts et taxes', 'Mise en conformité réglementaire'); addReputation(s, 2); return 'Vous êtes en conformité.'; }
      if (chance(s, 0.4)) { const fine = round(Math.max(1500, metrics(s, true).revenue12 * 0.03)); book(s, -fine, 'Pénalités', 'Amende réglementaire'); addReputation(s, -3); return `Contrôle : amende de ${eur(fine)}.`; }
      return 'Pas de contrôle… pour l\'instant.';
    },
  },
  {
    id: 'new_tech', weight: s => 0.3,
    create: s => ({ title: 'Nouvelle technologie', text: 'Une nouvelle génération d\'outils promet des gains de productivité importants dans votre métier.', params: {}, choices: [{ label: 'Investir maintenant', detail: `Coût ${eur(3000 + s.employees.length * 600)}, productivité +3 %` }, { label: 'Attendre', detail: 'Rien ne change' }], tone: 'positif' }),
    resolve: (s, _e, c) => {
      if (c === 1) return 'Vous attendez que la technologie mûrisse.';
      book(s, -(3000 + s.employees.length * 600), 'Logiciels', 'Adoption d\'une nouvelle technologie'); s.techBonus.speed += 0.03; return 'Les équipes adoptent les nouveaux outils.';
    },
  },
  {
    id: 'press', weight: s => s.stats.projectsDelivered > 2 ? 0.25 : 0,
    create: s => {
      const good = s.stats.avgSatisfaction >= 60;
      return { title: good ? 'Article élogieux' : 'Article critique', text: good ? 'La presse économique régionale publie un portrait flatteur de votre entreprise.' : 'Un article relaie les critiques de clients mécontents.', params: { good }, choices: [{ label: good ? 'Relayer sur nos réseaux' : 'Publier une réponse', detail: good ? 'Réputation +3' : 'Réputation −1 au lieu de −4' }, { label: 'Ne rien faire', detail: good ? 'Réputation +1' : 'Réputation −4' }], tone: good ? 'positif' : 'négatif' };
    },
    resolve: (s, ev, c) => { const g = ev.params.good; addReputation(s, g ? (c === 0 ? 3 : 1) : (c === 0 ? -1 : -4)); return 'Réputation mise à jour.'; },
  },
  {
    id: 'subsidy', weight: s => s.tier <= 2 ? 0.2 : 0,
    create: s => ({ title: 'Aide à l\'innovation', text: 'Une aide publique à l\'innovation et à l\'embauche est ouverte. Le dossier demande du temps.', params: {}, choices: [{ label: 'Déposer un dossier', detail: '55 % de chances d\'obtenir une subvention' }, { label: 'Passer', detail: '' }], tone: 'positif' }),
    resolve: (s, _e, c) => {
      if (c === 1) return '';
      if (chance(s, 0.55)) { const amt = round(5000 + s.employees.length * 1500, 500); book(s, amt, 'Autres recettes', 'Subvention innovation'); return `Subvention obtenue : ${eur(amt)}.`; }
      return 'Dossier refusé.';
    },
  },
  {
    id: 'team_conflict', weight: s => active(s).length >= 5 ? 0.3 : 0,
    create: s => ({ title: 'Tensions dans l\'équipe', text: 'Des tensions apparaissent entre deux équipes sur la répartition de la charge de travail.', params: {}, choices: [{ label: 'Médiation et séminaire', detail: `Coût ${eur(active(s).length * 150)}, motivation +5` }, { label: 'Laisser faire', detail: 'Motivation −6' }], tone: 'négatif' }),
    resolve: (s, _e, c) => {
      if (c === 0) { book(s, -active(s).length * 150, 'Formation', 'Médiation d\'équipe'); for (const e of s.employees) e.motivation = clamp(e.motivation + 5, 0, 100); return 'Le climat s\'apaise.'; }
      for (const e of s.employees) e.motivation = clamp(e.motivation - 6, 0, 100); return 'Le climat se dégrade.';
    },
  },
  {
    id: 'poaching', weight: s => s.employees.some(e => !e.isFounder && e.skill > 72) ? 0.3 : 0,
    create: s => {
      const e = s.employees.filter(x => !x.isFounder && x.skill > 72).sort((a, b) => b.skill - a.skill)[0];
      return { title: 'Tentative de débauchage', text: `Un concurrent propose à ${fullName(e)} (${roleName(e.role)}, compétence ${Math.round(e.skill)}) un salaire supérieur de 20 %.`, params: { employeeId: e.id }, choices: [{ label: 'Augmenter de 12 %', detail: 'Il reste très probablement' }, { label: 'Ne pas surenchérir', detail: '50 % de risque de départ' }], tone: 'négatif' };
    },
    resolve: (s, ev, c) => {
      const e = employeeById(s, ev.params.employeeId); if (!e) return '';
      if (c === 0) { e.salary = round(e.salary * 1.12, 100); e.satisfaction = clamp(e.satisfaction + 15, 0, 100); e.lastRaiseDay = s.day; return `${e.firstName} reste.`; }
      if (chance(s, 0.5)) { resignEmployee(s, e.id); notify(s, `${fullName(e)} rejoint un concurrent.`, 'danger', 'rh'); return `${e.firstName} part chez le concurrent.`; }
      return `${e.firstName} décide de rester.`;
    },
  },
];

const EVENT_MAP = Object.fromEntries(EVENTS.map(e => [e.id, e]));

export function rollEvents(s: GameState) {
  if (!isWorkday(s.day) || s.day < 12) return;
  if (s.pendingEvents.length >= 2) return;
  const diff = DIFFICULTY_INFO[s.company.difficulty];
  if (!chance(s, 0.06 * Math.min(1.4, diff.events))) return;
  const pool = EVENTS.map(e => [e, Math.max(0, e.weight(s))] as [EventDef, number]).filter(([, w]) => w > 0);
  if (!pool.length) return;
  const total = pool.reduce((a, [, w]) => a + w, 0);
  let r = randRange(s, 0, total);
  let def = pool[0][0];
  for (const [e, w] of pool) { r -= w; if (r <= 0) { def = e; break; } }
  const ev = def.create(s);
  if (!ev) return;
  s.pendingEvents.push({ ...ev, id: uid(s, 'ev'), day: s.day, defId: def.id });
}

export function resolveEvent(s: GameState, eventId: string, choice: number): string {
  const ev = s.pendingEvents.find(e => e.id === eventId);
  if (!ev) return '';
  s.pendingEvents = s.pendingEvents.filter(e => e.id !== eventId);
  if (ev.defId === 'resignation') {
    const e = employeeById(s, ev.params.employeeId);
    if (!e) return '';
    if (choice === 0 && chance(s, 0.7)) {
      e.salary = round(e.salary * 1.15, 100); e.satisfaction = 65; e.motivation = clamp(e.motivation + 10, 0, 100); e.lastRaiseDay = s.day;
      e.history.push({ day: s.day, text: 'Contre-proposition acceptée (+15 %)' });
      return `${e.firstName} accepte de rester.`;
    }
    resignEmployee(s, e.id);
    notify(s, `${fullName(e)} a quitté l'entreprise.`, 'alerte', 'rh');
    return `${e.firstName} quitte l'entreprise.`;
  }
  if (ev.defId === 'opa' || ev.defId === 'board_vote') {
    const msg = resolveWealthEvent(s, ev.defId, ev.params, choice);
    if (msg) notify(s, `${ev.title} — ${msg}`, 'info', 'finance');
    return msg;
  }
  const def = EVENT_MAP[ev.defId];
  const msg = def?.resolve ? def.resolve(s, ev, choice) : '';
  if (msg) notify(s, `${ev.title} — ${msg}`, ev.tone === 'négatif' ? 'alerte' : 'info');
  return msg;
}
