import { Wealth } from './departments/Wealth';
import { Group } from './departments/Group';
import { metrics, problems } from './cached';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Bell, Building2, CalendarDays, ChevronsRight, Crown, Euro, FastForward, Handshake, HelpCircle, Inbox, KanbanSquare, LayoutDashboard,
  Pause, Play, Presentation, Save, Server, SkipForward, Sofa, Target, UserCog, Users, X, Landmark, Network, LayoutGrid } from 'lucide-react';
import { useGame, type View } from '../store/gameStore';
import { eur, formatDate, shortDate } from '../engine/core';

import { TIERS } from '../engine/systems/progression';
import { Badge, Button, LogoMark, cx } from './components/ui';

import { TitleScreen } from './screens/TitleScreen';
import { OfficeScreen } from './screens/OfficeScreen';
import { ModalHost } from './modals/ModalHost';
import { EventModal } from './modals/EventModal';
import { Dashboard } from './departments/Dashboard';
import { Direction } from './departments/Direction';
import { Commercial } from './departments/Commercial';
import { Clients } from './departments/Clients';
import { HR } from './departments/HR';
import { Finance } from './departments/Finance';
import { Operations } from './departments/Operations';
import { IT } from './departments/IT';
import { Reception } from './departments/Reception';
import { Meetings } from './departments/Meetings';
import { Strategy } from './departments/Strategy';
import { Premises } from './departments/Premises';
import { CalendarView } from './departments/Calendar';

const NAV: { view: View; label: string; icon: ReactNode; dept?: string }[] = [
  { view: 'office', label: 'Locaux', icon: <Building2 size={18} /> },
  { view: 'dashboard', label: 'Tableau de bord', icon: <LayoutDashboard size={18} /> },
  { view: 'direction', label: 'Direction', icon: <Crown size={18} />, dept: 'direction' },
  { view: 'commercial', label: 'Commercial', icon: <Handshake size={18} />, dept: 'commercial' },
  { view: 'clients', label: 'Clients', icon: <Users size={18} /> },
  { view: 'operations', label: 'Projets', icon: <KanbanSquare size={18} />, dept: 'operations' },
  { view: 'rh', label: 'Ressources humaines', icon: <UserCog size={18} />, dept: 'rh' },
  { view: 'finance', label: 'Finance', icon: <Euro size={18} />, dept: 'finance' },
  { view: 'reunion', label: 'Réunions', icon: <Presentation size={18} /> },
  { view: 'strategie', label: 'Stratégie', icon: <Target size={18} /> },
  { view: 'groupe', label: 'Groupe & agences', icon: <Network size={18} /> },
  { view: 'patrimoine', label: 'Patrimoine & bourse', icon: <Landmark size={18} /> },
  { view: 'it', label: 'Informatique', icon: <Server size={18} />, dept: 'it' },
  { view: 'accueil', label: 'Accueil', icon: <Inbox size={18} /> },
  { view: 'locaux', label: 'Aménagement', icon: <Sofa size={18} /> },
  { view: 'calendrier', label: 'Calendrier', icon: <CalendarDays size={18} /> },
];

export function App() {
  const game = useGame(s => s.game);
  return game ? <GameShell /> : <TitleScreen />;
}

function useClock() {
  const speed = useGame(s => s.speed);
  const tick = useGame(s => s.tick);
  useEffect(() => {
    if (!speed) return;
    const ms = speed === 1 ? 1100 : speed === 2 ? 450 : 160;
    // boucle adaptative : on laisse toujours au navigateur au moins autant de temps libre que la journée
    // a pris à calculer (affichage, clics), pour ne jamais bloquer la page sur une grosse entreprise
    let stop = false, timer = 0;
    const loop = () => {
      if (stop) return;
      const t0 = performance.now();
      tick(1);
      const spent = performance.now() - t0;
      timer = window.setTimeout(loop, Math.max(ms - spent, spent, 16));
    };
    timer = window.setTimeout(loop, ms);
    return () => { stop = true; clearTimeout(timer); };
  }, [speed, tick]);
}

