import { useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AssetClass, GameState, WealthState } from '../../engine/types';
import { eur, formatDate, shortDate } from '../../engine/core';
import {
  AMBITIONS, ASSETS, CAUSES, FORTUNE_RANKS, GUIDANCE, PROFILES, WEALTH_GATES, buyAsset, buyBuilding, buyback, capitalIncrease, dueDiligence,
  followOn, founderFortune, founderSell, fortuneRank, investVenture, investableCash, lastQuarterRevenue, marketCap, mortgageRate, relet,
  renovateBuilding, sellBuilding, sellPosition, setDividendPolicy, setFoundation, setGuidance, setMandate, ventureSynergy, wealthOpen, wealthSummary,
} from '../../engine/systems/wealth';
import { monthIndex } from '../../engine/core';
import { useGame, run } from '../../store/gameStore';
import { Badge, Button, Card, Empty, Field, Gauge, KV, NumberInput, Pill, Progress, Select, Slider, Stat, Table, Tabs } from '../components/ui';
import { metrics } from '../cached';
import { useS } from './shared';

type Tab = 'synthese' | 'placements' | 'immobilier' | 'vc' | 'bourse' | 'fondation' | 'ambitions';
const pct1 = (v: number) => `${(v * 100).toFixed(1).replace('.', ',')} %`;
const axisEur = (v: number) => eur(v, true);

export function Wealth() {
  const s = useS();
  const [tab, setTab] = useState<Tab>('synthese');
  const sum = wealthSummary(s);
  const fortune = founderFortune(s);
  const done = AMBITIONS.filter(a => s.wealth.ambitions[a.id]).length;
  return (
    <div>
      <div className="flex items-start gap-4 mb-4">
        <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-2xl shadow-sm">🏛️</div>
        <div><h2 className="text-xl font-semibold">Patrimoine & bourse</h2><p className="text-sm text-slate-500">Faites travailler la trésorerie, bâtissez un patrimoine, pilotez votre action et votre fortune personnelle.</p></div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-4">
        <Stat label="Patrimoine net" value={eur(sum.net, true)} sub={`placements ${eur(sum.financial, true)}`} />
        <Stat label="Revenus du patrimoine" value={eur(s.wealth.income, true)} sub={`loyers ${eur(sum.rents, true)}/mois`} tone="good" />
        <Stat label="Plus-values réalisées" value={eur(s.wealth.realized, true)} tone={s.wealth.realized >= 0 ? 'good' : 'bad'} />
        <Stat label="Votre fortune" value={eur(fortune.total, true)} sub={fortuneRank(fortune.total)} />
        <Stat label="Ambitions" value={`${done} / ${AMBITIONS.length}`} sub="accomplies" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'synthese', label: 'Synthèse' }, { id: 'placements', label: 'Placements' }, { id: 'immobilier', label: 'Immobilier', count: s.wealth.buildings.length || undefined },
        { id: 'vc', label: 'Capital-risque', count: s.wealth.ventures.filter(v => v.status === 'active').length || undefined }, { id: 'bourse', label: 'Bourse' },
        { id: 'fondation', label: 'Fondation' }, { id: 'ambitions', label: 'Ambitions' },
      ]} />
      <div className="mt-4">
        {tab === 'synthese' && <Synthese s={s} go={setTab} />}
        {tab === 'placements' && <Gate s={s} k="placements"><Placements s={s} /></Gate>}
        {tab === 'immobilier' && <Gate s={s} k="immobilier"><RealEstate s={s} /></Gate>}
        {tab === 'vc' && <Gate s={s} k="capitalRisque"><VentureTab s={s} /></Gate>}
        {tab === 'bourse' && <Stock s={s} />}
        {tab === 'fondation' && <Gate s={s} k="fondation"><Foundation s={s} /></Gate>}
        {tab === 'ambitions' && <Ambitions s={s} />}
      </div>
    </div>
  );
}

function Gate({ s, k, children }: { s: GameState; k: keyof typeof WEALTH_GATES; children: React.ReactNode }) {
  if (wealthOpen(s, k)) return <>{children}</>;
  return <Empty icon="🔒" title={`Disponible au palier « ${WEALTH_GATES[k].label} »`} text="Continuez à développer l'entreprise pour débloquer cette activité." />;
}

