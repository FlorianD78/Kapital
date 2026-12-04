import { projectById, employeeById } from '../lookup';
// Ressources humaines : recrutement, salariés, formation, fatigue, satisfaction.
import type { ActionResult, Employee, GameState, Level, RecruitCampaign } from '../types';
import { addWorkdays, book, chance, clamp, eur, isWorkday, notify, pick, poisson, randInt, randRange, round, uid, weighted } from '../core';
import { ALL_ROLES, SECTOR_MAP, roleName } from '../data/sectors';
import { CHANNELS, LEVEL_INFO, TRAININGS } from '../data/world';
import { EMPLOYER_CHARGES, deskCapacity } from './finance';
import { employeeFromCandidate, makeCandidate, marketSalary } from '../generators';
import { isActive, paceFactors, releaseTeam } from './projects';
import { can, gateMessage } from './progression';
import { handleResignation } from './social';
import { siteSatisfaction } from './agencies';

const LEVELS: Level[] = ['junior', 'confirmé', 'senior', 'expert'];

export const staffOf = (s: GameState, role: string) => s.employees.filter(e => e.role === role && e.status !== 'arrivée');
export const fullName = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`;

export function hrCapacity(s: GameState) { return 2 + staffOf(s, 'hr').length * 2 + (s.employees.some(e => e.role === 'hr' && e.isHead) ? 1 : 0); }

export function arrivingCount(s: GameState) { return s.employees.filter(e => e.status === 'arrivée').length; }

// ── Recrutement ──
export function recruitmentCost(s: GameState, channel: RecruitCampaign['channel'], days: number) {
  const ch = CHANNELS[channel];
  return round(ch.fixed * (0.6 + days / 25), 100);
}

export function startRecruitment(s: GameState, role: string, level: Level, positions: number, channel: RecruitCampaign['channel'], days: number, opts: { siteId?: string; international?: boolean } = {}): ActionResult {
  if (!ALL_ROLES[role]) return { ok: false, error: 'Métier inconnu.' };
  if (opts.international && !s.internationalUnlocked) return { ok: false, error: 'Le recrutement international nécessite l\'expansion internationale.' };
  if (opts.siteId && !s.sites.some(x => x.id === opts.siteId)) return { ok: false, error: 'Agence introuvable.' };
  const site = opts.siteId ? s.sites.find(x => x.id === opts.siteId) : undefined;
  if (site?.directorId) {
    // un directeur d'agence mène ses propres campagnes (2 à la fois), hors capacité du service RH du siège
    const mine = s.recruitments.filter(r => r.endDay >= s.day && r.siteId === site.id).length;
    if (mine >= 2) return { ok: false, error: `L'agence de ${site.city} mène déjà 2 campagnes.` };
  } else {
    const active = s.recruitments.filter(r => r.endDay >= s.day && !(r.siteId && s.sites.find(x => x.id === r.siteId)?.directorId)).length;
    if (active >= hrCapacity(s)) return { ok: false, error: `Capacité RH saturée (${active} campagne(s) en cours). Recrutez un·e chargé·e RH pour en mener davantage.` };
  }
  const cost = round(recruitmentCost(s, channel, days) * (opts.international ? 1.6 : 1), 100);
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  if (cost) book(s, -cost, 'Recrutement', `Campagne de recrutement ${roleName(role)}`);
  const c: RecruitCampaign = { id: uid(s, 'rc'), role, level, positions: clamp(positions, 1, 20), channel, startDay: s.day, endDay: s.day + days, cost, candidatesFound: 0, hired: 0, siteId: opts.siteId, international: opts.international || undefined };
  s.recruitments.push(c);
  return { ok: true, id: c.id, message: `Recrutement lancé : ${positions} poste(s) de ${roleName(role)} (${LEVEL_INFO[level].label}) pendant ${days} jours${site ? ` pour l'agence de ${site.city}` : ''}${opts.international ? ', vivier international' : ''}.` };
}

