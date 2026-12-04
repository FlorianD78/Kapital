// Fiche projet : équipe, vitesse, qualité, coûts, décisions opérationnelles.
import { useState } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Pace } from '../../engine/types';
import { useGame, run } from '../../store/gameStore';
import { eur, formatDate, shortDate } from '../../engine/core';
import { ALL_ROLES, roleName } from '../../engine/data/sectors';
import {
  addTools, assignEmployee, cancelProject, contributorQuality, deliverProject, employeeOutput, estimatedQuality, isActive, planDay, progress, projectMargin,
  renegotiateDeadline, setPace, setPriority, setProjectManager, setQA, subcontract, subcontractQuote, unassignEmployee, workloadOf, shareFor,
} from '../../engine/systems/projects';
import { renegotiateContract } from '../../engine/systems/commercial';
import { autoStaffProject } from '../../engine/systems/delegation';
import { assignmentLoads } from '../../engine/systems/capacity';
import { Avatar, Badge, Button, Field, KV, Modal, Pill, Progress, Select, cx } from '../components/ui';

export function statusColor(st: string) {
  return st === 'en retard' || st === 'en difficulté' || st === 'annulé' ? 'red' : st === 'livré' || st === 'terminé' ? 'green' : st === 'en validation' ? 'violet' : st === 'à planifier' || st === 'en attente' ? 'amber' : 'blue';
}

