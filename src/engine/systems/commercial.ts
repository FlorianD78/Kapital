import { companyById, employeeById, opportunityById, projectById, prospectById } from '../lookup';
// Moteur commercial : prospection, prospects, besoins, devis, négociation, demandes entrantes.
import type { ActionResult, ClientCompany, ClientSectorId, ClientSize, Employee, GameState, Opportunity, Prospect, ProspectionCampaign, Quote } from '../types';
import { addWorkdays, book, chance, clamp, eur, gauss, isWorkday, notify, pick, rand, randInt, randRange, round, uid, weighted } from '../core';
import { SIZE_INFO, roleName } from '../data/sectors';
import { DIFFICULTY_INFO } from '../data/world';
import { makeCompany, makeNeed, pickClientSector, sectorAffinity } from '../generators';
import { createProjectFromOpportunity, estimateCost } from './projects';
import { addReputation, can, ceoLevel, gainXp, gateMessage } from './progression';
import { fullName, departmentHead } from './hr';
import { recordLead, recordOpportunity, recordWin } from './targeting';
import { localPresence } from './agencies';

// ── Capacités commerciales ──
export function salesForce(s: GameState): Employee[] {
  return s.employees.filter(e => (e.role === 'sales' || e.isFounder) && e.status === 'actif');
}
export function salesSkill(s: GameState, ids?: string[]) {
  const pool = ids?.length ? s.employees.filter(e => ids.includes(e.id)) : salesForce(s);
  if (!pool.length) return 40;
  return pool.reduce((a, e) => a + (e.isFounder ? 55 + ceoLevel(s) * 2 : e.skill), 0) / pool.length;
}
export function salesCapacity(s: GameState) {
  const founder = s.employees.find(e => e.isFounder)!;
  const founderBusy = founder.assignments.length ? 0.5 : 1;
  return Math.round(3 * founderBusy + s.employees.filter(e => e.role === 'sales' && e.status === 'actif').length * 6 + (departmentHead(s, 'commercial') ? 2 : 0));
}
export function pendingSalesActions(s: GameState) { return s.prospects.filter(p => p.pending).length; }
export function campaignCapacity(s: GameState) {
  const sales = s.employees.filter(e => e.role === 'sales' && e.status !== 'arrivée').length;
  return can(s, 'multiCampaign') ? 1 + sales : Math.min(2, 1 + sales);
}

// ── Coût & rendement d'une campagne ──
export function campaignForecast(s: GameState, c: Pick<ProspectionCampaign, 'sizes' | 'targetSector' | 'territory' | 'budget' | 'quality' | 'salesIds' | 'startDay' | 'endDay'>) {
  const days = Math.max(1, c.endDay - c.startDay);
  const avgLeadCost = c.sizes.reduce((a, z) => a + SIZE_INFO[z].leadCost, 0) / Math.max(1, c.sizes.length);
  const qMult = c.quality === 'premium' ? 2.4 : c.quality === 'qualifié' ? 1.6 : 1;
  const zone = c.territory === 'local' ? 0.9 : c.territory === 'région' ? 1 : c.territory === 'national' ? 1.15 : c.territory === 'international' ? 1.7 : 1.05;
  const diff = DIFFICULTY_INFO[s.company.difficulty];
  const effs = c.salesIds.map(id => employeeById(s, id)).filter(Boolean).map(e => (0.5 + (e!.isFounder ? 55 + ceoLevel(s) * 2 : e!.skill) / 100) * (0.7 + e!.motivation / 170) * (e!.isFounder && e!.assignments.length ? 0.55 : 1));
  const salesEff = 0.6 + 0.5 * effs.reduce((a, b) => a + b, 0);
  const affinity = c.targetSector === 'tous' ? 1.05 : sectorAffinity(s, c.targetSector as ClientSectorId);
  const head = departmentHead(s, 'commercial') ? 1.1 : 1;
  const leads = c.budget / (avgLeadCost * qMult * zone * diff.competition * s.market.competition) * salesEff * affinity * head * (0.85 + s.reputation / 330) * s.market.demand;
  return { leads, perDay: leads / days, costPerLead: c.budget / Math.max(0.1, leads), salesEff };
}