function recruitmentTick(s: GameState) {
  const hr = staffOf(s, 'hr').length;
  for (const r of s.recruitments) {
    if (r.endDay < s.day) continue;
    const ch = CHANNELS[r.channel];
    const lambda = (r.international ? 1.5 : 1) * ch.rate * (1 + 0.4 * hr) * Math.sqrt(r.positions) * (0.75 + s.reputation / 200) * (s.priority === 'croissance' ? 1.1 : 1) * (isWorkday(s.day) ? 1.25 : 0.4);
    const n = poisson(s, lambda * (r.level === 'expert' ? 0.5 : r.level === 'senior' ? 0.75 : 1));
    for (let i = 0; i < n; i++) {
      const idx = LEVELS.indexOf(r.level);
      const level = weighted(s, [[LEVELS[Math.max(0, idx - 1)], 0.2], [r.level, 0.7], [LEVELS[Math.min(3, idx + 1)], 0.1]] as [Level, number][]);
      const cand = makeCandidate(s, r.id, r.role, level, ch.qualityBonus + hr * 2 + (r.international ? 8 : 0), s.day + randInt(s, 10, 25));
      // vivier international : plus de profils et de meilleurs niveaux, mais préavis, relocalisation et prétentions plus élevés
      if (r.international) { cand.international = true; cand.noticeDays += 20; cand.expectedSalary = round(cand.expectedSalary * 1.06, 500); }
      s.candidates.push(cand);
      r.candidatesFound++;
    }
    if (r.endDay === s.day) notify(s, `Campagne de recrutement ${roleName(r.role)} terminée : ${r.candidatesFound} candidature(s) reçue(s).`, 'info', 'rh', { view: 'rh' });
  }
  for (const c of s.candidates) {
    if (c.status === 'entretien' && c.interviewDay !== undefined && s.day >= c.interviewDay) {
      c.interviewed = true; c.status = 'disponible';
      notify(s, `Entretien réalisé avec ${fullName(c)} (${roleName(c.role)}) : compétence évaluée à ${c.skill}/100.`, 'info', 'rh', { view: 'rh' });
    }
    if (c.status === 'offre' && c.offer && s.day >= c.offer.responseDay) resolveOffer(s, c.id);
    if ((c.status === 'disponible' || c.status === 'entretien') && s.day > c.expiresDay) c.status = 'parti';
  }
  s.candidates = s.candidates.filter(c => c.status !== 'parti' && c.status !== 'refusé' || s.day - c.expiresDay < 3);
}

export function interviewCandidate(s: GameState, id: string): ActionResult {
  const c = s.candidates.find(x => x.id === id);
  if (!c || c.status !== 'disponible') return { ok: false, error: 'Candidat indisponible.' };
  if (c.interviewed) return { ok: false, error: 'Entretien déjà réalisé.' };
  const pending = s.candidates.filter(x => x.status === 'entretien').length;
  if (pending >= hrCapacity(s) * 3) return { ok: false, error: 'Trop d\'entretiens planifiés : l\'équipe RH est saturée.' };
  c.status = 'entretien'; c.interviewDay = addWorkdays(s.day, staffOf(s, 'hr').length ? 1 : 2);
  c.expiresDay = Math.max(c.expiresDay, c.interviewDay + 5);
  return { ok: true, message: `Entretien planifié avec ${fullName(c)}.` };
}

export function offerCandidate(s: GameState, id: string, salary: number): ActionResult {
  const c = s.candidates.find(x => x.id === id);
  if (!c || c.status !== 'disponible') return { ok: false, error: 'Candidat indisponible.' };
  const cap = deskCapacity(s);
  if (s.employees.length + s.candidates.filter(x => x.status === 'offre').length >= cap)
    return { ok: false, error: `Plus de poste de travail disponible (${cap} places). Ajoutez des bureaux, activez le télétravail ou déménagez.` };
  salary = round(salary, 100);
  c.offer = { salary, responseDay: addWorkdays(s.day, randInt(s, 1, 3)) }; c.status = 'offre';
  return { ok: true, message: `Proposition envoyée à ${fullName(c)} : ${eur(salary)} brut/an. Réponse sous quelques jours.` };
}

export function offerAcceptance(s: GameState, expected: number, salary: number) {
  const x = (salary / expected - 1) * 14 + (s.reputation - 50) / 25 + (s.premises.comfort - 3) * 0.3 + (s.remoteWork ? 0.3 : 0) + 1.2;
  return clamp(1 / (1 + Math.exp(-x)), 0.02, 0.97);
}

