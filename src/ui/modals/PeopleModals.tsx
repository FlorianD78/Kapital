// Modales RH : recrutement et fiche individuelle d'un salarié.
import { useState } from 'react';
import type { Level, RecruitCampaign } from '../../engine/types';
import { useGame, run } from '../../store/gameStore';
import { eur, formatDate, shortDate } from '../../engine/core';
import { ALL_ROLES, COMMON_ROLES, SECTOR_MAP, roleName } from '../../engine/data/sectors';
import { CHANNELS, LEVEL_INFO, TRAININGS } from '../../engine/data/world';
import {
  appointHead, changeRole, evaluate, fire, giveBonus, promote, raiseSalary, recruitmentCost, reduceSalary, sendOnLeave, startRecruitment, train, transferSite,
} from '../../engine/systems/hr';
import { marketSalary } from '../../engine/generators';
import { EMPLOYER_CHARGES } from '../../engine/systems/finance';
import { assignEmployee, isActive, unassignEmployee, workloadOf } from '../../engine/systems/projects';
import { Avatar, Badge, Button, Field, KV, Modal, NumberInput, Pill, Progress, Select, Slider, Tabs } from '../components/ui';
import { StatusBadge } from '../departments/shared';

export function roleOptions(s: { company: { sector: any; secondarySectors: any[] } }) {
  const prod = [s.company.sector, ...s.company.secondarySectors].flatMap((id: any) => SECTOR_MAP[id as keyof typeof SECTOR_MAP].roles);
  return [...prod, ...COMMON_ROLES].filter((r, i, a) => a.findIndex(x => x.id === r.id) === i);
}

