import { metrics } from '../cached';
import { useState } from 'react';
import type { Budgets, CompanyPriority, DeptId, Objective } from '../../engine/types';
import { eur, formatDate, pct } from '../../engine/core';

import { appointHead } from '../../engine/systems/hr';
import { OBJ_LABEL, TIERS, can, ceoLevel, gateMessage, objectiveValue, setObjective } from '../../engine/systems/progression';
import { costReductionPlan, reorganize, setBudgets, setPriority } from '../../engine/systems/strategy';
import { ALL_ROLES, roleName } from '../../engine/data/sectors';
import { DEPT_LABEL } from '../../engine/core';
import { useGame, run } from '../../store/gameStore';
import { ActionTile, Badge, Button, Card, Field, Gauge, NumberInput, Pill, Progress, Select, Stat } from '../components/ui';
import { healthScore } from '../selectors';
import { DeptHeader, NewsCard, ProblemsCard, useS } from './shared';
import { DelegationSummary } from './Delegation';

const HEAD_INFO: Record<string, { role: string; unlock: string }> = {
  commercial: { role: 'sales', unlock: 'Délégation commerciale, +2 actions commerciales' },
  rh: { role: 'hr', unlock: 'Délégation RH (entretiens, offres, congés)' },
  finance: { role: 'finance', unlock: 'Délégation finance, taux d\'emprunt réduit' },
  operations: { role: 'pm', unlock: 'Délégation opérations, +3 % d\'efficacité' },
  it: { role: 'it', unlock: 'Pas de délégation pour ce service' },
  accueil: { role: 'assistant', unlock: 'Pas de délégation pour ce service' },
};

