import { capacityReport } from '../cached';
// Plan de charge : capacité, charge engagée, disponible et pipeline, par métier et par salarié.
import { useMemo } from 'react';
import type { GameState } from '../../engine/types';
import { eur, shortDate } from '../../engine/core';
import { roleName } from '../../engine/data/sectors';
import { ALL_ROLES } from '../../engine/data/sectors';
import { MAX_MAIN_PROJECTS, MAX_RECURRING, WORKDAYS_PER_MONTH, assignmentLoads, monthlyOutput, requiredMonthlyRate, type CapacityReport } from '../../engine/systems/capacity';
import { useGame } from '../../store/gameStore';
import { Avatar, Badge, Card, Stat, Table, cx } from '../components/ui';

const u = (v: number) => `${Math.round(v)} u`;
export const VERDICT: Record<CapacityReport['verdict'], { label: string; color: 'green' | 'amber' | 'red'; text: string }> = {
  disponible: { label: 'Capacité disponible', color: 'green', text: 'Vous pouvez prendre de nouveaux projets.' },
  tendu: { label: 'Charge tendue', color: 'amber', text: 'Prenez de nouveaux projets avec des délais allongés, ou renforcez le métier goulot.' },
  'saturé': { label: 'Équipe saturée', color: 'red', text: 'Ne signez plus rien sans recruter ou sous-traiter : les retards et la réputation en pâtiraient.' },
};

/** Barre empilée : contrats récurrents, projets, libre (ou dépassement) */
export function LoadBar({ capacity, recurring, projects, pipeline = 0, height = 'h-3' }: { capacity: number; recurring: number; projects: number; pipeline?: number; height?: string }) {
  const total = Math.max(capacity, recurring + projects + pipeline, 1);
  const pctOf = (v: number) => `${Math.max(0, v) / total * 100}%`;
  const over = recurring + projects > capacity;
  return (
    <div className={cx('relative w-full rounded-full bg-slate-100 overflow-hidden flex', height)}>
      <div className="bg-violet-500" style={{ width: pctOf(recurring) }} title={`Contrats récurrents : ${u(recurring)}`} />
      <div className={over ? 'bg-rose-500' : 'bg-indigo-500'} style={{ width: pctOf(projects) }} title={`Projets : ${u(projects)}`} />
      <div className="bg-amber-300/70" style={{ width: pctOf(pipeline) }} title={`Pipeline si signé : ${u(pipeline)}`} />
      {capacity < total && <div className="absolute top-0 bottom-0 w-0.5 bg-slate-900" style={{ left: pctOf(capacity) }} title={`Capacité : ${u(capacity)}`} />}
    </div>
  );
}

export function CapacitySummary({ s, compact }: { s: GameState; compact?: boolean }) {
  const rep = useMemo(() => capacityReport(s), [s]);
  const open = useGame(st => st.open);
  const v = VERDICT[rep.verdict];
  return (
    <button onClick={() => open('operations', 'capacité')} className="w-full text-left">
      <div className="flex items-center justify-between"><span className="text-sm font-semibold">Plan de charge</span><Badge color={v.color}>{v.label}</Badge></div>
      <LoadBar capacity={rep.capacity} recurring={rep.roles.reduce((a, r) => a + r.recurring, 0)} projects={rep.roles.reduce((a, r) => a + r.projects, 0)} pipeline={compact ? 0 : rep.pipeline} height="h-2.5" />
      <div className="flex justify-between text-[11px] text-slate-500 mt-1 tabular-nums">
        <span>{Math.round(rep.load * 100)} % utilisé</span>
        <span>libre {u(rep.free)}/mois ≈ {eur(rep.freeValue, true)}</span>
      </div>
      {rep.bottleneck && <div className="text-[11px] text-amber-700 mt-0.5">Goulot : {rep.bottleneck.name} ({Math.round(rep.bottleneck.load * 100)} %)</div>}
    </button>
  );
}

