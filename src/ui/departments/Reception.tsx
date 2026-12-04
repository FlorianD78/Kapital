import { useState } from 'react';
import { formatDate, shortDate, eur } from '../../engine/core';
import { useGame } from '../../store/gameStore';
import { Badge, Card, Empty, Pill, Stat, cx } from '../components/ui';
import { DeptHeader, StaffList, useS } from './shared';

export function Reception() {
  const s = useS();
  const push = useGame(st => st.pushModal);
  const markRead = useGame(st => st.markRead);
  const [kind, setKind] = useState<'tous' | 'succès' | 'alerte' | 'danger' | 'info'>('tous');
  const meetings = s.prospects.filter(p => p.status === 'rdv' && p.meetingDay !== undefined && p.meetingDay >= s.day).sort((a, b) => a.meetingDay! - b.meetingDay!);
  const newClients = s.companies.filter(c => c.isClient).sort((a, b) => b.firstContactDay - a.firstContactDay).slice(0, 6);
  const mail = s.invoices.filter(i => i.status === 'impayée' || i.status === 'en retard');
  const notifs = s.notifications.filter(n => kind === 'tous' || n.kind === kind);
  return (
    <div>
      <DeptHeader s={s} dept="accueil" icon="🛎️" title="Accueil" missions="Centre d'information : visiteurs, rendez-vous, nouveaux clients, courriers importants et messages de l'entreprise." />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-4">
        <Stat label="Messages non lus" value={s.notifications.filter(n => !n.read).length} />
        <Stat label="Rendez-vous à venir" value={meetings.length} />
        <Stat label="Clients" value={s.companies.filter(c => c.isClient).length} />
        <Stat label="Courriers importants" value={mail.length} tone={mail.length ? 'warn' : undefined} />
      </div>
      <div className="grid lg:grid-cols-3 gap-4">
        <Card title="Messages & notifications" className="lg:col-span-2" action={<button className="text-xs text-indigo-600 hover:underline" onClick={markRead}>Tout marquer comme lu</button>}>
          <div className="flex gap-1.5 mb-2 flex-wrap">{(['tous', 'succès', 'info', 'alerte', 'danger'] as const).map(k => <Pill key={k} active={kind === k} onClick={() => setKind(k)}>{k}</Pill>)}</div>
          <ul className="divide-y divide-slate-100 max-h-[55vh] overflow-y-auto">
            {notifs.map(n => (
              <li key={n.id} className={cx('py-2 text-sm flex gap-2', !n.read && 'font-medium')}>
                <span className="text-[11px] text-slate-400 tabular-nums w-12 shrink-0 pt-0.5">{shortDate(n.day)}</span>
                <span className="flex-1">{n.text}</span>
              </li>
            ))}
            {!notifs.length && <Empty title="Aucun message" />}
          </ul>
        </Card>
        <div className="space-y-4">
          <Card title="Visiteurs & rendez-vous">
            {!meetings.length && <div className="text-sm text-slate-500">Aucun rendez-vous prévu.</div>}
            {meetings.map(p => { const c = s.companies.find(x => x.id === p.companyId)!; return (
              <button key={p.id} onClick={() => push({ type: 'prospect', id: p.id })} className="w-full text-left text-sm py-1.5 border-b border-slate-100 last:border-0 flex justify-between gap-2">
                <span>{c.name}</span><Badge color={p.meetingDay === s.day ? 'amber' : 'violet'}>{p.meetingDay === s.day ? "aujourd'hui" : formatDate(p.meetingDay!)}</Badge>
              </button>); })}
          </Card>
          <Card title="Nouveaux clients">
            {!newClients.length && <div className="text-sm text-slate-500">Pas encore de client.</div>}
            {newClients.map(c => <button key={c.id} onClick={() => push({ type: 'client', id: c.id })} className="w-full text-left text-sm py-1 flex justify-between"><span>{c.name}</span><span className="text-slate-400 tabular-nums">{eur(c.totalBilled, true)}</span></button>)}
          </Card>
          <Card title="Courriers importants">
            {!mail.length && <div className="text-sm text-slate-500">Rien à signaler.</div>}
            {mail.slice(0, 6).map(i => <div key={i.id} className="text-xs py-1 text-amber-800">📮 Facture « {i.label} » : {i.status} ({eur(i.amount - i.paidAmount)})</div>)}
          </Card>
          <Card title="Personnel d'accueil"><StaffList s={s} dept="accueil" /></Card>
        </div>
      </div>
    </div>
  );
}
