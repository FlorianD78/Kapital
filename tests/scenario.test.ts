// Scénario de test obligatoire (§22 du cahier des charges), joué de bout en bout sur le moteur réel.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/engine/newGame';
import { advanceDay } from '../src/engine/simulation';
import type { GameState } from '../src/engine/types';
import { interviewCandidate, offerCandidate, startRecruitment } from '../src/engine/systems/hr';
import { acceptCounter, contactProspect, launchCampaign, scheduleMeeting, sendQuote, suggestedQuote, upsellClient } from '../src/engine/systems/commercial';
import { assignEmployee, contributorQuality, deliverProject, estimatedQuality, planDay, progress } from '../src/engine/systems/projects';
import { metrics, remindInvoice, takeLoan } from '../src/engine/systems/finance';
import { addDesks } from '../src/engine/systems/strategy';
import { exportSave, importSave } from '../src/engine/save';

const log: string[] = [];
const step = (n: number, txt: string) => log.push(`${String(n).padStart(2)}. ${txt}`);

function run(s: GameState, days: number, until?: () => boolean) {
  for (let i = 0; i < days; i++) {
    advanceDay(s);
    // les événements aléatoires sont résolus avec le premier choix pour ne pas bloquer le scénario
    s.pendingEvents = [];
    if (until?.()) return true;
  }
  return until ? until() : true;
}

/** Pilote automatique minimal : ce que ferait un joueur attentif pour faire tourner l'entreprise */
function autopilot(s: GameState, protectedOpp?: string) {
  const salesIds = s.employees.filter(e => e.role === 'sales' && e.status === 'actif').map(e => e.id);
  if (salesIds.length && !s.campaigns.some(c => c.endDay > s.day) && s.cash > 20000)
    launchCampaign(s, { targetSector: 'tous', territory: 'région', sizes: ['TPE', 'PME'], needType: 'tous', budget: 3000, days: 10, salesIds, quality: 'standard' });
  for (const p of s.prospects) {
    if (p.pending) continue;
    if (p.status === 'nouveau' && p.interest > 25) contactProspect(s, p.id);
    else if (p.status === 'contacté') scheduleMeeting(s, p.id);
  }
  for (const o of s.opportunities) {
    if (o.id === protectedOpp) continue;
    if (o.status === 'à étudier') sendQuote(s, o.id, { ...suggestedQuote(s, o), price: Math.round(o.need.budget * 0.98) });
    else if (o.status === 'négociation') acceptCounter(s, o.id);
  }
  for (const pr of s.projects.filter(x => ['à planifier', 'en attente', 'en cours', 'en retard', 'en difficulté'].includes(x.status))) {
    for (const e of s.employees.filter(e => (e.role === 'dev' || e.role === 'designer' || e.role === 'qa') && e.status === 'actif' && e.assignments.length === 0)) assignEmployee(s, pr.id, e.id);
  }
  for (const pr of s.projects.filter(x => x.status === 'en validation')) if (s.day >= (pr.validationDay ?? 0)) deliverProject(s, pr.id);
  if (s.day % 7 === 0) for (const i of s.invoices.filter(i => i.status === 'en retard' || i.status === 'impayée')) remindInvoice(s, i.id);
}

function play(s: GameState, days: number, until?: () => boolean) {
  for (let i = 0; i < days; i++) { autopilot(s); run(s, 1); if (until?.()) return true; }
  return until ? until() : true;
}

function hire(s: GameState, role: string, count: number) {
  const r = startRecruitment(s, role, 'confirmé', count, 'annonce', 12);
  expect(r.ok, (r as any).error).toBe(true);
  let hired = 0;
  for (let d = 0; d < 60 && hired < count; d++) {
    run(s, 1);
    for (const c of s.candidates.filter(c => c.role === role && c.status === 'disponible')) {
      if (!c.interviewed) { interviewCandidate(s, c.id); continue; }
      const pending = s.candidates.filter(x => x.role === role && x.status === 'offre').length;
      if (hired + pending < count) offerCandidate(s, c.id, Math.round(c.expectedSalary * 1.05));
    }
    hired = s.employees.filter(e => e.role === role && !e.isFounder).length;
  }
  return hired;
}

