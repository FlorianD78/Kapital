// Vue de dessus des locaux : pièces, mobilier, salariés. Chaque pièce est cliquable.
import { useMemo, useState, type ReactNode } from 'react';
import type { Employee, GameState, Room, RoomType } from '../../engine/types';
import { PREMISES_MAP, ROOM_INFO } from '../../engine/data/premises';
import { roleName } from '../../engine/data/sectors';
import { isActive } from '../../engine/systems/projects';
import { avatarColor } from '../components/ui';
import { ROOM_VIEW, roomOf, roomProblemCount } from '../selectors';

const W = 1200, H = 720, M = 26, CORR_Y = 332, CORR_H = 56;

interface RoomRect { room: Room | null; slot: number; x: number; y: number; w: number; h: number; top: boolean }

export function layoutFloor(s: GameState, floor: number): RoomRect[] {
  const def = PREMISES_MAP[s.premises.typeId];
  const n = def.slotsPerFloor;
  const topN = Math.ceil(n / 2);
  const slots = Array.from({ length: n }, (_, k) => ({ slot: k, room: s.premises.rooms.find(r => r.floor === floor && r.slot === k) ?? null }));
  const rows = [slots.slice(0, topN), slots.slice(topN)];
  const out: RoomRect[] = [];
  rows.forEach((row, ri) => {
    const weights = row.map(x => x.room ? ROOM_INFO[x.room.type].weight : 0.8);
    const total = weights.reduce((a, b) => a + b, 0);
    let x = M;
    const y = ri === 0 ? M : CORR_Y + CORR_H;
    const h = ri === 0 ? CORR_Y - M : H - M - (CORR_Y + CORR_H);
    row.forEach((sl, i) => {
      const w = (W - 2 * M) * weights[i] / total;
      out.push({ room: sl.room, slot: sl.slot, x, y, w, h, top: ri === 0 });
      x += w;
    });
  });
  return out;
}

type Seat = { x: number; y: number };

// ── Mobilier ──
function Desk({ x, y, w = 54, h = 30, flip = false, monitor = true }: { x: number; y: number; w?: number; h?: number; flip?: boolean; monitor?: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={3} fill="#e7d7c1" stroke="#c8b293" strokeWidth={1} />
      {monitor && <rect x={x + w / 2 - 9} y={flip ? y + h - 7 : y + 3} width={18} height={4} rx={1} fill="#334155" />}
      {monitor && <rect x={x + 5} y={flip ? y + 4 : y + h - 9} width={10} height={5} rx={1} fill="#cbd5e1" />}
    </g>
  );
}
function Chair({ x, y, color = '#475569' }: { x: number; y: number; color?: string }) {
  return <circle cx={x} cy={y} r={8} fill={color} opacity={0.85} />;
}
function Plant({ x, y, r = 9 }: { x: number; y: number; r?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r * 0.65} fill="#a16207" opacity={0.5} />
      {[0, 72, 144, 216, 288].map(a => <ellipse key={a} cx={x + Math.cos(a * Math.PI / 180) * r * 0.55} cy={y + Math.sin(a * Math.PI / 180) * r * 0.55} rx={r * 0.55} ry={r * 0.35} fill="#16a34a" opacity={0.85} transform={`rotate(${a} ${x + Math.cos(a * Math.PI / 180) * r * 0.55} ${y + Math.sin(a * Math.PI / 180) * r * 0.55})`} />)}
      <circle cx={x} cy={y} r={r * 0.3} fill="#15803d" />
    </g>
  );
}
function Sofa({ x, y, w = 70, color = '#64748b', rot = 0 }: { x: number; y: number; w?: number; color?: string; rot?: number }) {
  return (
    <g transform={`rotate(${rot} ${x + w / 2} ${y + 14})`}>
      <rect x={x} y={y} width={w} height={28} rx={8} fill={color} />
      <rect x={x + 6} y={y + 8} width={w - 12} height={16} rx={5} fill="white" opacity={0.18} />
    </g>
  );
}
function Shelf({ x, y, w, colors = ['#94a3b8', '#cbd5e1'] }: { x: number; y: number; w: number; colors?: string[] }) {
  const n = Math.max(2, Math.floor(w / 9));
  return (
    <g>
      <rect x={x} y={y} width={w} height={14} rx={2} fill="#78716c" />
      {Array.from({ length: n }, (_, i) => <rect key={i} x={x + 2 + i * (w - 4) / n} y={y + 2} width={(w - 4) / n - 1.5} height={10} fill={colors[i % colors.length]} rx={1} />)}
    </g>
  );
}