export function RecruitModal({ preset }: { preset?: { role?: string; level?: Level; positions?: number; siteId?: string } }) {
  const s = useGame(st => st.game!);
  const close = useGame(st => st.popModal);
  const roles = roleOptions(s);
  const [role, setRole] = useState(preset?.role ?? roles[0].id);
  const [level, setLevel] = useState<Level>(preset?.level ?? 'confirmé');
  const [positions, setPositions] = useState(preset?.positions ?? 1);
  const [channel, setChannel] = useState<RecruitCampaign['channel']>('annonce');
  const [days, setDays] = useState(15);
  const [siteId, setSiteId] = useState(preset?.siteId ?? '');
  const [intl, setIntl] = useState(false);
  const cost = Math.round(recruitmentCost(s, channel, days) * (intl ? 1.6 : 1) / 100) * 100;
  const salary = marketSalary(s, role, level);
  const submit = () => { run(st => startRecruitment(st, role, level, positions, channel, days, { siteId: siteId || undefined, international: intl }), { onOk: close }); };
  return (
    <Modal title="Lancer une campagne de recrutement" icon="🧑‍💼" onClose={close}
      footer={<><Button variant="ghost" onClick={close}>Annuler</Button><Button variant="primary" onClick={submit}>Lancer ({cost ? eur(cost) : 'gratuit'})</Button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Métier"><Select value={role} onChange={setRole} options={roles.map(r => ({ value: r.id, label: `${r.icon} ${r.name}` }))} /></Field>
        <Field label="Niveau recherché"><Select value={level} onChange={setLevel} options={(Object.keys(LEVEL_INFO) as Level[]).map(l => ({ value: l, label: `${LEVEL_INFO[l].label} (${LEVEL_INFO[l].exp[0]}-${LEVEL_INFO[l].exp[1]} ans)` }))} /></Field>
        <Field label={`Nombre de postes : ${positions}`}><Slider value={positions} onChange={setPositions} min={1} max={10} /></Field>
        <Field label={`Durée de diffusion : ${days} jours`}><Slider value={days} onChange={setDays} min={5} max={45} /></Field>
        {s.sites.length > 0 && <Field label="Établissement d'affectation"><Select value={siteId} onChange={setSiteId} options={[{ value: '', label: `Siège (${s.company.city})` }, ...s.sites.map(x => ({ value: x.id, label: `Agence de ${x.city}${x.international ? ' 🌍' : ''}` }))]} /></Field>}
        {s.internationalUnlocked && (
          <Field label="Vivier" hint="International : +50 % de candidatures, meilleurs profils ; coût ×1,6, préavis +20 j, prétentions +6 %, relocalisation 6 000 € par embauche (sauf pour une agence à l'étranger).">
            <div className="flex gap-1.5"><Pill active={!intl} onClick={() => setIntl(false)}>National</Pill><Pill active={intl} onClick={() => setIntl(true)}>🌍 International</Pill></div>
          </Field>
        )}
        <div className="sm:col-span-2">
          <div className="text-xs font-medium text-slate-600 mb-1">Canal</div>
          <div className="grid sm:grid-cols-2 gap-2">
            {(Object.keys(CHANNELS) as RecruitCampaign['channel'][]).map(c => (
              <button key={c} onClick={() => setChannel(c)} className={`text-left p-2.5 rounded-lg border-2 ${channel === c ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200'}`}>
                <div className="text-sm font-medium">{CHANNELS[c].label}</div><div className="text-[11px] text-slate-500">{CHANNELS[c].desc}</div>
              </button>
            ))}
          </div>
        </div>
        <div className="sm:col-span-2 rounded-xl bg-slate-100 p-3 text-sm">
          Salaire de marché pour ce profil : <b>{eur(salary)}</b> brut/an (coût chargé ≈ {eur(salary * (1 + EMPLOYER_CHARGES))}). Les candidats ont des prétentions variables ; un entretien révèle leur vraie compétence.
          {channel === 'cabinet' && <div className="text-xs mt-1">Honoraires du cabinet : 20 % du salaire annuel par embauche.</div>}
        </div>
      </div>
    </Modal>
  );
}

export function EmployeeModal({ id }: { id: string }) {
  const s = useGame(st => st.game!);
  const close = useGame(st => st.popModal);
  const push = useGame(st => st.pushModal);
  const [tab, setTab] = useState<'fiche' | 'actions' | 'projets' | 'historique'>('fiche');
  const [pct, setPct] = useState(5);
  const [bonus, setBonus] = useState(1000);
  const [training, setTraining] = useState('short');
  const [newRole, setNewRole] = useState('');
  const e = s.employees.find(x => x.id === id);
  if (!e) return <Modal title="Salarié" onClose={close}>Ce salarié ne fait plus partie de l'entreprise.</Modal>;
  const market = marketSalary(s, e.role, e.level, e.skill);
  const activeProjects = s.projects.filter(isActive);
  const confirm = (title: string, text: string, fn: () => void) => push({ type: 'confirm', title, text, onConfirm: fn });
  return (
    <Modal title={`${e.firstName} ${e.lastName}`} icon={<Avatar name={`${e.firstName} ${e.lastName}`} size={34} />} onClose={close} width="max-w-3xl">
      <div className="flex flex-wrap gap-2 mb-3 items-center">
        <Badge color="indigo">{e.isFounder ? 'Dirigeant·e fondateur·rice' : roleName(e.role)}</Badge>
        <Badge>{LEVEL_INFO[e.level].label}</Badge>
        {e.isHead && <Badge color="amber">⭐ Responsable de département</Badge>}
        <StatusBadge status={e.status} />
        {e.status !== 'actif' && <span className="text-xs text-slate-500">jusqu'au {shortDate(e.statusUntil)}</span>}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'fiche', label: 'Fiche' }, ...(e.isFounder ? [] : [{ id: 'actions' as const, label: 'Actions RH' }]), { id: 'projets', label: 'Projets', count: e.assignments.length }, { id: 'historique', label: 'Historique' }]} />
      <div className="pt-4">
        {tab === 'fiche' && (
          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <KV k="Âge" v={`${e.age} ans`} />
              <KV k="Département" v={ALL_ROLES[e.role]?.dept} />
              <KV k="Expérience" v={`${e.experience.toFixed(1)} ans`} />
              <KV k="Ancienneté" v={`${Math.max(0, Math.round((s.day - e.hiredDay) / 30))} mois`} />
              {!e.isFounder && <KV k="Salaire brut annuel" v={eur(e.salary)} />}
              {!e.isFounder && <KV k="Coût chargé mensuel" v={eur(e.salary * (1 + EMPLOYER_CHARGES) / 12)} />}
              {!e.isFounder && <KV k="Salaire de marché" v={<span className={e.salary < market * 0.92 ? 'text-rose-600' : ''}>{eur(market)}</span>} />}
              <KV k="Formations suivies" v={e.trainings.length ? e.trainings.join(', ') : '—'} />
              <KV k="Charge actuelle" v={`${workloadOf(s, e)} projet(s)`} />
            </div>
            <div className="space-y-2.5">
              {([['Compétence', e.skill], ['Motivation', e.motivation], ['Satisfaction', e.satisfaction], ['Fatigue', e.fatigue], ['Rigueur (qualité)', e.rigor], ['Outils numériques', e.digital]] as [string, number][]).map(([k, v]) => (
                <div key={k}><div className="flex justify-between text-xs"><span className="text-slate-500">{k}</span><b className="tabular-nums">{Math.round(v)}</b></div>
                  <Progress value={v / 100} color={k === 'Fatigue' ? (v > 70 ? 'red' : v > 45 ? 'amber' : 'green') : v > 65 ? 'green' : v > 40 ? 'amber' : 'red'} className="mt-0.5" /></div>
              ))}
              <div className="text-xs text-slate-500">Productivité individuelle : ×{e.productivity.toFixed(2)}</div>
            </div>
          </div>
        )}
        {tab === 'actions' && !e.isFounder && (
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-3 rounded-xl bg-white border border-slate-200 p-3">
              <div className="text-sm font-semibold">Rémunération</div>
              <Field label={`Variation : ${pct} %`}><Slider value={pct} onChange={setPct} min={1} max={20} /></Field>
              <div className="flex gap-2 flex-wrap">
                <Button size="sm" variant="primary" onClick={() => run(st => raiseSalary(st, e.id, pct))}>Augmenter de {pct} %</Button>
                <Button size="sm" variant="ghost" onClick={() => confirm('Baisse de salaire', `Proposer un avenant de −${pct} % à ${e.firstName} ? Une baisse nécessite son accord écrit et dégrade sa motivation.`, () => run(st => reduceSalary(st, e.id, Math.min(15, pct))))}>Proposer −{Math.min(15, pct)} %</Button>
              </div>
              <Field label="Prime exceptionnelle"><NumberInput value={bonus} onChange={setBonus} step={100} suffix="€" /></Field>
              <Button size="sm" onClick={() => run(st => giveBonus(st, e.id, bonus))}>Verser la prime</Button>
            </div>
            <div className="space-y-3 rounded-xl bg-white border border-slate-200 p-3">
              <div className="text-sm font-semibold">Carrière & développement</div>
              <div className="flex gap-2 flex-wrap">
                <Button size="sm" variant="primary" onClick={() => run(st => promote(st, e.id))}>Promouvoir</Button>
                <Button size="sm" onClick={() => run(st => evaluate(st, e.id))}>Entretien d'évaluation</Button>
                {ALL_ROLES[e.role]?.dept !== 'production' && <Button size="sm" onClick={() => run(st => appointHead(st, e.id))}>{e.isHead ? 'Responsable ✓' : 'Nommer responsable'}</Button>}
              </div>
              <Field label="Former"><Select value={training} onChange={setTraining} options={TRAININGS.filter(t => !t.collective).map(t => ({ value: t.id, label: `${t.name} — ${t.days} j, ${eur(t.cost)}` }))} /></Field>
              <Button size="sm" onClick={() => run(st => train(st, [e.id], training))}>Inscrire à la formation</Button>
            </div>
            <div className="space-y-3 rounded-xl bg-white border border-slate-200 p-3">
              <div className="text-sm font-semibold">Affectation & organisation</div>
              <Field label="Changer de poste / département"><Select value={newRole} onChange={setNewRole} options={[{ value: '', label: 'Choisir un métier…' }, ...roleOptions(s).filter(r => r.id !== e.role).map(r => ({ value: r.id, label: `${r.name} (${r.dept})` }))]} /></Field>
              <Button size="sm" disabled={!newRole} onClick={() => run(st => changeRole(st, e.id, newRole))}>Affecter à ce poste</Button>
              {s.sites.length > 0 && <Field label="Établissement"><Select value={e.siteId ?? ''} onChange={v => run(st => transferSite(st, e.id, v || null))} options={[{ value: '', label: `Siège (${s.company.city})` }, ...s.sites.map(x => ({ value: x.id, label: `Agence de ${x.city}` }))]} /></Field>}
            </div>
            <div className="space-y-3 rounded-xl bg-white border border-slate-200 p-3">
              <div className="text-sm font-semibold">Absences & départ</div>
              <div className="flex gap-2 flex-wrap">
                <Button size="sm" onClick={() => run(st => sendOnLeave(st, e.id, 5))}>Congés 1 semaine</Button>
                <Button size="sm" onClick={() => run(st => sendOnLeave(st, e.id, 14))}>Congés 2 semaines</Button>
              </div>
              <Button size="sm" variant="danger" onClick={() => confirm('Licenciement', `Licencier ${e.firstName} ${e.lastName} ? Des indemnités seront versées et la motivation de l'équipe baissera.`, () => { run(st => fire(st, e.id), { confirmed: true, onOk: close }); })}>Licencier</Button>
            </div>
          </div>
        )}
        {tab === 'projets' && (
          <div className="space-y-2">
            {e.assignments.length === 0 && <div className="text-sm text-slate-500">Aucun projet en cours.</div>}
            {e.assignments.map(pid => { const p = s.projects.find(x => x.id === pid); if (!p) return null; return (
              <div key={pid} className="flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 text-sm">
                <span className="flex-1">{p.name}</span><Button size="sm" variant="ghost" onClick={() => run(st => unassignEmployee(st, pid, e.id))}>Retirer</Button>
              </div>); })}
            <div className="text-xs font-semibold text-slate-600 pt-2">Affecter à un projet</div>
            {activeProjects.filter(p => !p.assigned.includes(e.id)).map(p => (
              <div key={p.id} className="flex items-center gap-2 p-2 rounded-lg border border-dashed border-slate-300 text-sm">
                <span className="flex-1">{p.name} <span className="text-slate-400">({p.assigned.length} pers.)</span></span>
                <Button size="sm" variant="subtle" onClick={() => run(st => assignEmployee(st, p.id, e.id))}>Affecter</Button>
              </div>
            ))}
            {e.assignments.length > 1 && <div className="text-[11px] text-amber-700">Temps partagé entre {e.assignments.length} projets (−{8 * (e.assignments.length - 1)} % d'efficacité par dispersion).</div>}
          </div>
        )}
        {tab === 'historique' && (
          <ul className="space-y-1.5">{e.history.slice().reverse().map((h, i) => <li key={i} className="text-sm"><span className="text-slate-400 tabular-nums mr-2">{formatDate(h.day)}</span>{h.text}</li>)}</ul>
        )}
      </div>
    </Modal>
  );
}

export function TrainingPicker({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const [t, setT] = useState('seminar');
  return (
    <div className="flex gap-2 flex-wrap items-end">
      <Field label="Formation collective"><Select value={t} onChange={setT} options={TRAININGS.map(x => ({ value: x.id, label: `${x.name} — ${x.days} j, ${eur(x.cost)}/pers.` }))} /></Field>
      <Button variant="primary" disabled={!ids.length} onClick={() => { const r = run(st => train(st, ids, t)); if (r?.ok) onDone(); }}>Inscrire {ids.length} personne(s)</Button>
    </div>
  );
}

export { Pill };