function resolveOffer(s: GameState, id: string) {
  const c = s.candidates.find(x => x.id === id)!;
  const p = offerAcceptance(s, c.expectedSalary, c.offer!.salary);
  if (chance(s, p)) {
    const arrival = s.day + (c.noticeDays > 7 ? randInt(s, Math.round(c.noticeDays / 2), c.noticeDays) : c.noticeDays);
    const e = employeeFromCandidate(s, c, c.offer!.salary, arrival);
    const camp = s.recruitments.find(r => r.id === c.campaignId); if (camp) camp.hired++;
    if (camp?.siteId && s.sites.some(x => x.id === camp.siteId)) e.siteId = camp.siteId;
    else if (s.sites.length && s.employees.filter(x => !x.siteId).length >= s.premises.desks) {
      // siège plein : la recrue s'installe dans une agence sans directeur qui a de la place
      const free = s.sites.find(x => !x.directorId && s.employees.filter(y => y.siteId === x.id).length < x.desks);
      if (free) e.siteId = free.id;
    }
    if (c.international) {
      const abroad = s.sites.find(x => x.id === e.siteId)?.international;
      if (!abroad) book(s, -6000, 'Recrutement', `Relocalisation de ${fullName(c)}`);
      e.history.push({ day: s.day, text: abroad ? 'Recrutement local à l\'étranger' : 'Recrutement international (relocalisation)' });
    }
    s.employees.push(e);
    c.status = 'accepté';
    s.stats.hires++;
    notify(s, `${fullName(c)} accepte votre offre (${roleName(c.role)}) — arrivée le ${new Date(Date.UTC(2027, 0, 4) + arrival * 864e5).toLocaleDateString('fr-FR', { timeZone: 'UTC' })}.`, 'succès', 'rh', { view: 'rh' });
  } else {
    c.status = 'refusé';
    notify(s, `${fullName(c)} décline votre offre (prétentions : ${eur(c.expectedSalary)}).`, 'alerte', 'rh');
  }
}

export function rejectCandidate(s: GameState, id: string): ActionResult {
  const c = s.candidates.find(x => x.id === id);
  if (!c) return { ok: false, error: 'Candidat introuvable.' };
  c.status = 'refusé';
  return { ok: true, message: 'Candidature refusée.' };
}

// ── Gestion des salariés ──
function emp(s: GameState, id: string) { return employeeById(s, id); }

export function raiseSalary(s: GameState, id: string, pct: number): ActionResult {
  const e = emp(s, id); if (!e || e.isFounder) return { ok: false, error: 'Salarié introuvable.' };
  if (pct <= 0 || pct > 30) return { ok: false, error: 'Augmentation entre 1 et 30 %.' };
  const before = e.salary;
  e.salary = round(e.salary * (1 + pct / 100), 100);
  e.satisfaction = clamp(e.satisfaction + pct * 1.6, 0, 100); e.motivation = clamp(e.motivation + pct * 1.2, 0, 100);
  e.lastRaiseDay = s.day; e.history.push({ day: s.day, text: `Augmentation +${pct} % (${eur(before)} → ${eur(e.salary)})` });
  return { ok: true, message: `Salaire de ${e.firstName} porté à ${eur(e.salary)} (coût chargé +${eur((e.salary - before) * (1 + EMPLOYER_CHARGES))}/an).` };
}

export function reduceSalary(s: GameState, id: string, pct: number): ActionResult {
  const e = emp(s, id); if (!e || e.isFounder) return { ok: false, error: 'Salarié introuvable.' };
  const floor = 21600;
  if (pct <= 0 || pct > 15) return { ok: false, error: 'Une baisse de salaire est limitée à 15 % et nécessite l\'accord écrit du salarié.' };
  if (e.salary * (1 - pct / 100) < floor) return { ok: false, error: 'Impossible de descendre sous le salaire minimum légal.' };
  const accept = clamp(0.15 + (s.market.crisisUntil > s.day ? 0.3 : 0) + (e.satisfaction - 50) / 200 - pct / 40, 0.03, 0.7);
  if (!chance(s, accept)) {
    e.satisfaction = clamp(e.satisfaction - 15, 0, 100); e.motivation = clamp(e.motivation - 12, 0, 100);
    e.history.push({ day: s.day, text: `Refus d'un avenant de baisse de salaire (−${pct} %)` });
    return { ok: false, error: `${e.firstName} refuse de signer l'avenant. Le climat social se dégrade.` };
  }
  e.salary = round(e.salary * (1 - pct / 100), 100);
  e.satisfaction = clamp(e.satisfaction - pct * 2.2, 0, 100); e.motivation = clamp(e.motivation - pct * 2, 0, 100);
  e.history.push({ day: s.day, text: `Avenant : baisse de salaire de ${pct} %` });
  return { ok: true, message: `${e.firstName} accepte l'avenant, mais sa motivation chute.` };
}