export function launchCampaign(s: GameState, params: Omit<ProspectionCampaign, 'id' | 'spent' | 'prospectsFound' | 'leadAcc' | 'startDay' | 'endDay' | 'name'> & { days: number; name?: string }): ActionResult {
  const active = s.campaigns.filter(c => c.endDay > s.day);
  if (active.length >= campaignCapacity(s)) return { ok: false, error: `Capacité atteinte (${active.length} campagne(s) en cours). Recrutez des commerciaux pour en mener davantage.` };
  if (!params.salesIds.length) return { ok: false, error: 'Affectez au moins un commercial (ou vous-même) à la campagne.' };
  if (!params.sizes.length) return { ok: false, error: 'Choisissez au moins une taille de clientèle.' };
  for (const z of params.sizes) {
    if (SIZE_INFO[z].minTier > s.tier) return { ok: false, error: `${SIZE_INFO[z].label} : ${gateMessage(z === 'ETI' ? 'eti' : z === 'GE' ? 'ge' : 'admin')}` };
  }
  if (params.territory === 'international' && !s.internationalUnlocked) return { ok: false, error: 'Le développement international doit d\'abord être lancé (Stratégie).' };
  const busy = params.salesIds.filter(id => s.campaigns.some(c => c.endDay > s.day && c.salesIds.includes(id)));
  if (busy.length) return { ok: false, error: 'Un des commerciaux choisis est déjà mobilisé sur une autre campagne.' };
  if (params.budget < 300) return { ok: false, error: 'Budget minimum : 300 €.' };
  if (s.cash < params.budget * 0.3) return { ok: false, error: 'Trésorerie insuffisante pour engager ce budget.' };
  const c: ProspectionCampaign = {
    id: uid(s, 'cp'), name: params.name || `Prospection ${params.targetSector === 'tous' ? 'multisectorielle' : sectorLabel(params.targetSector)}`,
    targetSector: params.targetSector, territory: params.territory, sizes: params.sizes, needType: params.needType, budget: round(params.budget),
    spent: 0, startDay: s.day, endDay: s.day + params.days, salesIds: params.salesIds, quality: params.quality, prospectsFound: 0, leadAcc: 0,
  };
  s.campaigns.push(c);
  const f = campaignForecast(s, c);
  return { ok: true, id: c.id, message: `Campagne lancée pour ${params.days} jours : environ ${Math.round(f.leads)} prospects attendus.` };
}

function sectorLabel(id: string) { return ({ public: 'secteur public' } as Record<string, string>)[id] ?? id; }

function campaignTick(s: GameState) {
  for (const c of s.campaigns) {
    if (s.day > c.endDay || s.day <= c.startDay) continue;
    const days = c.endDay - c.startDay;
    const spend = round(c.budget / days);
    book(s, -spend, 'Prospection', `Campagne ${c.name}`);
    c.spent += spend;
    const f = campaignForecast(s, c);
    c.leadAcc += f.perDay * randRange(s, 0.4, 1.6);
    while (c.leadAcc >= 1) {
      c.leadAcc -= 1;
      const size = pick(s, c.sizes);
      const sector = pickClientSector(s, c.targetSector);
      const company = makeCompany(s, sector, size, c.territory);
      const base = c.quality === 'premium' ? 55 : c.quality === 'qualifié' ? 42 : 28;
      const interest = clamp(Math.round(gauss(s, base + (s.reputation - 50) / 4 + (sectorAffinity(s, company.sector) - 1) * 30 + localPresence(s, company), 14)), 3, 95);
      const p: Prospect = { id: uid(s, 'pr'), companyId: company.id, status: 'nouveau', interest, quality: c.quality, source: 'campagne', campaignId: c.id, createdDay: s.day, lastContactDay: s.day, log: [{ day: s.day, text: `Identifié par la campagne « ${c.name} »` }] };
      p.needType = c.needType;
      s.prospects.push(p); c.prospectsFound++; s.stats.prospectsFound++;
      recordLead(s, company, f.costPerLead);
    }
    if (s.day === c.endDay) notify(s, `Campagne « ${c.name} » terminée : ${c.prospectsFound} prospects identifiés pour ${eur(c.spent)}.`, 'info', 'commercial', { view: 'commercial' });
  }
}

// ── Actions sur les prospects ──
function prospect(s: GameState, id: string) { return prospectById(s, id); }
function companyOf(s: GameState, id: string) { return companyById(s, id)!; }

function checkCapacity(s: GameState): ActionResult | null {
  if (pendingSalesActions(s) >= salesCapacity(s)) return { ok: false, error: `Équipe commerciale saturée (${pendingSalesActions(s)}/${salesCapacity(s)} actions en cours). Recrutez des commerciaux ou attendez.` };
  return null;
}

export function contactProspect(s: GameState, id: string): ActionResult {
  const p = prospect(s, id);
  if (!p || !['nouveau', 'contacté', 'portefeuille'].includes(p.status)) return { ok: false, error: 'Ce prospect ne peut pas être contacté.' };
  if (p.pending) return { ok: false, error: 'Une action est déjà en cours sur ce prospect.' };
  const cap = checkCapacity(s); if (cap) return cap;
  const kind = p.status === 'nouveau' ? 'contact' : 'relance';
  p.pending = { kind, dueDay: addWorkdays(s.day, randInt(s, 1, 2)) };
  if (p.status === 'portefeuille') p.status = 'contacté';
  return { ok: true, message: kind === 'contact' ? `Prise de contact avec ${companyOf(s, p.companyId).name} en cours…` : 'Relance en cours…' };
}