export function ProjectModal({ id }: { id: string }) {
  const s = useGame(st => st.game!);
  const close = useGame(st => st.popModal);
  const push = useGame(st => st.pushModal);
  const [scRole, setScRole] = useState('');
  const [scPct, setScPct] = useState(0.3);
  const p = s.projects.find(x => x.id === id);
  if (!p) return <Modal title="Projet" onClose={close}>Projet introuvable.</Modal>;
  const client = s.companies.find(c => c.id === p.companyId)!;
  const plan = planDay(s, p);
  const active = isActive(p);
  const q = estimatedQuality(p, plan);
  const mg = projectMargin(s, p);
  const roles = Object.keys(p.work);
  const candidates = s.employees.filter(e => !p.assigned.includes(e.id) && e.status !== 'arrivée' && (ALL_ROLES[e.role]?.production || e.isFounder));
  const sorted = [...candidates].sort((a, b) => (p.work[b.role] ? 1 : 0) - (p.work[a.role] ? 1 : 0) || workloadOf(s, a) - workloadOf(s, b));
  const pms = s.employees.filter(e => e.role === 'pm' || e.isFounder || e.level === 'senior' || e.level === 'expert');
  const lateDays = plan.etaDay < 99999 ? plan.etaDay - p.dueDay : null;
  const scQuote = scRole ? subcontractQuote(s, p, scRole, scPct) : null;
  return (
    <Modal title={p.name} icon="📋" onClose={close} width="max-w-5xl"
      footer={<>
        {active && <Button variant="ghost" onClick={() => push({ type: 'confirm', title: 'Annuler le projet', text: `Résilier « ${p.name} » ? Indemnité de 15 % du contrat et réputation en baisse.`, onConfirm: () => run(st => cancelProject(st, p.id), { confirmed: true }) })}>Annuler le projet</Button>}
        <Button onClick={() => push({ type: 'client', id: client.id })}>Fiche client</Button>
        {p.status === 'en validation' && <Button variant="success" disabled={s.day < (p.validationDay ?? 0)} onClick={() => run(st => deliverProject(st, p.id))}>{s.day < (p.validationDay ?? 0) ? `Recette jusqu'au ${shortDate(p.validationDay!)}` : 'Valider et livrer au client'}</Button>}
      </>}>
      <div className="flex flex-wrap gap-2 mb-4 items-center">
        <Badge color={statusColor(p.status) as any}>{p.status}</Badge>
        <Badge>{p.type}</Badge>
        <Badge color="slate">Difficulté {'★'.repeat(p.difficulty)}</Badge>
        <span className="text-sm text-slate-500">Client : <button className="text-indigo-600 hover:underline" onClick={() => push({ type: 'client', id: client.id })}>{client.name}</button></span>
        <span className="text-sm text-slate-500">· {p.description}</span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 mb-4">
        <MiniStat label="Avancement" value={`${Math.round(progress(p) * 100)} %`} />
        <MiniStat label="Vitesse" value={`${plan.daily.toFixed(1)} u/jour`} tone={plan.daily === 0 && active ? 'bad' : undefined} />
        <MiniStat label={p.recurring ? 'Service du mois' : 'Fin estimée'} value={p.recurring ? `${Math.round(p.recurring.monthDone / Math.max(1, p.recurring.monthlyWork) * 100)} %` : plan.etaDay >= 99999 ? '—' : shortDate(plan.etaDay)} tone={lateDays !== null && lateDays > 0 && !p.recurring ? 'bad' : 'good'} sub={p.recurring ? `${p.recurring.monthsDone}/${p.recurring.months} mois` : `échéance ${shortDate(p.dueDay)}`} />
        <MiniStat label="Qualité" value={q ? `${Math.round(q)}/100` : '—'} tone={q >= 70 ? 'good' : q && q < 50 ? 'bad' : undefined} sub={p.quality !== undefined ? `finale ${p.quality}` : 'estimée'} />
        <MiniStat label="Marge prévue" value={`${Math.round(mg.marginPct * 100)} %`} tone={mg.margin >= 0 ? 'good' : 'bad'} sub={eur(mg.margin, true)} />
      </div>
      <div className="grid lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-sm font-semibold mb-2">Travail par compétence</div>
            {roles.map(r => {
              const w = p.work[r];
              return <div key={r} className="mb-2"><div className="flex justify-between text-xs"><span>{roleName(r)}</span><span className="tabular-nums text-slate-500">{w.done.toFixed(0)} / {w.total.toFixed(0)} u · +{(plan.byRole[r] ?? 0).toFixed(1)}/j</span></div><Progress value={w.total ? w.done / w.total : 1} className="mt-0.5" /></div>;
            })}
            {p.issues.filter(i => i.untilDay > s.day).map(i => <div key={i.id} className="text-xs text-rose-700 bg-rose-50 rounded px-2 py-1 mt-1">⚠️ {i.label} (−{Math.round(i.speedMalus * 100)} % jusqu'au {shortDate(i.untilDay)})</div>)}
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="flex justify-between items-center mb-2"><div className="text-sm font-semibold">Équipe affectée ({p.assigned.length}) · taille idéale ≈ {plan.ideal}</div>{active && <Button size="sm" variant="subtle" onClick={() => run(st => autoStaffProject(st, p.id))}>🤖 Affecter automatiquement</Button>}</div>
            {p.assigned.length === 0 && <div className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2">Aucune personne affectée : le projet n'avance pas.</div>}
            <div className="space-y-1.5">
              {p.assigned.map(eid => {
                const e = s.employees.find(x => x.id === eid); if (!e) return null;
                const contrib = plan.contributors.filter(c => c.id === e.id).reduce((a, c) => a + c.units, 0);
                const mismatch = !p.work[e.role] && !e.isFounder;
                return (
                  <div key={eid} className="flex items-center gap-2 text-sm">
                    <Avatar name={`${e.firstName} ${e.lastName}`} size={26} />
                    <button className="flex-1 text-left min-w-0" onClick={() => push({ type: 'employee', id: e.id })}>
                      <div className="font-medium truncate">{e.firstName} {e.lastName} {e.isFounder && '👑'}</div>
                      <div className="text-[11px] text-slate-500">{roleName(e.role)} · comp. {Math.round(e.skill)} · qualité {Math.round(contributorQuality(e))} · {Math.round(shareFor(s, e, p.id) * 100)} % de son temps{mismatch ? ' · métier non adapté' : ''}</div>
                    </button>
                    <span className="text-xs tabular-nums text-slate-600">{contrib.toFixed(1)} u/j</span>
                    {e.status !== 'actif' && <Badge color="red">{e.status}</Badge>}
                    {active && <Button size="sm" variant="ghost" onClick={() => run(st => unassignEmployee(st, p.id, e.id))}>Retirer</Button>}
                  </div>
                );
              })}
            </div>
            {active && sorted.length > 0 && (
              <div className="mt-3 border-t border-slate-100 pt-2">
                <div className="text-xs font-semibold text-slate-600 mb-1">Ajouter à l'équipe</div>
                <div className="flex flex-wrap gap-1.5">
                  {sorted.slice(0, 14).map(e => {
                    const match = !!p.work[e.role] || e.isFounder;
                    return (
                      <button key={e.id} onClick={() => run(st => assignEmployee(st, p.id, e.id))} title={`${roleName(e.role)} · ${workloadOf(s, e)} projet(s) en cours · ~${employeeOutput(s, e).toFixed(1)} u/j`}
                        className={cx('text-xs rounded-full border px-2 py-1 flex items-center gap-1', match ? 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100' : 'border-slate-200 text-slate-500 hover:bg-slate-50')}>
                        + {e.firstName} <span className="opacity-60">({roleName(e.role).split(' ')[0]}{(() => { const l = assignmentLoads(s, e); return (l.main.length ? `, ${l.main.length} proj.` : '') + (l.recurring.length ? `, ${l.recurring.length} contrat${l.recurring.length > 1 ? 's' : ''}` : ''); })()})</span>
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11px] text-slate-500 mt-1.5">Ajouter du monde accélère, avec des rendements décroissants au-delà de l'équipe idéale. Un salarié partagé entre plusieurs projets y consacre moins de temps.</div>
              </div>
            )}
          </div>
          {p.dailyLog.length > 1 && (
            <div className="bg-white rounded-xl border border-slate-200 p-3">
              <div className="text-sm font-semibold mb-1">Production quotidienne</div>
              <div className="h-28">
                <ResponsiveContainer><AreaChart data={p.dailyLog.map(l => ({ j: shortDate(l.day), u: l.units, q: l.quality }))}>
                  <XAxis dataKey="j" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} width={28} /><Tooltip />
                  <Area isAnimationActive={false} dataKey="u" name="Unités" stroke="#6366f1" fill="#6366f1" fillOpacity={0.15} />
                </AreaChart></ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
        <div className="lg:col-span-2 space-y-4">
          {active && (
            <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-3">
              <div className="text-sm font-semibold">Pilotage</div>
              <Field label="Chef de projet"><Select value={p.pmId ?? ''} onChange={v => run(st => setProjectManager(st, p.id, v || null))} options={[{ value: '', label: 'Aucun' }, ...pms.map(e => ({ value: e.id, label: `${e.firstName} ${e.lastName} (${roleName(e.role)})` }))]} /></Field>
              <Field label="Rythme">
                <div className="flex gap-1.5">{(['normal', 'accéléré', 'qualité'] as Pace[]).map(x => <Pill key={x} active={p.pace === x} onClick={() => run(st => setPace(st, p.id, x))}>{x}</Pill>)}</div>
              </Field>
              <Field label="Priorité (répartition du temps des salariés partagés)">
                <div className="flex gap-1.5">{([1, 2, 3] as const).map(l => <Pill key={l} active={p.priority === l} onClick={() => run(st => setPriority(st, p.id, l))}>{['', 'Basse', 'Normale', 'Haute'][l]}</Pill>)}</div>
              </Field>
              <Field label="Contrôles qualité">
                <div className="flex gap-1.5">{[0, 1, 2].map(l => <Pill key={l} active={p.qaLevel === l} onClick={() => run(st => setQA(st, p.id, l))}>{['Aucun', 'Standard', 'Renforcé'][l]}</Pill>)}</div>
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => run(st => addTools(st, p.id))}>Ajouter des ressources ({p.tools}/3)</Button>
                {!p.recurring && <Button size="sm" onClick={() => run(st => renegotiateDeadline(st, p.id, 10))}>Demander +10 jours</Button>}
                {p.recurring && <Button size="sm" onClick={() => run(st => renegotiateContract(st, p.id, 5))}>Renégocier +5 %</Button>}
                <Button size="sm" onClick={() => push({ type: 'recruit', preset: { role: Object.entries(p.work).sort((a, b) => (b[1].total - b[1].done) - (a[1].total - a[1].done))[0]?.[0] } })}>Recruter pour ce projet</Button>
              </div>
              <div className="border-t border-slate-100 pt-2">
                <div className="text-xs font-semibold text-slate-600 mb-1">Sous-traiter une partie</div>
                <div className="flex gap-2">
                  <Select value={scRole} onChange={setScRole} options={[{ value: '', label: 'Métier…' }, ...roles.map(r => ({ value: r, label: roleName(r) }))]} />
                  <Select value={scPct} onChange={setScPct} options={[0.2, 0.3, 0.5, 1].map(v => ({ value: v, label: `${v * 100} % du reste` }))} />
                </div>
                {scQuote && <div className="flex items-center justify-between mt-2 text-xs"><span>{scQuote.units} u pour {eur(scQuote.cost)} (qualité ~58)</span><Button size="sm" disabled={scQuote.units < 1} onClick={() => run(st => subcontract(st, p.id, scRole, scPct))}>Commander</Button></div>}
              </div>
            </div>
          )}
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-sm font-semibold mb-1">Contrat & finances</div>
            <KV k="Montant du contrat" v={eur(p.contractAmount)} />
            <KV k="Signé le" v={formatDate(p.startDay)} />
            <KV k="Échéance" v={formatDate(p.dueDay)} />
            <KV k="Acompte / paiement" v={`${p.quote.depositPct} % · ${p.quote.paymentTerms} j`} />
            <KV k="Pénalités de retard" v={p.quote.penaltyPct ? `${p.quote.penaltyPct} %/j (max 10 %)` : 'Aucune'} />
            <KV k="Main-d'œuvre" v={eur(p.costs.labor)} />
            <KV k="Achats / matériaux" v={eur(p.costs.materials)} />
            <KV k="Sous-traitance & divers" v={eur(p.costs.subcontract + p.costs.other)} />
            <KV k="Coût prévisionnel" v={eur(mg.forecastCost)} />
            <KV k="Facturé" v={eur(s.invoices.filter(i => i.projectId === p.id).reduce((a, i) => a + i.amount, 0))} />
            {p.penalties > 0 && <KV k="Pénalités appliquées" v={<span className="text-rose-600">{eur(p.penalties)}</span>} />}
            {p.satisfaction !== undefined && <KV k="Satisfaction client" v={`${p.satisfaction}/100`} />}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function MiniStat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={cx('text-lg font-semibold tabular-nums', tone === 'good' ? 'text-emerald-600' : tone === 'bad' ? 'text-rose-600' : 'text-slate-900')}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}
