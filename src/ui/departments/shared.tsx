import { problems } from '../cached';
// Éléments communs aux panneaux de département.
import type { ReactNode } from 'react';
import type { DeptId, GameState } from '../../engine/types';
import { shortDate } from '../../engine/core';
import { roleName } from '../../engine/data/sectors';
import { useGame } from '../../store/gameStore';
import { Avatar, Badge, Card, Empty, cx } from '../components/ui';
import { headOf, newsFor, staffOfDept } from '../selectors';

export function useS() { return useGame(st => st.game!); }

export function DeptHeader({ s, dept, icon, title, missions, extra }: { s: GameState; dept: DeptId; icon: string; title: string; missions: string; extra?: ReactNode }) {
  const head = headOf(s, dept);
  const staff = dept === 'direction' ? s.employees : staffOfDept(s, dept);
  const open = useGame(st => st.pushModal);
  return (
    <div className="flex flex-wrap items-start gap-4 mb-4">
      <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-2xl shadow-sm">{icon}</div>
      <div className="flex-1 min-w-[220px]">
        <h2 className="text-xl font-semibold text-slate-900 tracking-tight">{title}</h2>
        <p className="text-sm text-slate-500 mt-0.5 max-w-2xl">{missions}</p>
      </div>
      <div className="flex items-center gap-4">
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Responsable</div>
          {head ? (
            <button onClick={() => open({ type: 'employee', id: head.id })} className="flex items-center gap-2 mt-0.5 hover:underline">
              <Avatar name={`${head.firstName} ${head.lastName}`} size={24} />
              <span className="text-sm font-medium text-slate-800">{head.firstName} {head.lastName}</span>
            </button>
          ) : <div className="text-sm text-slate-400 mt-0.5">{dept === 'direction' ? '—' : 'Aucun (le dirigeant supervise)'}</div>}
        </div>
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Effectif</div>
          <div className="text-lg font-semibold tabular-nums">{staff.length}</div>
        </div>
        {extra}
      </div>
    </div>
  );
}

export function ProblemsCard({ s, dept, title = 'Problèmes et tâches en attente' }: { s: GameState; dept: DeptId | 'all'; title?: string }) {
  const ps = problems(s, dept);
  const openView = useGame(st => st.open);
  return (
    <Card title={title}>
      {ps.length === 0 ? <div className="text-sm text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">✓ Rien à signaler.</div> : (
        <ul className="space-y-1.5">
          {ps.map((p, i) => (
            <li key={i} className={cx('flex items-center gap-2 text-sm rounded-lg px-2.5 py-1.5', p.level === 'danger' ? 'bg-rose-50 text-rose-800' : p.level === 'alerte' ? 'bg-amber-50 text-amber-900' : 'bg-sky-50 text-sky-900')}>
              <span>{p.level === 'danger' ? '⛔' : p.level === 'alerte' ? '⚠️' : 'ℹ️'}</span>
              <span className="flex-1">{p.text}</span>
              {p.view && <button className="text-xs font-medium underline" onClick={() => openView(p.view as any)}>Voir</button>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function NewsCard({ s, dept, title = 'Dernières informations' }: { s: GameState; dept: string; title?: string }) {
  const news = newsFor(s, dept, 7);
  return (
    <Card title={title}>
      {news.length === 0 ? <Empty title="Aucune information pour l'instant" /> : (
        <ul className="space-y-2">
          {news.map(n => (
            <li key={n.id} className="flex gap-2 text-[13px]">
              <span className="text-[11px] text-slate-400 tabular-nums w-10 shrink-0 pt-0.5">{shortDate(n.day)}</span>
              <span className={cx(n.kind === 'danger' ? 'text-rose-700' : n.kind === 'alerte' ? 'text-amber-800' : n.kind === 'succès' ? 'text-emerald-800' : 'text-slate-700')}>{n.text}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function StaffList({ s, dept, roles }: { s: GameState; dept: DeptId; roles?: string[] }) {
  const staff = (dept === 'direction' ? s.employees : staffOfDept(s, dept)).filter(e => !roles || roles.includes(e.role));
  const open = useGame(st => st.pushModal);
  if (!staff.length) return <Empty icon="🪑" title="Personne dans ce département" text="Recrutez depuis les Ressources humaines." />;
  return (
    <div className="grid sm:grid-cols-2 gap-2">
      {staff.map(e => (
        <button key={e.id} onClick={() => open({ type: 'employee', id: e.id })} className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-200 bg-white hover:border-indigo-300 text-left">
          <Avatar name={`${e.firstName} ${e.lastName}`} size={30} />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium truncate">{e.firstName} {e.lastName} {e.isHead && <span title="Responsable">⭐</span>}</div>
            <div className="text-[11px] text-slate-500 truncate">{roleName(e.role)} · comp. {Math.round(e.skill)}</div>
          </div>
          <StatusBadge status={e.status} />
        </button>
      ))}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const c = status === 'actif' ? 'green' : status === 'arrivée' ? 'blue' : status === 'formation' ? 'violet' : status === 'congé' ? 'cyan' : 'red';
  return <Badge color={c as any}>{status}</Badge>;
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5">
      <div className="flex items-center justify-between mb-2"><h3 className="text-sm font-semibold text-slate-700">{title}</h3>{action}</div>
      {children}
    </div>
  );
}
