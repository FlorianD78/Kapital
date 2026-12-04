import { useState } from 'react';
import type { GameState } from '../../engine/types';
import { formatDate } from '../../engine/core';
import { MEETING_TYPES, holdMeeting, type Decision, type MeetingReport, type MeetingType } from '../../engine/systems/meetings';
import { remindInvoice } from '../../engine/systems/finance';
import { collectiveBonus, sendOnLeave, train } from '../../engine/systems/hr';
import { setPace } from '../../engine/systems/projects';
import { setObjective } from '../../engine/systems/progression';
import { costReductionPlan, setBudgets } from '../../engine/systems/strategy';
import { useGame, run } from '../../store/gameStore';
import { Badge, Button, Card, cx } from '../components/ui';
import { useS } from './shared';

export function executeDecision(d: Decision) {
  const st = useGame.getState();
  const a = d.action;
  switch (a.type) {
    case 'open': st.open(a.payload.view, a.payload.tab); if (a.payload.modal === 'campaign') st.pushModal({ type: 'campaign' }); break;
    case 'recruit': st.pushModal({ type: 'recruit', preset: a.payload }); break;
    case 'budget': run(s => setBudgets(s, { ...s.budgets, [a.payload.key]: s.budgets[a.payload.key as keyof typeof s.budgets] + a.payload.delta })); break;
    case 'remindAll': run(s => { let n = 0; for (const i of s.invoices.filter(i => i.status === 'en retard' || i.status === 'impayée')) if (remindInvoice(s, i.id).ok) n++; return { ok: true, message: `${n} relance(s) envoyée(s).` }; }); break;
    case 'costPlan': run(s => costReductionPlan(s)); break;
    case 'freezeBudgets': run(s => setBudgets(s, { ...s.budgets, rd: 0, it: 0 })); break;
    case 'restTired': run(s => { let n = 0; for (const e of s.employees.filter(e => e.fatigue > 65 && e.status === 'actif')) if (sendOnLeave(s, e.id, 5).ok) n++; return { ok: true, message: `${n} salarié(s) en congés de récupération.` }; }); break;
    case 'collectiveBonus': run(s => collectiveBonus(s, a.payload)); break;
    case 'seminar': run(s => train(s, s.employees.filter(e => !e.isFounder && e.status === 'actif').map(e => e.id), 'seminar')); break;
    case 'pace': run(s => setPace(s, a.payload.id, a.payload.pace)); break;
    case 'objective': run(s => setObjective(s, a.payload.period, a.payload.metric, a.payload.target)); break;
  }
}

export function Meetings() {
  const s = useS();
  const [report, setReport] = useState<MeetingReport | null>(null);
  const [type, setType] = useState<MeetingType | null>(null);
  const [done, setDone] = useState<number[]>([]);
  const hold = (t: MeetingType) => {
    let r: MeetingReport | undefined;
    useGame.getState().act(st => { const res = holdMeeting(st, t); r = res.report; return res; }, { silent: true });
    setType(t); setReport(r ?? null); setDone([]);
  };
  return (
    <div>
      <div className="flex items-start gap-4 mb-4">
        <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-2xl shadow-sm">🗣️</div>
        <div><h2 className="text-xl font-semibold">Salle de réunion</h2><p className="text-sm text-slate-500">Chaque département présente un rapport construit à partir des données réelles. Les réunions renforcent la cohésion (motivation +2, une fois tous les 5 jours par type) et permettent de décider immédiatement.</p></div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 mb-4">
        {MEETING_TYPES.map(m => (
          <button key={m.id} onClick={() => hold(m.id)} className={cx('p-3 rounded-xl border-2 text-center transition-colors', type === m.id ? 'border-indigo-500 bg-indigo-50/60' : 'border-slate-200 bg-white hover:border-slate-300')}>
            <div className="text-2xl">{m.icon}</div><div className="text-xs font-medium mt-1">{m.label}</div>
          </button>
        ))}
      </div>
      {report ? (
        <div className="grid lg:grid-cols-3 gap-4">
          <Card title={`📄 Compte rendu — ${report.title} — ${formatDate(s.day)}`} className="lg:col-span-2">
            <div className="flex flex-wrap gap-2 mb-3">
              {report.kpis.map(k => <div key={k.label} className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200"><div className="text-[10px] uppercase text-slate-500">{k.label}</div><div className={cx('font-semibold tabular-nums', k.tone === 'bon' ? 'text-emerald-600' : k.tone === 'mauvais' ? 'text-rose-600' : '')}>{k.value}</div></div>)}
            </div>
            <div className="space-y-2.5">{report.paragraphs.map((p, i) => <p key={i} className="text-[15px] text-slate-700 leading-relaxed border-l-2 border-indigo-200 pl-3">{p}</p>)}</div>
            {report.problems.length > 0 && (
              <div className="mt-4"><div className="text-xs font-semibold text-slate-600 uppercase mb-1">Problèmes remontés</div>
                <ul className="space-y-1">{report.problems.map((p, i) => <li key={i} className="text-sm bg-amber-50 text-amber-900 rounded px-2 py-1">⚠️ {p}</li>)}</ul></div>
            )}
          </Card>
          <Card title="Décisions proposées">
            {!report.decisions.length && <div className="text-sm text-slate-500">Aucune décision particulière.</div>}
            <div className="space-y-2">
              {report.decisions.map((d, i) => (
                <div key={i} className="p-2.5 rounded-lg border border-slate-200 bg-white">
                  <div className="text-sm font-medium">{d.label}</div><div className="text-[11px] text-slate-500">{d.detail}</div>
                  <Button size="sm" variant={done.includes(i) ? 'ghost' : 'primary'} className="mt-1.5" disabled={done.includes(i)} onClick={() => { executeDecision(d); setDone([...done, i]); }}>{done.includes(i) ? 'Décidé ✓' : 'Décider'}</Button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : <History s={s} />}
    </div>
  );
}

function History({ s }: { s: GameState }) {
  return (
    <Card title="Comptes rendus précédents">
      {!s.meetings.length && <div className="text-sm text-slate-500">Aucune réunion organisée. Choisissez un type de réunion ci-dessus.</div>}
      <ul className="space-y-2">{s.meetings.slice(0, 15).map((m, i) => <li key={i} className="text-sm"><Badge>{m.type}</Badge> <span className="text-slate-400 text-xs">{formatDate(m.day)}</span><div className="text-slate-600 text-[13px] mt-0.5">{m.summary}</div></li>)}</ul>
    </Card>
  );
}