/** Grappes de 4 bureaux (2 face à 2) ; retourne les sièges */
function deskClusters(x0: number, y0: number, w: number, h: number, max: number): { nodes: ReactNode[]; seats: Seat[] } {
  const bw = 128, bh = 104;
  const maxCols = Math.max(1, Math.floor(w / bw)), maxRows = Math.max(1, Math.floor(h / bh));
  const blocks = Math.min(maxCols * maxRows, Math.ceil(max / 4));
  const cols = Math.min(maxCols, blocks), rows = Math.min(maxRows, Math.ceil(blocks / cols));
  const nodes: ReactNode[] = []; const seats: Seat[] = [];
  const offX = x0 + (w - cols * bw) / 2, offY = y0 + (h - rows * bh) / 2;
  let count = 0;
  for (let r = 0; r < rows && count < max; r++) {
    for (let c = 0; c < cols && count < max; c++) {
      const bx = offX + c * bw + 4, by = offY + r * bh + 14;
      for (let k = 0; k < 4 && count < max; k++) {
        const dx = bx + 6 + (k % 2) * 56, top = k < 2;
        const dy = top ? by + 6 : by + 37;
        nodes.push(<Desk key={`d${r}-${c}-${k}`} x={dx} y={dy} flip={!top} />);
        const seat = { x: dx + 27, y: top ? dy - 9 : dy + 39 };
        nodes.push(<Chair key={`c${r}-${c}-${k}`} x={seat.x} y={seat.y} />);
        seats.push(seat); count++;
      }
    }
  }
  return { nodes, seats };
}