export function scheduleMeeting(s: GameState, id: string): ActionResult {
  const p = prospect(s, id);
  if (!p || p.status !== 'contacté') return { ok: false, error: 'Il faut d\'abord établir le contact avec ce prospect.' };
  if (p.pending) return { ok: false, error: 'Une action est déjà en cours sur ce prospect.' };
  const cap = checkCapacity(s); if (cap) return cap;
  p.pending = { kind: 'rdv', dueDay: addWorkdays(s.day, 1) };
  return { ok: true, message: `Demande de rendez-vous envoyée à ${companyOf(s, p.companyId).name}.` };
}

export function dropProspect(s: GameState, id: string): ActionResult {
  const p = prospect(s, id); if (!p) return { ok: false, error: 'Prospect introuvable.' };
  p.status = 'refusé'; p.pending = undefined; return { ok: true, message: 'Prospect écarté.' };
}

export function keepProspect(s: GameState, id: string): ActionResult {
  const p = prospect(s, id); if (!p) return { ok: false, error: 'Prospect introuvable.' };
  p.status = 'portefeuille'; p.pending = undefined; p.log.push({ day: s.day, text: 'Conservé en portefeuille' });
  return { ok: true, message: 'Prospect conservé en portefeuille : il pourra revenir vers vous.' };
}

function resolveProspectActions(s: GameState) {
  for (const p of s.prospects) {
    if (!p.pending || s.day < p.pending.dueDay) continue;
    const company = companyOf(s, p.companyId);
    const skill = salesSkill(s);
    const kind = p.pending.kind;
    p.pending = undefined; p.lastContactDay = s.day;
    if (kind === 'contact' || kind === 'relance') {
      const prob = clamp(p.interest / 100 + 0.18 + (skill - 50) / 250 + (kind === 'relance' ? -0.05 : 0), 0.05, 0.95);
      if (chance(s, prob)) {
        p.status = 'contacté'; p.interest = clamp(p.interest + randInt(s, 5, 14), 0, 100);
        p.log.push({ day: s.day, text: kind === 'contact' ? 'Premier échange positif' : 'Relance fructueuse : le prospect reste intéressé' });
      } else {
        p.interest = clamp(p.interest - randInt(s, 6, 14), 0, 100);
        p.log.push({ day: s.day, text: 'Pas de réponse / peu d\'intérêt' });
        if (p.interest < 8) { p.status = 'perdu'; p.log.push({ day: s.day, text: 'Le prospect ne souhaite pas donner suite' }); }
        else if (p.status === 'nouveau') p.status = 'contacté';
      }
    } else if (kind === 'rdv') {
      const prob = clamp(p.interest / 100 + 0.12 + (skill - 50) / 200, 0.05, 0.95);
      if (chance(s, prob)) {
        p.status = 'rdv'; p.meetingDay = addWorkdays(s.day, randInt(s, 2, 5));
        p.log.push({ day: s.day, text: `Rendez-vous fixé` });
        notify(s, `Rendez-vous commercial fixé avec ${company.name}.`, 'info', 'commercial', { view: 'commercial' });
      } else {
        p.interest = clamp(p.interest - 8, 0, 100);
        p.log.push({ day: s.day, text: 'Rendez-vous refusé pour le moment' });
        if (p.interest < 8) { p.status = 'perdu'; p.log.push({ day: s.day, text: 'Le prospect ne souhaite pas donner suite' }); }
      }
    }
  }
  // rendez-vous : le prospect présente son besoin
  for (const p of s.prospects) {
    if (p.status !== 'rdv' || p.meetingDay === undefined || s.day < p.meetingDay) continue;
    const company = companyOf(s, p.companyId);
    const need = makeNeed(s, company, p.needType);
    if (!need) { p.status = 'perdu'; continue; }
    const skill = salesSkill(s);
    p.interest = clamp(p.interest + (skill - 50) / 5 + randInt(s, 0, 10), 0, 100);
    const o = createOpportunity(s, company, need, p.source, p.id);
    p.status = 'besoin'; p.opportunityId = o.id;
    p.log.push({ day: s.day, text: `Besoin identifié : ${need.name} (budget ~${eur(need.budget, true)})` });
    notify(s, `${company.name} exprime un besoin : « ${need.name} ». Préparez un devis.`, 'succès', 'commercial', { view: 'commercial', id: o.id });
  }
  // érosion des prospects délaissés
  for (const p of s.prospects) {
    if (p.status === 'contacté' && !p.pending && p.interest < 8) { p.status = 'perdu'; p.log.push({ day: s.day, text: 'Intérêt épuisé : prospect perdu' }); continue; }
    if (['nouveau', 'contacté'].includes(p.status) && !p.pending && s.day - p.lastContactDay > 20) {
      p.interest = Math.max(0, p.interest - 0.5);
      if (s.day - p.createdDay > 60 && p.status === 'nouveau') { p.status = 'perdu'; p.log.push({ day: s.day, text: 'Prospect jamais contacté : opportunité perdue' }); }
    }
    if (p.status === 'portefeuille' && chance(s, 0.0025 * (p.interest / 50))) {
      const company = companyOf(s, p.companyId);
      const need = makeNeed(s, company);
      if (need) {
        const o = createOpportunity(s, company, need, p.source, p.id);
        p.status = 'besoin'; p.opportunityId = o.id;
        notify(s, `${company.name} (portefeuille) revient vers vous avec un besoin : « ${need.name} ».`, 'succès', 'commercial', { view: 'commercial', id: o.id });
      }
    }
  }
  if (s.prospects.length > 700) s.prospects = s.prospects.filter(p => !['perdu', 'refusé'].includes(p.status) || s.day - p.lastContactDay < 60);
}