// ── Synthèse ──
function Synthese({ s, go }: { s: GameState; go: (t: Tab) => void }) {
  const w = s.wealth, sum = wealthSummary(s), m = metrics(s), f = founderFortune(s);
  const data = w.history.map(h => ({ j: shortDate(h.day), Actions: h.index, Or: h.gold }));
  const rates = w.history.map(h => ({ j: shortDate(h.day), 'Taux directeur': h.rate }));
  const parts = [
    { label: 'Trésorerie', v: s.cash, c: 'bg-slate-400' }, { label: 'Placements', v: sum.financial, c: 'bg-indigo-500' },
    { label: 'Immobilier (net de crédit)', v: sum.realEstate - sum.reDebt, c: 'bg-emerald-500' }, { label: 'Participations', v: sum.venture, c: 'bg-violet-500' },
  ].filter(p => p.v > 0);
  const total = parts.reduce((a, p) => a + p.v, 0) || 1;
  const idle = investableCash(s);
  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <Card title="Répartition des actifs" className="lg:col-span-2">
        <div className="flex h-4 rounded-full overflow-hidden mb-3">{parts.map(p => <div key={p.label} className={p.c} style={{ width: `${p.v / total * 100}%` }} title={p.label} />)}</div>
        <div className="grid sm:grid-cols-2 gap-x-6">{parts.map(p => <KV key={p.label} k={<span className="flex items-center gap-2"><span className={`w-2.5 h-2.5 rounded-sm ${p.c}`} />{p.label}</span>} v={`${eur(p.v, true)} · ${Math.round(p.v / total * 100)} %`} />)}</div>
        {wealthOpen(s, 'placements') && idle > m.fixedMonthly * 3 && !w.mandate.enabled && (
          <div className="mt-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900 flex items-center gap-3">
            <span className="flex-1">{eur(idle, true)} dorment sur le compte au-delà de la réserve de sécurité. Au taux directeur ({w.rate.toFixed(2).replace('.', ',')} %), c'est {eur(idle * w.rate / 100, true)} par an de manque à gagner.</span>
            <Button size="sm" onClick={() => go('placements')}>Placer</Button>
          </div>
        )}
      </Card>
      <Card title="Fortune du dirigeant">
        <KV k="Liquidités personnelles" v={eur(f.cash, true)} />
        <KV k={`Actions (${pct1(s.capTable.founder)} du capital)`} v={eur(f.stake, true)} />
        <KV k="Total" v={<b>{eur(f.total, true)}</b>} />
        <div className="mt-2 text-sm"><Badge color="violet">{fortuneRank(f.total)}</Badge></div>
        <div className="mt-3 space-y-1">{FORTUNE_RANKS.slice(0, 5).map(([v, l]) => <div key={l} className="flex items-center gap-2 text-xs"><span className="w-40 truncate text-slate-500">{l}</span><Progress value={Math.min(100, f.total / v * 100)} className="flex-1" color={f.total >= v ? 'green' : 'indigo'} /></div>)}</div>
        <p className="text-[11px] text-slate-500 mt-2">Elle grossit avec les dividendes et la vente de vos actions (une fois la société cotée).</p>
      </Card>
      <Card title="Marchés financiers" className="lg:col-span-2">
        {data.length > 1 ? (
          <div className="h-52"><ResponsiveContainer><LineChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="j" tick={{ fontSize: 11 }} minTickGap={24} /><YAxis tick={{ fontSize: 11 }} width={36} /><Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Line isAnimationActive={false} dataKey="Actions" stroke="#6366f1" strokeWidth={2} dot={false} /><Line isAnimationActive={false} dataKey="Or" stroke="#f59e0b" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div>
        ) : <p className="text-sm text-slate-500">Les marchés s'ouvrent au palier PME ; les cours s'affichent après le premier mois.</p>}
      </Card>
      <Card title="Taux d'intérêt">
        <div className="text-3xl font-semibold tabular-nums">{w.rate.toFixed(2).replace('.', ',')} %</div>
        <p className="text-xs text-slate-500 mb-2">Taux directeur. Il fixe le rendement du monétaire, les coupons des obligations neuves et le coût du crédit immobilier ({mortgageRate(s).toFixed(2).replace('.', ',')} %).</p>
        {rates.length > 1 && <div className="h-24"><ResponsiveContainer><LineChart data={rates}><XAxis dataKey="j" hide /><YAxis hide domain={['auto', 'auto']} /><Tooltip /><Line isAnimationActive={false} dataKey="Taux directeur" stroke="#0ea5e9" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div>}
      </Card>
    </div>
  );
}