function GameShell() {
  useClock();
  // onglet masqué ou téléphone verrouillé : la partie se met en pause
  useEffect(() => {
    const h = () => { if (document.hidden && useGame.getState().speed) useGame.getState().setSpeed(0); };
    document.addEventListener('visibilitychange', h); return () => document.removeEventListener('visibilitychange', h);
  }, []);
  const view = useGame(s => s.view);
  const setSpeed = useGame(s => s.setSpeed);
  const tick = useGame(s => s.tick);
  const open = useGame(s => s.open);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName?.match(/INPUT|SELECT|TEXTAREA/)) return;
      if (e.code === 'Space') { e.preventDefault(); const sp = useGame.getState().speed; setSpeed(sp ? 0 : 1); }
      if (e.key === 'n' || e.key === 'N') tick(1);
      if (e.key === 'Escape' && !useGame.getState().modals.length) open('office');
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [setSpeed, tick, open]);
  return (
    <div className="h-full flex flex-col">
      <TopBar />
      <div className="flex-1 flex min-h-0">
        <SideNav />
        <main className="flex-1 min-w-0 relative overflow-hidden">
          <OfficeScreen />
          {view !== 'office' && <Drawer view={view} />}
        </main>
      </div>
      <MobileNav />
      <EventModal />
      <ModalHost />
      <GameOver />
      <Toasts />
    </div>
  );
}

function TopBar() {
  const s = useGame(st => st.game!);
  const speed = useGame(st => st.speed);
  const setSpeed = useGame(st => st.setSpeed);
  const tick = useGame(st => st.tick);
  const push = useGame(st => st.pushModal);
  const open = useGame(st => st.open);
  const m = useMemo(() => metrics(s), [s]);
  const prevCash = s.cashHistory[s.cashHistory.length - 2]?.cash ?? s.cash;
  const delta = s.cash - prevCash;
  const [bell, setBell] = useState(false);
  const unread = s.notifications.filter(n => !n.read).length;
  return (
    <header className="bg-slate-900 text-white shrink-0 shadow-md z-20 safe-top"><div className="flex items-center gap-1.5 sm:gap-3 pl-2 pr-3 sm:px-3 h-14">
      <button onClick={() => open('direction')} className="flex items-center gap-2 shrink-0">
        <LogoMark logo={s.company.logo} size={32} />
        <div className="text-left min-w-0 hidden sm:block">
          <div className="font-semibold leading-tight truncate max-w-[180px]">{s.company.name}</div>
          <div className="text-[11px] text-slate-400 leading-tight">{TIERS[s.tier].name}</div>
        </div>
      </button>
      <div className="h-8 w-px bg-slate-700 hidden md:block" />
      <button onClick={() => open('calendrier')} className="text-left shrink-0">
        <div className="text-[11px] text-slate-400 leading-tight">Jour {s.day + 1}</div>
        <div className="text-sm font-medium leading-tight capitalize whitespace-nowrap"><span className="hidden sm:inline">{formatDate(s.day, true)}</span><span className="sm:hidden">{shortDate(s.day).slice(0, 5)}</span></div>
      </button>
      <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar">
        <Kpi label={<><span className="sm:hidden">Tréso</span><span className="hidden sm:inline">Trésorerie</span></>} value={eur(s.cash, true)} tone={s.cash < 0 ? 'bad' : s.cash < s.cashReserve ? 'warn' : 'good'} sub={delta ? `${delta > 0 ? '+' : ''}${eur(delta, true)}` : undefined} onClick={() => open('finance')} />
        <Kpi label="CA 12 mois" value={eur(m.revenue12, true)} onClick={() => open('finance')} />
        <Kpi label="CA du mois" value={eur(m.revenueMonth, true)} onClick={() => open('finance')} />
        <Kpi label="Réputation" value={`${Math.round(s.reputation)}/100`} onClick={() => open('dashboard')} bar={s.reputation / 100} />
        <Kpi label="Effectif" value={`${s.employees.length} / ${m.capacity}`} onClick={() => open('rh')} tone={s.employees.length >= m.capacity ? 'warn' : undefined} />
      </div>
      <div className="flex items-center gap-0.5 bg-slate-800 rounded-lg p-0.5 shrink-0">
        <TimeBtn active={speed === 0} onClick={() => setSpeed(0)} title="Pause (Espace)"><Pause size={15} /></TimeBtn>
        <TimeBtn active={speed === 1} onClick={() => setSpeed(1)} title="Vitesse normale"><Play size={15} /></TimeBtn>
        <TimeBtn active={speed === 2} onClick={() => setSpeed(2)} title="Rapide"><FastForward size={15} /></TimeBtn>
        <span className="hidden min-[400px]:contents"><TimeBtn active={speed === 3} onClick={() => setSpeed(3)} title="Très rapide"><ChevronsRight size={15} /></TimeBtn></span>
      </div>
      <button onClick={() => tick(1)} className="hidden sm:flex items-center gap-1.5 bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-medium rounded-lg px-3 py-1.5" title="Jour suivant (N)"><SkipForward size={15} /> Jour suivant</button>
      <button onClick={() => tick(7)} className="hidden lg:block text-xs text-slate-300 hover:text-white px-1.5" title="Avancer d'une semaine (s'arrête sur les événements)">+7 j</button>
      <div className="relative">
        <button onClick={() => { setBell(!bell); }} className="relative p-2 rounded-lg hover:bg-slate-800" aria-label="Notifications">
          <Bell size={18} />
          {unread > 0 && <span className="absolute top-0 right-0 bg-rose-500 text-[10px] font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">{unread > 99 ? '99+' : unread}</span>}
        </button>
        {bell && <NotifPanel onClose={() => setBell(false)} />}
      </div>
      <button onClick={() => push({ type: 'saves' })} className="p-2 rounded-lg hover:bg-slate-800 hidden sm:block" title="Sauvegardes"><Save size={18} /></button>
      <button onClick={() => push({ type: 'help' })} className="p-2 rounded-lg hover:bg-slate-800 hidden sm:block" title="Aide"><HelpCircle size={18} /></button>
    </div></header>
  );
}