export function createOpportunity(s: GameState, company: ClientCompany, need: Opportunity['need'], source: Prospect['source'], prospectId?: string, tender = false): Opportunity {
  const o: Opportunity = {
    id: uid(s, 'op'), companyId: company.id, prospectId, need, status: 'à étudier', createdDay: s.day,
    expiresDay: s.day + (tender ? 12 : need.urgency === 3 ? 15 : need.urgency === 2 ? 25 : 40), rounds: 0, patience: randInt(s, 1, 3) + (company.priceSensitivity < 0.9 ? 1 : 0),
    source, budgetKnown: company.isClient || (s.market.studies[need.type] ?? -1) > s.day, isTender: tender,
    competitors: tender ? randInt(s, 3, 7) : undefined, tenderDecisionDay: tender ? s.day + 12 + randInt(s, 3, 8) : undefined,
  };
  s.opportunities.push(o);
  if (source === 'campagne') recordOpportunity(s, company);
  return o;
}

// ── Devis & négociation ──
export function hasSkills(s: GameState, mix: Record<string, number>) {
  const roles = Object.keys(mix);
  const founder = s.employees.find(e => e.isFounder);
  const covered = roles.filter(r => s.employees.some(e => e.role === r));
  const founderCovers = founder ? 1 : 0;
  return { covered: covered.length, total: roles.length, missing: roles.filter(r => !covered.includes(r)), ratio: Math.min(1, (covered.length + (covered.length === 0 ? founderCovers * 0.6 : 0)) / roles.length) };
}

export function acceptanceProbability(s: GameState, o: Opportunity, q: Pick<Quote, 'price' | 'days' | 'depositPct' | 'paymentTerms' | 'penaltyPct' | 'warrantyMonths' | 'options'>, extraRounds = 0) {
  const company = companyOf(s, o.companyId);
  const need = o.need;
  const ratio = q.price / Math.max(1, need.budget);
  const sens = company.priceSensitivity;
  const priceScore = 1 / (1 + Math.exp((ratio - 1.02) * 9 * sens));
  const p = o.prospectId ? prospectById(s, o.prospectId) : undefined;
  const interest = p?.interest ?? (o.source === 'client existant' ? 70 : 55);
  const interestF = 0.75 + interest / 200;
  const repF = 0.7 + s.reputation / 166;
  const desired = need.recurring ? 30 : need.desiredDays;
  const delayF = need.recurring ? 1 : (q.days <= desired ? 1 + Math.min(0.06, (desired - q.days) / desired * 0.15) : Math.exp(-(q.days / desired - 1) * 1.6));
  const sk = hasSkills(s, need.mix);
  const skillsF = 0.45 + 0.55 * sk.ratio;
  const diff = DIFFICULTY_INFO[s.company.difficulty];
  const compF = 1 / (diff.competition * s.market.competition);
  const intel = s.market.competitorIntelUntil > s.day ? 1.06 : 1;
  const salesF = 0.9 + salesSkill(s) / 500 + ceoLevel(s) * 0.008;
  const depositF = q.depositPct >= 50 ? 0.9 : q.depositPct >= 30 ? 0.97 : q.depositPct > 0 ? 1 : 1.03;
  const termsF = q.paymentTerms >= 60 ? 1.05 : q.paymentTerms >= 45 ? 1.03 : 1;
  const penaltyF = q.penaltyPct > 0 ? 1.04 : 0.97;
  const warrantyF = 1 + Math.min(q.warrantyMonths, 24) / 400;
  const optionsF = (q.options.includes('formation') ? 1.03 : 1) * (q.options.includes('qualité premium') ? 1.04 : 1) * (q.options.includes('jalons') ? 0.99 : 1);
  const relation = company.isClient ? 1 + (company.satisfaction - 50) / 200 + company.loyalty / 400 : 1;
  const roundsF = Math.pow(0.93, o.rounds + extraRounds);
  const bigF = s.employees.length < 3 && (company.size === 'GE' || company.size === 'ADMIN') ? 0.7 : 1;
  const tenderF = o.isTender ? 0.75 : 1;
  const prob = priceScore * interestF * repF * delayF * skillsF * compF * intel * salesF * depositF * termsF * penaltyF * warrantyF * optionsF * relation * roundsF * bigF * tenderF * s.market.demand;
  return clamp(prob, 0.01, 0.95);
}

