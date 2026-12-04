import { metrics, problems } from '../cached';
import { useState } from 'react';
import { Move } from 'lucide-react';
import { useGame, run } from '../../store/gameStore';
import { PREMISES_MAP, ROOM_INFO } from '../../engine/data/premises';
import { eur, shortDate } from '../../engine/core';
import { isActive, planDay, progress } from '../../engine/systems/projects';

import { swapRooms } from '../../engine/systems/strategy';
import { TIERS } from '../../engine/systems/progression';
import { OfficeMap } from '../office/OfficeMap';
import { Badge, Button, Progress, cx } from '../components/ui';

import { CapacitySummary } from '../departments/Capacity';

export function OfficeScreen() {
  const s = useGame(st => st.game!);
  const open = useGame(st => st.open);
  const push = useGame(st => st.pushModal);
  const [moveMode, setMoveMode] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const def = PREMISES_MAP[s.premises.typeId];
  const m = metrics(s);
  const active = s.projects.filter(isActive);
  const ps = problems(s, 'all');
  const tierNext = TIERS[s.tier + 1];

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-3 sm:p-4 flex flex-col xl:flex-row gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <h1 className="text-lg font-semibold text-slate-800">{def.name}</h1>
            <Badge color={s.premises.owned ? 'green' : 'slate'}>{s.premises.owned ? 'Propriétaire' : def.rent ? `Loyer ${eur(def.rent)}/mois` : 'Sans loyer'}</Badge>
            <Badge color={s.employees.length >= m.capacity ? 'red' : 'indigo'}>{s.employees.length}/{m.capacity} postes occupés</Badge>
            <Badge color="amber">Confort {s.premises.comfort}/5</Badge>
            {s.remoteWork && <Badge color="cyan">Télétravail</Badge>}
            {s.premises.movingTo && <Badge color="violet">Déménagement vers {PREMISES_MAP[s.premises.movingTo.typeId].name} le {shortDate(s.premises.movingTo.day)}</Badge>}
            <div className="flex-1" />
            <Button size="sm" variant={moveMode ? 'primary' : 'secondary'} onClick={() => { setMoveMode(!moveMode); setMoving(null); }}><Move size={14} /> {moveMode ? (moving ? 'Choisissez la destination…' : 'Choisissez une pièce…') : 'Déplacer des pièces'}</Button>
            <Button size="sm" variant="subtle" onClick={() => open('locaux')}>Aménager les locaux</Button>
          </div>
          <div className="rounded-2xl overflow-hidden bg-slate-200/60 border border-slate-200">
            <OfficeMap s={s} moveMode={moveMode} selectedRoom={moving ?? undefined}
              onRoom={(view, room) => {
                if (moveMode) return;
                open(view as any, undefined, room.id || undefined);
              }}
              onMoveTarget={(floor, slot) => {
                if (!moving) {
                  const r = s.premises.rooms.find(x => x.floor === floor && x.slot === slot);
                  if (r) setMoving(r.id);
                  return;
                }
                run(st => swapRooms(st, moving, floor, slot));
                setMoving(null); setMoveMode(false);
              }} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px] text-slate-500">
            {Object.entries(ROOM_INFO).filter(([t]) => s.premises.rooms.some(r => r.type === t)).map(([t, i]) => <span key={t} className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: i.accent }} />{i.name}</span>)}
            <span>· 👑 dirigeant · ⭐ responsable · contour rouge = épuisé</span>
          </div>
        </div>
        <aside className="xl:w-80 shrink-0 space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between"><span className="text-sm font-semibold">À traiter</span><Badge color={ps.length ? 'amber' : 'green'}>{ps.length}</Badge></div>
            <ul className="mt-2 space-y-1">
              {ps.slice(0, 7).map((p, i) => (
                <li key={i}><button onClick={() => p.view && open(p.view as any)} className={cx('w-full text-left text-[13px] rounded-lg px-2 py-1.5 flex gap-2', p.level === 'danger' ? 'bg-rose-50 text-rose-800' : p.level === 'alerte' ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-700 hover:bg-slate-100')}>
                  <span>{p.level === 'danger' ? '⛔' : p.level === 'alerte' ? '⚠️' : '•'}</span><span>{p.text}</span>
                </button></li>
              ))}
              {!ps.length && <li className="text-sm text-slate-500">Tout est sous contrôle. Lancez une prospection pour grandir !</li>}
            </ul>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3"><CapacitySummary s={s} compact /></div>
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between mb-2"><span className="text-sm font-semibold">Projets en cours</span><button className="text-xs text-indigo-600 hover:underline" onClick={() => open('operations')}>Tout voir</button></div>
            {!active.length && <div className="text-sm text-slate-500">Aucun projet. Les projets naissent des contrats signés par la direction commerciale.</div>}
            <div className="space-y-2.5">
              {active.slice(0, 6).map(p => {
                const plan = planDay(s, p);
                const late = !p.recurring && plan.etaDay > p.dueDay;
                return (
                  <button key={p.id} onClick={() => push({ type: 'project', id: p.id })} className="w-full text-left">
                    <div className="flex justify-between text-[12px] gap-2"><span className="font-medium truncate">{p.name.split(' — ')[0]}</span><span className={cx('tabular-nums', late ? 'text-rose-600' : 'text-slate-500')}>{Math.round(progress(p) * 100)} %</span></div>
                    <Progress value={progress(p)} color={late ? 'red' : 'indigo'} className="mt-1" />
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">{p.name.split(' — ')[1]} · {p.assigned.length} pers. · {p.recurring ? 'contrat récurrent' : `échéance ${shortDate(p.dueDay)}`}</div>
                  </button>
                );
              })}
            </div>
          </div>
          {tierNext && (
            <div className="bg-white rounded-xl border border-slate-200 p-3">
              <div className="text-sm font-semibold">Prochain palier : {tierNext.name}</div>
              <ul className="mt-1.5 space-y-1">
                {tierNext.check(s).items.map(it => <li key={it.label} className="text-[12px] flex justify-between"><span className={it.ok ? 'text-emerald-700' : 'text-slate-600'}>{it.ok ? '✓' : '○'} {it.label}</span><span className="tabular-nums text-slate-500">{it.value}</span></li>)}
              </ul>
            </div>
          )}
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-sm font-semibold mb-1.5">Fil d'actualité</div>
            <ul className="space-y-1.5">
              {s.notifications.slice(0, 6).map(n => <li key={n.id} className="text-[12px] text-slate-600 flex gap-2"><span className="text-slate-400 tabular-nums">{shortDate(n.day)}</span><span>{n.text}</span></li>)}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
