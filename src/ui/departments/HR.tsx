import { socialClimate } from '../../engine/systems/social';
import { metrics } from '../cached';
import { useState } from 'react';
import type { GameState } from '../../engine/types';
import { eur, shortDate } from '../../engine/core';
import { ALL_ROLES, roleName } from '../../engine/data/sectors';
import { CHANNELS, LEVEL_INFO, TRAININGS } from '../../engine/data/world';
import { EMPLOYER_CHARGES, deskCapacity } from '../../engine/systems/finance';
import { collectiveBonus, hrCapacity, interviewCandidate, offerAcceptance, offerCandidate, rejectCandidate, setRemoteWork, setWorkHours } from '../../engine/systems/hr';
import { workloadOf } from '../../engine/systems/projects';
import { useGame, run } from '../../store/gameStore';
import { ActionTile, Avatar, Badge, Button, Card, Empty, NumberInput, Pill, Progress, Stat, Table, Tabs, cx, useLimit } from '../components/ui';
import { TrainingPicker } from '../modals/PeopleModals';
import { DeptHeader, NewsCard, ProblemsCard, StaffList, StatusBadge, useS } from './shared';
import { DelegationPanel } from './Delegation';

type Tab = 'vue' | 'équipe' | 'recrutement' | 'formation' | 'politique' | 'délégation';

export function HR() {
  const s = useS();
  const tab0 = useGame(st => st.tab) as Tab | undefined;
  const [tab, setTab] = useState<Tab>(tab0 && ['vue', 'équipe', 'recrutement', 'formation', 'politique', 'délégation'].includes(tab0) ? tab0 : 'vue');
  const push = useGame(st => st.pushModal);
  const staff = s.employees.filter(e => !e.isFounder);
  const avg = (f: (e: typeof staff[0]) => number) => staff.length ? staff.reduce((a, e) => a + f(e), 0) / staff.length : 0;
  const m = metrics(s);
  const cands = s.candidates.filter(c => ['disponible', 'entretien', 'offre'].includes(c.status));
  return (
    <div>
      <DeptHeader s={s} dept="rh" icon="🧑‍💼" title="Ressources humaines" missions="Recruter, former, rémunérer, motiver et organiser les équipes." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'vue', label: 'Vue d\'ensemble' }, { id: 'équipe', label: 'Salariés', count: s.employees.length }, { id: 'recrutement', label: 'Recrutement', count: cands.length }, { id: 'formation', label: 'Formation', count: s.trainings.length }, { id: 'politique', label: 'Politique sociale' }, { id: 'délégation', label: s.delegation.rh.enabled ? 'Délégation ●' : 'Délégation' }]} />
      <div className="pt-4">
        {tab === 'vue' && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-4">
              <Stat label="Effectif" value={s.employees.length} sub={`${s.employees.filter(e => e.status === 'arrivée').length} en arrivée`} />
              <Stat label="Postes" value={`${s.employees.length}/${deskCapacity(s)}`} tone={s.employees.length >= deskCapacity(s) ? 'bad' : undefined} />
              <Stat label="Masse salariale" value={eur(m.payrollMonthly, true)} sub="chargée / mois" />
              <Stat label="Satisfaction" value={staff.length ? Math.round(avg(e => e.satisfaction)) : '—'} tone={avg(e => e.satisfaction) < 50 ? 'bad' : 'good'} sub={`motivation ${Math.round(avg(e => e.motivation))}`} />
              <Stat label="Fatigue moyenne" value={Math.round(avg(e => e.fatigue))} tone={avg(e => e.fatigue) > 55 ? 'bad' : undefined} sub={`${s.stats.departures} départ(s) au total`} />
            </div>
            <div className="grid lg:grid-cols-3 gap-4 mb-4">
              <Card title="Actions RH" className="lg:col-span-2">
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
                  <ActionTile icon="📢" label="Lancer une campagne de recrutement" desc={`${s.recruitments.filter(r => r.endDay >= s.day).length}/${hrCapacity(s)} campagnes`} onClick={() => push({ type: 'recruit' })} />
                  <ActionTile icon="🔎" label="Rechercher un profil précis" desc="Senior ou expert, via cabinet" onClick={() => push({ type: 'recruit', preset: { level: 'senior' } })} />
                  <ActionTile icon="👥" label="Recruter plusieurs salariés" desc="Campagne multi-postes" onClick={() => push({ type: 'recruit', preset: { positions: 3, level: 'junior' } })} />
                  <ActionTile icon="🗂️" label="Examiner les candidatures" desc={`${cands.length} candidature(s)`} onClick={() => setTab('recrutement')} />
                  <ActionTile icon="🎓" label="Organiser une formation collective" desc="Séminaire, formation métier" onClick={() => setTab('formation')} />
                  <ActionTile icon="⏰" label="Horaires & télétravail" desc={`${s.workHours} h · télétravail ${s.remoteWork ? 'activé' : 'non'}`} onClick={() => setTab('politique')} />
                  <ActionTile icon="💶" label="Primes & rémunérations" desc="Prime collective, augmentations" onClick={() => setTab('politique')} />
                  <ActionTile icon="🤖" label="Déléguer la gestion RH" desc={s.delegation.rh.enabled ? 'Délégation active' : 'Recrutement, salaires, promotions, démissions'} onClick={() => setTab('délégation')} />
                  <ActionTile icon="📋" label="Évaluer / promouvoir / affecter" desc="Depuis la fiche de chaque salarié" onClick={() => setTab('équipe')} />
                  <ActionTile icon="🛋️" label="Améliorer les conditions de travail" desc={`Confort ${s.premises.comfort}/5`} onClick={() => useGame.getState().open('locaux')} />
                </div>
              </Card>
              <ProblemsCard s={s} dept="rh" />
            </div>
            <SocialClimateCard s={s} onDelegate={() => setTab('délégation')} />
            <div className="grid lg:grid-cols-2 gap-4">
              <Card title="Équipe RH"><StaffList s={s} dept="rh" /></Card>
              <NewsCard s={s} dept="rh" />
            </div>
          </>
        )}
        {tab === 'équipe' && <Team s={s} />}
        {tab === 'recrutement' && <Recruitment s={s} />}
        {tab === 'formation' && <Trainings s={s} />}
        {tab === 'politique' && <Policy s={s} />}
        {tab === 'délégation' && <DelegationPanel s={s} dept="rh" />}
      </div>
    </div>
  );
}