export function suggestedQuote(s: GameState, o: Opportunity): Omit<Quote, 'sentDay'> {
  const n = o.need;
  return {
    price: round(n.budget * 0.97, 100), days: n.recurring ? n.recurring.months * 30 : n.desiredDays,
    depositPct: n.recurring ? 0 : 30, paymentTerms: 30, penaltyPct: 0, warrantyMonths: n.recurring ? 0 : 3, options: [],
  };
}

export function quoteEstimate(s: GameState, o: Opportunity, price: number) {
  const n = o.need;
  const cost = estimateCost(s, n.work, n.mix, price * n.materialsRate);
  return { cost, margin: price - cost, marginPct: (price - cost) / Math.max(1, price) };
}

export function budgetRange(s: GameState, o: Opportunity): [number, number] {
  const spread = o.budgetKnown ? 0.08 : 0.25;
  // l'estimation est centrée sur une valeur bruitée mais stable
  const seed = parseInt(o.id.slice(2), 36) % 17 / 100 - 0.08;
  const center = o.need.budget * (1 + (o.budgetKnown ? seed * 0.3 : seed));
  return [round(center * (1 - spread), 100), round(center * (1 + spread), 100)];
}

export function sendQuote(s: GameState, oppId: string, q: Omit<Quote, 'sentDay'>): ActionResult {
  const o = opportunityById(s, oppId);
  if (!o || !['à étudier', 'négociation'].includes(o.status)) return { ok: false, error: 'Cette opportunité n\'attend pas de proposition.' };
  if (q.price <= 0 || q.days < 5) return { ok: false, error: 'Prix ou délai invalide (délai minimum 5 jours).' };
  if (o.status === 'négociation') { o.rounds++; o.patience--; }
  o.quote = { ...q, sentDay: s.day };
  o.status = 'devis envoyé'; o.counter = undefined;
  o.responseDay = o.isTender ? o.tenderDecisionDay : addWorkdays(s.day, o.need.urgency === 3 ? randInt(s, 1, 2) : randInt(s, 2, 5));
  return { ok: true, message: o.isTender ? 'Réponse à l\'appel d\'offres déposée. Décision à la date de clôture.' : `Proposition envoyée (${eur(q.price)}, ${q.days} jours). Réponse attendue sous quelques jours.` };
}

export function acceptCounter(s: GameState, oppId: string): ActionResult {
  const o = opportunityById(s, oppId);
  if (!o || o.status !== 'négociation' || !o.counter) return { ok: false, error: 'Aucune contre-proposition en attente.' };
  o.quote = { ...o.quote!, price: o.counter.price, days: o.counter.days, sentDay: s.day };
  return winOpportunity(s, o);
}

export function abandonOpportunity(s: GameState, oppId: string): ActionResult {
  const o = opportunityById(s, oppId);
  if (!o || ['gagné', 'perdu', 'abandonné', 'expiré'].includes(o.status)) return { ok: false, error: 'Opportunité déjà close.' };
  o.status = 'abandonné'; o.lostReason = 'Abandonnée par l\'entreprise';
  const p = o.prospectId ? prospectById(s, o.prospectId) : undefined;
  if (p) { p.status = 'portefeuille'; p.interest = Math.max(0, p.interest - 15); }
  return { ok: true, message: 'Opportunité abandonnée.' };
}

function winOpportunity(s: GameState, o: Opportunity): ActionResult {
  o.status = 'gagné';
  const company = companyOf(s, o.companyId);
  const p = o.prospectId ? prospectById(s, o.prospectId) : undefined;
  if (p) { p.status = 'gagné'; p.log.push({ day: s.day, text: 'Contrat signé' }); }
  const project = createProjectFromOpportunity(s, o);
  s.stats.contractsWon++;
  if (o.source === 'campagne') recordWin(s, company, project.contractAmount, project.contractAmount - project.estimatedCost);
  gainXp(s, 20 + o.quote!.price / 3000);
  if (company.notes.length < 40) company.notes.push({ day: s.day, text: `Contrat signé : ${o.need.name} (${eur(o.quote!.price)})` });
  notify(s, `✍️ Contrat signé avec ${company.name} : « ${o.need.name} » pour ${eur(o.quote!.price)}. Le projet est créé, affectez une équipe.`, 'succès', 'projets', { view: 'operations', id: project.id });
  return { ok: true, id: project.id, message: `Contrat signé ! Projet « ${project.name} » créé.` };
}

