import { useState } from 'react';
import type { GameState } from '../../engine/types';
import { MONTHS_FR, dateOf, formatDate, isWorkday } from '../../engine/core';
import { isActive } from '../../engine/systems/projects';
import { useGame } from '../../store/gameStore';
import { Button, Card, cx } from '../components/ui';
import { useS } from './shared';

interface CalEvent { day: number; label: string; color: string; open?: () => void }

function events(s: GameState): CalEvent[] {
  const st = useGame.getState();
  const out: CalEvent[] = [];
  for (const p of s.projects.filter(isActive)) if (!p.recurring) out.push({ day: p.dueDay, label: `Échéance ${p.name.split(' — ')[0]}`, color: 'bg-rose-100 text-rose-800', open: () => st.pushModal({ type: 'project', id: p.id }) });
  for (const c of s.campaigns.filter(c => c.endDay >= s.day)) out.push({ day: c.endDay, label: `Fin campagne ${c.name}`, color: 'bg-emerald-100 text-emerald-800' });
  for (const r of s.recruitments.filter(r => r.endDay >= s.day)) out.push({ day: r.endDay, label: 'Fin recrutement', color: 'bg-pink-100 text-pink-800' });
  for (const e of s.employees.filter(e => e.status === 'arrivée')) out.push({ day: e.statusUntil, label: `Arrivée ${e.firstName}`, color: 'bg-sky-100 text-sky-800' });
  for (const t of s.trainings) out.push({ day: t.endDay, label: 'Fin de formation', color: 'bg-violet-100 text-violet-800' });
  for (const i of s.invoices.filter(i => i.status === 'émise' || i.status === 'en retard')) out.push({ day: i.dueDay, label: `Échéance facture`, color: 'bg-amber-100 text-amber-800' });
  for (const p of s.prospects.filter(p => p.status === 'rdv' && p.meetingDay !== undefined)) out.push({ day: p.meetingDay!, label: `RDV ${s.companies.find(c => c.id === p.companyId)?.name}`, color: 'bg-indigo-100 text-indigo-800', open: () => st.pushModal({ type: 'prospect', id: p.id }) });
  for (const o of s.opportunities.filter(o => o.status === 'à étudier')) out.push({ day: o.expiresDay, label: `Expiration besoin`, color: 'bg-orange-100 text-orange-800', open: () => st.pushModal({ type: 'quote', id: o.id }) });
  for (const i of s.initiatives.filter(i => !i.done)) out.push({ day: i.endDay, label: i.label, color: 'bg-slate-200 text-slate-800' });
  if (s.premises.movingTo) out.push({ day: s.premises.movingTo.day, label: 'Déménagement', color: 'bg-violet-100 text-violet-800' });
  return out;
}

export function CalendarView() {
  const s = useS();
  const today = dateOf(s.day);
  const [offset, setOffset] = useState(0);
  const ref = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset, 1));
  const firstDay = Math.round((ref.getTime() - Date.UTC(2027, 0, 4)) / 864e5);
  const lead = (ref.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + 1, 0)).getUTCDate();
  const evs = events(s);
  const upcoming = evs.filter(e => e.day >= s.day).sort((a, b) => a.day - b.day).slice(0, 14);
  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <Card className="lg:col-span-2" title={<span className="capitalize">{MONTHS_FR[ref.getUTCMonth()]} {ref.getUTCFullYear()}</span>} action={<div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setOffset(offset - 1)}>←</Button><Button size="sm" variant="ghost" onClick={() => setOffset(0)}>Aujourd'hui</Button><Button size="sm" variant="ghost" onClick={() => setOffset(offset + 1)}>→</Button></div>}>
        <div className="grid grid-cols-7 gap-1 text-[11px] text-slate-500 font-medium mb-1">{['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(d => <div key={d} className="text-center">{d}</div>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: lead }, (_, i) => <div key={`l${i}`} />)}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const day = firstDay + i;
            const dayEvs = evs.filter(e => e.day === day);
            return (
              <div key={i} className={cx('min-h-[78px] rounded-lg border p-1 text-[10px]', day === s.day ? 'border-indigo-500 bg-indigo-50' : isWorkday(day) ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50', day < s.day && 'opacity-50')}>
                <div className={cx('font-semibold text-xs', day === s.day && 'text-indigo-700')}>{i + 1}</div>
                {dayEvs.slice(0, 3).map((e, k) => <button key={k} onClick={e.open} className={cx('block w-full text-left truncate rounded px-1 mt-0.5', e.color)}>{e.label}</button>)}
                {dayEvs.length > 3 && <div className="text-slate-400">+{dayEvs.length - 3}</div>}
              </div>
            );
          })}
        </div>
      </Card>
      <Card title="Prochains événements">
        {!upcoming.length && <div className="text-sm text-slate-500">Rien de prévu.</div>}
        <ul className="space-y-1.5">{upcoming.map((e, i) => <li key={i}><button onClick={e.open} className="w-full text-left text-sm flex gap-2"><span className="text-xs text-slate-400 w-24 shrink-0">{formatDate(e.day)}</span><span className={cx('rounded px-1.5', e.color)}>{e.label}</span></button></li>)}</ul>
        <div className="text-[11px] text-slate-500 mt-3">Les salaires et charges sont prélevés le dernier jour de chaque mois.</div>
      </Card>
    </div>
  );
}