function Team({ s }: { s: GameState }) {
  const push = useGame(st => st.pushModal);
  const [sel, setSel] = useState<string[]>([]);
  const [dept, setDept] = useState('tous');
  const list = s.employees.filter(e => dept === 'tous' || (e.isFounder ? 'direction' : ALL_ROLES[e.role]?.dept) === dept);
  const depts = Array.from(new Set(s.employees.map(e => e.isFounder ? 'direction' : ALL_ROLES[e.role]?.dept)));
  const [lim, more] = useLimit(list.length, 80);
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 mb-3">{['tous', ...depts].map(d => <Pill key={d} active={dept === d} onClick={() => setDept(d)}>{d}</Pill>)}</div>
      <Card padded={false}>
        <Table head={['', 'Salarié', 'Poste', 'Comp.', 'Exp.', 'Salaire', 'Motiv.', 'Satisf.', 'Fatigue', 'Projets', 'Statut']}>
          {list.slice(0, lim).map(e => (
            <tr key={e.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => push({ type: 'employee', id: e.id })}>
              <td className="px-2" onClick={ev => ev.stopPropagation()}>{!e.isFounder && <input type="checkbox" checked={sel.includes(e.id)} onChange={ev => setSel(ev.target.checked ? [...sel, e.id] : sel.filter(x => x !== e.id))} />}</td>
              <td className="py-1.5 px-2"><div className="flex items-center gap-2"><Avatar name={`${e.firstName} ${e.lastName}`} size={26} /><span className="font-medium whitespace-nowrap">{e.firstName} {e.lastName} {e.isFounder ? '👑' : e.isHead ? '⭐' : ''}</span></div></td>
              <td className="px-2 text-xs whitespace-nowrap">{roleName(e.role)}<div className="text-slate-400">{LEVEL_INFO[e.level].label}</div></td>
              <td className="px-2 tabular-nums">{Math.round(e.skill)}</td>
              <td className="px-2 tabular-nums">{e.experience.toFixed(0)} a</td>
              <td className="px-2 tabular-nums whitespace-nowrap">{e.isFounder ? '—' : eur(e.salary, true)}</td>
              <td className="px-2"><Bar v={e.motivation} /></td>
              <td className="px-2"><Bar v={e.satisfaction} /></td>
              <td className="px-2"><Bar v={e.fatigue} invert /></td>
              <td className="px-2 tabular-nums">{workloadOf(s, e)}</td>
              <td className="px-2"><StatusBadge status={e.status} /></td>
            </tr>
          ))}
        </Table>
        {more}
      </Card>
      {sel.length > 0 && (
        <Card className="mt-3" title={`${sel.length} salarié(s) sélectionné(s)`}>
          <TrainingPicker ids={sel} onDone={() => setSel([])} />
        </Card>
      )}
    </div>
  );
}