function loseOpportunity(s: GameState, o: Opportunity, reason: string) {
  o.status = 'perdu'; o.lostReason = reason; s.stats.contractsLost++;
  const company = companyOf(s, o.companyId);
  const p = o.prospectId ? prospectById(s, o.prospectId) : undefined;
  if (p) { p.status = 'perdu'; p.log.push({ day: s.day, text: `Proposition refusée : ${reason}` }); }
  notify(s, `${company.name} refuse votre proposition « ${o.need.name} » : ${reason}.`, 'alerte', 'commercial', { view: 'commercial', id: o.id });
}

function resolveOpportunities(s: GameState) {
  for (const o of s.opportunities) {
    if (o.status === 'devis envoyé' && o.responseDay !== undefined && s.day >= o.responseDay) {
      const q = o.quote!;
      const company = companyOf(s, o.companyId);
      if (o.isTender) {
        // score face aux concurrents
        const myScore = acceptanceProbability(s, o, q) * randRange(s, 0.8, 1.2);
        let best = 0;
        for (let i = 0; i < (o.competitors ?? 4); i++) best = Math.max(best, clamp(gauss(s, 0.3, 0.12), 0.02, 0.9));
        if (myScore > best) winOpportunity(s, o); else loseOpportunity(s, o, `appel d'offres attribué à un concurrent (${o.competitors} candidats)`);
        continue;
      }
      const prob = acceptanceProbability(s, o, q);
      if (chance(s, prob)) { winOpportunity(s, o); continue; }
      const ratio = q.price / o.need.budget;
      const desired = o.need.recurring ? q.days : o.need.desiredDays;
      if (o.patience > 0 && ratio < 1.45 && chance(s, 0.75)) {
        const targetPrice = Math.min(q.price * randRange(s, 0.86, 0.95), o.need.budget * randRange(s, 0.9, 1.02) / Math.max(0.8, company.priceSensitivity));
        const targetDays = q.days > desired * 1.1 ? Math.round(desired * randRange(s, 1, 1.1)) : q.days;
        const reason = q.days > desired * 1.1 && ratio < 1.05 ? 'délai trop long' : ratio > 1.05 ? 'prix au-dessus de notre budget' : 'nous attendons un geste commercial';
        o.status = 'négociation'; o.counter = { price: round(Math.min(q.price, targetPrice), 100), days: targetDays, reason };
        notify(s, `${company.name} négocie « ${o.need.name} » : ${reason}. Contre-proposition ${eur(o.counter.price)} / ${o.counter.days} j.`, 'info', 'commercial', { view: 'commercial', id: o.id });
      } else {
        loseOpportunity(s, o, ratio > 1.15 ? 'prix trop élevé' : q.days > desired * 1.3 ? 'délai trop long' : 'une offre concurrente a été retenue');
      }
    }
    if (o.status === 'négociation' && s.day > (o.responseDay ?? 0) + 10) { loseOpportunity(s, o, 'pas de réponse à la contre-proposition'); }
    if (o.status === 'à étudier' && s.day > o.expiresDay) {
      o.status = 'expiré'; o.lostReason = 'Aucune proposition envoyée à temps';
      const p = o.prospectId ? prospectById(s, o.prospectId) : undefined;
      if (p) { p.status = 'perdu'; p.log.push({ day: s.day, text: 'Le besoin a expiré sans proposition' }); }
      notify(s, `Opportunité expirée : « ${o.need.name} » (${companyOf(s, o.companyId).name}) faute de devis.`, 'alerte', 'commercial');
    }
  }
  if (s.opportunities.length > 500) s.opportunities = s.opportunities.filter(o => !['perdu', 'abandonné', 'expiré'].includes(o.status) || s.day - o.createdDay < 120);
}

// ── Demandes spontanées, clients existants, recommandations, appels d'offres ──
function allowedSizes(s: GameState): ClientSize[] {
  return (['TPE', 'PME', 'ETI', 'GE', 'ADMIN'] as ClientSize[]).filter(z => SIZE_INFO[z].minTier <= s.tier);
}