function Kpi({ label, value, sub, tone, onClick, bar }: { label: ReactNode; value: string; sub?: string; tone?: 'good' | 'bad' | 'warn'; onClick?: () => void; bar?: number }) {
  return (
    <button onClick={onClick} className="px-1.5 sm:px-2.5 py-1 rounded-lg hover:bg-slate-800 text-left shrink-0">
      <div className="text-[10px] uppercase tracking-wide text-slate-400 leading-tight">{label}</div>
      <div className={cx('text-sm font-semibold tabular-nums leading-tight', tone === 'bad' ? 'text-rose-400' : tone === 'warn' ? 'text-amber-300' : tone === 'good' ? 'text-emerald-300' : 'text-white')}>
        {value}{sub && <span className={cx('ml-1 text-[10px] font-normal', sub.startsWith('+') ? 'text-emerald-400' : 'text-rose-400')}>{sub}</span>}
      </div>
      {bar !== undefined && <div className="h-1 w-16 bg-slate-700 rounded-full mt-0.5 overflow-hidden"><div className="h-full bg-amber-400" style={{ width: `${bar * 100}%` }} /></div>}
    </button>
  );
}

function TimeBtn({ active, children, onClick, title }: { active: boolean; children: ReactNode; onClick: () => void; title: string }) {
  return <button title={title} onClick={onClick} className={cx('p-1.5 rounded-md', active ? 'bg-indigo-500 text-white' : 'text-slate-300 hover:text-white')}>{children}</button>;
}

function NotifPanel({ onClose }: { onClose: () => void }) {
  const s = useGame(st => st.game!);
  const markRead = useGame(st => st.markRead);
  const open = useGame(st => st.open);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    setTimeout(() => window.addEventListener('mousedown', h)); return () => window.removeEventListener('mousedown', h);
  }, [onClose]);
  return (
    <div ref={ref} className="absolute right-0 top-11 w-[380px] max-w-[92vw] bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100">
        <span className="font-semibold text-sm">Notifications</span>
        <button className="text-xs text-indigo-600 hover:underline" onClick={markRead}>Tout marquer comme lu</button>
      </div>
      <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
        {s.notifications.slice(0, 60).map(n => (
          <button key={n.id} onClick={() => { if (n.link) open(n.link.view as View, undefined, n.link.id); onClose(); }} className={cx('w-full text-left px-4 py-2.5 text-[13px] hover:bg-slate-50 flex gap-2', !n.read && 'bg-indigo-50/40')}>
            <span>{n.kind === 'danger' ? '⛔' : n.kind === 'alerte' ? '⚠️' : n.kind === 'succès' ? '✅' : 'ℹ️'}</span>
            <span className="flex-1">{n.text}</span>
            <span className="text-[10px] text-slate-400 tabular-nums">{shortDate(n.day)}</span>
          </button>
        ))}
        {!s.notifications.length && <div className="p-6 text-center text-sm text-slate-500">Aucune notification</div>}
      </div>
    </div>
  );
}