function Bar({ v, invert }: { v: number; invert?: boolean }) {
  const good = invert ? v < 45 : v > 60, bad = invert ? v > 70 : v < 40;
  return <div className="w-16"><Progress value={v / 100} color={good ? 'green' : bad ? 'red' : 'amber'} /><div className="text-[10px] text-slate-500 tabular-nums">{Math.round(v)}</div></div>;
}

function Recruitment({ s }: { s: GameState }) {
  const push = useGame(st => st.pushModal);
  const [offers, setOffers] = useState<Record<string, number>>({});
  const cands = s.candidates.filter(c => ['disponible', 'entretien', 'offre'].includes(c.status)).sort((a, b) => (b.interviewed ? 1 : 0) - (a.interviewed ? 1 : 0));
  const campaigns = s.recruitments.slice().reverse().slice(0, 8);
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center"><span className="text-sm text-slate-500">Capacité : {s.recruitments.filter(r => r.endDay >= s.day).length}/{hrCapacity(s)} campagnes simultanées · {s.employees.length}/{deskCapacity(s)} postes occupés</span><Button variant="primary" onClick={() => push({ type: 'recruit' })}>+ Recruter</Button></div>
      <Card title="Candidatures">
        {!cands.length ? <Empty icon="📭" title="Aucune candidature" text="Lancez une campagne de recrutement : les candidatures arrivent au fil des jours." /> : (
          <Table head={['Candidat', 'Poste', 'Compétence', 'Expérience', 'Prétentions', 'Offre', '']}>
            {cands.map(c => {
              const offer = offers[c.id] ?? Math.round(c.expectedSalary / 500) * 500;
              const p = offerAcceptance(s, c.expectedSalary, offer);
              return (
                <tr key={c.id}>
                  <td className="py-2 px-2"><div className="flex items-center gap-2"><Avatar name={`${c.firstName} ${c.lastName}`} size={26} /><div><div className="font-medium">{c.firstName} {c.lastName}</div><div className="text-[11px] text-slate-500">{c.age} ans · préavis {c.noticeDays} j{c.campaignId === 'spontané' ? ' · spontanée' : ''}</div></div></div></td>
                  <td className="px-2 text-xs">{roleName(c.role)}<div className="text-slate-400">{LEVEL_INFO[c.level].label}</div></td>
                  <td className="px-2 tabular-nums">{c.interviewed ? <b>{c.skill}</b> : <span className="text-slate-500">{Math.max(10, c.skill - 15)}–{Math.min(99, c.skill + 15)} ?</span>}</td>
                  <td className="px-2 tabular-nums">{c.experience} ans</td>
                  <td className="px-2 tabular-nums">{eur(c.expectedSalary)}</td>
                  <td className="px-2">{c.status === 'disponible' ? <div className="w-32"><NumberInput value={offer} onChange={v => setOffers({ ...offers, [c.id]: v })} step={500} /><div className={cx('text-[10px]', p > 0.6 ? 'text-emerald-600' : p > 0.3 ? 'text-amber-600' : 'text-rose-600')}>{Math.round(p * 100)} % d'acceptation</div></div> : c.status === 'offre' ? <Badge color="amber">offre {eur(c.offer!.salary, true)} envoyée</Badge> : <Badge color="violet">entretien le {shortDate(c.interviewDay!)}</Badge>}</td>
                  <td className="px-2 text-right whitespace-nowrap">
                    {c.status === 'disponible' && !c.interviewed && <Button size="sm" onClick={() => run(st => interviewCandidate(st, c.id))}>Entretien</Button>}
                    {c.status === 'disponible' && <Button size="sm" variant="primary" className="ml-1" onClick={() => run(st => offerCandidate(st, c.id, offer))}>Proposer</Button>}
                    {c.status === 'disponible' && <Button size="sm" variant="ghost" onClick={() => run(st => rejectCandidate(st, c.id))}>✕</Button>}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
      <Card title="Campagnes de recrutement">
        {!campaigns.length && <div className="text-sm text-slate-500">Aucune campagne.</div>}
        <div className="grid md:grid-cols-2 gap-2">
          {campaigns.map(r => (
            <div key={r.id} className="p-2.5 rounded-lg border border-slate-200 bg-white">
              <div className="flex justify-between text-sm"><span className="font-medium">{roleName(r.role)} · {LEVEL_INFO[r.level].label} × {r.positions}</span><Badge color={r.endDay >= s.day ? 'green' : 'slate'}>{r.endDay >= s.day ? 'en cours' : 'terminée'}</Badge></div>
              <div className="text-xs text-slate-500">{CHANNELS[r.channel].label} · {r.candidatesFound} candidature(s) · {r.hired} embauche(s) · jusqu'au {shortDate(r.endDay)}</div>
              <Progress value={(s.day - r.startDay) / Math.max(1, r.endDay - r.startDay)} className="mt-1.5" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Trainings({ s }: { s: GameState }) {
  const [sel, setSel] = useState<string[]>([]);
  const staff = s.employees.filter(e => !e.isFounder && e.status === 'actif');
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <Card title="Organiser une formation">
        <div className="flex gap-2 mb-2"><Button size="sm" variant="ghost" onClick={() => setSel(staff.map(e => e.id))}>Tout sélectionner</Button><Button size="sm" variant="ghost" onClick={() => setSel([])}>Aucun</Button></div>
        <div className="max-h-64 overflow-y-auto space-y-1 mb-3">
          {staff.map(e => <label key={e.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sel.includes(e.id)} onChange={ev => setSel(ev.target.checked ? [...sel, e.id] : sel.filter(x => x !== e.id))} />{e.firstName} {e.lastName} <span className="text-slate-400 text-xs">({roleName(e.role)}, comp. {Math.round(e.skill)})</span></label>)}
          {!staff.length && <div className="text-sm text-slate-500">Aucun salarié disponible.</div>}
        </div>
        <TrainingPicker ids={sel} onDone={() => setSel([])} />
      </Card>
      <div className="space-y-4">
        <Card title="Formations en cours">
          {!s.trainings.length && <div className="text-sm text-slate-500">Aucune formation en cours.</div>}
          {s.trainings.map(t => { const def = TRAININGS.find(x => x.id === t.defId)!; return <div key={t.id} className="text-sm py-1 border-b border-slate-100 last:border-0"><b>{def.name}</b> · {t.employeeIds.length} pers. · fin le {shortDate(t.endDay)}</div>; })}
        </Card>
        <Card title="Catalogue">
          {TRAININGS.map(t => <div key={t.id} className="text-sm py-1.5 border-b border-slate-100 last:border-0"><div className="flex justify-between"><b>{t.name}</b><span className="tabular-nums">{eur(t.cost)}/pers. · {t.days} j</span></div><div className="text-xs text-slate-500">{t.desc} {t.skill ? `+${t.skill} compétence.` : ''} {t.motivation ? `+${t.motivation} motivation.` : ''}</div></div>)}
        </Card>
      </div>
    </div>
  );
}

function Policy({ s }: { s: GameState }) {
  const [bonus, setBonus] = useState(500);
  const staff = s.employees.filter(e => !e.isFounder);
  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <Card title="Temps de travail">
        <div className="space-y-2">
          {([35, 39, 45] as const).map(h => (
            <button key={h} onClick={() => run(st => setWorkHours(st, h))} className={cx('w-full text-left p-2.5 rounded-lg border-2', s.workHours === h ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200')}>
              <div className="font-medium text-sm">{h} heures / semaine</div>
              <div className="text-xs text-slate-500">{h === 35 ? 'Production ×1,00 · fatigue faible' : h === 39 ? 'Production ×1,10 · fatigue modérée' : 'Production ×1,22 · fatigue forte, satisfaction −9'}</div>
            </button>
          ))}
        </div>
      </Card>
      <Card title="Télétravail">
        <p className="text-sm text-slate-600">Le télétravail augmente la capacité d'accueil de 35 % au-delà des postes physiques et améliore la satisfaction. Il nécessite un équipement informatique de niveau 2 et une cybersécurité minimale.</p>
        <div className="mt-3 flex items-center gap-3">
          <Badge color={s.remoteWork ? 'green' : 'slate'}>{s.remoteWork ? 'Activé' : 'Désactivé'}</Badge>
          <Button variant={s.remoteWork ? 'secondary' : 'primary'} onClick={() => run(st => setRemoteWork(st, !s.remoteWork))}>{s.remoteWork ? 'Désactiver' : 'Activer le télétravail'}</Button>
        </div>
        <div className="text-xs text-slate-500 mt-2">Équipement IT : niveau {s.it.equipment}/5 · cybersécurité {s.it.security}/3</div>
      </Card>
      <Card title="Primes collectives">
        <p className="text-sm text-slate-600">Une prime collective renforce la motivation et la satisfaction de toute l'équipe.</p>
        <div className="flex gap-2 items-end mt-3"><div className="flex-1"><NumberInput value={bonus} onChange={setBonus} step={100} suffix="€/pers." /></div><Button variant="primary" onClick={() => run(st => collectiveBonus(st, bonus))}>Verser</Button></div>
        <div className="text-xs text-slate-500 mt-1">Coût chargé : {eur(bonus * staff.length * (1 + EMPLOYER_CHARGES))} pour {staff.length} salarié(s).</div>
      </Card>
    </div>
  );
}

function SocialClimateCard({ s, onDelegate }: { s: GameState; onDelegate: () => void }) {
  const c = socialClimate(s);
  const p = s.delegation.rh.social;
  const managed = s.delegation.rh.enabled && p.enabled && s.employees.some(e => e.isHead && e.role === 'hr');
  const items: [string, number, string][] = [
    ['Prêts à partir (satisfaction < 40)', c.atRisk, 'bad'],
    ['Sous-payés de plus de 8 % par rapport au marché', c.underpaid, 'warn'],
    ['Sans augmentation depuis plus d\'un an', c.noRaise, 'warn'],
    ['Promouvables (compétence suffisante)', c.promotable, 'info'],
    ['Entretien annuel en retard', c.reviewsDue, 'info'],
    ['À former (promotion, management, numérique)', c.trainable, 'info'],
  ];
  return (
    <Card title="Climat social" className="mb-4" action={managed ? <Badge color="green">géré par les RH</Badge> : <Button size="sm" variant="ghost" onClick={onDelegate}>Confier aux RH</Button>}>
      <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2">
        {items.map(([label, n, tone]) => (
          <div key={label} className="rounded-lg border border-slate-200 px-3 py-2">
            <div className={cx('text-xl font-semibold tabular-nums', !n ? 'text-emerald-700' : tone === 'bad' ? 'text-rose-600' : tone === 'warn' ? 'text-amber-700' : 'text-indigo-700')}>{n}</div>
            <div className="text-[11px] text-slate-500 leading-tight">{label}</div>
          </div>
        ))}
      </div>
      {managed && <p className="text-[11px] text-slate-500 mt-2">Enveloppe d'augmentations de l'année : {eur(c.spent, true)} engagés sur {eur(c.budget, true)} ({p.raiseBudgetPct} % de la masse salariale).</p>}
    </Card>
  );
}
