import { metrics } from '../cached';
import { useState } from 'react';
import type { SectorId } from '../../engine/types';
import { eur, formatDate, pct, shortDate } from '../../engine/core';
import { SECTORS, SECTOR_MAP } from '../../engine/data/sectors';
import { COUNTRIES, INTERNATIONAL_ZONES } from '../../engine/data/world';

import { TIERS, can, gateMessage } from '../../engine/systems/progression';
import {
  acquire, closeActivity, createHolding, createSubsidiary, ipoConditions, launchActivity, launchIPO, launchInternational, launchOffer, launchRD,
  openAgency, prepareIPO, refreshTargets, sellSubsidiary, strategyCatalog,
} from '../../engine/systems/strategy';
import { useGame, run } from '../../store/gameStore';
import { Badge, Button, Card, Field, KV, NumberInput, Progress, Select, Slider, Stat, Table, inputCls } from '../components/ui';
import { useS } from './shared';

export function Strategy() {
  const s = useS();
  const push = useGame(st => st.pushModal);
  const open = useGame(st => st.open);
  const cat = strategyCatalog(s);
  const m = metrics(s);
  const [sector, setSector] = useState<SectorId>(SECTORS.find(x => x.id !== s.company.sector)!.id);
  const country = COUNTRIES.find(c => c.name === s.company.country) ?? COUNTRIES[0];
  const [city, setCity] = useState(country.regions.find(r => r.name !== s.company.region)?.name ?? 'national');
  const [offerName, setOfferName] = useState(`${s.company.name} Cloud`);
  const [offerPrice, setOfferPrice] = useState(290);
  const [float, setFloat] = useState(0.2);
  const ipo = ipoConditions(s);
  const ongoing = s.initiatives.filter(i => !i.done && !['étude', 'veille', 'recouvrement'].includes(i.kind));
  const gate = (f: string) => !can(s, f) ? <div className="text-[11px] text-amber-700 mt-1">🔒 {gateMessage(f)}</div> : null;
  return (
    <div>
      <div className="flex items-start gap-4 mb-4">
        <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-2xl shadow-sm">🎯</div>
        <div><h2 className="text-xl font-semibold">Stratégie & développement</h2><p className="text-sm text-slate-500">Chaque décision mobilise des ressources et comporte des risques. Palier actuel : <b>{TIERS[s.tier].name}</b>.</p></div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-4">
        <Stat label="Valorisation" value={eur(m.valuation, true)} />
        <Stat label="CA consolidé 12 m" value={eur(m.consolidated12, true)} />
        <Stat label="Filiales" value={s.subsidiaries.length} sub={`${s.subsidiaries.reduce((a, x) => a + x.headcount, 0)} salariés`} />
        <Stat label="Établissements" value={1 + s.sites.length} sub={s.internationalUnlocked ? 'présence internationale' : 'national'} />
        <Stat label="Activités" value={1 + s.company.secondarySectors.length} sub={[s.company.sector, ...s.company.secondarySectors].map(x => SECTOR_MAP[x].short).join(', ')} />
      </div>
      {ongoing.length > 0 && (
        <Card title="Initiatives en cours" className="mb-4">
          {ongoing.map(i => <div key={i.id} className="mb-2"><div className="flex justify-between text-sm"><span>{i.label}</span><span className="text-slate-500 text-xs">fin le {shortDate(i.endDay)}</span></div><Progress value={(s.day - i.startDay) / Math.max(1, i.endDay - i.startDay)} className="mt-1" /></div>)}
        </Card>
      )}
      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="🧭 Nouvelle activité">
          <p className="text-xs text-slate-500 mb-2">Ajoute les prestations d'un autre secteur à votre offre (nouveaux besoins clients, nouveaux métiers).</p>
          <Select value={sector} onChange={setSector} options={SECTORS.filter(x => x.id !== s.company.sector && !s.company.secondarySectors.includes(x.id)).map(x => ({ value: x.id, label: `${x.icon} ${x.name}` }))} />
          <Button className="mt-2 w-full" variant="primary" disabled={!can(s, 'activity')} onClick={() => run(st => launchActivity(st, sector))}>Lancer ({eur(cat.activity.cost, true)}, {cat.activity.days} j)</Button>
          {gate('activity')}
          {s.company.secondarySectors.map(x => <div key={x} className="flex justify-between items-center text-sm mt-2"><span>{SECTOR_MAP[x].icon} {SECTOR_MAP[x].name}</span><Button size="sm" variant="ghost" onClick={() => push({ type: 'confirm', title: 'Fermer une activité', text: `Arrêter l'activité ${SECTOR_MAP[x].name} ?`, onConfirm: () => run(st => closeActivity(st, x), { confirmed: true }) })}>Fermer</Button></div>)}
        </Card>
        <Card title="🔬 Investir dans une technologie (R&D)">
          {cat.rd.map(r => (
            <div key={r.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0">
              <div><div className="text-sm font-medium">{r.label}</div><div className="text-[11px] text-slate-500">{r.effect} · {r.days} j · succès ~{Math.round((0.7 + Math.min(0.2, s.budgets.rd / 50000)) * 100)} %</div></div>
              <Button size="sm" disabled={!can(s, 'rd')} onClick={() => run(st => launchRD(st, r.id))}>{eur(r.cost, true)}</Button>
            </div>
          ))}
          {gate('rd')}
        </Card>
        <Card title="🏙️ Ouvrir un établissement">
          <p className="text-xs text-slate-500 mb-2">+{cat.agency.desks} postes, clients de la région rattachés à l'agence, image renforcée. Loyer {eur(cat.agency.rent)}/mois. Nommez ensuite un directeur dans Groupe & agences : il constitue son équipe et prospecte sa région.</p>
          <Select value={city} onChange={setCity} options={[...country.regions.filter(r => r.name !== s.company.region).map(r => ({ value: r.name, label: r.name })), ...(s.internationalUnlocked ? INTERNATIONAL_ZONES.map(z => ({ value: z, label: `🌍 ${z}` })) : [])]} />
          <Button className="mt-2 w-full" variant="primary" disabled={!can(s, 'agency')} onClick={() => run(st => openAgency(st, city))}>Ouvrir ({eur(cat.agency.cost, true)}, {cat.agency.days} j)</Button>
          {gate('agency')}
          {s.sites.map(x => <div key={x.id} className="flex justify-between items-center text-sm mt-2"><span>📍 {x.city} · {x.desks} postes{x.directorId ? '' : ' · sans directeur'}</span><Button size="sm" variant="ghost" onClick={() => open('groupe')}>Gérer</Button></div>)}
        </Card>
        <Card title="🌍 Expansion internationale">
          <p className="text-xs text-slate-500">Débloque la prospection à l'étranger (budgets +25 %) et les agences internationales.</p>
          {s.internationalUnlocked ? <Badge color="green" className="mt-2">Présence internationale active</Badge> : <Button className="mt-2 w-full" variant="primary" disabled={!can(s, 'international')} onClick={() => run(st => launchInternational(st))}>Lancer ({eur(cat.international.cost, true)}, {cat.international.days} j)</Button>}
          {gate('international')}
        </Card>
        <Card title="💡 Diversifier les revenus">
          <p className="text-xs text-slate-500 mb-2">Lancer une offre par abonnement : revenus récurrents qui croissent avec la réputation et le marketing.</p>
          <Field label="Nom de l'offre"><input className={inputCls} value={offerName} onChange={e => setOfferName(e.target.value)} /></Field>
          <Field label="Prix mensuel"><NumberInput value={offerPrice} onChange={setOfferPrice} step={10} suffix="€" /></Field>
          <Button className="mt-2 w-full" variant="primary" disabled={!can(s, 'offer')} onClick={() => run(st => launchOffer(st, offerName, offerPrice))}>Lancer ({eur(cat.offer.cost, true)}, {cat.offer.days} j)</Button>
          {gate('offer')}
          {s.offers.map(o => <div key={o.id} className="text-sm mt-2">{o.name} : <b>{o.customers}</b> abonnés · {eur(o.customers * o.price, true)}/mois</div>)}
        </Card>
        <Card title="🏗️ Créer une filiale">
          <p className="text-xs text-slate-500 mb-2">Une nouvelle société dans un secteur de votre choix : démarre à perte puis gagne en rentabilité.</p>
          <Select value={sector} onChange={setSector} options={SECTORS.map(x => ({ value: x.id, label: `${x.icon} ${x.name}` }))} />
          <Button className="mt-2 w-full" variant="primary" disabled={!can(s, 'subsidiary')} onClick={() => run(st => createSubsidiary(st, sector))}>Créer ({eur(cat.subsidiary.cost, true)}, {cat.subsidiary.days} j)</Button>
          {gate('subsidiary')}
        </Card>
      </div>
      <Card title="🤝 Acquisitions & fusions" className="mb-4" action={can(s, 'acquisition') ? <Button size="sm" variant="ghost" onClick={() => run(st => { refreshTargets(st); })}>Rechercher d'autres cibles</Button> : undefined}>
        {!can(s, 'acquisition') ? <div className="text-sm text-amber-700">🔒 {gateMessage('acquisition')}</div> : !s.acquisitionTargets.length ? <div className="text-sm text-slate-500">Aucune cible identifiée. Cliquez sur « Rechercher d'autres cibles ».</div> : (
          <Table head={['Entreprise', 'Secteur', 'Salariés', 'CA annuel', 'Marge', 'Croissance', 'Prix', '']}>
            {s.acquisitionTargets.map(t => (
              <tr key={t.id}><td className="py-1.5 px-2 font-medium">{t.name}</td><td className="px-2 text-xs">{SECTOR_MAP[t.sector].short}</td><td className="px-2">{t.headcount}</td><td className="px-2 tabular-nums">{eur(t.monthlyRevenue * 12, true)}</td><td className="px-2">{pct(t.margin, 1)}</td><td className="px-2">{pct(t.growth, 1)}</td><td className="px-2 tabular-nums">{eur(t.price, true)}</td>
                <td className="px-2 text-right whitespace-nowrap"><Button size="sm" variant="primary" onClick={() => push({ type: 'confirm', title: 'Acquisition', text: `Acheter ${t.name} pour ${eur(t.price)} (+4 % de frais) ?`, onConfirm: () => run(st => acquire(st, t.id), { confirmed: true }) })}>Acheter</Button>{can(s, 'merger') && <Button size="sm" className="ml-1" onClick={() => push({ type: 'confirm', title: 'Fusion', text: `Fusionner avec ${t.name} : 40 % payés en numéraire, 60 % en titres (dilution).`, onConfirm: () => run(st => acquire(st, t.id, true), { confirmed: true }) })}>Fusionner</Button>}</td></tr>
            ))}
          </Table>
        )}
      </Card>
      {s.subsidiaries.length > 0 && (
        <Card title="🏢 Filiales du groupe" className="mb-4">
          <Table head={['Filiale', 'Secteur', 'Salariés', 'CA mensuel', 'Marge', 'Intégration', '']}>
            {s.subsidiaries.map(x => <tr key={x.id}><td className="py-1.5 px-2 font-medium">{x.name}</td><td className="px-2 text-xs">{SECTOR_MAP[x.sector].short}</td><td className="px-2">{x.headcount}</td><td className="px-2 tabular-nums">{eur(x.monthlyRevenue, true)}</td><td className="px-2">{pct(x.margin, 1)}</td><td className="px-2 w-24"><Progress value={x.integration / 100} /></td><td className="px-2 text-right whitespace-nowrap"><Button size="sm" variant="ghost" onClick={() => open('groupe')}>Piloter</Button><Button size="sm" variant="ghost" onClick={() => push({ type: 'confirm', title: 'Cession', text: `Céder ${x.name} ?`, onConfirm: () => run(st => sellSubsidiary(st, x.id), { confirmed: true }) })}>Céder</Button></td></tr>)}
          </Table>
        </Card>
      )}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="🏛️ Holding & gouvernance">
          <p className="text-xs text-slate-500">La holding optimise la fiscalité du groupe (IS 22 % au lieu de 25 %) et installe un conseil d'administration.</p>
          {s.holding ? <Badge color="green" className="mt-2">Holding créée</Badge> : <Button className="mt-2" variant="primary" disabled={!can(s, 'holding')} onClick={() => run(st => createHolding(st))}>Créer la holding ({eur(cat.holding.cost, true)})</Button>}
          {gate('holding')}
        </Card>
        <Card title="🔔 Introduction en bourse">
          {s.ipo.stage === 'cotée' ? (
            <div>
              <KV k="Cotée depuis" v={formatDate(s.ipo.listedDay!)} />
              <KV k="Cours de l'action" v={`${s.ipo.sharePrice?.toFixed(2)} €`} />
              <KV k="Capitalisation" v={eur((s.ipo.sharePrice ?? 0) * (s.ipo.shares ?? 0), true)} />
              <KV k="Flottant" v={pct(s.capTable.public, 1)} />
            </div>
          ) : (
            <>
              {ipo.items.map(it => <div key={it.label} className="flex justify-between text-sm py-0.5"><span className={it.ok ? 'text-emerald-700' : 'text-slate-600'}>{it.ok ? '✓' : '○'} {it.label}</span><span className="text-slate-500 tabular-nums text-xs">{it.value}</span></div>)}
              {s.ipo.stage === 'aucune' && <Button className="mt-3" variant="primary" disabled={!ipo.ok} onClick={() => run(st => prepareIPO(st))}>Préparer l'IPO (audits, 1,5 M€, 120 j)</Button>}
              {s.ipo.stage === 'préparation' && <Badge color="violet" className="mt-3">Audits en cours jusqu'au {formatDate(s.ipo.readyDay!)}</Badge>}
              {s.ipo.stage === 'audit' && (
                <div className="mt-3">
                  <Field label={`Part du capital mise sur le marché : ${Math.round(float * 100)} %`}><Slider value={float} onChange={setFloat} min={0.1} max={0.35} step={0.01} /></Field>
                  <div className="text-xs text-slate-500">Levée estimée ≈ {eur(m.valuation * float * 0.94, true)} (frais 6 %).</div>
                  <Button className="mt-2" variant="success" onClick={() => run(st => launchIPO(st, float))}>Sonner la cloche 🔔</Button>
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
