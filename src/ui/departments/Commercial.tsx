import { companyById } from '../../engine/lookup';
import { useState } from 'react';
import type { GameState, Prospect } from '../../engine/types';
import { eur, pct, shortDate } from '../../engine/core';
import { CLIENT_SECTORS, NEED_TYPES, SECTOR_MAP, SIZE_INFO } from '../../engine/data/sectors';
import {
  budgetRange, campaignForecast, competitorAnalysis, competitorReport, contactProspect, marketStudy, pendingSalesActions, salesCapacity, scheduleMeeting,
} from '../../engine/systems/commercial';
import { can, gateMessage } from '../../engine/systems/progression';
import { useGame, run } from '../../store/gameStore';
import { ActionTile, Badge, Button, Card, Empty, Progress, Stat, Table, Tabs, cx, useLimit } from '../components/ui';
import { DeptHeader, NewsCard, ProblemsCard, StaffList, useS } from './shared';
import { DelegationPanel } from './Delegation';
import { CapacitySummary } from './Capacity';
import { segmentLabel, segmentReport } from '../../engine/systems/targeting';

type Tab = 'vue' | 'prospects' | 'opportunités' | 'campagnes' | 'marché' | 'délégation';

export function Commercial() {
  const s = useS();
  const tab0 = useGame(st => st.tab) as Tab | undefined;
  const [tab, setTab] = useState<Tab>(tab0 && ['vue', 'prospects', 'opportunités', 'campagnes', 'marché', 'délégation'].includes(tab0) ? tab0 : 'vue');
  const push = useGame(st => st.pushModal);
  const activeProspects = s.prospects.filter(p => ['nouveau', 'contacté', 'rdv', 'besoin'].includes(p.status));
  const openOpps = s.opportunities.filter(o => ['à étudier', 'devis envoyé', 'négociation'].includes(o.status));
  const conv = s.stats.contractsWon + s.stats.contractsLost ? s.stats.contractsWon / (s.stats.contractsWon + s.stats.contractsLost) : 0;
  const bulkContact = () => {
    let n = 0;
    run(st => { for (const p of st.prospects.filter(p => p.status === 'nouveau' && !p.pending).sort((a, b) => b.interest - a.interest)) { if (contactProspect(st, p.id).ok) n++; else break; } return n ? { ok: true, message: `${n} prospect(s) contacté(s).` } : { ok: false, error: 'Aucun nouveau prospect à contacter ou équipe saturée.' }; });
  };
  const bulkRelaunch = () => {
    run(st => { let n = 0; for (const p of st.prospects.filter(p => p.status === 'contacté' && !p.pending && st.day - p.lastContactDay >= 5)) { if (contactProspect(st, p.id).ok) n++; else break; } return n ? { ok: true, message: `${n} relance(s) envoyée(s).` } : { ok: false, error: 'Aucun prospect à relancer (ou équipe saturée).' }; });
  };
  const bulkMeetings = () => {
    run(st => { let n = 0; for (const p of st.prospects.filter(p => p.status === 'contacté' && !p.pending).sort((a, b) => b.interest - a.interest)) { if (scheduleMeeting(st, p.id).ok) n++; else break; } return n ? { ok: true, message: `${n} demande(s) de rendez-vous envoyée(s).` } : { ok: false, error: 'Aucun prospect contacté disponible pour un rendez-vous.' }; });
  };
  return (
    <div>
      <DeptHeader s={s} dept="commercial" icon="🤝" title="Direction commerciale" missions="Générer des opportunités, trouver des clients et transformer les besoins en contrats signés." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'vue', label: 'Vue d\'ensemble' }, { id: 'prospects', label: 'Prospects', count: activeProspects.length },
        { id: 'opportunités', label: 'Opportunités & devis', count: openOpps.filter(o => o.status !== 'devis envoyé').length },
        { id: 'campagnes', label: 'Campagnes', count: s.campaigns.filter(c => c.endDay > s.day).length }, { id: 'marché', label: 'Marché & concurrence' }, { id: 'délégation', label: s.delegation.commercial.enabled ? 'Délégation ●' : 'Délégation' },
      ]} />
      <div className="pt-4">
        {tab === 'vue' && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-4">
              <Stat label="Prospects actifs" value={activeProspects.length} sub={`${s.stats.prospectsFound} identifiés au total`} />
              <Stat label="Pipeline" value={eur(openOpps.reduce((a, o) => a + o.need.budget, 0), true)} sub={`${openOpps.length} opportunité(s)`} />
              <Stat label="Taux de transformation" value={pct(conv)} sub={`${s.stats.contractsWon} gagnés / ${s.stats.contractsLost} perdus`} />
              <Stat label="Capacité commerciale" value={`${pendingSalesActions(s)}/${salesCapacity(s)}`} tone={pendingSalesActions(s) >= salesCapacity(s) ? 'bad' : undefined} sub="actions en cours" />
              <Stat label="Clients" value={s.companies.filter(c => c.isClient).length} sub={`réputation ${Math.round(s.reputation)}`} />
            </div>
            <div className="grid lg:grid-cols-3 gap-4 mb-4">
              <Card title="Actions commerciales" className="lg:col-span-2">
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
                  <ActionTile icon="🎯" label="Lancer une campagne de prospection" desc="Budget, cible, territoire, durée" onClick={() => push({ type: 'campaign' })} />
                  <ActionTile icon="🏭" label="Clients d'un secteur précis" desc="Ciblage sectoriel" onClick={() => push({ type: 'campaign', preset: { targetSector: SECTOR_MAP[s.company.sector].coreClients[0] } })} />
                  <ActionTile icon="📍" label="Clients d'une ville ou région" desc="Ciblage géographique" onClick={() => push({ type: 'campaign' })} />
                  <ActionTile icon="🏪" label="Cibler petites entreprises & PME" desc="Volume, cycles courts" onClick={() => push({ type: 'campaign' })} />
                  <ActionTile icon="🏛️" label="Grands comptes & administrations" desc={can(s, 'ge') ? 'Gros budgets, exigeants' : gateMessage('ge')} disabled={!can(s, 'eti')} onClick={() => push({ type: 'campaign' })} />
                  <ActionTile icon="📞" label="Contacter les nouveaux prospects" desc="Par ordre d'intérêt" onClick={bulkContact} />
                  <ActionTile icon="🔁" label="Relancer les prospects" desc="Contactés depuis plus de 5 jours" onClick={bulkRelaunch} />
                  <ActionTile icon="📅" label="Organiser des rendez-vous" desc="Avec les prospects contactés" onClick={bulkMeetings} />
                  <ActionTile icon="📝" label="Préparer devis & propositions" desc={`${openOpps.filter(o => o.status === 'à étudier').length} besoin(s) en attente`} onClick={() => setTab('opportunités')} />
                  <ActionTile icon="🤝" label="Négocier les contrats" desc={`${openOpps.filter(o => o.status === 'négociation').length} contre-proposition(s)`} onClick={() => setTab('opportunités')} />
                  <ActionTile icon="💎" label="Fidéliser / services supplémentaires" desc="Depuis le portefeuille clients" onClick={() => useGame.getState().open('clients')} />
                  <ActionTile icon="🔍" label="Analyser concurrents & prix" desc="Études de marché" onClick={() => setTab('marché')} />
                  <ActionTile icon="🤖" label="Déléguer la prospection et les devis" desc={s.delegation.commercial.enabled ? 'Délégation active' : 'Contacts, RDV, devis, négociation'} onClick={() => setTab('délégation')} />
                </div>
              </Card>
              <div className="space-y-4">
                <Card><CapacitySummary s={s} /><p className="text-[11px] text-slate-500 mt-2">Avant de signer, vérifiez que la capacité libre du métier concerné absorbe le projet (détail dans chaque devis).</p></Card>
                <ProblemsCard s={s} dept="commercial" />
              </div>
            </div>
            <div className="grid lg:grid-cols-2 gap-4">
              <Card title="Équipe commerciale"><StaffList s={s} dept="commercial" /></Card>
              <NewsCard s={s} dept="commercial" />
            </div>
          </>
        )}
        {tab === 'prospects' && <ProspectBoard s={s} actions={{ bulkContact, bulkRelaunch, bulkMeetings }} />}
        {tab === 'opportunités' && <Opportunities s={s} />}
        {tab === 'campagnes' && <Campaigns s={s} />}
        {tab === 'marché' && <Market s={s} />}
        {tab === 'délégation' && <DelegationPanel s={s} dept="commercial" />}
      </div>
    </div>
  );
}

