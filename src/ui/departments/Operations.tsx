import { useEffect, useState } from 'react';
import type { GameState } from '../../engine/types';
import { eur, shortDate } from '../../engine/core';
import { ALL_ROLES, roleName } from '../../engine/data/sectors';
import { deliverProject, employeeOutput, estimatedQuality, isActive, planDay, progress, shareFor, workloadOf } from '../../engine/systems/projects';
import { useGame, run } from '../../store/gameStore';
import { projectById } from '../../engine/lookup';
import { ActionTile, Avatar, Badge, Button, Card, Empty, Pill, Progress, Stat, Table, Tabs, cx, useLimit } from '../components/ui';
import { statusColor } from '../modals/ProjectModal';
import { DeptHeader, NewsCard, ProblemsCard, useS } from './shared';
import { DelegationPanel } from './Delegation';
import { CapacityPanel } from './Capacity';
import { balanceWorkload } from '../../engine/systems/delegation';

type Tab = 'projets' | 'capacité' | 'charge' | 'historique' | 'vue' | 'délégation';

export function Operations() {
  const s = useS();
  const tab0 = useGame(st => st.tab) as Tab | undefined;
  const focus = useGame(st => st.focusId);
  const push = useGame(st => st.pushModal);
  const [tab, setTab] = useState<Tab>(tab0 && ['projets', 'capacité', 'charge', 'historique', 'vue', 'délégation'].includes(tab0) ? tab0 : 'projets');
  useEffect(() => {
    if (focus && useGame.getState().game?.projects.some(p => p.id === focus)) push({ type: 'project', id: focus });
    if (focus) useGame.setState({ focusId: undefined });
  }, [focus, push]);
  const active = s.projects.filter(isActive);
  const valid = s.projects.filter(p => p.status === 'en validation');
  const done = s.projects.filter(p => ['livré', 'terminé', 'annulé'].includes(p.status));
  const prod = s.employees.filter(e => ALL_ROLES[e.role]?.production || e.isFounder);
  const busy = prod.filter(e => e.assignments.length);
  const recent = done.filter(p => p.quality !== undefined).slice(-10);
  const [limA, moreA] = useLimit(valid.length + active.length, 48);
  const [limD, moreD] = useLimit(done.length, 80);
  return (
    <div>
      <DeptHeader s={s} dept="operations" icon="📋" title="Opérations & gestion des projets" missions="Planifier, staffer et livrer les projets issus des contrats signés, dans les délais et avec la qualité promise." />
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-4">
        <Stat label="Projets actifs" value={active.length} sub={`${valid.length} en validation`} />
        <Stat label="En retard / difficulté" value={active.filter(p => p.status === 'en retard' || p.status === 'en difficulté').length} tone={active.some(p => p.status === 'en retard') ? 'bad' : 'good'} />
        <Stat label="Occupation production" value={prod.length ? `${Math.round(busy.length / prod.length * 100)} %` : '—'} sub={`${busy.length}/${prod.length} personnes`} />
        <Stat label="Capacité" value={`${prod.filter(e => e.status === 'actif').reduce((a, e) => a + employeeOutput(s, e), 0).toFixed(0)} u/j`} sub="production théorique" />
        <Stat label="Qualité moyenne" value={recent.length ? Math.round(recent.reduce((a, p) => a + (p.quality ?? 0), 0) / recent.length) : '—'} sub="10 derniers projets" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'projets', label: 'Projets', count: active.length + valid.length }, { id: 'capacité', label: 'Plan de charge' }, { id: 'charge', label: 'Charge des équipes' }, { id: 'historique', label: 'Historique', count: done.length }, { id: 'vue', label: 'Actions & informations' }, { id: 'délégation', label: s.delegation.operations.enabled ? 'Délégation ●' : 'Délégation' }]} />
      <div className="pt-4">
        {(tab === 'projets' || tab === 'charge') && (active.length > 0) && (
          <div className="flex justify-end mb-3"><Button size="sm" variant="subtle" onClick={() => run(st => balanceWorkload(st))}>⚖️ Équilibrer la charge</Button></div>
        )}
        {tab === 'projets' && (
          !active.length && !valid.length ? <Empty icon="📭" title="Aucun projet en cours" text="Les projets sont créés automatiquement quand un client signe un contrat. Rendez-vous à la direction commerciale." action={<Button variant="primary" onClick={() => useGame.getState().open('commercial')}>Direction commerciale</Button>} /> : (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
              {[...valid, ...active].slice(0, limA).map(p => {
                const plan = planDay(s, p);
                const late = !p.recurring && plan.etaDay > p.dueDay;
                const client = s.companies.find(c => c.id === p.companyId)!;
                return (
                  <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-3 hover:border-indigo-300 cursor-pointer" onClick={() => push({ type: 'project', id: p.id })}>
                    <div className="flex justify-between gap-2"><div className="font-semibold text-sm leading-tight">{p.name.split(' — ')[0]}</div><Badge color={statusColor(p.status) as any}>{p.status}</Badge></div>
                    <div className="text-xs text-slate-500 mt-0.5">{client.name} · {eur(p.contractAmount, true)}{p.recurring ? ' (récurrent)' : ''}</div>
                    <Progress value={progress(p)} color={late ? 'red' : p.status === 'en validation' ? 'green' : 'indigo'} className="mt-2" height="h-2" />
                    <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                      <span>{Math.round(progress(p) * 100)} % · {plan.daily.toFixed(1)} u/j</span>
                      <span className={late ? 'text-rose-600 font-medium' : ''}>{p.recurring ? `mois ${p.recurring.monthsDone + 1}/${p.recurring.months}` : plan.etaDay >= 99999 ? `échéance ${shortDate(p.dueDay)}` : `fin ~${shortDate(plan.etaDay)} / ${shortDate(p.dueDay)}`}</span>
                    </div>
                    <div className="flex items-center justify-between mt-2">
                      <div className="flex -space-x-1.5">{p.assigned.slice(0, 7).map(id => { const e = s.employees.find(x => x.id === id); return e ? <Avatar key={id} name={`${e.firstName} ${e.lastName}`} size={22} ring="white" /> : null; })}{!p.assigned.length && <span className="text-[11px] text-amber-700">Aucune équipe</span>}</div>
                      <span className="text-[11px] text-slate-500">qualité ~{Math.round(estimatedQuality(p, plan)) || '—'}</span>
                    </div>
                    {p.status === 'en validation' && (
                      <Button size="sm" variant="success" className="w-full mt-2" disabled={s.day < (p.validationDay ?? 0)} onClick={() => { run(st => deliverProject(st, p.id)); }}>
                        {s.day < (p.validationDay ?? 0) ? `Recette interne (jusqu'au ${shortDate(p.validationDay!)})` : 'Organiser la livraison'}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
        {tab === 'projets' && moreA}
        {tab === 'charge' && <Workload s={s} />}
        {tab === 'capacité' && <CapacityPanel s={s} />}
        {tab === 'délégation' && <DelegationPanel s={s} dept="operations" />}
        {tab === 'historique' && (
          <Card padded={false}>
            <Table head={['Projet', 'Statut', 'Livré le', 'Qualité', 'Satisfaction', 'Retard', 'Contrat']}>
              {done.slice().reverse().slice(0, limD).map(p => (
                <tr key={p.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => push({ type: 'project', id: p.id })}>
                  <td className="py-1.5 px-2 text-xs">{p.name}</td><td className="px-2"><Badge color={statusColor(p.status) as any}>{p.status}</Badge></td>
                  <td className="px-2 text-xs">{p.deliveredDay !== undefined ? shortDate(p.deliveredDay) : '—'}</td><td className="px-2">{p.quality ?? '—'}</td><td className="px-2">{p.satisfaction ?? '—'}</td>
                  <td className="px-2 text-xs">{p.deliveredDay !== undefined && !p.recurring ? Math.max(0, p.deliveredDay - p.dueDay) + ' j' : '—'}</td><td className="px-2 tabular-nums">{eur(p.contractAmount, true)}</td>
                </tr>
              ))}
            </Table>
            {moreD}
            {!done.length && <div className="p-6 text-center text-sm text-slate-500">Aucun projet terminé.</div>}
          </Card>
        )}
        {tab === 'vue' && (
          <div className="grid lg:grid-cols-3 gap-4">
            <Card title="Actions opérationnelles" className="lg:col-span-2">
              <div className="grid sm:grid-cols-2 gap-2">
                <ActionTile icon="👥" label="Affecter des salariés" desc="Depuis la fiche de chaque projet" onClick={() => setTab('projets')} />
                <ActionTile icon="⚖️" label="Équilibrer la charge" desc="Affectation automatique ponctuelle" onClick={() => run(st => balanceWorkload(st))} />
                <ActionTile icon="🤖" label="Déléguer au responsable" desc={s.delegation.operations.enabled ? 'Délégation active' : 'Affectation continue automatique'} onClick={() => setTab('délégation')} />
                <ActionTile icon="📈" label="Contrôler l'avancement & la charge" desc="Occupation par personne" onClick={() => setTab('charge')} />
                <ActionTile icon="⚡" label="Accélérer un projet" desc="Rythme accéléré, ressources, sous-traitance" onClick={() => setTab('projets')} />
                <ActionTile icon="🏅" label="Améliorer la qualité" desc="Chef de projet, contrôles qualité" onClick={() => setTab('projets')} />
                <ActionTile icon="🧑‍🔧" label="Recruter pour un projet" desc="Campagne ciblée" onClick={() => push({ type: 'recruit' })} />
                <ActionTile icon="📦" label="Organiser les livraisons" desc={`${valid.length} projet(s) prêt(s)`} onClick={() => setTab('projets')} />
              </div>
            </Card>
            <ProblemsCard s={s} dept="operations" />
            <div className="lg:col-span-3"><NewsCard s={s} dept="operations" /></div>
          </div>
        )}
      </div>
    </div>
  );
}

function Workload({ s }: { s: GameState }) {
  const push = useGame(st => st.pushModal);
  const [filter, setFilter] = useState<'production' | 'tous'>('production');
  const list = s.employees.filter(e => filter === 'tous' || ALL_ROLES[e.role]?.production || e.isFounder).sort((a, b) => workloadOf(s, b) - workloadOf(s, a));
  const [lim, more] = useLimit(list.length, 80);
  return (
    <div>
      <div className="flex gap-1.5 mb-3"><Pill active={filter === 'production'} onClick={() => setFilter('production')}>Production</Pill><Pill active={filter === 'tous'} onClick={() => setFilter('tous')}>Tout le personnel</Pill></div>
      <Card padded={false}>
        <Table head={['Salarié', 'Métier', 'Production/jour', 'Projets', 'Répartition', 'Fatigue']}>
          {list.slice(0, lim).map(e => (
            <tr key={e.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => push({ type: 'employee', id: e.id })}>
              <td className="py-1.5 px-2"><div className="flex items-center gap-2"><Avatar name={`${e.firstName} ${e.lastName}`} size={24} />{e.firstName} {e.lastName}</div></td>
              <td className="px-2 text-xs">{roleName(e.role)}</td>
              <td className="px-2 tabular-nums">{employeeOutput(s, e).toFixed(1)} u</td>
              <td className="px-2">{workloadOf(s, e) ? <Badge color={workloadOf(s, e) > 2 ? 'amber' : 'indigo'}>{workloadOf(s, e)}</Badge> : <Badge color="slate">disponible</Badge>}</td>
              <td className="px-2 text-xs max-w-sm">{e.assignments.map(id => projectById(s, id)).filter(Boolean).map(p => `${p!.name.split(' — ')[0]} (${Math.round(shareFor(s, e, p!.id) * 100)} %)`).join(' · ') || '—'}</td>
              <td className="px-2 w-24"><Progress value={e.fatigue / 100} color={e.fatigue > 70 ? 'red' : e.fatigue > 45 ? 'amber' : 'green'} /></td>
            </tr>
          ))}
        </Table>
        {more}
      </Card>
      <p className={cx('text-xs text-slate-500 mt-2')}>Une personne sur plusieurs projets partage son temps (−8 % d'efficacité par projet supplémentaire). Le rythme accéléré et les horaires étendus augmentent la fatigue.</p>
    </div>
  );
}