export function promote(s: GameState, id: string): ActionResult {
  const e = emp(s, id); if (!e || e.isFounder) return { ok: false, error: 'Salarié introuvable.' };
  const idx = LEVELS.indexOf(e.level);
  if (idx >= 3) return { ok: false, error: 'Niveau maximal atteint.' };
  const need = [50, 66, 80][idx];
  if (e.skill < need) return { ok: false, error: `Compétence insuffisante pour passer ${LEVEL_INFO[LEVELS[idx + 1]].label} (${Math.round(e.skill)}/${need}). Formez-le d'abord.` };
  e.level = LEVELS[idx + 1];
  const target = marketSalary(s, e.role, e.level, e.skill);
  const before = e.salary;
  e.salary = Math.max(round(e.salary * 1.08, 100), round(target * 0.95, 100));
  e.motivation = clamp(e.motivation + 15, 0, 100); e.satisfaction = clamp(e.satisfaction + 12, 0, 100);
  e.lastRaiseDay = s.day;
  e.history.push({ day: s.day, text: `Promotion ${LEVEL_INFO[e.level].label} (${eur(before)} → ${eur(e.salary)})` });
  return { ok: true, message: `${e.firstName} est promu·e ${LEVEL_INFO[e.level].label}.` };
}

export function giveBonus(s: GameState, id: string, amount: number): ActionResult {
  const e = emp(s, id); if (!e || e.isFounder) return { ok: false, error: 'Salarié introuvable.' };
  amount = round(amount, 50);
  const cost = round(amount * (1 + EMPLOYER_CHARGES));
  if (amount < 100) return { ok: false, error: 'Prime minimum : 100 €.' };
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)} chargés).` };
  book(s, -cost, 'Primes', `Prime ${fullName(e)}`);
  const ratio = amount / (e.salary / 12);
  const recent = e.lastBonusDay !== undefined && s.day - e.lastBonusDay < 60 ? 0.5 : 1;
  e.motivation = clamp(e.motivation + 18 * Math.min(1.5, ratio) * recent, 0, 100);
  e.satisfaction = clamp(e.satisfaction + 10 * Math.min(1.5, ratio) * recent, 0, 100);
  e.lastBonusDay = s.day; e.history.push({ day: s.day, text: `Prime exceptionnelle ${eur(amount)}` });
  return { ok: true, message: `Prime de ${eur(amount)} versée à ${e.firstName} (coût chargé ${eur(cost)}).` };
}

export function collectiveBonus(s: GameState, amountEach: number): ActionResult {
  const staff = s.employees.filter(e => !e.isFounder);
  const cost = round(amountEach * staff.length * (1 + EMPLOYER_CHARGES));
  if (!staff.length) return { ok: false, error: 'Aucun salarié.' };
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Primes', 'Prime collective');
  for (const e of staff) { e.motivation = clamp(e.motivation + 8, 0, 100); e.satisfaction = clamp(e.satisfaction + 6, 0, 100); e.lastBonusDay = s.day; }
  return { ok: true, message: `Prime collective versée à ${staff.length} salarié(s) (${eur(cost)} chargés).` };
}

export function evaluate(s: GameState, id: string): ActionResult {
  const e = emp(s, id); if (!e || e.isFounder) return { ok: false, error: 'Salarié introuvable.' };
  const last = e.history.filter(h => h.text.startsWith('Entretien annuel')).pop();
  if (last && s.day - last.day < 90) return { ok: false, error: 'Une évaluation a déjà eu lieu ces 3 derniers mois.' };
  const market = marketSalary(s, e.role, e.level, e.skill);
  const gap = e.salary / market - 1;
  const remarks: string[] = [];
  if (gap < -0.08) remarks.push(`se sent sous-payé·e (marché : ${eur(market)})`);
  if (e.fatigue > 60) remarks.push('signale une surcharge de travail');
  if (e.skill > [50, 66, 80, 101][LEVELS.indexOf(e.level)]) remarks.push('est prêt·e pour une promotion');
  if (e.satisfaction < 45) remarks.push('envisage de partir');
  if (!remarks.length) remarks.push('est globalement satisfait·e');
  e.motivation = clamp(e.motivation + 4, 0, 100);
  e.history.push({ day: s.day, text: `Entretien annuel : ${remarks.join(', ')}` });
  return { ok: true, message: `Évaluation de ${e.firstName} : ${remarks.join(', ')}.` };
}

export function sendOnLeave(s: GameState, id: string, days: number): ActionResult {
  const e = emp(s, id); if (!e || e.status !== 'actif') return { ok: false, error: 'Salarié indisponible.' };
  e.status = 'congé'; e.statusUntil = s.day + days;
  e.history.push({ day: s.day, text: `Congés (${days} j)` });
  return { ok: true, message: `${e.firstName} part en congés ${days} jours.` };
}

export function fire(s: GameState, id: string): ActionResult {
  const e = emp(s, id); if (!e) return { ok: false, error: 'Salarié introuvable.' };
  if (e.isFounder) return { ok: false, error: 'Le dirigeant ne peut pas être licencié.' };
  const years = (s.day - e.hiredDay) / 365;
  const severance = round(e.salary / 12 * Math.max(0.5, years / 4) + (years > 0.66 ? e.salary / 12 : 0));
  book(s, -severance, 'Indemnités', `Indemnités de licenciement ${fullName(e)}`);
  // salaire couru payé
  if (e.accrued > 0) { book(s, -round(e.accrued), 'Salaires', `Solde de tout compte ${fullName(e)}`); e.accrued = 0; }
  removeEmployee(s, e);
  for (const o of s.employees) o.motivation = clamp(o.motivation - 4, 0, 100);
  s.stats.departures++;
  return { ok: true, message: `${fullName(e)} quitte l'entreprise. Indemnités : ${eur(severance)}. L'équipe est ébranlée.` };
}

export function removeEmployee(s: GameState, e: Employee) {
  for (const x of s.sites) if (x.directorId === e.id) x.directorId = undefined;
  for (const pid of e.assignments) { const p = projectById(s, pid); if (p) p.assigned = p.assigned.filter(x => x !== e.id); }
  for (const p of s.projects) if (p.pmId === e.id) p.pmId = undefined;
  s.employees = s.employees.filter(x => x.id !== e.id);
  for (const c of s.campaigns) c.salesIds = c.salesIds.filter(x => x !== e.id);
}

export function changeRole(s: GameState, id: string, role: string): ActionResult {
  const e = emp(s, id); if (!e || e.isFounder) return { ok: false, error: 'Salarié introuvable.' };
  if (!ALL_ROLES[role]) return { ok: false, error: 'Métier inconnu.' };
  if (e.role === role) return { ok: false, error: 'Déjà à ce poste.' };
  const before = e.role;
  // reconversion : perte de compétence
  e.skill = clamp(e.skill * 0.6, 15, 70); e.role = role; e.isHead = false;
  for (const pid of [...e.assignments]) { const p = projectById(s, pid); if (p) { p.assigned = p.assigned.filter(x => x !== e.id); } }
  e.assignments = [];
  e.history.push({ day: s.day, text: `Mutation : ${roleName(before)} → ${roleName(role)}` });
  return { ok: true, message: `${e.firstName} rejoint le poste ${roleName(role)} (compétence réduite pendant la reconversion).` };
}

export function transferSite(s: GameState, id: string, siteId: string | null): ActionResult {
  const e = emp(s, id); if (!e) return { ok: false, error: 'Salarié introuvable.' };
  e.siteId = siteId ?? undefined;
  e.history.push({ day: s.day, text: `Transfert vers ${siteId ? s.sites.find(x => x.id === siteId)?.city : 'le siège'}` });
  return { ok: true, message: 'Transfert effectué.' };
}

export function appointHead(s: GameState, id: string): ActionResult {
  const e = emp(s, id); if (!e || e.isFounder) return { ok: false, error: 'Salarié introuvable.' };
  if (!can(s, 'heads')) return { ok: false, error: gateMessage('heads') };
  const dept = ALL_ROLES[e.role].dept;
  if (dept === 'production') return { ok: false, error: `${roleName(e.role)} est un métier de production : il n'a pas de responsable. Pour déléguer, recrutez un·e Chef·fe de projet (Opérations), Commercial·e, Chargé·e RH ou Contrôleur·se de gestion (Finance), puis nommez-le responsable.` };
  if (e.level === 'junior') return { ok: false, error: 'Un responsable doit être au moins confirmé.' };
  for (const o of s.employees) if (o.isHead && ALL_ROLES[o.role]?.dept === dept) o.isHead = false;
  e.isHead = true;
  const before = e.salary;
  e.salary = round(e.salary * 1.1, 100);
  e.motivation = clamp(e.motivation + 12, 0, 100);
  e.history.push({ day: s.day, text: `Nommé·e responsable (${eur(before)} → ${eur(e.salary)})` });
  return { ok: true, message: `${fullName(e)} devient responsable du département (+10 % de salaire).` };
}