function furniture(type: RoomType, w: number, h: number, ctx: { s: GameState; deskShare: number; home: boolean; top: boolean }): { nodes: ReactNode[]; seats: Seat[] } {
  const nodes: ReactNode[] = []; let seats: Seat[] = [];
  const s = ctx.s;
  const pad = 30;
  switch (type) {
    case 'direction': {
      nodes.push(<ellipse key="rug" cx={w / 2} cy={h / 2 + 8} rx={w * 0.33} ry={h * 0.28} fill="#7c3aed" opacity={0.08} />);
      nodes.push(<Shelf key="sh" x={pad} y={pad - 6} w={Math.min(w - 2 * pad, 120)} colors={['#7c3aed', '#c4b5fd', '#a78bfa', '#ddd6fe']} />);
      const dx = w / 2 - 50, dy = h / 2 - 14;
      nodes.push(<path key="desk" d={`M${dx} ${dy} h100 v30 h-70 v26 h-30 z`} fill="#b08968" stroke="#8b6b4d" />);
      nodes.push(<rect key="mon" x={dx + 38} y={dy + 4} width={26} height={5} rx={1} fill="#1e293b" />);
      nodes.push(<Chair key="ceo" x={dx + 52} y={dy - 9} color="#1e293b" />);
      nodes.push(<Chair key="g1" x={dx + 30} y={dy + 66} color="#94a3b8" />, <Chair key="g2" x={dx + 75} y={dy + 44} color="#94a3b8" />);
      nodes.push(<Plant key="p1" x={w - pad + 6} y={pad + 4} r={11} />, <Plant key="p2" x={pad} y={h - pad} r={10} />);
      seats = [{ x: dx + 52, y: dy - 9 }];
      if (w > 200) { nodes.push(<Sofa key="sofa" x={w - 90} y={h - 52} w={64} color="#6d28d9" />); }
      break;
    }
    case 'commercial': case 'rh': case 'finance': case 'operations': {
      const accent = ROOM_INFO[type].accent;
      // tableau mural
      if (type === 'operations') {
        const active = s.projects.filter(isActive).length;
        nodes.push(<rect key="kb" x={pad - 8} y={8} width={Math.min(w - 40, 150)} height={18} rx={2} fill="white" stroke="#cbd5e1" />);
        const stickyColors = ['#fde047', '#86efac', '#fda4af', '#93c5fd'];
        for (let i = 0; i < Math.min(12, active * 2); i++) nodes.push(<rect key={`st${i}`} x={pad - 5 + (i % 12) * 12} y={11} width={9} height={11} fill={stickyColors[i % 4]} />);
      } else if (type === 'commercial') {
        nodes.push(<rect key="wb" x={pad - 8} y={8} width={84} height={18} rx={2} fill="white" stroke="#cbd5e1" />);
        [6, 9, 7, 12, 14].forEach((v, i) => nodes.push(<rect key={`bar${i}`} x={pad - 2 + i * 14} y={24 - v} width={9} height={v} fill={accent} opacity={0.7} />));
      } else if (type === 'finance') {
        nodes.push(<rect key="safe" x={w - pad - 18} y={pad - 6} width={26} height={26} rx={3} fill="#475569" />);
        nodes.push(<circle key="dial" cx={w - pad - 5} cy={pad + 7} r={6} fill="#cbd5e1" />);
        nodes.push(<Shelf key="cab" x={pad - 8} y={10} w={Math.min(90, w - 80)} colors={['#fde68a', '#fcd34d', '#e5e7eb']} />);
      } else {
        nodes.push(<Shelf key="cab" x={pad - 8} y={10} w={Math.min(100, w - 60)} colors={['#fbcfe8', '#f9a8d4', '#e5e7eb']} />);
        nodes.push(<circle key="tbl" cx={w - 50} cy={h - 50} r={18} fill="#e7d7c1" stroke="#c8b293" />);
        nodes.push(<Chair key="tc1" x={w - 76} y={h - 50} color="#db2777" />, <Chair key="tc2" x={w - 24} y={h - 50} color="#db2777" />);
      }
      const dc = deskClusters(14, 30, w - 28 - (type === 'rh' ? 70 : 0), h - 70, Math.max(2, Math.min(12, ctx.deskShare)));
      nodes.push(...dc.nodes); seats = dc.seats;
      nodes.push(<Plant key="pl" x={w - 18} y={h - 18} r={9} />);
      break;
    }
    case 'reunion': {
      const tw = Math.min(w - 90, 260), th = Math.min(54, h * 0.28);
      const tx = (w - tw) / 2, ty = (h - th) / 2 + 6;
      nodes.push(<rect key="screen" x={w / 2 - 40} y={6} width={80} height={6} rx={2} fill="#0f172a" />);
      nodes.push(<rect key="tbl" x={tx} y={ty} width={tw} height={th} rx={th / 2} fill="#d6c3a5" stroke="#b39c78" />);
      const n = Math.max(3, Math.floor(tw / 34));
      for (let i = 0; i < n; i++) {
        const cx = tx + 18 + i * (tw - 36) / Math.max(1, n - 1);
        nodes.push(<Chair key={`a${i}`} x={cx} y={ty - 10} color="#0284c7" />, <Chair key={`b${i}`} x={cx} y={ty + th + 10} color="#0284c7" />);
        seats.push({ x: cx, y: ty - 10 }, { x: cx, y: ty + th + 10 });
      }
      nodes.push(<Plant key="p" x={18} y={h - 18} />, <Plant key="p2" x={w - 18} y={h - 18} />);
      break;
    }
    case 'it': {
      const racks = 1 + s.it.servers;
      for (let i = 0; i < racks + 1; i++) {
        const rx = 16 + i * 30;
        nodes.push(<rect key={`r${i}`} x={rx} y={16} width={24} height={52} rx={2} fill="#1e293b" />);
        for (let k = 0; k < 6; k++) nodes.push(<circle key={`l${i}-${k}`} cx={rx + 6 + (k % 2) * 12} cy={24 + Math.floor(k / 2) * 14} r={2} fill={k % 3 === 0 ? '#22c55e' : '#38bdf8'} className={`blink b${(i + k) % 3}`} />);
      }
      const dc = deskClusters(10, 72, w - 20, h - 110, Math.max(2, ctx.deskShare));
      nodes.push(...dc.nodes); seats = dc.seats;
      if (s.it.incidentUntil > s.day) nodes.push(<text key="warn" x={w - 30} y={36} fontSize={22}>⚠️</text>);
      break;
    }
    case 'accueil': {
      nodes.push(<path key="desk" d={`M${w / 2 - 60} ${h * 0.35} q60 40 120 0 v16 q-60 40 -120 0 z`} fill="#cbd5e1" stroke="#94a3b8" />);
      nodes.push(<Chair key="rc" x={w / 2} y={h * 0.35 - 6} color="#334155" />);
      seats = [{ x: w / 2, y: h * 0.35 - 6 }];
      nodes.push(<Sofa key="s1" x={18} y={h - 50} w={Math.min(80, w / 3)} color="#94a3b8" />);
      nodes.push(<Plant key="p" x={w - 22} y={h - 26} r={11} />, <Plant key="p2" x={22} y={28} r={9} />);
      // logo de l'entreprise au mur
      nodes.push(<circle key="logo" cx={w / 2} cy={16} r={9} fill={s.company.logo.color} />);
      break;
    }
    case 'openspace': {
      if (ctx.home) {
        nodes.push(<Sofa key="sofa" x={20} y={h - 56} w={110} color="#a16207" />);
        nodes.push(<rect key="tv" x={40} y={14} width={70} height={6} rx={2} fill="#0f172a" />);
        nodes.push(<rect key="tbl" x={w - 150} y={h / 2 - 30} width={110} height={60} rx={6} fill="#b08968" />);
        nodes.push(<rect key="lap1" x={w - 140} y={h / 2 - 22} width={20} height={14} rx={2} fill="#94a3b8" />, <rect key="lap2" x={w - 80} y={h / 2 + 6} width={20} height={14} rx={2} fill="#94a3b8" />);
        seats = [{ x: w - 130, y: h / 2 - 42 }, { x: w - 70, y: h / 2 + 42 }, { x: w - 160, y: h / 2 }];
        seats.forEach((p, i) => nodes.push(<Chair key={`hc${i}`} x={p.x} y={p.y} color="#78350f" />));
        nodes.push(<Plant key="p" x={w - 20} y={20} />);
        break;
      }
      const dc = deskClusters(8, 10, w - 16, h - 50, Math.max(4, ctx.deskShare));
      nodes.push(...dc.nodes); seats = dc.seats;
      break;
    }
    case 'repos': {
      nodes.push(<rect key="kitchen" x={10} y={10} width={w - 20} height={16} rx={2} fill="#d6d3d1" />);
      nodes.push(<rect key="coffee" x={20} y={12} width={14} height={12} rx={2} fill="#292524" />);
      nodes.push(<Sofa key="s" x={16} y={h - 50} w={Math.min(90, w / 2)} color="#65a30d" />);
      nodes.push(<circle key="t" cx={w - 50} cy={h / 2} r={20} fill="#e7d7c1" stroke="#c8b293" />);
      nodes.push(<Chair key="c1" x={w - 78} y={h / 2} color="#84cc16" />, <Chair key="c2" x={w - 22} y={h / 2} color="#84cc16" />);
      if (s.premises.comfort >= 4 && w > 180) nodes.push(<rect key="pp" x={w / 2 - 34} y={h / 2 - 18} width={56} height={34} rx={2} fill="#0f766e" />, <line key="net" x1={w / 2 - 6} y1={h / 2 - 18} x2={w / 2 - 6} y2={h / 2 + 16} stroke="white" />);
      nodes.push(<Plant key="p" x={w - 20} y={h - 20} r={11} />);
      seats = [{ x: w - 78, y: h / 2 }, { x: w - 22, y: h / 2 }, { x: 40, y: h - 36 }, { x: 70, y: h - 36 }];
      break;
    }
    case 'stockage': {
      const rows = Math.max(1, Math.floor((h - 30) / 46));
      for (let r = 0; r < rows; r++) {
        nodes.push(<rect key={`sh${r}`} x={14} y={20 + r * 46} width={w - 28} height={20} fill="#a8a29e" rx={2} />);
        const n = Math.floor((w - 32) / 20);
        for (let i = 0; i < n; i++) if ((i * 7 + r * 3) % 5 !== 0) nodes.push(<rect key={`b${r}-${i}`} x={17 + i * 20} y={22 + r * 46} width={16} height={16} fill={['#d97706', '#b45309', '#f59e0b'][(i + r) % 3]} rx={1} />);
      }
      break;
    }
  }
  return { nodes, seats };
}