function SideNav() {
  const s = useGame(st => st.game!);
  const view = useGame(st => st.view);
  const open = useGame(st => st.open);
  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const n of NAV) if (n.dept) out[n.view] = problems(s, n.dept as any).filter(p => p.level !== 'info').length;
    return out;
  }, [s]);
  return (
    <nav className="hidden md:flex flex-col w-52 shrink-0 bg-white border-r border-slate-200 py-2 overflow-y-auto">
      {NAV.map(n => (
        <button key={n.view} onClick={() => open(n.view)}
          className={cx('mx-2 flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors', view === n.view ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900')}>
          {n.icon}<span className="flex-1 text-left">{n.label}</span>
          {counts[n.view] > 0 && <span className="bg-rose-500 text-white text-[10px] font-bold rounded-full w-5 h-5 flex items-center justify-center">{counts[n.view]}</span>}
        </button>
      ))}
      <div className="mt-auto mx-3 mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-500 leading-relaxed">
        <b className="text-slate-700">Raccourcis</b><br />Espace : pause / lecture<br />N : jour suivant<br />Échap : retour aux locaux
      </div>
    </nav>
  );
}

const MOBILE_MAIN: View[] = ['office', 'operations', 'commercial', 'rh'];

function MobileNav() {
  const s = useGame(st => st.game!);
  const open = useGame(st => st.open);
  const view = useGame(st => st.view);
  const tick = useGame(st => st.tick);
  const push = useGame(st => st.pushModal);
  const [menu, setMenu] = useState(false);
  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const n of NAV) if (n.dept) out[n.view] = problems(s, n.dept as any).filter(p => p.level !== 'info').length;
    return out;
  }, [s]);
  const others = Object.entries(counts).filter(([v]) => !MOBILE_MAIN.includes(v as View)).reduce((a, [, c]) => a + c, 0);
  const go = (v: View) => { setMenu(false); open(v); };
  const item = (n: typeof NAV[number]) => (
    <button key={n.view} onClick={() => go(n.view)} className={cx('relative flex-1 flex flex-col items-center gap-0.5 pt-1.5 pb-1 text-[10px] min-w-0', view === n.view ? 'text-indigo-600 font-semibold' : 'text-slate-500')}>
      {n.icon}<span className="truncate max-w-full">{n.label.split(' ')[0]}</span>
      {counts[n.view] > 0 && <span className="absolute top-0.5 right-[calc(50%-18px)] bg-rose-500 text-white text-[9px] font-bold rounded-full min-w-[15px] h-[15px] px-0.5 flex items-center justify-center">{counts[n.view]}</span>}
    </button>
  );
  return (
    <>
      <nav className="md:hidden flex items-stretch bg-white border-t border-slate-200 shrink-0 safe-bottom z-30">
        <button onClick={() => tick(1)} className="flex-1 flex flex-col items-center gap-0.5 pt-1.5 pb-1 text-[10px] text-indigo-600 font-semibold"><SkipForward size={18} />Jour +1</button>
        {MOBILE_MAIN.map(v => item(NAV.find(n => n.view === v)!))}
        <button onClick={() => setMenu(!menu)} className={cx('relative flex-1 flex flex-col items-center gap-0.5 pt-1.5 pb-1 text-[10px]', menu ? 'text-indigo-600 font-semibold' : 'text-slate-500')} aria-label="Toutes les rubriques">
          <LayoutGrid size={18} />Menu
          {others > 0 && <span className="absolute top-0.5 right-[calc(50%-18px)] bg-rose-500 text-white text-[9px] font-bold rounded-full min-w-[15px] h-[15px] px-0.5 flex items-center justify-center">{others}</span>}
        </button>
      </nav>
      {menu && (
        <div className="md:hidden fixed inset-0 z-40 bg-slate-900/40" onMouseDown={e => { if (e.target === e.currentTarget) setMenu(false); }}>
          <div className="sheet-in absolute bottom-0 inset-x-0 bg-white rounded-t-2xl shadow-2xl p-3 pb-4 safe-bottom max-h-[80dvh] overflow-y-auto">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3" />
            <div className="grid grid-cols-4 gap-1">
              {NAV.map(n => (
                <button key={n.view} onClick={() => go(n.view)} className={cx('relative flex flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-[11px] leading-tight text-center', view === n.view ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-600 active:bg-slate-100')}>
                  {n.icon}<span>{n.label}</span>
                  {counts[n.view] > 0 && <span className="absolute top-1 right-2 bg-rose-500 text-white text-[9px] font-bold rounded-full min-w-[15px] h-[15px] px-0.5 flex items-center justify-center">{counts[n.view]}</span>}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-100">
              <button onClick={() => { setMenu(false); tick(7); }} className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-100 py-2 text-xs font-medium"><FastForward size={14} />+7 jours</button>
              <button onClick={() => { setMenu(false); push({ type: 'saves' }); }} className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-100 py-2 text-xs font-medium"><Save size={14} />Sauvegardes</button>
              <button onClick={() => { setMenu(false); push({ type: 'help' }); }} className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-100 py-2 text-xs font-medium"><HelpCircle size={14} />Aide</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Drawer({ view }: { view: View }) {
  const open = useGame(st => st.open);
  const content: Record<string, ReactNode> = {
    dashboard: <Dashboard />, direction: <Direction />, commercial: <Commercial />, clients: <Clients />, rh: <HR />, finance: <Finance />,
    operations: <Operations />, it: <IT />, accueil: <Reception />, reunion: <Meetings />, strategie: <Strategy />, groupe: <Group />, patrimoine: <Wealth />, locaux: <Premises />,
    openspace: <Premises focus="openspace" />, repos: <Premises focus="repos" />, stockage: <Premises focus="stockage" />, calendrier: <CalendarView />,
  };
  return (
    <div className="absolute inset-0 z-10 flex justify-end bg-slate-900/20" onMouseDown={e => { if (e.target === e.currentTarget) open('office'); }}>
      <div key={view} className="drawer-in h-full w-full lg:w-[min(1180px,94%)] bg-slate-50 shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="flex items-center justify-between px-5 py-2 border-b border-slate-200 bg-white">
          <button onClick={() => open('office')} className="text-sm text-slate-500 hover:text-indigo-600 flex items-center gap-1">← Retour aux locaux</button>
          <button onClick={() => open('office')} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">{content[view]}</div>
      </div>
    </div>
  );
}

function Toasts() {
  const toasts = useGame(st => st.toasts);
  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4 left-1/2 -translate-x-1/2 z-[70] flex flex-col gap-2 w-[min(560px,92vw)] pointer-events-none">
      {toasts.map(t => (
        <div key={t.id} className={cx('toast-in rounded-xl px-4 py-2.5 text-sm shadow-xl border pointer-events-auto', t.kind === 'err' ? 'bg-rose-600 text-white border-rose-700' : t.kind === 'ok' ? 'bg-slate-900 text-white border-slate-800' : 'bg-white text-slate-800 border-slate-200')}>
          {t.kind === 'err' ? '⛔ ' : t.kind === 'ok' ? '✓ ' : ''}{t.text}
        </div>
      ))}
    </div>
  );
}

function GameOver() {
  const s = useGame(st => st.game!);
  const quit = useGame(st => st.quit);
  if (!s.gameOver) return null;
  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/70 backdrop-blur flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 text-center shadow-2xl">
        <div className="text-5xl mb-2">📉</div>
        <h2 className="text-2xl font-semibold">Fin de l'aventure</h2>
        <p className="text-slate-600 mt-2">{s.gameOver.reason}</p>
        <div className="grid grid-cols-3 gap-3 mt-5 text-sm">
          <div><div className="text-slate-500">Durée</div><div className="font-semibold">{s.day} jours</div></div>
          <div><div className="text-slate-500">CA cumulé</div><div className="font-semibold">{eur(s.stats.totalRevenue, true)}</div></div>
          <div><div className="text-slate-500">Projets livrés</div><div className="font-semibold">{s.stats.projectsDelivered}</div></div>
        </div>
        <Badge color="slate" className="mt-4">Meilleure trésorerie : {eur(s.stats.bestCash, true)}</Badge>
        <div className="mt-6"><Button variant="primary" onClick={quit}>Retour au menu</Button></div>
      </div>
    </div>
  );
}