// ── Formations ──
export function train(s: GameState, ids: string[], trainingId: string): ActionResult {
  const def = TRAININGS.find(t => t.id === trainingId);
  if (!def) return { ok: false, error: 'Formation inconnue.' };
  const staff = ids.map(id => emp(s, id)).filter((e): e is Employee => !!e && e.status === 'actif');
  if (!staff.length) return { ok: false, error: 'Aucun salarié disponible (en poste et non absent).' };
  const cost = round(def.cost * staff.length * (def.collective && staff.length > 5 ? 0.85 : 1));
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Formation', `${def.name} (${staff.length} pers.)`);
  const end = addWorkdays(s.day, def.days);
  for (const e of staff) { e.status = 'formation'; e.statusUntil = end; }
  s.trainings.push({ id: uid(s, 't'), defId: def.id, employeeIds: staff.map(e => e.id), startDay: s.day, endDay: end });
  return { ok: true, message: `${def.name} : ${staff.length} participant(s), ${def.days} j, ${eur(cost)}. Ils seront absents des projets.` };
}

function trainingTick(s: GameState) {
  for (const t of s.trainings) {
    if (t.endDay !== s.day) continue;
    const def = TRAININGS.find(x => x.id === t.defId)!;
    for (const id of t.employeeIds) {
      const e = emp(s, id); if (!e) continue;
      e.skill = clamp(e.skill + def.skill * (1 - e.skill / 130), 0, 99);
      e.motivation = clamp(e.motivation + def.motivation, 0, 100);
      e.digital = clamp(e.digital + def.digital, 0, 100);
      if (def.id === 'mgmt') e.managerTrained = true;
      if (def.id === 'expert' || def.id === 'cert') e.experience += 0.3;
      e.trainings.push(def.name); e.history.push({ day: s.day, text: `Formation terminée : ${def.name}` });
      if (e.status === 'formation') e.status = 'actif';
    }
    notify(s, `Formation « ${def.name} » terminée (${t.employeeIds.length} participant(s)).`, 'succès', 'rh');
  }
  s.trainings = s.trainings.filter(t => t.endDay >= s.day);
}