// ── Placements ──
function Placements({ s }: { s: GameState }) {
  const w = s.wealth;
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const idle = investableCash(s);
  const md = w.mandate;
  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 grid gap-3">
        {(Object.keys(ASSETS) as AssetClass[]).map(a => {
          const info = ASSETS[a];
          const lines = w.positions.filter(p => p.asset === a);
          const value = lines.reduce((x, p) => x + p.value, 0), invested = lines.reduce((x, p) => x + p.invested, 0);
          const amt = amounts[a] ?? Math.max(10000, Math.round(idle * 0.2 / 10000) * 10000);
          const rate = a === 'oblig_etat' ? w.rate + 0.8 : a === 'oblig_corp' ? w.rate + 2.5 : a === 'monetaire' ? w.rate : null;
          return (
            <Card key={a} padded>
              <div className="flex items-start gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2"><b>{info.name}</b><span className="text-xs text-slate-400">{'●'.repeat(info.risk)}{'○'.repeat(4 - info.risk)} risque</span>{rate !== null && <Badge color="green">{rate.toFixed(2).replace('.', ',')} %</Badge>}</div>
                  <p className="text-xs text-slate-500">{info.desc} Frais {(info.fee * 100).toFixed(1).replace('.', ',')} %.</p>
                </div>
                {value > 0 && <div className="text-right"><div className="font-semibold tabular-nums">{eur(value, true)}</div><div className={`text-xs ${value >= invested ? 'text-emerald-600' : 'text-rose-600'}`}>{value >= invested ? '+' : ''}{eur(value - invested, true)}</div></div>}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <div className="w-44"><NumberInput value={amt} onChange={v => setAmounts({ ...amounts, [a]: v })} min={10000} step={10000} suffix="€" /></div>
                <Button size="sm" variant="primary" disabled={amt > s.cash} onClick={() => run(st => buyAsset(st, a, amt))}>Investir</Button>
                {lines.map(p => <span key={p.id} className="flex gap-1">
                  <Button size="sm" onClick={() => run(st => sellPosition(st, p.id, 0.5))}>Vendre ½{lines.length > 1 ? ` (${p.rate.toFixed(1).replace('.', ',')} %)` : ''}</Button>
                  <Button size="sm" variant="ghost" onClick={() => run(st => sellPosition(st, p.id, 1))}>Tout vendre</Button>
                </span>)}
              </div>
            </Card>
          );
        })}
      </div>
      <Card title="Mandat de gestion">
        <p className="text-xs text-slate-500 mb-2">Un gérant place automatiquement la trésorerie excédentaire selon votre profil, et vend des placements si le compte manque d'argent. Frais 0,6 %/an.</p>
        <Field label="Profil">
          <div className="flex gap-1.5 flex-wrap">{(Object.keys(PROFILES) as WealthState['mandate']['profile'][]).map(p => <Pill key={p} active={md.profile === p} onClick={() => run(st => setMandate(st, { profile: p }), { silent: true })}>{p}</Pill>)}</div>
        </Field>
        <div className="text-xs text-slate-600 my-2 space-y-0.5">{Object.entries(PROFILES[md.profile]).map(([k, v]) => <div key={k} className="flex justify-between"><span>{ASSETS[k as AssetClass].name}</span><span className="tabular-nums">{Math.round(v! * 100)} %</span></div>)}</div>
        <Field label={`Garder ${md.reserveMonths} mois de charges sur le compte`}><Slider value={md.reserveMonths} onChange={v => run(st => setMandate(st, { reserveMonths: v }), { silent: true })} min={1} max={12} /></Field>
        <Button className="w-full mt-2" variant={md.enabled ? 'secondary' : 'primary'} onClick={() => run(st => setMandate(st, { enabled: !md.enabled }))}>{md.enabled ? 'Suspendre le mandat' : 'Activer le mandat'}</Button>
      </Card>
    </div>
  );
}