function ProspectBoard({ s, actions }: { s: GameState; actions: Record<string, () => void> }) {
  const push = useGame(st => st.pushModal);
  const cols: { id: Prospect['status']; label: string }[] = [
    { id: 'nouveau', label: 'Nouveaux' }, { id: 'contacté', label: 'Contactés' }, { id: 'rdv', label: 'Rendez-vous' }, { id: 'besoin', label: 'Besoin identifié' }, { id: 'portefeuille', label: 'Portefeuille' },
  ];
  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-3">
        <Button size="sm" variant="primary" onClick={() => push({ type: 'campaign' })}>+ Campagne</Button>
        <Button size="sm" onClick={actions.bulkContact}>Contacter les nouveaux</Button>
        <Button size="sm" onClick={actions.bulkRelaunch}>Relancer</Button>
        <Button size="sm" onClick={actions.bulkMeetings}>Demander des rendez-vous</Button>
        <span className="text-xs text-slate-500 self-center">Capacité : {pendingSalesActions(s)}/{salesCapacity(s)} actions simultanées</span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {cols.map(col => {
          const all = s.prospects.filter(p => p.status === col.id).sort((a, b) => b.interest - a.interest);
          const items = all.slice(0, 40);
          return (
            <div key={col.id} className="bg-slate-100/80 rounded-xl p-2 min-h-[200px]">
              <div className="flex justify-between items-center px-1 mb-2"><span className="text-xs font-semibold text-slate-600 uppercase">{col.label}</span><Badge>{all.length}</Badge></div>
              <div className="space-y-2 max-h-[60vh] overflow-y-auto">
                {items.slice(0, 60).map(p => {
                  const c = s.companies.find(x => x.id === p.companyId)!;
                  return (
                    <button key={p.id} onClick={() => push({ type: 'prospect', id: p.id })} className="w-full text-left bg-white rounded-lg border border-slate-200 p-2 hover:border-indigo-300 shadow-sm">
                      <div className="text-[13px] font-medium leading-tight">{c.name}</div>
                      <div className="text-[11px] text-slate-500">{CLIENT_SECTORS.find(x => x.id === c.sector)?.icon} {c.size} · {c.city}</div>
                      <div className="flex items-center gap-1.5 mt-1.5"><Progress value={p.interest / 100} color={p.interest > 55 ? 'green' : p.interest > 30 ? 'amber' : 'red'} /><span className="text-[10px] tabular-nums text-slate-500">{Math.round(p.interest)}</span></div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {p.pending && <Badge color="amber">{p.pending.kind}…</Badge>}
                        {p.status === 'rdv' && p.meetingDay !== undefined && <Badge color="violet">RDV {shortDate(p.meetingDay)}</Badge>}
                        {p.source !== 'campagne' && <Badge color="green">{p.source}</Badge>}
                        {p.quality !== 'standard' && <Badge color="blue">{p.quality}</Badge>}
                      </div>
                      {!p.pending && (col.id === 'nouveau' || col.id === 'contacté' || col.id === 'besoin') && (
                        <div className="mt-1.5 flex gap-1" onClick={e => e.stopPropagation()}>
                          {col.id === 'nouveau' && <span onClick={() => run(st => contactProspect(st, p.id))} className="text-[11px] text-indigo-600 font-medium hover:underline cursor-pointer">Contacter</span>}
                          {col.id === 'contacté' && <span onClick={() => run(st => scheduleMeeting(st, p.id))} className="text-[11px] text-indigo-600 font-medium hover:underline cursor-pointer">Organiser un RDV</span>}
                          {col.id === 'besoin' && p.opportunityId && <span onClick={() => push({ type: 'quote', id: p.opportunityId! })} className="text-[11px] text-indigo-600 font-medium hover:underline cursor-pointer">Préparer le devis</span>}
                        </div>
                      )}
                    </button>
                  );
                })}
                {!items.length && <div className="text-[11px] text-slate-400 text-center py-4">—</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Opportunities({ s }: { s: GameState }) {
  const push = useGame(st => st.pushModal);
  const [showClosed, setShowClosed] = useState(false);
  const list = s.opportunities.filter(o => showClosed || ['à étudier', 'devis envoyé', 'négociation'].includes(o.status)).slice().reverse();
  const [lim, more] = useLimit(list.length, 80);
  if (!list.length && !showClosed) return <Empty icon="📝" title="Aucune opportunité ouverte" text="Les besoins apparaissent après un rendez-vous commercial, une demande entrante, une recommandation ou un appel d'offres." action={<Button variant="primary" onClick={() => push({ type: 'campaign' })}>Lancer une prospection</Button>} />;
  return (
    <div>
      <label className="text-xs text-slate-600 flex items-center gap-1.5 mb-2"><input type="checkbox" checked={showClosed} onChange={e => setShowClosed(e.target.checked)} /> Afficher les opportunités closes</label>
      <Card padded={false}>
        <Table head={['Client', 'Besoin', 'Budget estimé', 'Source', 'Statut', 'Échéance', '']}>
          {list.slice(0, lim).map(o => {
            const c = companyById(s, o.companyId)!;
            const [lo, hi] = budgetRange(s, o);
            const statusColor = o.status === 'gagné' ? 'green' : ['perdu', 'expiré', 'abandonné'].includes(o.status) ? 'red' : o.status === 'négociation' ? 'amber' : o.status === 'à étudier' ? 'indigo' : 'slate';
            return (
              <tr key={o.id} className="hover:bg-slate-50">
                <td className="py-2 px-2"><button className="font-medium hover:underline text-left" onClick={() => push({ type: 'client', id: c.id })}>{c.name}</button><div className="text-[11px] text-slate-500">{c.size} · {c.city}</div></td>
                <td className="py-2 px-2">{o.need.name}{o.isTender && <Badge color="violet" className="ml-1">AO</Badge>}{o.draft && o.status === 'à étudier' && <Badge color="green" className="ml-1">devis prêt</Badge>}{o.need.recurring && <Badge color="cyan" className="ml-1">récurrent</Badge>}</td>
                <td className="py-2 px-2 tabular-nums whitespace-nowrap">{eur(lo, true)} – {eur(hi, true)}</td>
                <td className="py-2 px-2 text-xs">{o.source}</td>
                <td className="py-2 px-2"><Badge color={statusColor as any}>{o.status}</Badge>{o.lostReason && <div className="text-[10px] text-slate-400">{o.lostReason}</div>}</td>
                <td className="py-2 px-2 text-xs tabular-nums">{o.status === 'devis envoyé' ? `réponse ~${shortDate(o.responseDay ?? s.day)}` : o.status === 'à étudier' ? `expire ${shortDate(o.expiresDay)}` : ''}</td>
                <td className="py-2 px-2 text-right"><Button size="sm" variant={o.status === 'à étudier' || o.status === 'négociation' ? 'primary' : 'ghost'} onClick={() => push({ type: 'quote', id: o.id })}>{o.status === 'à étudier' ? (o.draft ? 'Valider le devis' : 'Préparer le devis') : o.status === 'négociation' ? 'Négocier' : 'Voir'}</Button></td>
              </tr>
            );
          })}
        </Table>
        {more}
      </Card>
    </div>
  );
}

function Campaigns({ s }: { s: GameState }) {
  const push = useGame(st => st.pushModal);
  const list = s.campaigns.slice().reverse();
  return (
    <div>
      <div className="flex justify-between mb-3"><span className="text-sm text-slate-500">{s.campaigns.filter(c => c.endDay > s.day).length} campagne(s) en cours</span><Button variant="primary" onClick={() => push({ type: 'campaign' })}>+ Nouvelle campagne</Button></div>
      <SegmentCard s={s} />
      {!list.length && <Empty icon="📣" title="Aucune campagne" text="Une campagne génère des prospects chaque jour selon le budget, la cible et les commerciaux affectés." />}
      <div className="grid md:grid-cols-2 gap-3">
        {list.map(c => {
          const prog = Math.min(1, (s.day - c.startDay) / Math.max(1, c.endDay - c.startDay));
          const f = campaignForecast(s, c);
          return (
            <Card key={c.id}>
              <div className="flex justify-between items-start"><div className="font-semibold text-sm">{c.name}</div><Badge color={c.endDay > s.day ? 'green' : 'slate'}>{c.endDay > s.day ? 'en cours' : 'terminée'}</Badge></div>
              <div className="text-xs text-slate-500 mt-0.5">{c.targetSector === 'tous' ? 'Tous secteurs' : CLIENT_SECTORS.find(x => x.id === c.targetSector)?.name} · {c.territory} · {c.sizes.map(z => SIZE_INFO[z].label).join(', ')} · {c.needType === 'tous' ? 'tous besoins' : c.needType} · {c.quality}</div>
              <Progress value={prog} className="mt-2" />
              <div className="grid grid-cols-3 text-center mt-2 text-sm">
                <div><div className="text-[11px] text-slate-500">Prospects</div><div className="font-semibold">{c.prospectsFound}{c.endDay > s.day && <span className="text-xs text-slate-400"> / ~{Math.round(f.leads)}</span>}</div></div>
                <div><div className="text-[11px] text-slate-500">Dépensé</div><div className="font-semibold tabular-nums">{eur(c.spent, true)} / {eur(c.budget, true)}</div></div>
                <div><div className="text-[11px] text-slate-500">Coût / prospect</div><div className="font-semibold tabular-nums">{c.prospectsFound ? eur(c.spent / c.prospectsFound) : '—'}</div></div>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Du {shortDate(c.startDay)} au {shortDate(c.endDay)} · {c.salesIds.length} commercial(aux)</div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function SegmentCard({ s }: { s: GameState }) {
  const [all, setAll] = useState(false);
  const r = s.delegation.commercial;
  const segs = segmentReport(s, { territory: r.territory, quality: r.quality === 'auto' ? 'qualifié' : r.quality });
  const tested = segs.filter(x => x.leads > 0);
  const rows = all ? segs : tested.length ? tested : segs.slice(0, 6);
  const best = segs[0]?.roi ?? 1;
  return (
    <Card title="Rendement par segment" className="mb-4" action={<button className="text-xs text-indigo-600" onClick={() => setAll(!all)}>{all ? 'Segments testés' : 'Tous les segments'}</button>}>
      <p className="text-[11px] text-slate-500 mb-2">Prospects issus de campagnes, suivis jusqu'à la signature. « Rendement attendu » combine les résultats mesurés et une estimation a priori (secteur de prédilection, taille), d'autant plus fiable que le segment a été testé.</p>
      <Table head={['Segment', 'Prospects', 'Coût', 'Opport.', 'Signés', 'CA signé', 'Marge', 'Marge / € mesurée', 'Rendement attendu']}>
        {rows.map(x => (
          <tr key={x.key}>
            <td className="py-1.5 px-2 whitespace-nowrap text-xs">{segmentLabel(x.sector, x.size)}</td>
            <td className="px-2 tabular-nums">{x.leads}{x.leads > x.closed && <span className="text-slate-400 text-xs"> ({x.leads - x.closed} en cours)</span>}</td>
            <td className="px-2 tabular-nums">{eur(x.cost, true)}</td>
            <td className="px-2 tabular-nums">{x.opps}</td>
            <td className="px-2 tabular-nums">{x.won}{x.closed ? <span className="text-slate-400 text-xs"> ({Math.round(x.won / x.closed * 100)} %)</span> : null}</td>
            <td className="px-2 tabular-nums">{eur(x.revenue, true)}</td>
            <td className="px-2 tabular-nums">{eur(x.margin, true)}</td>
            <td className="px-2 tabular-nums">{x.observedRoi === null ? <span className="text-slate-400 text-xs">pas assez de recul</span> : `${x.observedRoi.toFixed(1).replace('.', ',')} €`}</td>
            <td className="px-2"><div className="flex items-center gap-1.5"><div className="w-16 h-1.5 bg-slate-100 rounded"><div className="h-1.5 rounded bg-indigo-500" style={{ width: `${Math.max(4, x.roi / best * 100)}%` }} /></div><span className="text-xs tabular-nums">{x.roi.toFixed(1).replace('.', ',')} €</span><span className="text-[10px] text-slate-400">{Math.round(x.confidence * 100)} % mesuré</span></div></td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

function Market({ s }: { s: GameState }) {
  const types = NEED_TYPES.filter(t => [s.company.sector, ...s.company.secondarySectors].some(id => SECTOR_MAP[id].needs.some(n => n.type === t)));
  const intel = s.market.competitorIntelUntil > s.day;
  const pending = s.initiatives.filter(i => !i.done && (i.kind === 'étude' || i.kind === 'veille'));
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <Card title="Conjoncture">
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Demande" value={`×${s.market.demand.toFixed(2)}`} tone={s.market.demand < 0.9 ? 'bad' : 'good'} sub={s.market.crisisUntil > s.day ? 'crise en cours' : 'normale'} />
          <Stat label="Concurrence" value={`×${s.market.competition.toFixed(2)}`} tone={s.market.competition > 1.1 ? 'bad' : undefined} />
          <Stat label="Indice des coûts" value={`×${s.market.costIndex.toFixed(2)}`} />
        </div>
        <p className="text-xs text-slate-500 mt-3">Le prix moyen du marché dans votre secteur est d'environ {SECTOR_MAP[s.company.sector].unitPrice} € par unité de travail. Les clients comparent votre prix à leur budget : trop cher, vous perdez le contrat ; trop bas, vous détruisez votre marge.</p>
      </Card>
      <Card title="Analyse des concurrents">
        {intel ? (
          <Table head={['Concurrent', 'Indice prix', 'Réputation', 'Taille']}>
            {competitorReport(s).map(c => <tr key={c.name}><td className="py-1.5 px-2">{c.name}</td><td className="px-2">{c.priceIndex}</td><td className="px-2">{c.reputation}</td><td className="px-2">{c.size}</td></tr>)}
          </Table>
        ) : <p className="text-sm text-slate-600">Commandez une analyse concurrentielle pour connaître le positionnement de vos concurrents et affûter vos argumentaires (+6 % d'acceptation des devis pendant 4 mois).</p>}
        <Button className="mt-3" onClick={() => run(st => competitorAnalysis(st))} disabled={pending.some(i => i.kind === 'veille')}>{pending.some(i => i.kind === 'veille') ? 'Analyse en cours…' : `Analyser les concurrents (${eur(2500 + s.tier * 2000)})`}</Button>
      </Card>
      <Card title="Études des prix du marché" className="lg:col-span-2">
        <p className="text-xs text-slate-500 mb-2">Une étude affine l'estimation du budget des clients (±8 % au lieu de ±25 %) pour ce type de besoin pendant 5 mois.</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {types.map(t => {
            const until = s.market.studies[t] ?? -1;
            const running = pending.some(i => i.kind === 'étude' && i.params.needType === t);
            return (
              <div key={t} className={cx('flex items-center justify-between p-2 rounded-lg border', until > s.day ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-white')}>
                <div className="text-sm">{t}<div className="text-[11px] text-slate-500">{until > s.day ? `valable jusqu'au ${shortDate(until)}` : running ? 'étude en cours…' : 'non étudié'}</div></div>
                <Button size="sm" disabled={running || until > s.day} onClick={() => run(st => marketStudy(st, t))}>{eur(1500 + s.tier * 1500, true)}</Button>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