// ── Mise à jour quotidienne du personnel ──
export function satisfactionTarget(s: GameState, e: Employee) {
  const market = marketSalary(s, e.role, e.level, e.skill);
  const heads = s.employees.length;
  const desks = s.premises.desks + s.sites.reduce((a, x) => a + x.desks, 0);
  const atSite = !!e.siteId && s.sites.some(x => x.id === e.siteId);
  let t = 60 + clamp((e.salary / market - 1) * 90, -30, 18)
    + (atSite ? siteSatisfaction(s, e) : (s.premises.comfort - 3) * 6 + (s.premises.rooms.some(r => r.type === 'repos') ? 3 : -2)) + Math.min(8, s.budgets.bienEtre / Math.max(1, heads) / 12)
    - Math.max(0, e.fatigue - 50) * 0.45 + (s.workHours === 45 ? -9 : s.workHours === 39 ? -2 : 0) + (s.remoteWork ? 3 : 0)
    - (!atSite && s.premises.rooms.length && Math.max(...s.premises.rooms.map(r => r.floor)) >= 2 && !s.premises.elevator ? 4 : 0)
    - (heads > desks && !s.remoteWork ? 8 : 0) + (e.isHead || (atSite && s.sites.some(x => x.directorId === e.id)) ? 5 : 0) - Math.max(0, (s.day - e.lastRaiseDay) / 365 - 1) * 6
    + (s.costPlanUntil > s.day ? -5 : 0) + (s.priority === 'rentabilité' ? -3 : 0);
  return clamp(t, 0, 100);
}