describe('Scénario obligatoire Kapital', () => {
  it('joue les 23 étapes de bout en bout', () => {
    // 1-2
    const s = createGame({ name: 'Codexia', ceo: 'Flo Martin', slogan: '', logo: { initials: 'CX', color: '#6366f1', shape: 'hex' }, city: 'Rennes', region: 'Bretagne', country: 'France', sector: 'software', capital: 100000, difficulty: 'normal', premisesId: 3, seed: 42 });
    expect(s.company.sector).toBe('software');
    expect(s.premises.typeId).toBe(3);
    step(1, `Entreprise de développement logiciel créée, trésorerie ${Math.round(s.cash)} € (capital 100 000 €)`);
    step(2, `Installée dans un « Petit bureau » (${s.premises.desks} postes)`);

    // 3 — recrutement : 2 développeurs + 1 commercial
    const devs = hire(s, 'dev', 2);
    const sales = hire(s, 'sales', 1);
    expect(devs).toBe(2); expect(sales).toBe(1);
    run(s, 40, () => s.employees.every(e => e.status !== 'arrivée'));
    expect(s.employees.filter(e => e.status === 'arrivée').length).toBe(0);
    step(3, `Recrutés : ${s.employees.filter(e => !e.isFounder).map(e => `${e.firstName} (${e.role}, compétence ${e.skill})`).join(', ')} — jour ${s.day}`);

    // 4 — campagne de prospection auprès des agences immobilières
    const salesEmp = s.employees.find(e => e.role === 'sales')!;
    const c = launchCampaign(s, { targetSector: 'realestate', territory: 'région', sizes: ['TPE', 'PME'], needType: 'Logiciel', budget: 5000, days: 10, salesIds: [salesEmp.id], quality: 'qualifié' });
    expect(c.ok, (c as any).error).toBe(true);
    step(4, 'Campagne lancée : immobilier, Bretagne, TPE/PME, besoin « Logiciel », 5 000 €, 10 jours');

    // 5 — génération de prospects
    run(s, 10);
    const found = s.prospects.filter(p => p.campaignId === (c as any).id);
    expect(found.length).toBeGreaterThan(2);
    expect(found.every(p => s.companies.find(co => co.id === p.companyId)!.sector === 'realestate')).toBe(true);
    step(5, `${found.length} prospects immobiliers générés (ex. ${s.companies.find(co => co.id === found[0].companyId)!.name})`);

    // 6-8 — contact, rendez-vous, besoin
    let opp = undefined as any;
    for (let round = 0; round < 40 && !opp; round++) {
      for (const p of s.prospects) {
        if (p.pending) continue;
        if (p.status === 'nouveau') contactProspect(s, p.id);
        else if (p.status === 'contacté') scheduleMeeting(s, p.id);
      }
      run(s, 1);
      opp = s.opportunities.find(o => o.status === 'à étudier' && o.need.templateId === 'sw_app');
    }
    expect(opp).toBeTruthy();
    const prospect = s.prospects.find(p => p.id === opp.prospectId)!;
    expect(prospect.log.some(l => l.text.includes('Premier échange'))).toBe(true);
    step(6, `Prospect intéressé : ${s.companies.find(co => co.id === opp.companyId)!.name} (intérêt ${Math.round(prospect.interest)})`);
    step(7, 'Rendez-vous commercial organisé par le commercial');
    expect(opp.need.name).toBe('Logiciel de gestion immobilière');
    step(8, `Besoin présenté : « ${opp.need.name} », budget ${opp.need.budget} €, ${opp.need.work} unités de travail`);

    // 9-11 — devis, négociation, signature
    const base = suggestedQuote(s, opp);
    let price = Math.round(opp.need.budget * 1.12);
    let contract = false, negotiated = false;
    for (let attempt = 0; attempt < 6 && !contract; attempt++) {
      const r = sendQuote(s, opp.id, { ...base, price });
      expect(r.ok, (r as any).error).toBe(true);
      run(s, 8, () => opp.status !== 'devis envoyé');
      if (opp.status === 'négociation') {
        negotiated = true;
        step(10, `Le client négocie : ${opp.counter.reason} → contre-offre ${opp.counter.price} € / ${opp.counter.days} j`);
        const a = acceptCounter(s, opp.id); expect(a.ok).toBe(true); contract = true;
      } else if (opp.status === 'gagné') contract = true;
      else {
        // perdu : on retente avec un nouveau besoin du même type
        price = Math.round(price * 0.92);
        const next = s.opportunities.find(o => o.status === 'à étudier' && o.need.templateId === 'sw_app');
        if (!next) {
          for (let k = 0; k < 30 && !s.opportunities.find(o => o.status === 'à étudier' && o.need.templateId === 'sw_app'); k++) {
            for (const p of s.prospects) { if (p.pending) continue; if (p.status === 'nouveau') contactProspect(s, p.id); else if (p.status === 'contacté') scheduleMeeting(s, p.id); }
            run(s, 1);
          }
        }
        opp = s.opportunities.find(o => o.status === 'à étudier' && o.need.templateId === 'sw_app') ?? opp;
      }
    }
    expect(contract).toBe(true);
    step(9, `Devis préparé et envoyé (${price} €, ${base.days} j, acompte ${base.depositPct} %)`);
    if (!negotiated) step(10, 'Le client a accepté sans contre-proposition');
    step(11, `Contrat accepté : ${opp.quote.price} €`);

    // 12 — projet créé automatiquement
    const project = s.projects.find(p => p.opportunityId === opp.id)!;
    expect(project).toBeTruthy();
    expect(s.invoices.some(i => i.projectId === project.id && i.label.startsWith('Acompte'))).toBe(true);
    step(12, `Projet créé automatiquement : « ${project.name} » (échéance J+${project.dueDay - s.day}), acompte facturé`);

    // 13 — affectation des deux développeurs
    const [d1, d2] = s.employees.filter(e => e.role === 'dev' && !e.isFounder);
    expect(assignEmployee(s, project.id, d1.id).ok).toBe(true);
    expect(assignEmployee(s, project.id, d2.id).ok).toBe(true);
    const plan2 = planDay(s, project);
    step(13, `Deux développeurs affectés : ${plan2.daily.toFixed(1)} unités/jour`);

    // 14 — progression quotidienne
    const p0 = progress(project);
    run(s, 7);
    const p1 = progress(project);
    expect(p1).toBeGreaterThan(p0);
    step(14, `Progression sur 7 jours : ${(p0 * 100).toFixed(1)} % → ${(p1 * 100).toFixed(1)} %`);

    // 15 — un troisième développeur accélère la production (le dirigeant, développeur)
    const before = planDay(s, project);
    const founder = s.employees.find(e => e.isFounder)!;
    expect(assignEmployee(s, project.id, founder.id).ok).toBe(true);
    const after = planDay(s, project);
    expect(after.daily).toBeGreaterThan(before.daily * 1.2);
    expect(after.etaDay).toBeLessThanOrEqual(before.etaDay);
    step(15, `3e développeur : ${before.daily.toFixed(1)} → ${after.daily.toFixed(1)} unités/jour, fin estimée avancée de ${before.etaDay - after.etaDay} jours`);

    // 16 — compétence et expérience influencent la qualité
    const junior = { ...d1, skill: 35, experience: 0 };
    const expert = { ...d1, skill: 90, experience: 14 };
    expect(contributorQuality(expert)).toBeGreaterThan(contributorQuality(junior) + 25);
    step(16, `Qualité individuelle : junior ${contributorQuality(junior).toFixed(0)} vs expert ${contributorQuality(expert).toFixed(0)} ; qualité projet estimée ${estimatedQuality(project, after).toFixed(0)}/100`);

    // trésorerie de sécurité : prêt bancaire si nécessaire (action réelle de la direction financière)
    if (s.cash < 30000) { const l = takeLoan(s, 60000, 36); expect(l.ok, (l as any).error).toBe(true); log.push(`    (prêt bancaire de 60 000 € souscrit pour sécuriser la trésorerie)`); }

    // 17-18 — fin du projet et livraison
    const revBefore = s.stats.totalRevenue;
    play(s, 200, () => project.status === 'en validation');
    expect(project.status).toBe('en validation');
    step(17, `Projet terminé le jour ${s.day} (recette interne)`);
    run(s, 5, () => s.day >= (project.validationDay ?? 0));
    const repBefore = s.reputation;
    if (project.status === 'en validation') { const d = deliverProject(s, project.id); expect(d.ok, (d as any).error).toBe(true); }
    expect(project.status).toBe('livré');
    const repAfter = s.reputation;
    step(18, `Livré au client — qualité ${project.quality}/100, satisfaction ${project.satisfaction}/100`);

    // 19-20 — règlement et mise à jour des finances
    const invs = s.invoices.filter(i => i.projectId === project.id);
    let reminders = 0;
    for (let d = 0; d < 250 && invs.some(i => i.status !== 'payée'); d++) {
      play(s, 1);
      // la direction financière relance chaque semaine les factures échues
      if (d % 7 === 6) for (const i of invs.filter(i => i.status === 'en retard' || i.status === 'impayée')) { if (remindInvoice(s, i.id).ok) reminders++; }
    }
    expect(s.gameOver).toBeUndefined();
    if (reminders) log.push(`    (facture en souffrance : ${reminders} relance(s) avant règlement)`);
    expect(invs.every(i => i.status === 'payée')).toBe(true);
    const billed = invs.reduce((a, i) => a + i.amount, 0);
    step(19, `Factures réglées : ${invs.length} facture(s), ${Math.round(billed)} € encaissés`);
    const m = metrics(s);
    expect(s.stats.totalRevenue).toBeGreaterThan(revBefore);
    expect(s.months.some(x => (x.byCategory['Contrats'] ?? 0) > 0)).toBe(true);
    step(20, `CA cumulé ${Math.round(s.stats.totalRevenue)} €, trésorerie ${Math.round(s.cash)} €, résultat 12 mois ${Math.round(m.profit12)} €, marge projet ${Math.round(project.contractAmount - project.costs.labor)} €`);

    // 21 — la satisfaction améliore la réputation
    if ((project.satisfaction ?? 0) >= 60) expect(repAfter).toBeGreaterThan(repBefore);
    else expect(repAfter).toBeLessThanOrEqual(repBefore + 0.01);
    step(21, `Réputation à la livraison ${repBefore.toFixed(1)} → ${repAfter.toFixed(1)} (satisfaction ${project.satisfaction}) ; aujourd'hui ${s.reputation.toFixed(1)}`);

    // 22 — le client peut générer un nouveau besoin
    const client = s.companies.find(co => co.id === project.companyId)!;
    expect(client.isClient).toBe(true);
    let newNeed = client.nextNeedDay > 0;
    for (let k = 0; k < 24 && !newNeed; k++) {
      const r = upsellClient(s, client.id);
      newNeed = r.ok || s.opportunities.some(o => o.companyId === client.id && o.createdDay > (project.deliveredDay ?? 0));
      if (!newNeed) play(s, 31);
    }
    expect(newNeed).toBe(true);
    step(22, `Le client ${client.name} revient avec un nouveau besoin`);

    // 23 — réinvestissement
    const desks = s.premises.desks;
    const add = addDesks(s, 2);
    expect(add.ok, (add as any).error).toBe(true);
    expect(s.premises.desks).toBe(desks + 2);
    const rec = startRecruitment(s, 'designer', 'confirmé', 1, 'annonce', 10);
    expect(rec.ok, (rec as any).error).toBe(true);
    step(23, `Réinvestissement : +2 postes (${s.premises.desks}), recrutement d'un designer lancé — trésorerie ${Math.round(s.cash)} €`);

    // sauvegarde / rechargement
    const copy = importSave(exportSave(s));
    console.log('\n' + log.join('\n') + '\n');
    expect(copy.day).toBe(s.day);
    expect(copy.projects.length).toBe(s.projects.length);

  });

  it('simule 3 ans sans erreur ni valeur incohérente', () => {
    const s = createGame({ name: 'Stress', ceo: 'Test User', slogan: '', logo: { initials: 'ST', color: '#000', shape: 'circle' }, city: 'Lyon', region: 'Auvergne-Rhône-Alpes', country: 'France', sector: 'construction', capital: 500000, difficulty: 'normal', premisesId: 3, seed: 7 });
    for (let d = 0; d < 365 * 3 && !s.gameOver; d++) {
      advanceDay(s);
      s.pendingEvents = [];
      expect(Number.isFinite(s.cash)).toBe(true);
      expect(Number.isFinite(s.reputation)).toBe(true);
    }
    expect(s.months.length).toBeGreaterThan(30);
  });
});
