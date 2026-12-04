// Modales commerciales : campagne de prospection, devis/négociation, fiche prospect.
import { useMemo, useState } from 'react';
import type { ClientSectorId, ClientSize, Quote } from '../../engine/types';
import { useGame, run } from '../../store/gameStore';
import { eur, formatDate, shortDate } from '../../engine/core';
import { CLIENT_SECTORS, NEED_TYPES, SECTOR_MAP, SIZE_INFO, roleName } from '../../engine/data/sectors';
import { COUNTRIES } from '../../engine/data/world';
import {
  abandonOpportunity, acceptCounter, acceptanceProbability, budgetRange, campaignForecast, contactProspect, dropProspect, hasSkills,
  keepProspect, launchCampaign, quoteEstimate, scheduleMeeting, sendQuote, suggestedQuote, salesForce,
} from '../../engine/systems/commercial';
import { fitNeed } from '../../engine/systems/capacity';
import { Badge, Button, Field, KV, Modal, NumberInput, Pill, Progress, Select, Slider, cx, inputCls } from '../components/ui';

export function CampaignModal({ preset }: { preset?: any }) {
  const s = useGame(st => st.game!);
  const close = useGame(st => st.popModal);
  const [name, setName] = useState('');
  const [targetSector, setTargetSector] = useState<ClientSectorId | 'tous'>(preset?.targetSector ?? 'tous');
  const country = COUNTRIES.find(c => c.name === s.company.country) ?? COUNTRIES[0];
  const [territory, setTerritory] = useState('région');
  const [sizes, setSizes] = useState<ClientSize[]>(['TPE', 'PME']);
  const [needType, setNeedType] = useState('tous');
  const [budget, setBudget] = useState(3000);
  const [days, setDays] = useState(10);
  const [quality, setQuality] = useState<'standard' | 'qualifié' | 'premium'>('standard');
  const busyIds = s.campaigns.filter(c => c.endDay > s.day).flatMap(c => c.salesIds);
  const sales = salesForce(s).filter(e => !busyIds.includes(e.id));
  const [salesIds, setSalesIds] = useState<string[]>(sales.filter(e => !e.isFounder).slice(0, 1).map(e => e.id).concat(sales.every(e => e.isFounder) ? sales.map(e => e.id) : []));
  const forecast = campaignForecast(s, { sizes, targetSector, territory, budget, quality, salesIds, startDay: s.day, endDay: s.day + days });
  const needTypes = useMemo(() => Array.from(new Set([s.company.sector, ...s.company.secondarySectors].flatMap(id => SECTOR_MAP[id].needs.map(n => n.type)))), [s.company]);
  const territories = [
    { value: 'local', label: `Ma ville (${s.company.city})` }, { value: 'région', label: `Ma région (${s.company.region})` },
    ...country.regions.filter(r => r.name !== s.company.region).map(r => ({ value: r.name, label: r.name })),
    { value: 'national', label: `National (${country.name})` },
    { value: 'international', label: s.internationalUnlocked ? 'International' : 'International (à débloquer)', disabled: !s.internationalUnlocked },
  ];
  const submit = () => {
    run(st => launchCampaign(st, { name, targetSector, territory, sizes, needType, budget, days, salesIds, quality }), { onOk: close });
  };
  return (
    <Modal title="Lancer une campagne de prospection" icon="🎯" onClose={close} width="max-w-3xl"
      footer={<><Button variant="ghost" onClick={close}>Annuler</Button><Button variant="primary" onClick={submit}>Lancer la campagne ({eur(budget)})</Button></>}>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="space-y-3">
          <Field label="Nom de la campagne (facultatif)"><input className={inputCls} value={name} onChange={e => setName(e.target.value)} placeholder="Ex. : Agences immobilières Q1" /></Field>
          <Field label="Secteur ciblé"><Select value={targetSector} onChange={setTargetSector} options={[{ value: 'tous', label: 'Tous secteurs (selon notre activité)' }, ...CLIENT_SECTORS.map(c => ({ value: c.id, label: `${c.icon} ${c.name}` }))]} /></Field>
          <Field label="Territoire"><Select value={territory} onChange={setTerritory} options={territories} /></Field>
          <Field label="Taille de clientèle">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(SIZE_INFO) as ClientSize[]).map(z => {
                const locked = SIZE_INFO[z].minTier > s.tier;
                return <Pill key={z} active={sizes.includes(z)} onClick={() => { if (locked) return; setSizes(sizes.includes(z) ? sizes.filter(x => x !== z) : [...sizes, z]); }}>{locked ? '🔒 ' : ''}{SIZE_INFO[z].label}</Pill>;
              })}
            </div>
          </Field>
          <Field label="Besoin recherché"><Select value={needType} onChange={setNeedType} options={[{ value: 'tous', label: 'Tous besoins' }, ...NEED_TYPES.filter(t => needTypes.includes(t)).map(t => ({ value: t, label: t }))]} /></Field>
        </div>
        <div className="space-y-3">
          <Field label={`Budget de prospection : ${eur(budget)}`}><Slider value={budget} onChange={setBudget} min={500} max={Math.max(20000, s.tier * 40000)} step={250} /></Field>
          <Field label={`Durée : ${days} jours`}><Slider value={days} onChange={setDays} min={5} max={45} /></Field>
          <Field label="Qualité des prospects souhaitée">
            <div className="flex gap-1.5">{(['standard', 'qualifié', 'premium'] as const).map(q => <Pill key={q} active={quality === q} onClick={() => setQuality(q)}>{q}</Pill>)}</div>
          </Field>
          <Field label="Commerciaux affectés" hint="Chaque commercial ne peut mener qu'une campagne à la fois. Le dirigeant est moins efficace s'il travaille aussi sur des projets.">
            <div className="space-y-1">
              {sales.length === 0 && <div className="text-sm text-rose-600">Aucun commercial disponible.</div>}
              {sales.map(e => (
                <label key={e.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={salesIds.includes(e.id)} onChange={ev => setSalesIds(ev.target.checked ? [...salesIds, e.id] : salesIds.filter(x => x !== e.id))} />
                  {e.firstName} {e.lastName} <span className="text-slate-400">({e.isFounder ? 'dirigeant' : `comp. ${Math.round(e.skill)}`})</span>
                </label>
              ))}
            </div>
          </Field>
          <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3">
            <div className="text-xs font-semibold text-indigo-900 uppercase tracking-wide">Prévision</div>
            <div className="text-2xl font-semibold text-indigo-900 mt-1">≈ {Math.round(forecast.leads)} prospects</div>
            <div className="text-xs text-indigo-800">Coût par prospect ≈ {eur(forecast.costPerLead)} · efficacité commerciale ×{forecast.salesEff.toFixed(2)}</div>
            {s.cash > 0 && budget > s.cash * 0.25 && <div className="text-xs text-rose-700 mt-1.5">⚠️ Ce budget représente {Math.round(budget / s.cash * 100)} % de votre trésorerie (dépensé sur {days} jours).</div>}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function QuoteModal({ id }: { id: string }) {
  const s = useGame(st => st.game!);
  const close = useGame(st => st.popModal);
  const o = s.opportunities.find(x => x.id === id);
  const base = useMemo(() => (o ? suggestedQuote(s, o) : null), [id]);
  const initial = o?.draft ?? base;
  const [q, setQ] = useState<Omit<Quote, 'sentDay'>>(initial ?? { price: 0, days: 30, depositPct: 30, paymentTerms: 30, penaltyPct: 0, warrantyMonths: 3, options: [] });
  if (!o || !base) return <Modal title="Opportunité" onClose={close}>Introuvable.</Modal>;
  const company = s.companies.find(c => c.id === o.companyId)!;
  const n = o.need;
  const [lo, hi] = budgetRange(s, o);
  const prob = acceptanceProbability(s, o, q, o.status === 'négociation' ? 1 : 0);
  const est = quoteEstimate(s, o, q.price);
  const sk = hasSkills(s, n.mix);
  const fit = fitNeed(s, n, n.recurring ? undefined : q.days);
  const canSend = ['à étudier', 'négociation'].includes(o.status);
  const toggle = (opt: string) => setQ({ ...q, options: q.options.includes(opt) ? q.options.filter(x => x !== opt) : [...q.options, opt] });
  const send = () => { const r = run(st => sendQuote(st, o.id, q)); if (r?.ok) close(); };
  return (
    <Modal title={`${o.isTender ? 'Appel d\'offres' : 'Proposition commerciale'} — ${n.name}`} icon={o.isTender ? '📢' : '📝'} onClose={close} width="max-w-4xl"
      footer={<>
        {canSend && <Button variant="ghost" onClick={() => { run(st => abandonOpportunity(st, o.id)); close(); }}>Abandonner</Button>}
        {o.status === 'négociation' && o.counter && <Button variant="success" onClick={() => { const r = run(st => acceptCounter(st, o.id)); if (r?.ok) close(); }}>Accepter la contre-offre ({eur(o.counter.price)})</Button>}
        {canSend ? <Button variant="primary" onClick={send}>{o.status === 'négociation' ? 'Envoyer une nouvelle proposition' : o.isTender ? 'Déposer notre offre' : 'Envoyer le devis'}</Button> : <Badge color="slate">Statut : {o.status}</Badge>}
      </>}>
      <div className="grid md:grid-cols-5 gap-5">
        <div className="md:col-span-2 space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-xs text-slate-500">Client</div>
            <div className="font-semibold">{company.name}</div>
            <div className="text-xs text-slate-500">{CLIENT_SECTORS.find(c => c.id === company.sector)?.name} · {company.size} · {company.city}</div>
            <div className="text-sm text-slate-700 mt-2 italic">« {n.description} »</div>
            <div className="mt-2 space-y-0.5">
              <KV k="Type" v={n.type} />
              <KV k="Budget estimé" v={`${eur(lo, true)} – ${eur(hi, true)}`} />
              <KV k="Délai souhaité" v={n.recurring ? `${n.recurring.months} mois` : `${n.desiredDays} jours`} />
              <KV k="Urgence" v={['', 'Faible', 'Moyenne', 'Forte'][n.urgency]} />
              <KV k="Difficulté" v={'★'.repeat(n.difficulty) + '☆'.repeat(5 - n.difficulty)} />
              <KV k="Importance stratégique" v={['', 'Normale', 'Élevée', 'Majeure'][n.strategic]} />
              <KV k="Charge estimée" v={n.recurring ? `${n.recurring.monthlyWork} u/mois` : `${n.work} unités`} />
              {o.isTender && <KV k="Concurrents" v={`${o.competitors} candidats · clôture ${shortDate(o.expiresDay)}`} />}
              {!o.isTender && o.status === 'à étudier' && <KV k="Expire le" v={formatDate(o.expiresDay)} />}
            </div>
            {!o.budgetKnown && <div className="text-[11px] text-slate-500 mt-2">💡 Une étude des prix du marché (Commercial › Marché) affine la fourchette à ±8 %.</div>}
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="flex justify-between items-center mb-1"><span className="text-xs font-semibold text-slate-600">Capacité de l'équipe pour ce besoin</span><Badge color={fit.verdict === 'ok' ? 'green' : fit.verdict === 'tendu' ? 'amber' : 'red'}>{fit.verdict === 'ok' ? 'absorbable' : fit.verdict}</Badge></div>
            {fit.rows.map(r => (
              <div key={r.role} className="text-sm py-1">
                <div className="flex justify-between"><span>{r.name} <span className="text-slate-400">({Math.round((n.mix[r.role] ?? 0) * 100)} %)</span></span><span className="tabular-nums text-xs text-slate-500">{r.missing ? 'aucun salarié' : `+${Math.round(r.extra)} u/mois · libre ${Math.round(r.free)}`}</span></div>
                <div className="h-1.5 rounded-full bg-slate-100 mt-0.5 overflow-hidden"><div className={cx('h-full', r.loadAfter > 1.05 ? 'bg-rose-500' : r.loadAfter > 0.85 ? 'bg-amber-500' : 'bg-emerald-500')} style={{ width: `${Math.min(100, r.loadAfter * 100)}%` }} /></div>
                <div className="text-[10px] text-slate-400">charge après signature : {r.missing ? '—' : `${Math.round(r.loadAfter * 100)} %`}</div>
              </div>
            ))}
            {fit.realistic !== null && <div className="text-[12px] mt-1.5 flex items-center justify-between gap-2"><span>Délai réaliste avec la capacité libre : <b>{fit.realistic} j</b></span>{fit.realistic !== q.days && <button className="text-indigo-600 hover:underline text-xs" onClick={() => setQ({ ...q, days: fit.realistic! })}>Utiliser</button>}</div>}
            {sk.missing.length > 0 && <div className="text-[11px] text-amber-700 mt-1">Compétences manquantes : le client hésitera et vos équipes seront moins efficaces (recrutez ou sous-traitez).</div>}
          </div>
          {o.status === 'négociation' && o.counter && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm">
              <div className="font-semibold text-amber-900">Contre-proposition du client</div>
              <div className="text-amber-900">Motif : {o.counter.reason}</div>
              <div className="mt-1">Prix : <b>{eur(o.counter.price)}</b> · Délai : <b>{o.counter.days} j</b></div>
              <div className="text-[11px] text-amber-800 mt-1">Patience restante : {Math.max(0, o.patience)} tour(s). Chaque relance réduit les chances.</div>
            </div>
          )}
        </div>
        <div className="md:col-span-3 space-y-3">
          {o.draft && o.status === 'à étudier' && <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-900">🤖 Devis préparé par {o.draftBy} : vérifiez les conditions puis envoyez-le, ou ajustez-le.</div>}
          <div className="grid grid-cols-2 gap-3">
            <Field label={n.recurring ? 'Montant total du contrat' : 'Prix proposé (HT)'} hint={n.recurring ? `soit ${eur(q.price / n.recurring.months)} / mois` : undefined}><NumberInput value={q.price} onChange={v => setQ({ ...q, price: v })} step={100} suffix="€" /></Field>
            <Field label={n.recurring ? 'Durée (jours)' : 'Délai de réalisation'}><NumberInput value={q.days} onChange={v => setQ({ ...q, days: v })} min={5} suffix="j" /></Field>
          </div>
          <Slider value={q.price} onChange={v => setQ({ ...q, price: v })} min={Math.round(n.budget * 0.5 / 100) * 100} max={Math.round(n.budget * 1.6 / 100) * 100} step={100} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {!n.recurring && <Field label="Acompte"><Select value={q.depositPct} onChange={v => setQ({ ...q, depositPct: v })} options={[0, 20, 30, 50].map(v => ({ value: v, label: `${v} %` }))} /></Field>}
            <Field label="Paiement"><Select value={q.paymentTerms} onChange={v => setQ({ ...q, paymentTerms: v })} options={[30, 45, 60].map(v => ({ value: v, label: `${v} jours` }))} /></Field>
            {!n.recurring && <Field label="Pénalités de retard"><Select value={q.penaltyPct} onChange={v => setQ({ ...q, penaltyPct: v })} options={[0, 0.3, 0.5, 1].map(v => ({ value: v, label: v ? `${v} %/jour` : 'Aucune' }))} /></Field>}
            {!n.recurring && <Field label="Garantie"><Select value={q.warrantyMonths} onChange={v => setQ({ ...q, warrantyMonths: v })} options={[0, 3, 6, 12, 24].map(v => ({ value: v, label: v ? `${v} mois` : 'Aucune' }))} /></Field>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {!n.recurring && <Pill active={q.options.includes('jalons')} onClick={() => toggle('jalons')}>Paiement par étapes (30 % à mi-parcours)</Pill>}
            <Pill active={q.options.includes('formation')} onClick={() => toggle('formation')}>Formation des utilisateurs</Pill>
            <Pill active={q.options.includes('qualité premium')} onClick={() => toggle('qualité premium')}>Engagement qualité premium</Pill>
            {!n.recurring && <Pill active={q.options.includes('garantie étendue')} onClick={() => toggle('garantie étendue')}>Support étendu</Pill>}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <div className="text-xs text-slate-500">Probabilité d'acceptation</div>
              <div className={cx('text-3xl font-semibold tabular-nums', prob > 0.55 ? 'text-emerald-600' : prob > 0.3 ? 'text-amber-600' : 'text-rose-600')}>{Math.round(prob * 100)} %</div>
              <Progress value={prob} color={prob > 0.55 ? 'green' : prob > 0.3 ? 'amber' : 'red'} className="mt-1" />
              <div className="text-[11px] text-slate-500 mt-1.5">Prix, délai, réputation ({Math.round(s.reputation)}), compétences des commerciaux, intérêt du prospect et conditions.</div>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <div className="text-xs text-slate-500">Rentabilité prévisionnelle</div>
              <div className={cx('text-3xl font-semibold tabular-nums', est.margin > 0 ? 'text-emerald-600' : 'text-rose-600')}>{Math.round(est.marginPct * 100)} %</div>
              <div className="text-[12px] text-slate-600 mt-1">Coût estimé {eur(est.cost)} → marge {eur(est.margin)}</div>
              <div className="text-[11px] text-slate-500">Main-d'œuvre selon vos salaires actuels + achats ({Math.round(n.materialsRate * 100)} %).</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => setQ({ ...q, price: Math.round(n.budget * 0.9 / 100) * 100 })}>Prix agressif</Button>
            <Button size="sm" variant="ghost" onClick={() => setQ({ ...q, price: base.price })}>Prix recommandé</Button>
            <Button size="sm" variant="ghost" onClick={() => setQ({ ...q, price: Math.round(n.budget * 1.15 / 100) * 100 })}>Prix premium</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function ProspectModal({ id }: { id: string }) {
  const s = useGame(st => st.game!);
  const close = useGame(st => st.popModal);
  const push = useGame(st => st.pushModal);
  const p = s.prospects.find(x => x.id === id);
  if (!p) return <Modal title="Prospect" onClose={close}>Introuvable.</Modal>;
  const c = s.companies.find(x => x.id === p.companyId)!;
  return (
    <Modal title={c.name} icon="🏢" onClose={close}
      footer={<>
        {['nouveau', 'contacté', 'portefeuille'].includes(p.status) && <Button variant="ghost" onClick={() => { run(st => dropProspect(st, p.id)); close(); }}>Refuser</Button>}
        {['nouveau', 'contacté'].includes(p.status) && <Button onClick={() => run(st => keepProspect(st, p.id))}>Conserver en portefeuille</Button>}
        {['nouveau', 'portefeuille'].includes(p.status) && <Button variant="primary" disabled={!!p.pending} onClick={() => run(st => contactProspect(st, p.id))}>Contacter</Button>}
        {p.status === 'contacté' && <><Button disabled={!!p.pending} onClick={() => run(st => contactProspect(st, p.id))}>Relancer</Button><Button variant="primary" disabled={!!p.pending} onClick={() => run(st => scheduleMeeting(st, p.id))}>Organiser un rendez-vous</Button></>}
        {p.status === 'besoin' && p.opportunityId && <Button variant="primary" onClick={() => push({ type: 'quote', id: p.opportunityId! })}>Préparer le devis</Button>}
      </>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <KV k="Secteur" v={CLIENT_SECTORS.find(x => x.id === c.sector)?.name} />
          <KV k="Taille" v={`${c.size} · ${c.headcount.toLocaleString('fr-FR')} salariés`} />
          <KV k="Localisation" v={`${c.city} (${c.region})`} />
          <KV k="CA estimé" v={eur(c.revenue, true)} />
          <KV k="Potentiel" v={'★'.repeat(c.potential)} />
          <KV k="Source" v={p.source} />
          <KV k="Premier contact" v={formatDate(p.createdDay)} />
        </div>
        <div>
          <div className="text-xs text-slate-500">Niveau d'intérêt</div>
          <div className="text-2xl font-semibold">{Math.round(p.interest)}/100</div>
          <Progress value={p.interest / 100} color={p.interest > 55 ? 'green' : p.interest > 30 ? 'amber' : 'red'} />
          <div className="text-xs text-slate-500 mt-2">Statut : <Badge color="indigo">{p.status}</Badge> {p.pending && <Badge color="amber">{p.pending.kind} en cours (le {shortDate(p.pending.dueDay)})</Badge>}{p.meetingDay !== undefined && p.status === 'rdv' && <Badge color="violet">RDV le {shortDate(p.meetingDay)}</Badge>}</div>
          <div className="text-xs text-slate-500 mt-1">Probabilité de conversion estimée : <b>{Math.round(Math.min(90, p.interest * 0.6 + s.reputation * 0.2))} %</b></div>
          <div className="mt-3 text-xs font-semibold text-slate-600">Historique</div>
          <ul className="mt-1 space-y-1 max-h-40 overflow-y-auto">{p.log.slice().reverse().map((l, i) => <li key={i} className="text-[12px] text-slate-600"><span className="text-slate-400 tabular-nums mr-2">{shortDate(l.day)}</span>{l.text}</li>)}</ul>
        </div>
      </div>
    </Modal>
  );
}