// ── Immobilier ──
function RealEstate({ s }: { s: GameState }) {
  const w = s.wealth;
  const inHouse = s.company.sector === 'realestate';
  return (
    <div className="grid gap-4">
      <Card title={`Votre patrimoine immobilier (${w.buildings.length})`}>
        {w.buildings.length ? (
          <Table head={['Immeuble', 'Valeur', 'Loyer', 'Locataire', 'État', 'Crédit', '']}>
            {w.buildings.map(b => (
              <tr key={b.id} className="border-t border-slate-100">
                <td className="py-2 pr-2"><div className="font-medium">{b.name}</div><div className="text-xs text-slate-500">{b.city} · acheté {eur(b.boughtPrice, true)} le {formatDate(b.boughtDay)}</div></td>
                <td className="px-2 tabular-nums">{eur(b.value, true)}<div className={`text-xs ${b.value >= b.boughtPrice ? 'text-emerald-600' : 'text-rose-600'}`}>{b.value >= b.boughtPrice ? '+' : ''}{pct1(b.value / b.boughtPrice - 1)}</div></td>
                <td className="px-2 tabular-nums">{eur(b.rent)}/mois<div className="text-xs text-slate-500">{pct1(b.rent * 12 / b.value)} brut</div></td>
                <td className="px-2">{b.occupied ? <Badge color="green">loué</Badge> : <Badge color="red">vacant{b.vacantSince !== undefined ? ` ${Math.round((s.day - b.vacantSince) / 30)} mois` : ''}</Badge>}</td>
                <td className="px-2 w-24"><Progress value={b.condition} color={b.condition < 40 ? 'red' : b.condition < 65 ? 'amber' : 'green'} /><div className="text-[11px] text-slate-500">{Math.round(b.condition)}/100</div></td>
                <td className="px-2 tabular-nums text-xs">{b.loan ? <>{eur(b.loan, true)}<div className="text-slate-500">{eur(b.loanMonthly)}/mois</div></> : '—'}</td>
                <td className="pl-2 text-right whitespace-nowrap">
                  {!b.occupied && <Button size="sm" onClick={() => run(st => relet(st, b.id))}>Relouer</Button>}
                  {b.condition < 85 && <Button size="sm" variant="ghost" onClick={() => run(st => renovateBuilding(st, b.id))}>Rénover</Button>}
                  <Button size="sm" variant="ghost" onClick={() => run(st => sellBuilding(st, b.id))}>Vendre</Button>
                </td>
              </tr>
            ))}
          </Table>
        ) : <p className="text-sm text-slate-500">Aucun immeuble. Les loyers sont des revenus réguliers, indépendants de l'activité de l'entreprise.</p>}
        <p className="text-[11px] text-slate-500 mt-2">{inHouse ? 'Vos gestionnaires de biens gèrent les immeubles : pas de frais de gestion locative.' : 'Gestion locative confiée à un administrateur de biens : 7 % des loyers.'} Taxe foncière ≈ 1 mois de loyer par an. Une hausse des taux fait baisser les prix.</p>
      </Card>
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
        {w.listings.map(l => {
          const fees = l.price * 0.07;
          return (
            <Card key={l.id} padded>
              <div className="text-xs text-slate-500">{l.city} · jusqu'au {formatDate(l.expiresDay)}</div>
              <div className="font-medium leading-snug mb-1">{l.name}</div>
              <KV k="Prix" v={eur(l.price, true)} />
              <KV k="Loyer" v={`${eur(l.rent)}/mois · ${pct1(l.rent * 12 / l.price)}`} />
              <KV k="État" v={`${l.condition}/100`} />
              <KV k="Locataire" v={l.occupied ? 'en place' : <span className="text-rose-600">vacant</span>} />
              <div className="flex gap-1.5 mt-2">
                <Button size="sm" variant="primary" className="flex-1" disabled={s.cash < l.price + fees} onClick={() => run(st => buyBuilding(st, l.id, false))}>Comptant</Button>
                <Button size="sm" className="flex-1" disabled={s.cash < l.price * 0.3 + fees} onClick={() => run(st => buyBuilding(st, l.id, true))} title={`70 % financés à ${mortgageRate(s).toFixed(2)} % sur 20 ans`}>À crédit</Button>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Frais d'acquisition {eur(fees, true)} · crédit {mortgageRate(s).toFixed(2).replace('.', ',')} %</div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ── Capital-risque ──
function VentureTab({ s }: { s: GameState }) {
  const w = s.wealth;
  const active = w.ventures.filter(v => v.status === 'active');
  const closed = w.ventures.filter(v => v.status !== 'active');
  return (
    <div className="grid gap-4">
      <div className="grid md:grid-cols-3 gap-3">
        {w.deals.map(d => {
          const stake = d.ask / (d.preMoney + d.ask);
          const syn = ventureSynergy(s, d.sector);
          return (
            <Card key={d.id} padded>
              <div className="flex items-center gap-2"><b>{d.name}</b><Badge color="violet">{d.stage}</Badge>{syn && <Badge color="green">synergie</Badge>}</div>
              <div className="text-xs text-slate-500 mb-2">{d.sector} — {d.pitch}</div>
              <KV k="Ticket" v={eur(d.ask, true)} />
              <KV k="Valorisation" v={eur(d.preMoney + d.ask, true)} />
              <KV k="Participation" v={pct1(stake)} />
              <KV k="Audit" v={d.dd !== undefined ? <b className={d.dd >= 65 ? 'text-emerald-600' : d.dd < 40 ? 'text-rose-600' : ''}>{d.dd}/100</b> : '—'} />
              <div className="flex gap-1.5 mt-2">
                {d.dd === undefined && <Button size="sm" onClick={() => run(st => dueDiligence(st, d.id))}>Auditer ({eur(Math.max(8000, d.ask * 0.01), true)})</Button>}
                <Button size="sm" variant="primary" className="flex-1" disabled={s.cash < d.ask} onClick={() => run(st => investVenture(st, d.id))}>Investir</Button>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Dossier ouvert jusqu'au {formatDate(d.expiresDay)}</div>
            </Card>
          );
        })}
      </div>
      <Card title={`Portefeuille de participations (${active.length})`}>
        {active.length ? (
          <div className="grid gap-2">
            {active.map(v => (
              <div key={v.id} className="border border-slate-200 rounded-lg p-3">
                <div className="flex items-center gap-2 flex-wrap"><b>{v.name}</b><Badge color="violet">{v.stage}</Badge><span className="text-xs text-slate-500">{v.sector} — {v.pitch}</span>
                  <span className="ml-auto text-sm tabular-nums">{pct1(v.stake)} · {eur(v.stake * v.postMoney, true)} <span className={v.stake * v.postMoney >= v.invested ? 'text-emerald-600' : 'text-rose-600'}>(×{(v.stake * v.postMoney / v.invested).toFixed(1).replace('.', ',')})</span></span></div>
                <div className="text-xs text-slate-500 mt-1">{v.history[v.history.length - 1]?.text} · prochaine étape vers le {formatDate(v.nextDay)}</div>
                {v.followOn && v.followOn.until >= s.day && (
                  <div className="mt-2 flex items-center gap-2 text-sm bg-indigo-50 rounded-md px-2 py-1.5">
                    <span className="flex-1">Tour de table ouvert : réinvestir {eur(v.followOn.amount, true)} pour garder {pct1(v.followOn.stakeKept)} (jusqu'au {formatDate(v.followOn.until)})</span>
                    <Button size="sm" variant="primary" onClick={() => run(st => followOn(st, v.id))}>Réinvestir</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-slate-500">Aucune participation. La plupart des start-ups échouent, quelques-unes rapportent 10 fois la mise : diversifiez et auditez avant d'investir.</p>}
      </Card>
      {closed.length > 0 && (
        <Card title="Participations soldées">
          <Table head={['Start-up', 'Investi', 'Récupéré', 'Issue']}>
            {closed.map(v => <tr key={v.id} className="border-t border-slate-100"><td className="py-1.5">{v.name}</td><td className="tabular-nums">{eur(v.invested, true)}</td><td className="tabular-nums">{eur(v.proceeds, true)}</td><td>{v.status === 'sortie' ? <Badge color="green">revendue ×{(v.proceeds / v.invested).toFixed(1).replace('.', ',')}</Badge> : <Badge color="red">faillite</Badge>}</td></tr>)}
          </Table>
        </Card>
      )}
    </div>
  );
}

// ── Bourse ──
function Stock({ s }: { s: GameState }) {
  const open = useGame(st => st.open);
  const w = s.wealth, ipo = s.ipo;
  const [bb, setBb] = useState(1_000_000);
  const [inc, setInc] = useState(0.1);
  const [sell, setSell] = useState(0.1);
  if (ipo.stage !== 'cotée' || !ipo.shares) {
    return <Empty icon="🔔" title="Votre société n'est pas cotée" text="L'introduction en bourse se prépare dans Stratégie (palier Grande entreprise, 50 M€ de CA consolidé). Une fois coté : objectifs trimestriels, dividendes, rachats d'actions, cession de vos titres, conseil d'administration… et OPA." action={<Button onClick={() => open('strategie')}>Aller à la Stratégie</Button>} />;
  }
  const cap = marketCap(s), m = metrics(s);
  const cur = monthIndex(s.day), canGuide = cur % 3 !== 2;
  const q = Math.floor(cur / 3);
  const base = lastQuarterRevenue(s);
  const prices = ipo.priceHistory.map(p => ({ j: shortDate(p.day), Cours: p.price }));
  const track = w.guidanceTrack.slice(-8);
  const lockup = ipo.listedDay !== undefined ? Math.max(0, 180 - (s.day - ipo.listedDay)) : 0;
  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <Card title="Action" className="lg:col-span-2">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-3">
          <Stat label="Cours" value={`${ipo.sharePrice!.toFixed(2).replace('.', ',')} €`} />
          <Stat label="Capitalisation" value={eur(cap, true)} />
          <Stat label="PER" value={m.profit12 > 0 ? (cap / m.profit12).toFixed(1).replace('.', ',') : '—'} />
          <Stat label="Analystes" value={w.analyst} tone={w.analyst === 'Achat' ? 'good' : w.analyst === 'Vente' ? 'bad' : 'neutral'} />
        </div>
        {prices.length > 1 && <div className="h-48"><ResponsiveContainer><LineChart data={prices}><CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="j" tick={{ fontSize: 11 }} minTickGap={24} /><YAxis tick={{ fontSize: 11 }} width={40} domain={['auto', 'auto']} /><Tooltip /><Line isAnimationActive={false} dataKey="Cours" stroke="#6366f1" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div>}
      </Card>
      <Card title="Conseil d'administration">
        <div className="flex items-center gap-4"><Gauge value={w.board} label="confiance" />
          <div className="text-xs text-slate-600">{w.board >= 60 ? 'Le conseil vous soutient.' : w.board >= 35 ? 'Le conseil reste vigilant.' : 'Le conseil s\'impatiente.'}{s.capTable.founder < 0.5 && <div className="text-rose-600 mt-1">Vous êtes minoritaire ({pct1(s.capTable.founder)}) : sous 22 de confiance, il peut vous révoquer.</div>}</div></div>
        <div className="mt-3 text-xs space-y-0.5">
          <KV k="Vous" v={pct1(s.capTable.founder)} /><KV k="Investisseurs" v={pct1(s.capTable.investors)} /><KV k="Flottant (public)" v={pct1(s.capTable.public)} /><KV k="Actions" v={ipo.shares.toLocaleString('fr-FR')} />
        </div>
      </Card>
      <Card title={`Objectifs du trimestre (T${(q % 4) + 1} ${2027 + Math.floor(q / 4)})`} className="lg:col-span-2">
        {w.guidance ? (
          <div className="text-sm">Prévision <b>{w.guidance.level}</b> publiée : CA trimestriel de <b>{eur(w.guidance.target, true)}</b>. Résultat à la clôture du trimestre.</div>
        ) : canGuide ? (
          <div className="grid sm:grid-cols-3 gap-2">
            {(Object.keys(GUIDANCE) as (keyof typeof GUIDANCE)[]).map(k => {
              const g = GUIDANCE[k];
              return (
                <button key={k} className="text-left border border-slate-200 rounded-lg p-3 hover:border-indigo-400" onClick={() => run(st => setGuidance(st, k))}>
                  <div className="font-medium capitalize">{k}</div>
                  <div className="text-sm tabular-nums">{eur(base * g.factor, true)}</div>
                  <div className="text-[11px] text-slate-500">Atteint : cours +{Math.round(g.beat * 100)} %, conseil +{g.board[0]}<br />Manqué : cours {Math.round(g.miss * 100)} %, conseil {g.board[1]}</div>
                </button>
              );
            })}
          </div>
        ) : <p className="text-sm text-amber-700">Dernier mois du trimestre : trop tard pour annoncer des objectifs. Sans prévision, le marché sanctionne le manque de visibilité (cours −2 %).</p>}
        <div className="flex items-center gap-1 mt-3 text-xs text-slate-500">Historique :{track.length ? track.map((r, i) => <span key={i} className={`px-1.5 py-0.5 rounded ${r >= 1 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{Math.round(r * 100)} %</span>) : ' aucun'}</div>
      </Card>
      <Card title="Dividende">
        <Field label={`Distribuer ${Math.round(w.dividendPct * 100)} % du résultat annuel`} hint="Versé en début d'année. Votre part alimente votre fortune personnelle ; un dividende régulier soutient le cours et le conseil.">
          <Slider value={Math.round(w.dividendPct * 100)} onChange={v => run(st => setDividendPolicy(st, v / 100), { silent: true })} min={0} max={80} step={5} />
        </Field>
        <KV k="Estimation" v={eur(Math.max(0, m.profit12) * 0.75 * w.dividendPct, true)} />
        <KV k="Versés depuis l'IPO" v={eur(w.dividendsPaid, true)} />
      </Card>
      <Card title="Opérations sur le capital" className="lg:col-span-3">
        <div className="grid md:grid-cols-3 gap-4">
          <div>
            <div className="font-medium text-sm">Rachat d'actions</div>
            <p className="text-xs text-slate-500 mb-2">Annule des actions : votre part augmente et le cours monte.</p>
            <div className="flex gap-2"><div className="flex-1"><NumberInput value={bb} onChange={setBb} min={100000} step={100000} suffix="€" /></div><Button variant="primary" onClick={() => run(st => buyback(st, bb))}>Racheter</Button></div>
          </div>
          <div>
            <div className="font-medium text-sm">Augmentation de capital</div>
            <p className="text-xs text-slate-500 mb-2">Lève environ {eur(ipo.shares * inc * ipo.sharePrice! * 0.89, true)} : vous êtes dilué et le cours baisse.</p>
            <div className="flex gap-2 items-center"><div className="flex-1"><Slider value={Math.round(inc * 100)} onChange={v => setInc(v / 100)} min={3} max={25} /></div><span className="text-sm w-10">{Math.round(inc * 100)} %</span><Button onClick={() => run(st => capitalIncrease(st, inc))}>Émettre</Button></div>
          </div>
          <div>
            <div className="font-medium text-sm">Vendre une partie de vos actions</div>
            <p className="text-xs text-slate-500 mb-2">{lockup ? `Engagement de conservation : encore ${lockup} jours.` : `≈ ${eur(s.capTable.founder * sell * cap * 0.96, true)} pour votre fortune personnelle. Sous 50 %, vous perdez le contrôle.`}</p>
            <div className="flex gap-2 items-center"><div className="flex-1"><Slider value={Math.round(sell * 100)} onChange={v => setSell(v / 100)} min={1} max={50} /></div><span className="text-sm w-10">{Math.round(sell * 100)} %</span><Button disabled={lockup > 0} onClick={() => run(st => founderSell(st, sell))}>Vendre</Button></div>
          </div>
        </div>
      </Card>
    </div>
  );
}

// ── Fondation ──
function Foundation({ s }: { s: GameState }) {
  const f = s.wealth.foundation;
  const [cause, setCause] = useState(f.cause);
  const rev12 = metrics(s).revenue12;
  if (!f.created) {
    return (
      <Card title="Créer la fondation d'entreprise">
        <p className="text-sm text-slate-600 mb-3">Une fondation finance des causes d'intérêt général. 60 % des dons sont déduits de l'impôt (dans la limite de 0,5 % du CA). Dotation initiale : 150 000 €.</p>
        <div className="grid sm:grid-cols-2 gap-2 mb-3">
          {(Object.keys(CAUSES) as WealthState['foundation']['cause'][]).map(c => (
            <button key={c} onClick={() => setCause(c)} className={`text-left border rounded-lg p-3 ${cause === c ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'}`}><div className="font-medium">{CAUSES[c].label}</div><div className="text-xs text-slate-500">{CAUSES[c].effect}</div></button>
          ))}
        </div>
        <Button variant="primary" onClick={() => run(st => setFoundation(st, { created: true, cause }))}>Créer la fondation</Button>
      </Card>
    );
  }
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <Card title={`Fondation ${s.company.name}`}>
        <KV k="Cause" v={CAUSES[f.cause].label} />
        <KV k="Créée le" v={f.createdDay !== undefined ? formatDate(f.createdDay) : '—'} />
        <KV k="Total donné" v={eur(f.total, true)} />
        <KV k="Dons cette année" v={eur(f.yearTotal, true)} />
        <p className="text-xs text-slate-500 mt-2">{CAUSES[f.cause].effect}</p>
        <Field label="Changer de cause"><Select value={f.cause} onChange={v => run(st => setFoundation(st, { cause: v }), { silent: true })} options={(Object.keys(CAUSES) as WealthState['foundation']['cause'][]).map(c => ({ value: c, label: CAUSES[c].label }))} /></Field>
      </Card>
      <Card title="Budget mensuel">
        <Field label={`${eur(f.monthly)} par mois`} hint={`Effet maximal autour de 0,5 % du CA (${eur(rev12 * 0.005 / 12, true)}/mois). Au-delà, l'effet plafonne au double.`}>
          <Slider value={f.monthly} onChange={v => run(st => setFoundation(st, { monthly: v }), { silent: true })} min={0} max={Math.max(100000, Math.round(rev12 * 0.012 / 12 / 10000) * 10000)} step={5000} />
        </Field>
        <KV k="Coût net d'impôt (estimé)" v={eur(f.monthly * 0.4 * 12, true) + ' / an'} />
      </Card>
    </div>
  );
}

// ── Ambitions ──
function Ambitions({ s }: { s: GameState }) {
  const groups = [...new Set(AMBITIONS.map(a => a.group))];
  return (
    <div className="grid md:grid-cols-2 gap-4">
      {groups.map(g => (
        <Card key={g} title={g}>
          <div className="grid gap-2.5">
            {AMBITIONS.filter(a => a.group === g).map(a => {
              const doneDay = s.wealth.ambitions[a.id];
              const [v, t] = a.progress(s);
              return (
                <div key={a.id}>
                  <div className="flex items-baseline gap-2"><span>{doneDay ? '🏆' : '◻️'}</span><b className="text-sm">{a.label}</b><span className="text-xs text-slate-500 flex-1">{a.desc}</span>{doneDay && <span className="text-[11px] text-emerald-700">{formatDate(doneDay)}</span>}</div>
                  {!doneDay && <Progress value={Math.max(0, Math.min(100, v / t * 100))} className="mt-1" />}
                </div>
              );
            })}
          </div>
        </Card>
      ))}
    </div>
  );
}