function Person({ x, y, e, onHover }: { x: number; y: number; e: Employee; onHover: (e: Employee | null) => void }) {
  const ring = e.fatigue > 70 ? '#f43f5e' : e.satisfaction < 40 ? '#f59e0b' : 'white';
  const initials = (e.firstName[0] ?? '') + (e.lastName[0] ?? '');
  return (
    <g className="person" onMouseEnter={() => onHover(e)} onMouseLeave={() => onHover(null)} style={{ cursor: 'pointer' }}>
      <circle cx={x} cy={y} r={12} fill={avatarColor(e.firstName + e.lastName)} stroke={ring} strokeWidth={2.5} />
      <text x={x} y={y + 3.5} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="white" pointerEvents="none">{initials}</text>
      {e.isFounder && <text x={x + 8} y={y - 8} fontSize={12} pointerEvents="none">👑</text>}
      {e.isHead && !e.isFounder && <text x={x + 8} y={y - 8} fontSize={11} pointerEvents="none">⭐</text>}
    </g>
  );
}

export function OfficeMap({ s, onRoom, moveMode, onMoveTarget, selectedRoom }: {
  s: GameState; onRoom: (view: string, room: Room) => void; moveMode: boolean; onMoveTarget: (floor: number, slot: number) => void; selectedRoom?: string;
}) {
  const def = PREMISES_MAP[s.premises.typeId];
  const [floor, setFloor] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  const [person, setPerson] = useState<Employee | null>(null);
  const f = Math.min(floor, def.floors - 1);
  const rects = useMemo(() => layoutFloor(s, f), [s, f]);

  // répartition des salariés présents dans les pièces
  const present = s.employees.filter(e => e.status === 'actif' && !e.siteId);
  const byRoom = new Map<RoomType, Employee[]>();
  for (const e of present) { const r = roomOf(s, e); byRoom.set(r, [...(byRoom.get(r) ?? []), e]); }
  const openspaces = s.premises.rooms.filter(r => r.type === 'openspace');
  const visitors = s.prospects.filter(p => p.status === 'rdv' && p.meetingDay === s.day).length;

  return (
    <div className="relative w-full">
      {def.floors > 1 && (
        <div className="absolute top-2 left-2 z-10 flex gap-1 bg-white/90 backdrop-blur rounded-lg p-1 shadow-sm border border-slate-200">
          {Array.from({ length: def.floors }, (_, i) => (
            <button key={i} onClick={() => setFloor(i)} className={`px-2.5 py-1 rounded-md text-xs font-medium ${i === f ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{i === 0 ? 'RDC' : `Étage ${i}`}</button>
          ))}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label="Plan des locaux">
        <defs>
          <pattern id="tiles" width="28" height="28" patternUnits="userSpaceOnUse"><rect width="28" height="28" fill="#eef0f3" /><path d="M28 0H0V28" fill="none" stroke="#e2e5ea" strokeWidth="1" /></pattern>
          <pattern id="wood" width="60" height="12" patternUnits="userSpaceOnUse"><rect width="60" height="12" fill="#f3e8d8" /><path d="M0 12H60M30 0V12" stroke="#e7d6bd" strokeWidth="1" /></pattern>
          <pattern id="carpet" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="0.9" fill="#000" opacity="0.06" /></pattern>
          <filter id="shadow" x="-5%" y="-5%" width="110%" height="110%"><feDropShadow dx="0" dy="6" stdDeviation="10" floodColor="#0f172a" floodOpacity="0.12" /></filter>
        </defs>
        {/* bâtiment */}
        <rect x={8} y={8} width={W - 16} height={H - 16} rx={14} fill="#cbd5e1" filter="url(#shadow)" />
        <rect x={M - 6} y={M - 6} width={W - 2 * M + 12} height={H - 2 * M + 12} rx={8} fill="#334155" />
        {/* couloir */}
        <rect x={M} y={CORR_Y} width={W - 2 * M} height={CORR_H} fill="url(#tiles)" />
        <text x={W / 2} y={CORR_Y + CORR_H / 2 + 4} textAnchor="middle" fontSize={11} fill="#94a3b8" letterSpacing={6}>COULOIR</text>
        {def.floors > 1 && (
          <g>
            <rect x={W - M - 52} y={CORR_Y + 8} width={40} height={40} rx={4} fill={s.premises.elevator ? '#64748b' : '#e2e8f0'} stroke="#475569" strokeDasharray={s.premises.elevator ? undefined : '4 3'} />
            <text x={W - M - 32} y={CORR_Y + 33} textAnchor="middle" fontSize={14}>{s.premises.elevator ? '🛗' : '🪜'}</text>
          </g>
        )}
        {f === 0 && <g><rect x={M - 6} y={CORR_Y + 8} width={10} height={40} fill="#f8fafc" /><text x={M + 10} y={CORR_Y + 33} fontSize={12}>🚪</text></g>}
        {visitors > 0 && f === 0 && Array.from({ length: Math.min(3, visitors) }, (_, i) => (
          <g key={`v${i}`} className="walker" style={{ animationDelay: `${i * 2.5}s` }}>
            <circle cx={60} cy={CORR_Y + 20 + i * 12} r={8} fill="#f97316" stroke="white" strokeWidth={2} />
            <text x={60} y={CORR_Y + 23 + i * 12} fontSize={7} textAnchor="middle" fill="white" fontWeight={700}>V</text>
          </g>
        ))}
        {rects.map(rc => {
          const { room } = rc;
          const key = room?.id ?? `empty-${rc.slot}`;
          const isHover = hover === key;
          if (!room) {
            return (
              <g key={key} onMouseEnter={() => setHover(key)} onMouseLeave={() => setHover(null)}
                onClick={() => moveMode ? onMoveTarget(f, rc.slot) : onRoom('locaux', { id: '', type: 'openspace', floor: f, slot: rc.slot, level: 0 })} style={{ cursor: 'pointer' }}>
                <rect x={rc.x + 3} y={rc.y + 3} width={rc.w - 6} height={rc.h - 6} fill={isHover ? '#eef2ff' : '#f1f5f9'} stroke="#94a3b8" strokeDasharray="6 5" rx={4} />
                <text x={rc.x + rc.w / 2} y={rc.y + rc.h / 2} textAnchor="middle" fontSize={12} fill="#64748b">{moveMode ? 'Déplacer ici' : '+ Espace libre'}</text>
              </g>
            );
          }
          const info = ROOM_INFO[room.type];
          const staff = room.type === 'openspace'
            ? (byRoom.get('openspace') ?? []).filter((_, i) => openspaces.length <= 1 || i % openspaces.length === openspaces.findIndex(o => o.id === room.id))
            : room.type === 'reunion' || room.type === 'repos' || room.type === 'stockage' ? [] : (s.premises.rooms.filter(r => r.type === room.type)[0]?.id === room.id ? byRoom.get(room.type) ?? [] : []);
          const deskShare = room.type === 'openspace' ? Math.ceil(s.premises.desks / Math.max(1, openspaces.length)) : Math.max(2, staff.length + 1);
          const fur = furniture(room.type, rc.w, rc.h, { s, deskShare, home: !!def.home, top: rc.top });
          const problems = roomProblemCount(s, room.type);
          const selected = selectedRoom === room.id;
          // repos : quelques salariés fatigués s'y détendent
          const resting = room.type === 'repos' ? present.filter(e => e.fatigue > 45 && !e.assignments.length).slice(0, 4) : [];
          const meetingPeople = room.type === 'reunion' && s.meetingCooldowns && Object.values(s.meetingCooldowns).some(d => d === s.day) ? present.slice(0, 8) : [];
          return (
            <g key={key} transform={`translate(${rc.x},${rc.y})`} onMouseEnter={() => setHover(key)} onMouseLeave={() => setHover(null)}
              onClick={() => moveMode ? onMoveTarget(f, rc.slot) : onRoom(ROOM_VIEW[room.type], room)} style={{ cursor: 'pointer' }} className="room">
              <rect x={2} y={2} width={rc.w - 4} height={rc.h - 4} fill={def.home ? 'url(#wood)' : info.floor} />
              <rect x={2} y={2} width={rc.w - 4} height={rc.h - 4} fill={def.home ? 'transparent' : info.color} opacity={0.55} />
              <rect x={2} y={2} width={rc.w - 4} height={rc.h - 4} fill="url(#carpet)" />
              {/* murs */}
              <rect x={1} y={1} width={rc.w - 2} height={rc.h - 2} fill="none" stroke="#334155" strokeWidth={5} />
              {/* porte vers le couloir */}
              <g>
                <rect x={rc.w / 2 - 20} y={rc.top ? rc.h - 4 : -2} width={40} height={6} fill={def.home ? '#f3e8d8' : info.floor} />
                <path d={rc.top ? `M${rc.w / 2 - 20} ${rc.h - 2} a40 40 0 0 1 40 -36` : `M${rc.w / 2 - 20} 2 a40 40 0 0 0 40 36`} fill="none" stroke="#94a3b8" strokeWidth={1} strokeDasharray="3 3" />
              </g>
              {/* fenêtres extérieures */}
              {rc.top ? <rect x={20} y={-3} width={rc.w - 40} height={4} fill="#bae6fd" /> : <rect x={20} y={rc.h - 2} width={rc.w - 40} height={4} fill="#bae6fd" />}
              <g transform="translate(0,26)">{fur.nodes}</g>
              {[...staff, ...resting, ...meetingPeople].map((e, i) => {
                const seat = fur.seats[i];
                const px = seat ? seat.x : 30 + (i % 8) * 28, py = seat ? seat.y + 26 : rc.h - 30 - Math.floor(i / 8) * 28;
                return <Person key={e.id + room.id} x={px} y={py} e={e} onHover={setPerson} />;
              })}
              {staff.length > fur.seats.length && fur.seats.length > 0 && (
                <text x={rc.w - 14} y={rc.h - 12} textAnchor="end" fontSize={11} fill="#b91c1c" fontWeight={600}>+{staff.length - fur.seats.length} sans poste</text>
              )}
              {/* étiquette */}
              <g transform="translate(10,8)">
                <rect width={Math.min(rc.w - 20, 30 + (rc.w < 170 ? info.name.split(' ')[0].length : info.name.length) * 7.6 + (staff.length ? 30 : 0))} height={24} rx={12} fill="white" opacity={0.96} stroke={info.accent} strokeOpacity={0.45} />
                <text x={9} y={17} fontSize={13}>{info.icon}</text>
                <text x={28} y={17} fontSize={13} fontWeight={600} fill="#1e293b">{rc.w < 170 ? info.name.split(' ')[0] : info.name}</text>
                {staff.length > 0 && <text x={30 + (rc.w < 170 ? info.name.split(' ')[0].length : info.name.length) * 7.6} y={17} fontSize={12} fill="#64748b">· {staff.length}</text>}
              </g>
              {problems > 0 && <g transform={`translate(${rc.w - 24},20)`}><circle r={11} fill="#ef4444" /><text y={4.5} textAnchor="middle" fontSize={12} fill="white" fontWeight={700}>{problems}</text></g>}
              {(isHover || selected) && <rect x={3} y={3} width={rc.w - 6} height={rc.h - 6} fill={moveMode ? '#f59e0b' : '#6366f1'} opacity={0.08} stroke={moveMode ? '#f59e0b' : '#6366f1'} strokeWidth={3} rx={2} />}
            </g>
          );
        })}
      </svg>
      {person && (
        <div className="absolute top-2 right-2 bg-white/95 backdrop-blur rounded-lg shadow-lg border border-slate-200 px-3 py-2 text-xs pointer-events-none w-56">
          <div className="font-semibold text-slate-800">{person.firstName} {person.lastName}{person.isFounder ? ' (dirigeant)' : ''}</div>
          <div className="text-slate-500">{roleName(person.role)} · {person.level}</div>
          <div className="grid grid-cols-3 gap-1 mt-1.5 text-center">
            <div><div className="text-slate-400">Comp.</div><div className="font-semibold">{Math.round(person.skill)}</div></div>
            <div><div className="text-slate-400">Fatigue</div><div className={`font-semibold ${person.fatigue > 70 ? 'text-rose-600' : ''}`}>{Math.round(person.fatigue)}</div></div>
            <div><div className="text-slate-400">Moral</div><div className="font-semibold">{Math.round(person.motivation)}</div></div>
          </div>
          <div className="text-slate-500 mt-1">{person.assignments.length ? `${person.assignments.length} projet(s)` : 'Disponible'}</div>
        </div>
      )}
    </div>
  );
}