export function Direction() {
  const s = useS();
  const open = useGame(st => st.open);
  const push = useGame(st => st.pushModal);
  const m = metrics(s);
  const [period, setPeriod] = useState<Objective['period']>('mois');
  const [metric, setMetric] = useState<Objective['metric']>('ca');
  const [target, setTarget] = useState(20000);
  const [b, setB] = useState<Budgets>(s.budgets);
  const founder = s.employees.find(e => e.isFounder)!;
  const depts: DeptId[] = ['commercial', 'rh', 'finance', 'operations', 'it', 'accueil'];
  return (
    <div>
      <DeptHeader s={s} dept="direction" icon="👔" title="Direction générale" missions="Fixer le cap : objectifs, priorités, budgets, nominations et grandes décisions d'investissement." extra={<Gauge value={healthScore(s)} label="Santé" size={64} />} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-4">
        <Stat label="Palier" value={TIERS[s.tier].name} />
        <Stat label="Niveau du dirigeant" value={`Niv. ${ceoLevel(s)}`} sub={`${Math.round(s.ceoXp)} XP`} />
        <Stat label="Résultat 12 mois" value={eur(m.profit12, true)} tone={m.profit12 >= 0 ? 'good' : 'bad'} />
        <Stat label="Capital détenu" value={pct(s.capTable.founder, 1)} sub={s.capTable.investors ? `investisseurs ${pct(s.capTable.investors, 1)}` : 'aucun investisseur'} />
      </div>
      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="Actions de la direction" className="lg:col-span-2">
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
            <ActionTile icon="🎯" label="Stratégie de croissance" desc="Expansion, R&D, filiales, acquisitions" onClick={() => open('strategie')} />
            <ActionTile icon="🧭" label="Lancer une nouvelle activité" desc={can(s, 'activity') ? 'Diversifier les secteurs servis' : gateMessage('activity')} onClick={() => open('strategie')} />
            <ActionTile icon="🏙️" label="Ouvrir un établissement" desc={can(s, 'agency') ? 'Agence dans une autre ville' : gateMessage('agency')} onClick={() => open('strategie')} />
            <ActionTile icon="🌍" label="Expansion internationale" desc={can(s, 'international') ? 'Prospecter à l\'étranger' : gateMessage('international')} onClick={() => open('strategie')} />
            <ActionTile icon="🧑‍💼" label="Recrutement stratégique" desc="Profil senior/expert via cabinet" onClick={() => push({ type: 'recruit', preset: { level: 'senior' } })} />
            <ActionTile icon="🔄" label="Réorganiser l'entreprise" desc={`10 j de transition puis +5 % d'efficacité (${eur(1000 + s.employees.length * 300)})`} onClick={() => push({ type: 'confirm', title: 'Réorganisation', text: 'Lancer une réorganisation ? Productivité −10 % pendant 10 jours, puis +5 % pendant plusieurs mois (plus long si des responsables sont nommés).', onConfirm: () => run(st => reorganize(st), { confirmed: true }) })} />
            <ActionTile icon="✂️" label="Plan de réduction des coûts" desc="Budgets −40 %, frais −12 %, moral −5" onClick={() => push({ type: 'confirm', title: 'Plan d\'économies', text: 'Réduire les budgets de 40 % et les frais généraux de 12 % pendant 4 mois ? La motivation baissera.', onConfirm: () => run(st => costReductionPlan(st), { confirmed: true }) })} />
            <ActionTile icon="🗣️" label="Réunion stratégique" desc="Rapport des départements" onClick={() => open('reunion')} />
            <ActionTile icon="🏢" label="Locaux & investissements" desc="Déménager, acheter, aménager" onClick={() => open('locaux')} />
          </div>
        </Card>
        <ProblemsCard s={s} dept="all" title="Synthèse : points d'attention" />
      </div>
      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="Objectifs de l'entreprise">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Période"><Select value={period} onChange={setPeriod} options={[{ value: 'mois', label: 'Ce mois-ci (30 j)' }, { value: 'année', label: 'Cette année (365 j)' }]} /></Field>
            <Field label="Indicateur"><Select value={metric} onChange={setMetric} options={(Object.keys(OBJ_LABEL) as Objective['metric'][]).map(k => ({ value: k, label: OBJ_LABEL[k] }))} /></Field>
          </div>
          <div className="flex gap-2 items-end mt-2">
            <div className="flex-1"><Field label="Cible"><NumberInput value={target} onChange={setTarget} step={metric === 'ca' || metric === 'bénéfice' ? 1000 : 1} /></Field></div>
            <Button variant="primary" onClick={() => run(st => setObjective(st, period, metric, target))}>Fixer</Button>
          </div>
          <div className="mt-3 space-y-2">
            {s.objectives.slice(-6).reverse().map(o => {
              const v = objectiveValue(s, o);
              return (
                <div key={o.id}>
                  <div className="flex justify-between text-xs"><span>{OBJ_LABEL[o.metric]} · {o.period}</span><Badge color={o.status === 'atteint' ? 'green' : o.status === 'manqué' ? 'red' : 'blue'}>{o.status}</Badge></div>
                  <Progress value={v / o.target} className="mt-1" color={o.status === 'manqué' ? 'red' : 'indigo'} />
                  <div className="text-[11px] text-slate-500">{o.metric === 'ca' || o.metric === 'bénéfice' ? `${eur(v, true)} / ${eur(o.target, true)}` : `${Math.round(v)} / ${o.target}`} · jusqu'au {formatDate(o.endDay)}</div>
                </div>
              );
            })}
          </div>
        </Card>
        <Card title="Priorités & budgets mensuels">
          <div className="text-xs font-medium text-slate-600 mb-1">Priorité de l'entreprise</div>
          <div className="flex flex-wrap gap-1.5 mb-3">{(['équilibre', 'croissance', 'rentabilité', 'qualité'] as CompanyPriority[]).map(p => <Pill key={p} active={s.priority === p} onClick={() => run(st => setPriority(st, p))}>{p}</Pill>)}</div>
          {([['marketing', 'Marketing (demandes entrantes, réputation)'], ['formation', 'Formation continue'], ['bienEtre', 'Qualité de vie au travail'], ['it', 'Maintenance informatique'], ['rd', 'R&D (succès des programmes)']] as [keyof Budgets, string][]).map(([k, l]) => (
            <div key={k} className="flex items-center gap-2 mb-1.5"><span className="text-xs text-slate-600 flex-1">{l}</span><div className="w-32"><NumberInput value={b[k]} onChange={v => setB({ ...b, [k]: Math.max(0, v) })} step={250} suffix="€" /></div></div>
          ))}
          <div className="flex justify-between items-center mt-2"><span className="text-xs text-slate-500">Total {eur(Object.values(b).reduce((a, x) => a + x, 0))}/mois</span><Button size="sm" variant="primary" onClick={() => run(st => setBudgets(st, b))}>Appliquer</Button></div>
        </Card>
        <Card title="Responsables de département">
          {!can(s, 'heads') && <div className="text-xs text-amber-700 bg-amber-50 rounded px-2 py-1 mb-2">{gateMessage('heads')}</div>}
          <div className="space-y-2">
            {depts.map(d => {
              const staff = s.employees.filter(e => !e.isFounder && ALL_ROLES[e.role]?.dept === d);
              const head = staff.find(e => e.isHead);
              const info = HEAD_INFO[d];
              const eligible = staff.filter(e => e.id !== head?.id && e.level !== 'junior');
              return (
                <div key={d}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-slate-500">{DEPT_LABEL[d]} <span className="text-slate-400">· {roleName(info.role)}</span></span>
                    {head && !info.unlock.startsWith('Pas') && <Badge color="green">actif</Badge>}
                  </div>
                  {staff.length ? (
                    <Select value={head?.id ?? ''} onChange={v => v && run(st => appointHead(st, v))}
                      options={[{ value: '', label: head ? `${head.firstName} ${head.lastName}` : eligible.length ? 'Aucun responsable — nommer…' : 'Aucun salarié confirmé (junior non éligible)' }, ...eligible.map(e => ({ value: e.id, label: `${e.firstName} ${e.lastName} (${roleName(e.role)}, ${e.level})` }))]} />
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 px-2 py-1.5">
                      <span className="text-xs text-slate-500 flex-1">Personne à ce poste. {info.unlock}.</span>
                      <Button size="sm" onClick={() => push({ type: 'recruit', preset: { role: info.role, level: 'confirmé' } })}>Recruter</Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="text-[11px] text-slate-500 mt-2">Le responsable doit occuper le poste du département, niveau confirmé ou plus (+10 % de salaire). Les métiers de production n'ont pas de responsable. Dirigeant : {founder.firstName} {founder.lastName}.</div>
        </Card>
      </div>
      <div className="grid lg:grid-cols-3 gap-4">
        <DelegationSummary s={s} />
        <div className="lg:col-span-2"><NewsCard s={s} dept="direction" /></div>
      </div>
    </div>
  );
}