export function dailyStaff(s: GameState) {
  const workday = isWorkday(s.day);
  const hoursBase = s.workHours === 45 ? 3 : s.workHours === 39 ? 1.8 : 1.2;
  const reposBonus = s.premises.rooms.some(r => r.type === 'repos') ? 0.3 : 0;
  recruitmentTick(s);
  trainingTick(s);
  for (const e of [...s.employees]) {
    // statuts temporaires
    if (e.status !== 'actif' && s.day >= e.statusUntil && e.status !== 'formation') {
      if (e.status === 'arrivée') { e.history.push({ day: s.day, text: 'Premier jour dans l\'entreprise' }); notify(s, `${fullName(e)} rejoint l'équipe aujourd'hui (${roleName(e.role)}).`, 'succès', 'rh', { view: 'rh' }); }
      e.status = 'actif';
    }
    if (e.status === 'arrivée') continue;
    // salaire couru (payé en fin de mois)
    if (!e.isFounder) e.accrued += e.salary * (1 + EMPLOYER_CHARGES) / 365;
    e.experience += 1 / 365;
    // fatigue
    if (workday && e.status === 'actif') {
      const assigned = e.assignments.map(id => projectById(s, id)).filter(p => p && isActive(p));
      const paceMult = assigned.length ? Math.max(...assigned.map(p => paceFactors(p!.pace).fatigue)) : 1;
      const load = assigned.length ? 1 : e.isFounder ? 0.9 : 0.55;
      e.fatigue = clamp(e.fatigue + hoursBase * load * paceMult + (e.isFounder ? 0.4 : 0) - 0.4, 0, 100);
    } else {
      const rec = e.status === 'congé' ? 9 : e.status === 'malade' ? 5 : 6;
      e.fatigue = clamp(e.fatigue - rec * (1 + reposBonus + (s.premises.comfort - 3) * 0.06), 0, 100);
    }
    // satisfaction & motivation
    if (!e.isFounder) {
      e.satisfaction += (satisfactionTarget(s, e) - e.satisfaction) * 0.03;
      e.motivation += ((e.satisfaction * 0.6 + 22 + (e.isHead ? 6 : 0)) - e.motivation) * 0.025;
    } else { e.motivation = clamp(e.motivation + (70 - e.motivation) * 0.02, 0, 100); }
    e.satisfaction = clamp(e.satisfaction, 0, 100); e.motivation = clamp(e.motivation, 0, 100);
    // maladie
    if (workday && e.status === 'actif' && chance(s, 0.0007 + Math.max(0, e.fatigue - 65) / 3500)) {
      e.status = 'malade'; e.statusUntil = s.day + randInt(s, 2, e.fatigue > 80 ? 15 : 6);
      e.history.push({ day: s.day, text: 'Arrêt maladie' });
      notify(s, `${fullName(e)} est en arrêt maladie jusqu'au ${e.statusUntil - s.day} j${e.fatigue > 70 ? ' (épuisement)' : ''}.`, 'alerte', 'rh');
    }
    // démission
    if (!e.isFounder && e.satisfaction < 35 && !s.pendingEvents.some(p => p.params.employeeId === e.id) && chance(s, (35 - e.satisfaction) / 35 * 0.005)) {
      // avec une délégation RH active, le responsable RH traite la démission lui-même
      const rhHead = s.delegation.rh.enabled ? departmentHead(s, 'rh') : undefined;
      const decision = rhHead ? handleResignation(s, e) : null;
      if (decision) {
        if (decision.keep && chance(s, 0.7)) {
          const before = e.salary;
          e.salary = round(e.salary * (1 + decision.pct / 100), 100); e.satisfaction = 65; e.motivation = clamp(e.motivation + 10, 0, 100); e.lastRaiseDay = s.day;
          e.history.push({ day: s.day, text: `Démission retirée après contre-proposition des RH (+${decision.pct} %)` });
          s.delegation.rh.social.spent += e.salary - before;
          notify(s, `RH (délégation) : ${fullName(e)} voulait démissionner ; ${rhHead!.firstName} l'a retenu·e (+${decision.pct} %, ${eur(e.salary)}).`, 'info', 'rh');
        } else {
          notify(s, `RH (délégation) : ${fullName(e)} (${roleName(e.role)}) a démissionné${decision.keep ? ' malgré une contre-proposition' : ' ; pas de contre-proposition (profil remplaçable)'}.`, 'alerte', 'rh');
          resignEmployee(s, e.id);
        }
        continue;
      }
      s.pendingEvents.push({
        id: uid(s, 'ev'), defId: 'resignation', day: s.day, title: 'Démission',
        text: `${fullName(e)} (${roleName(e.role)}, ${LEVEL_INFO[e.level].label}) vous remet sa lettre de démission. Satisfaction : ${Math.round(e.satisfaction)}/100. Salaire actuel ${eur(e.salary)}, marché ${eur(marketSalary(s, e.role, e.level, e.skill))}.`,
        params: { employeeId: e.id },
        choices: [
          { label: 'Faire une contre-proposition (+15 %)', detail: '70 % de chances qu\'il reste' },
          { label: 'Accepter la démission', detail: 'Départ après un court préavis' },
        ], tone: 'négatif',
      });
    }
  }
}

