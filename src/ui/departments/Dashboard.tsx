import { metrics } from '../cached';
import { useMemo, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { eur, pct, shortDate } from '../../engine/core';

import { TIERS, OBJ_LABEL, objectiveValue } from '../../engine/systems/progression';
import { isActive } from '../../engine/systems/projects';
import { useGame } from '../../store/gameStore';
import { Card, Gauge, Progress, Stat } from '../components/ui';
import { healthScore } from '../selectors';
import { ProblemsCard, useS } from './shared';

export const tooltipEur = (v: any) => eur(Number(v));
export const axisEur = (v: number) => eur(v, true).replace(' €', '');

export function Dashboard() {
  const s = useS();
  const open = useGame(st => st.open);
  const m = useMemo(() => metrics(s), [s]);
  const monthly = s.months.slice(-12).map(x => {
    const costs = Object.entries(x.byCategory).reduce((a, [k, v]) => a + (v! < 0 && !['Remboursement emprunt', 'Investissements'].includes(k) ? -v! : 0), 0);
    return { mois: x.label, CA: Math.round(x.revenue), Charges: Math.round(costs), Résultat: Math.round(x.profit || x.revenue - costs) };
  });
  const cash = s.cashHistory.filter((_, i, a) => a.length < 120 || i % Math.ceil(a.length / 120) === 0).map(c => ({ j: shortDate(c.day), Trésorerie: c.cash }));
  const active = s.projects.filter(isActive);
  const pipeline = s.opportunities.filter(o => ['à étudier', 'devis envoyé', 'négociation'].includes(o.status));
  const next = TIERS[s.tier + 1];
  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div><h2 className="text-xl font-semibold">Tableau de bord</h2><p className="text-sm text-slate-500">{s.company.name} · {TIERS[s.tier].name} · {s.company.city}</p></div>
        <Gauge value={healthScore(s)} label="Santé de l'entreprise" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 mb-4">
        <Stat label="Trésorerie" value={eur(s.cash, true)} tone={s.cash < 0 ? 'bad' : 'good'} sub={`${Math.round(m.runwayDays)} j d'autonomie`} />
        <Stat label="CA 12 mois" value={eur(m.revenue12, true)} sub={`ce mois : ${eur(m.revenueMonth, true)}`} />
        <Stat label="Résultat 12 mois" value={eur(m.profit12, true)} tone={m.profit12 >= 0 ? 'good' : 'bad'} sub={`marge nette ${pct(m.netMargin, 1)}`} />
        <Stat label="Créances clients" value={eur(m.receivables, true)} tone={m.overdue ? 'warn' : undefined} sub={m.overdue ? `${eur(m.overdue, true)} en retard` : 'à jour'} />
        <Stat label="Réputation" value={`${Math.round(s.reputation)}/100`} sub={`${s.stats.projectsDelivered} projets livrés`} />
        <Stat label="Valorisation" value={eur(m.valuation, true)} sub={`croissance ${pct(m.growth)}`} />
      </div>
      <div className="grid lg:grid-cols-2 gap-4 mb-4">
        <Card title="Chiffre d'affaires et charges mensuels">
          <div className="h-56">
            <ResponsiveContainer><BarChart data={monthly}><CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="mois" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} tickFormatter={axisEur} width={44} /><Tooltip formatter={tooltipEur} /><Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar isAnimationActive={false} dataKey="CA" fill="#6366f1" radius={[4, 4, 0, 0]} /><Bar isAnimationActive={false} dataKey="Charges" fill="#f59e0b" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
          </div>
        </Card>
        <Card title="Évolution de la trésorerie">
          <div className="h-56">
            <ResponsiveContainer><LineChart data={cash}><CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="j" tick={{ fontSize: 11 }} minTickGap={30} /><YAxis tick={{ fontSize: 11 }} tickFormatter={axisEur} width={44} /><Tooltip formatter={tooltipEur} />
              <Line isAnimationActive={false} dataKey="Trésorerie" stroke="#10b981" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
          </div>
        </Card>
      </div>
      <div className="grid lg:grid-cols-3 gap-4">
        <ProblemsCard s={s} dept="all" title="Points d'attention" />
        <Card title="Activité">
          <div className="space-y-2 text-sm">
            <Row label="Projets en cours" value={active.length} onClick={() => open('operations')} />
            <Row label="Opportunités ouvertes" value={pipeline.length} onClick={() => open('commercial', 'opportunités')} />
            <Row label="Valeur du pipeline" value={eur(pipeline.reduce((a, o) => a + o.need.budget, 0), true)} />
            <Row label="Prospects actifs" value={s.prospects.filter(p => ['nouveau', 'contacté', 'rdv'].includes(p.status)).length} onClick={() => open('commercial', 'prospects')} />
            <Row label="Clients" value={s.companies.filter(c => c.isClient).length} onClick={() => open('clients')} />
            <Row label="Effectif" value={`${s.employees.length} / ${m.capacity} postes`} onClick={() => open('rh')} />
            <Row label="Contrats gagnés / perdus" value={`${s.stats.contractsWon} / ${s.stats.contractsLost}`} />
            <Row label="Satisfaction client moyenne" value={s.stats.satisfactionCount ? `${Math.round(s.stats.avgSatisfaction)}/100` : '—'} />
          </div>
        </Card>
        <Card title={next ? `Vers le palier « ${next.name} »` : 'Palier maximal atteint'}>
          {next ? next.check(s).items.map(it => <div key={it.label} className="flex justify-between text-sm py-1"><span className={it.ok ? 'text-emerald-700' : ''}>{it.ok ? '✓' : '○'} {it.label}</span><span className="tabular-nums text-slate-500">{it.value}</span></div>) : <p className="text-sm">Votre groupe est au sommet. Visez l'introduction en bourse !</p>}
          <div className="mt-3 text-xs font-semibold text-slate-600">Objectifs en cours</div>
          {s.objectives.filter(o => o.status === 'en cours').map(o => {
            const v = objectiveValue(s, o);
            return <div key={o.id} className="mt-2"><div className="flex justify-between text-xs"><span>{OBJ_LABEL[o.metric]} ({o.period})</span><span className="tabular-nums">{o.metric === 'ca' || o.metric === 'bénéfice' ? `${eur(v, true)} / ${eur(o.target, true)}` : `${Math.round(v)} / ${o.target}`}</span></div><Progress value={v / o.target} className="mt-1" /></div>;
          })}
          {!s.objectives.some(o => o.status === 'en cours') && <button className="text-xs text-indigo-600 hover:underline mt-1" onClick={() => open('direction')}>Fixer des objectifs depuis la direction générale →</button>}
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value, onClick }: { label: string; value: ReactNode; onClick?: () => void }) {
  return <button onClick={onClick} disabled={!onClick} className="w-full flex justify-between hover:text-indigo-700 disabled:hover:text-inherit"><span className="text-slate-500">{label}</span><span className="font-medium tabular-nums">{value}</span></button>;
}