function inboundTick(s: GameState) {
  if (!isWorkday(s.day)) return;
  const mkt = 1 + Math.min(2, s.budgets.marketing / 4000) * 0.5;
  const growthPrio = s.priority === 'croissance' ? 1.2 : 1;
  const pInbound = (0.012 + Math.max(0, s.reputation - 20) / 100 * 0.07) * mkt * growthPrio * s.market.demand * (1 + s.tier * 0.25);
  if (chance(s, pInbound)) {
    const sizes = allowedSizes(s);
    const size = weighted(s, sizes.map(z => [z, z === 'TPE' ? 3 : z === 'PME' ? 3 : z === 'ETI' ? 1.5 * s.reputation / 60 : 0.8 * s.reputation / 70] as [ClientSize, number]));
    const company = makeCompany(s, pickClientSector(s, 'tous'), size, chance(s, 0.6) ? 'région' : 'national');
    const need = makeNeed(s, company);
    if (need) {
      const p: Prospect = { id: uid(s, 'pr'), companyId: company.id, status: 'besoin', interest: randInt(s, 50, 80), quality: 'qualifié', source: 'entrant', createdDay: s.day, lastContactDay: s.day, log: [{ day: s.day, text: 'Demande de devis entrante' }] };
      s.prospects.push(p);
      const o = createOpportunity(s, company, need, 'entrant', p.id);
      p.opportunityId = o.id;
      notify(s, `📨 Demande de devis spontanée de ${company.name} : « ${need.name} ».`, 'succès', 'commercial', { view: 'commercial', id: o.id });
    }
  }
  // clients existants qui reviennent
  for (const c of s.companies) {
    if (c.nextNeedDay < 0 || s.day < c.nextNeedDay) continue;
    c.nextNeedDay = -1;
    const need = makeNeed(s, c);
    if (!need) continue;
    const o = createOpportunity(s, c, need, 'client existant');
    o.budgetKnown = true;
    notify(s, `🔁 ${c.name}, client satisfait, revient avec un nouveau besoin : « ${need.name} ».`, 'succès', 'commercial', { view: 'commercial', id: o.id });
  }
  // recommandations
  while (s.pendingReferrals.length) {
    const fromId = s.pendingReferrals.shift()!;
    const from = companyById(s, fromId);
    const size = from && SIZE_INFO[from.size].minTier <= s.tier ? from.size : 'PME';
    const company = makeCompany(s, from ? (from.sector === 'public' ? 'public' : from.sector) : pickClientSector(s, 'tous'), size, 'région');
    const p: Prospect = { id: uid(s, 'pr'), companyId: company.id, status: 'contacté', interest: randInt(s, 60, 85), quality: 'premium', source: 'recommandation', createdDay: s.day, lastContactDay: s.day, log: [{ day: s.day, text: `Recommandé par ${from?.name ?? 'un client'}` }] };
    s.prospects.push(p);
    notify(s, `👍 ${from?.name ?? 'Un client'} vous recommande à ${company.name}. Organisez un rendez-vous !`, 'succès', 'commercial', { view: 'commercial' });
  }
  // appels d'offres
  if (can(s, 'tenders') && chance(s, 0.006 * s.market.demand * (0.6 + s.reputation / 100))) {
    const size = pick(s, allowedSizes(s).filter(z => z !== 'TPE'));
    const company = makeCompany(s, size === 'ADMIN' ? 'public' : pickClientSector(s, 'tous'), size, 'national');
    const need = makeNeed(s, company);
    if (need && !need.recurring) {
      need.budget = round(need.budget * 1.4, 1000); need.work = Math.round(need.work * 1.35); need.desiredDays = Math.round(need.desiredDays * 1.2); need.strategic = 3;
      const o = createOpportunity(s, company, need, 'appel d\'offres', undefined, true);
      notify(s, `📢 Appel d'offres publié par ${company.name} : « ${need.name} » (~${eur(need.budget, true)}). Clôture dans 12 jours.`, 'info', 'commercial', { view: 'commercial', id: o.id });
    }
  }
}

export function dailyCommercial(s: GameState) {
  campaignTick(s);
  resolveProspectActions(s);
  resolveOpportunities(s);
  inboundTick(s);
}

// ── Actions clients ──
export function retainClient(s: GameState, companyId: string): ActionResult {
  const c = companyById(s, companyId);
  if (!c || !c.isClient) return { ok: false, error: 'Client introuvable.' };
  const cost = round(Math.max(500, Math.min(15000, c.totalBilled * 0.01)), 100);
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  const last = s.lastUpsell['fid' + c.id] ?? -999;
  if (s.day - last < 45) return { ok: false, error: 'Une action de fidélisation a déjà eu lieu récemment pour ce client.' };
  s.lastUpsell['fid' + c.id] = s.day;
  book(s, -cost, 'Marketing', `Fidélisation ${c.name}`);
  c.loyalty = clamp(c.loyalty + 15, 0, 100);
  c.satisfaction = c.satisfaction >= 0 ? clamp(c.satisfaction + 5, 0, 100) : c.satisfaction;
  if (c.nextNeedDay < 0 && c.satisfaction >= 50 && chance(s, 0.4)) c.nextNeedDay = s.day + randInt(s, 10, 45);
  else if (c.nextNeedDay > s.day) c.nextNeedDay = Math.max(s.day + 3, c.nextNeedDay - 15);
  return { ok: true, message: `Action de fidélisation menée auprès de ${c.name} (${eur(cost)}) : fidélité +15.` };
}