export function resignEmployee(s: GameState, id: string) {
  const e = emp(s, id); if (!e) return;
  if (e.accrued > 0) { book(s, -round(e.accrued), 'Salaires', `Solde de tout compte ${fullName(e)}`); e.accrued = 0; }
  removeEmployee(s, e); s.stats.departures++;
  for (const o of s.employees) o.motivation = clamp(o.motivation - 2, 0, 100);
}

export function setWorkHours(s: GameState, h: 35 | 39 | 45): ActionResult {
  s.workHours = h;
  return { ok: true, message: h === 45 ? 'Horaires étendus : +22 % de production, fatigue et insatisfaction élevées.' : h === 39 ? '39 h : +10 % de production, fatigue modérée.' : '35 h : rythme soutenable.' };
}

export function setRemoteWork(s: GameState, on: boolean): ActionResult {
  if (on && s.it.equipment < 2) return { ok: false, error: 'Le télétravail nécessite un équipement informatique de niveau 2 (portables, VPN).' };
  if (on && s.it.security < 1) return { ok: false, error: 'Le télétravail nécessite un niveau de cybersécurité ≥ 1.' };
  s.remoteWork = on;
  return { ok: true, message: on ? 'Télétravail activé : +35 % de capacité d\'accueil, satisfaction en hausse.' : 'Télétravail désactivé.' };
}

export function departmentHead(s: GameState, dept: string) {
  return s.employees.find(e => e.isHead && ALL_ROLES[e.role]?.dept === dept);
}

export function releaseFromProjects(s: GameState, e: Employee) {
  for (const pid of e.assignments) { const p = projectById(s, pid); if (p) { p.assigned = p.assigned.filter(x => x !== e.id); if (!p.assigned.length) releaseTeam(s, p); } }
  e.assignments = [];
}

export function addRandomTalent(s: GameState) {
  // candidature spontanée d'un excellent profil (événement)
  const role = pick(s, SECTOR_MAP[s.company.sector].roles).id;
  const c = makeCandidate(s, 'spontané', role, 'senior', 15, s.day + 10);
  c.skill = clamp(c.skill + 8, 0, 97); c.interviewed = true; c.expectedSalary = round(c.expectedSalary * randRange(s, 1.02, 1.12), 500);
  s.candidates.push(c);
  return c;
}
