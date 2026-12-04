import { useState } from 'react';
import type { RoomType } from '../../engine/types';
import { eur, shortDate } from '../../engine/core';
import { DESK_COST, PREMISES, PREMISES_MAP, ROOM_INFO } from '../../engine/data/premises';
import { SECTOR_MAP } from '../../engine/data/sectors';
import { deskCapacity } from '../../engine/systems/finance';
import { TIERS } from '../../engine/systems/progression';
import { comfortCost, addDesks, addRoom, buyCurrentPremises, installElevator, moveCost, movePremises, removeRoom, roomSlots, upgradeComfort } from '../../engine/systems/strategy';
import { sendOnLeave } from '../../engine/systems/hr';
import { useGame, run } from '../../store/gameStore';
import { Badge, Button, Card, KV, Progress, Slider, Stat, cx } from '../components/ui';
import { useS } from './shared';

export function Premises({ focus }: { focus?: 'openspace' | 'repos' | 'stockage' }) {
  const s = useS();
  const push = useGame(st => st.pushModal);
  const def = PREMISES_MAP[s.premises.typeId];
  const [n, setN] = useState(2);
  const cap = deskCapacity(s);
  const used = s.premises.rooms.length;
  const sector = SECTOR_MAP[s.company.sector];
  const intro = focus === 'openspace' ? { icon: '🪑', title: 'Espaces de travail', text: 'Les postes de travail limitent le nombre de salariés sur place (sauf télétravail). Ajoutez des postes ou déménagez pour grandir.' }
    : focus === 'repos' ? { icon: '☕', title: 'Salle de repos', text: 'La salle de repos accélère la récupération (fatigue) et améliore la satisfaction. Le confort des locaux renforce cet effet.' }
      : focus === 'stockage' ? { icon: '📦', title: 'Espace de stockage', text: sector.storage ? 'Votre secteur consomme des matériaux : un espace de stockage réduit leur coût de 7 % (sans stockage : +6 %).' : 'Votre secteur a peu besoin de stockage.' }
        : { icon: '🏢', title: 'Aménagement des locaux', text: 'Choisissez vos locaux, ajoutez des postes, des salles et du confort. Les locaux ont un coût, des charges et une capacité d\'accueil.' };
  const tired = s.employees.filter(e => e.fatigue > 60 && e.status === 'actif');
  return (
    <div>
      <div className="flex items-start gap-4 mb-4">
        <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-2xl shadow-sm">{intro.icon}</div>
        <div><h2 className="text-xl font-semibold">{intro.title}</h2><p className="text-sm text-slate-500 max-w-2xl">{intro.text}</p></div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-4">
        <Stat label="Locaux" value={def.name} sub={s.premises.owned ? 'propriétaire' : def.rent ? `${eur(def.rent)}/mois` : 'gratuit'} />
        <Stat label="Postes" value={`${s.employees.length}/${cap}`} tone={s.employees.length >= cap ? 'bad' : 'good'} sub={`${s.premises.desks} sur place (max ${def.maxDesks})${s.remoteWork ? ' + télétravail' : ''}`} />
        <Stat label="Confort" value={`${s.premises.comfort}/5`} />
        <Stat label="Pièces" value={`${used}/${roomSlots(s)}`} sub={`${def.floors} niveau(x)`} />
        <Stat label="Image" value={def.image > 0 ? `+${def.image}` : def.image} sub="effet réputation" />
      </div>
      {focus === 'repos' && tired.length > 0 && (
        <Card className="mb-4" title={`${tired.length} salarié(s) fatigué(s)`}>
          <div className="flex flex-wrap gap-2">{tired.map(e => <Button key={e.id} size="sm" onClick={() => run(st => sendOnLeave(st, e.id, 5))}>Repos pour {e.firstName} ({Math.round(e.fatigue)})</Button>)}</div>
        </Card>
      )}
      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="Postes de travail & mobilier">
          <div className="text-sm text-slate-600 mb-2">{s.premises.desks} postes équipés · capacité maximale du local : {def.maxDesks}</div>
          <Progress value={s.premises.desks / def.maxDesks} />
          <div className="mt-3 text-xs text-slate-600">Ajouter {n} poste(s) — {eur(n * DESK_COST * (1 + (s.it.equipment - 1) * 0.15))}</div>
          <Slider value={n} onChange={setN} min={1} max={Math.max(1, def.maxDesks - s.premises.desks)} />
          <Button className="mt-2 w-full" variant="primary" disabled={s.premises.desks >= def.maxDesks} onClick={() => run(st => addDesks(st, n))}>Ajouter des postes</Button>
          <div className="border-t border-slate-100 mt-3 pt-3">
            <div className="flex justify-between text-sm"><span>Confort niveau {s.premises.comfort}/5</span>{s.premises.comfort < 5 && <span className="text-slate-500 tabular-nums">{eur(comfortCost(s))}</span>}</div>
            <Button className="mt-2 w-full" disabled={s.premises.comfort >= 5} onClick={() => run(st => upgradeComfort(st))}>Acheter du mobilier / améliorer le confort</Button>
            <div className="text-[11px] text-slate-500 mt-1">Le confort améliore la satisfaction, la récupération et l'attractivité pour les candidats.</div>
          </div>
          {def.floors > 1 && <Button className="mt-3 w-full" disabled={s.premises.elevator} onClick={() => run(st => installElevator(st))}>{s.premises.elevator ? 'Ascenseurs installés ✓' : `Installer des ascenseurs (${eur(45000 * def.floors)})`}</Button>}
          {!s.premises.owned && def.price && <Button className="mt-2 w-full" onClick={() => push({ type: 'confirm', title: 'Acheter les locaux', text: `Acheter « ${def.name} » pour ${eur(def.price!)} ? Vous n'aurez plus de loyer.`, onConfirm: () => run(st => buyCurrentPremises(st), { confirmed: true }) })}>Acheter ces locaux ({eur(def.price, true)})</Button>}
        </Card>
        <Card title="Pièces & aménagement" className="lg:col-span-2">
          <div className="grid sm:grid-cols-2 gap-2 mb-3">
            {s.premises.rooms.map(r => (
              <div key={r.id} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 bg-white">
                <span className="text-lg">{ROOM_INFO[r.type].icon}</span>
                <div className="flex-1 min-w-0"><div className="text-sm font-medium">{ROOM_INFO[r.type].name}</div><div className="text-[11px] text-slate-500">{r.floor === 0 ? 'RDC' : `Étage ${r.floor}`} · emplacement {r.slot + 1}</div></div>
                {r.type !== 'direction' && <Button size="sm" variant="ghost" onClick={() => push({ type: 'confirm', title: 'Libérer la pièce', text: `Libérer « ${ROOM_INFO[r.type].name} » ? L'emplacement redevient libre.`, onConfirm: () => run(st => removeRoom(st, r.id), { confirmed: true }) })}>Libérer</Button>}
              </div>
            ))}
          </div>
          <div className="text-xs font-semibold text-slate-600 mb-1.5">Ajouter une salle ({roomSlots(s) - used} emplacement(s) libre(s))</div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(ROOM_INFO) as RoomType[]).filter(t => t !== 'direction').map(t => (
              <Button key={t} size="sm" disabled={used >= roomSlots(s)} onClick={() => run(st => addRoom(st, t))}>{ROOM_INFO[t].icon} {ROOM_INFO[t].name} · {eur(ROOM_INFO[t].cost * (1 + s.tier * 0.4), true)}</Button>
            ))}
          </div>
          <div className="text-[11px] text-slate-500 mt-2">Astuce : utilisez « Déplacer des pièces » sur le plan pour réorganiser l'espace. Un département sans pièce dédiée travaille dans l'espace de travail commun.</div>
        </Card>
      </div>
      <Card title="Déménager">
        {s.premises.movingTo && <div className="mb-3 text-sm bg-violet-50 text-violet-800 rounded-lg px-3 py-2">Déménagement vers « {PREMISES_MAP[s.premises.movingTo.typeId].name} » prévu le {shortDate(s.premises.movingTo.day)}.</div>}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5">
          {PREMISES.map(p => {
            const current = p.id === s.premises.typeId;
            const locked = p.minTier > s.tier;
            const rent = moveCost(s, p.id, false), buy = p.price ? moveCost(s, p.id, true) : null;
            return (
              <div key={p.id} className={cx('rounded-xl border-2 p-3 flex flex-col', current ? 'border-indigo-500 bg-indigo-50/40' : 'border-slate-200 bg-white', locked && 'opacity-60')}>
                <div className="font-semibold text-sm">{p.name}</div>
                <div className="text-[11px] text-slate-500 flex-1">{p.desc}</div>
                <div className="mt-2 space-y-0.5 text-xs">
                  <KV k="Postes" v={`${p.desks} (max ${p.maxDesks})`} /><KV k="Loyer" v={p.rent ? eur(p.rent, true) : '—'} /><KV k="Prix" v={p.price ? eur(p.price, true) : '—'} /><KV k="Niveaux" v={p.floors} />
                </div>
                {current ? <Badge color="indigo" className="mt-2 self-start">Locaux actuels</Badge> : locked ? <Badge className="mt-2 self-start">🔒 {TIERS[p.minTier].name}</Badge> : (
                  <div className="mt-2 flex flex-col gap-1">
                    <Button size="sm" variant="primary" disabled={!!s.premises.movingTo} onClick={() => push({ type: 'confirm', title: 'Déménager', text: `Louer « ${p.name} » ? Coût immédiat ${eur(rent.total)} (frais ${eur(rent.fees)} + dépôt ${eur(rent.deposit)}), ${p.movingDays} jours de déménagement.`, onConfirm: () => run(st => movePremises(st, p.id, false), { confirmed: true }) })}>{p.rent ? `Louer (${eur(rent.total, true)})` : 'S\'installer'}</Button>
                    {buy && <Button size="sm" disabled={!!s.premises.movingTo} onClick={() => push({ type: 'confirm', title: 'Acheter et déménager', text: `Acheter « ${p.name} » ? Coût immédiat ${eur(buy.total)}.`, onConfirm: () => run(st => movePremises(st, p.id, true), { confirmed: true }) })}>Acheter ({eur(buy.total, true)})</Button>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