export function CapacityPanel({ s }: { s: GameState }) {
  const rep = useMemo(() => capacityReport(s), [s]);
  const push = useGame(st => st.pushModal);
  const v = VERDICT[rep.verdict];
  const recurringTotal = rep.roles.reduce((a, r) => a + r.recurring, 0);
  const projectsTotal = rep.roles.reduce((a, r) => a + r.projects, 0);
  const people = s.employees.filter(e => ALL_ROLES[e.role]?.production || e.isFounder);
  return (
    <div className="space-y-4">
      <div className={cx('rounded-xl border px-4 py-3 flex flex-wrap items-center gap-3', v.color === 'green' ? 'bg-emerald-50 border-emerald-200' : v.color === 'amber' ? 'bg-amber-50 border-amber-200' : 'bg-rose-50 border-rose-200')}>
        <Badge color={v.color}>{v.label}</Badge>
        <span className="text-sm text-slate-700 flex-1">{v.text}{rep.bottleneck ? ` Métier goulot : ${rep.bottleneck.name}.` : ''}</span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
        <Stat label="Capacité" value={`${u(rep.capacity)}/mois`} sub={`${WORKDAYS_PER_MONTH} jours ouvrés, conditions actuelles`} />
        <Stat label="Charge engagée" value={`${u(rep.demand)}/mois`} sub={`${u(recurringTotal)} récurrent · ${u(projectsTotal)} projets`} tone={rep.load > 1 ? 'bad' : undefined} />
        <Stat label="Taux de charge" value={`${Math.round(rep.load * 100)} %`} tone={rep.load > 0.95 ? 'bad' : rep.load > 0.8 ? 'warn' : 'good'} />
        <Stat label="Capacité libre" value={`${u(rep.free)}/mois`} sub={`≈ ${eur(rep.freeValue, true)} de CA facturable / mois`} tone={rep.free > 0 ? 'good' : 'bad'} />
        <Stat label="Pipeline (si signé)" value={`+${u(rep.pipeline)}/mois`} sub="opportunités ouvertes" tone={rep.pipeline > rep.free ? 'warn' : undefined} />
      </div>

      <Card title="Par métier" action={<div className="flex gap-3 text-[11px] text-slate-500"><span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-violet-500" />récurrent</span><span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-indigo-500" />projets</span><span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-amber-300" />pipeline</span><span className="flex items-center gap-1"><i className="w-0.5 h-3 bg-slate-900" />capacité</span></div>}>
        <Table head={['Métier', 'Effectif', 'Capacité', 'Récurrent', 'Projets', 'Charge', 'Disponible', 'Pipeline', '']}>
          {rep.roles.map(r => (
            <tr key={r.role}>
              <td className="py-2 px-2 font-medium whitespace-nowrap">{r.name}</td>
              <td className="px-2 text-xs whitespace-nowrap">{r.staff}{r.arriving ? <span className="text-sky-700"> +{r.arriving} à venir</span> : ''}{r.absent ? <span className="text-rose-600"> ({r.absent} absent)</span> : ''}</td>
              <td className="px-2 tabular-nums">{u(r.capacity)}{r.upcoming ? <span className="text-sky-700 text-xs"> +{u(r.upcoming)}</span> : ''}</td>
              <td className="px-2 tabular-nums">{u(r.recurring)}</td>
              <td className="px-2 tabular-nums">{u(r.projects)}</td>
              <td className="px-2 w-40"><LoadBar capacity={r.capacity} recurring={r.recurring} projects={r.projects} pipeline={r.pipeline} /><div className={cx('text-[11px] tabular-nums', r.load > 1 ? 'text-rose-600 font-medium' : r.load > 0.85 ? 'text-amber-700' : 'text-slate-500')}>{r.capacity ? `${Math.round(r.load * 100)} %` : 'aucun salarié'}</div></td>
              <td className={cx('px-2 tabular-nums font-medium', r.free < 0 ? 'text-rose-600' : 'text-emerald-700')}>{r.free < 0 ? `−${u(-r.free)}` : u(r.free)}</td>
              <td className="px-2 tabular-nums text-xs">{r.pipeline ? `+${u(r.pipeline)}` : '—'}</td>
              <td className="px-2 text-right">{(r.free < 0 || (r.staff === 0 && r.demand > 0)) && <button className="text-xs text-indigo-600 hover:underline whitespace-nowrap" onClick={() => push({ type: 'recruit', preset: { role: r.role } })}>Recruter</button>}</td>
            </tr>
          ))}
        </Table>
        <p className="text-[11px] text-slate-500 mt-2">Unités de travail par mois. La charge des projets est le rythme nécessaire pour tenir chaque échéance ; celle des contrats récurrents est le volume mensuel promis. Le pipeline est la charge supplémentaire si les opportunités ouvertes étaient signées au délai demandé.</p>
      </Card>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Rythme nécessaire vs rythme actuel">
          {!rep.projects.length && <div className="text-sm text-slate-500">Aucun projet actif.</div>}
          <div className="space-y-2.5">
            {rep.projects.slice().sort((a, b) => Number(b.late) - Number(a.late)).slice(0, 40).map(({ project: p, required, current, late }) => (
              <button key={p.id} onClick={() => push({ type: 'project', id: p.id })} className="w-full text-left">
                <div className="flex justify-between text-[12px] gap-2"><span className="font-medium truncate">{p.name.split(' — ')[0]} <span className="text-slate-400">· {p.name.split(' — ')[1]}</span></span>
                  <span className={cx('tabular-nums whitespace-nowrap', late ? 'text-rose-600 font-medium' : 'text-slate-500')}>{current.toFixed(1)} / {required.toFixed(1)} u/j</span></div>
                <div className="h-1.5 rounded-full bg-slate-100 mt-1 overflow-hidden"><div className={cx('h-full rounded-full', late ? 'bg-rose-500' : 'bg-emerald-500')} style={{ width: `${Math.min(100, required > 0 ? current / required * 100 : 100)}%` }} /></div>
                <div className="text-[11px] text-slate-400">{p.recurring ? 'contrat récurrent : volume du mois' : `échéance ${shortDate(p.dueDay)}`}{late ? ' · sous-staffé' : ''}</div>
              </button>
            ))}
          </div>
        </Card>
        <Card title="Par salarié">
          <Table head={['Salarié', 'Production', 'Projets', 'Contrats', 'Charge récurrente']}>
            {people.slice(0, 120).map(e => {
              const l = assignmentLoads(s, e);
              const out = monthlyOutput(s, e);
              const rec = l.recurring.reduce((a, p) => a + requiredMonthlyRate(s, p, e.role) / Math.max(1, p.assigned.length), 0);
              return (
                <tr key={e.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => push({ type: 'employee', id: e.id })}>
                  <td className="py-1.5 px-2"><div className="flex items-center gap-2"><Avatar name={`${e.firstName} ${e.lastName}`} size={22} /><span className="whitespace-nowrap">{e.firstName}</span>{e.status !== 'actif' && <Badge color="red">{e.status}</Badge>}</div><div className="text-[10px] text-slate-400">{roleName(e.role)}</div></td>
                  <td className="px-2 tabular-nums text-xs">{u(out)}/mois</td>
                  <td className={cx('px-2 tabular-nums text-xs', l.main.length >= MAX_MAIN_PROJECTS && 'text-rose-600 font-medium')}>{l.main.length}/{MAX_MAIN_PROJECTS}</td>
                  <td className={cx('px-2 tabular-nums text-xs', l.recurring.length >= MAX_RECURRING && 'text-rose-600 font-medium')}>{l.recurring.length}/{MAX_RECURRING}</td>
                  <td className="px-2 w-28"><div className="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className={cx('h-full', rec > out * 0.85 ? 'bg-rose-500' : 'bg-violet-500')} style={{ width: `${Math.min(100, out ? rec / out * 100 : 0)}%` }} /></div><div className="text-[10px] text-slate-500 tabular-nums">{u(rec)} ({out ? Math.round(rec / out * 100) : 0} %)</div></td>
                </tr>
              );
            })}
          </Table>
          <p className="text-[11px] text-slate-500 mt-2">Limites : {MAX_MAIN_PROJECTS} projets ponctuels et {MAX_RECURRING} contrats récurrents par personne. Un contrat récurrent n'occupe la personne que jusqu'à ce que le volume du mois soit fait.</p>
        </Card>
      </div>
    </div>
  );
}