export function upsellClient(s: GameState, companyId: string): ActionResult {
  const c = companyById(s, companyId);
  if (!c || !c.isClient) return { ok: false, error: 'Client introuvable.' };
  const last = s.lastUpsell[c.id] ?? -999;
  if (s.day - last < 30) return { ok: false, error: `Proposition déjà faite il y a ${s.day - last} jours. Attendez un peu.` };
  if (s.opportunities.some(o => o.companyId === c.id && ['à étudier', 'devis envoyé', 'négociation'].includes(o.status))) return { ok: false, error: 'Une opportunité est déjà ouverte avec ce client.' };
  s.lastUpsell[c.id] = s.day;
  const p = clamp((c.satisfaction < 0 ? 40 : c.satisfaction) / 100 + c.loyalty / 300 - 0.1, 0.05, 0.9);
  if (!chance(s, p)) { return { ok: false, error: `${c.name} n'a pas de besoin supplémentaire pour le moment.` }; }
  const need = makeNeed(s, c, chance(s, 0.6) ? 'Maintenance' : undefined) ?? makeNeed(s, c, 'Contrat récurrent') ?? makeNeed(s, c);
  if (!need) return { ok: false, error: 'Aucun service complémentaire pertinent.' };
  const o = createOpportunity(s, c, need, 'client existant'); o.budgetKnown = true;
  return { ok: true, id: o.id, message: `${c.name} est intéressé par « ${need.name} ». Préparez un devis.` };
}

export function renegotiateContract(s: GameState, projectId: string, pct: number): ActionResult {
  const p = projectById(s, projectId);
  if (!p || !p.recurring || !['en cours', 'en attente'].includes(p.status)) return { ok: false, error: 'Seuls les contrats récurrents en cours peuvent être renégociés.' };
  const c = companyOf(s, p.companyId);
  const prob = clamp(0.25 + (c.satisfaction - 50) / 100 + c.loyalty / 300 - pct / 30, 0.03, 0.9);
  if (chance(s, prob)) {
    const before = p.recurring.monthlyFee;
    p.recurring.monthlyFee = round(before * (1 + pct / 100), 10);
    return { ok: true, message: `${c.name} accepte la révision tarifaire : ${eur(before)} → ${eur(p.recurring.monthlyFee)} / mois.` };
  }
  c.satisfaction = clamp(c.satisfaction - 8, 0, 100); c.loyalty = clamp(c.loyalty - 10, 0, 100);
  return { ok: false, error: `${c.name} refuse la hausse et se montre agacé (satisfaction −8).` };
}

// ── Études ──
export function marketStudy(s: GameState, needType: string): ActionResult {
  const cost = 1500 + s.tier * 1500;
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  book(s, -cost, 'Marketing', `Étude des prix du marché : ${needType}`);
  s.initiatives.push({ id: uid(s, 'i'), kind: 'étude', label: `Étude de prix : ${needType}`, startDay: s.day, endDay: addWorkdays(s.day, 4), cost, params: { needType }, done: false });
  return { ok: true, message: `Étude de marché lancée (${eur(cost)}, 4 jours ouvrés).` };
}

export function competitorAnalysis(s: GameState): ActionResult {
  const cost = 2500 + s.tier * 2000;
  if (s.cash < cost) return { ok: false, error: `Trésorerie insuffisante (${eur(cost)}).` };
  if (s.initiatives.some(i => i.kind === 'veille' && !i.done)) return { ok: false, error: 'Une analyse est déjà en cours.' };
  book(s, -cost, 'Marketing', 'Analyse de la concurrence');
  s.initiatives.push({ id: uid(s, 'i'), kind: 'veille', label: 'Analyse des concurrents', startDay: s.day, endDay: addWorkdays(s.day, 5), cost, params: {}, done: false });
  return { ok: true, message: `Analyse concurrentielle lancée (${eur(cost)}, 5 jours ouvrés).` };
}

export function competitorReport(s: GameState) {
  const names = ['Nexalia', 'Orbis Groupe', 'Valtera', 'Kéops Services', 'Altima', 'Bréhat & Associés', 'Synerga', 'Proxima'];
  const n = 3 + Math.min(4, s.tier + 1);
  const out: { name: string; priceIndex: number; reputation: number; size: string }[] = [];
  const seedBase = s.day;
  for (let i = 0; i < n; i++) {
    const r = ((seedBase * 9301 + i * 49297) % 233280) / 233280;
    out.push({ name: names[(i + seedBase) % names.length], priceIndex: Math.round(85 + r * 35), reputation: Math.round(35 + r * 50), size: ['TPE', 'PME', 'ETI'][i % 3] });
  }
  return out;
}

export function salesRoleName() { return roleName('sales'); }
export { fullName };
