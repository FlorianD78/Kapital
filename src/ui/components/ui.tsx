// Composants d'interface réutilisables.
import { type ReactNode, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Logo as LogoT } from '../../engine/types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'subtle';
export function Button({ children, onClick, variant = 'secondary', size = 'md', disabled, title, className, type = 'button' }:
  { children: ReactNode; onClick?: () => void; variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; disabled?: boolean; title?: string; className?: string; type?: 'button' | 'submit' }) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm shadow-indigo-600/20',
    secondary: 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 hover:border-slate-300',
    ghost: 'text-slate-600 hover:bg-slate-100',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700',
    subtle: 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100',
  };
  const s = { sm: 'text-xs px-2.5 py-1.5 gap-1', md: 'text-sm px-3.5 py-2 gap-1.5', lg: 'text-base px-5 py-2.5 gap-2' }[size];
  return (
    <button type={type} title={title} disabled={disabled} onClick={onClick}
      className={cx('inline-flex items-center justify-center rounded-lg font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap', v[variant], s, className)}>
      {children}
    </button>
  );
}

export function Card({ children, className, title, action, padded = true }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; padded?: boolean }) {
  return (
    <div className={cx('bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)]', className)}>
      {title && <div className="flex items-center justify-between px-4 pt-3.5 pb-2"><h3 className="text-[13px] font-semibold text-slate-800 tracking-tight">{title}</h3>{action}</div>}
      <div className={cx(padded && 'px-4 pb-4', !title && padded && 'pt-4')}>{children}</div>
    </div>
  );
}

export function Stat({ label, value, sub, tone, icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' | 'warn' | 'neutral'; icon?: ReactNode }) {
  const t = tone === 'good' ? 'text-emerald-600' : tone === 'bad' ? 'text-rose-600' : tone === 'warn' ? 'text-amber-600' : 'text-slate-900';
  return (
    <div className="bg-white rounded-xl border border-slate-200/80 px-3.5 py-3 min-w-0">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 uppercase tracking-wide">{icon}{label}</div>
      <div className={cx('text-xl font-semibold mt-0.5 tabular-nums truncate', t)}>{value}</div>
      {sub && <div className="text-xs text-slate-500 mt-0.5 truncate">{sub}</div>}
    </div>
  );
}

export function Badge({ children, color = 'slate', className }: { children: ReactNode; color?: 'slate' | 'green' | 'red' | 'amber' | 'blue' | 'indigo' | 'violet' | 'pink' | 'cyan'; className?: string }) {
  const c = {
    slate: 'bg-slate-100 text-slate-700', green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15', red: 'bg-rose-50 text-rose-700 ring-rose-600/15',
    amber: 'bg-amber-50 text-amber-800 ring-amber-600/20', blue: 'bg-sky-50 text-sky-700 ring-sky-600/15', indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-600/15',
    violet: 'bg-violet-50 text-violet-700 ring-violet-600/15', pink: 'bg-pink-50 text-pink-700 ring-pink-600/15', cyan: 'bg-cyan-50 text-cyan-700 ring-cyan-600/15',
  }[color];
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ring-transparent whitespace-nowrap', c, className)}>{children}</span>;
}

export function Progress({ value, color = 'indigo', className, height = 'h-1.5' }: { value: number; color?: 'indigo' | 'green' | 'red' | 'amber' | 'slate' | 'sky'; className?: string; height?: string }) {
  const c = { indigo: 'bg-indigo-500', green: 'bg-emerald-500', red: 'bg-rose-500', amber: 'bg-amber-500', slate: 'bg-slate-400', sky: 'bg-sky-500' }[color];
  return <div className={cx('w-full bg-slate-100 rounded-full overflow-hidden', height, className)}><div className={cx('h-full rounded-full transition-all duration-500', c)} style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} /></div>;
}

export function Gauge({ value, label, size = 72 }: { value: number; label: string; size?: number }) {
  const r = size / 2 - 6, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value));
  const color = v >= 65 ? '#10b981' : v >= 40 ? '#f59e0b' : '#f43f5e';
  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#e2e8f0" strokeWidth="6" fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth="6" fill="none" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} strokeLinecap="round" style={{ transition: 'stroke-dashoffset .6s' }} />
      </svg>
      <div className="-mt-[46px] text-lg font-semibold tabular-nums" style={{ color }}>{Math.round(v)}</div>
      <div className="mt-5 text-[11px] text-slate-500 font-medium">{label}</div>
    </div>
  );
}

export function Modal({ title, children, onClose, width = 'max-w-2xl', footer, icon }: { title: ReactNode; children: ReactNode; onClose: () => void; width?: string; footer?: ReactNode; icon?: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center p-0 sm:p-6 bg-slate-900/40 backdrop-blur-[2px] animate-[fadeIn_.15s]" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      {/* téléphone : plein écran ; ordinateur : fenêtre centrée */}
      <div className={cx('bg-slate-50 sm:rounded-2xl shadow-2xl w-full h-[100dvh] sm:h-auto max-h-[100dvh] sm:max-h-[92vh] flex flex-col overflow-hidden animate-[pop_.18s_ease-out] safe-top sm:pt-0', width)}>
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3 sm:py-3.5 bg-white border-b border-slate-200">
          {icon && <div className="text-xl">{icon}</div>}
          <h2 className="font-semibold text-slate-900 flex-1 min-w-0 truncate">{title}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-5 flex-1">{children}</div>
        {footer && <div className="px-4 sm:px-5 py-3 bg-white border-t border-slate-200 flex justify-end gap-2 flex-wrap safe-bottom">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="flex gap-1 border-b border-slate-200 overflow-x-auto no-scrollbar">
      {tabs.map(t => (
        <button key={t.id} onClick={() => onChange(t.id)}
          className={cx('px-3 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors', value === t.id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800')}>
          {t.label}{t.count !== undefined && t.count > 0 && <span className="ml-1.5 text-[10px] bg-slate-200 text-slate-700 rounded-full px-1.5 py-0.5">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500';

export function Select<T extends string | number>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; disabled?: boolean }[]; className?: string }) {
  return (
    <select className={cx(inputCls, className)} value={String(value)} onChange={e => {
      const o = options.find(o => String(o.value) === e.target.value); if (o) onChange(o.value);
    }}>
      {options.map(o => <option key={String(o.value)} value={String(o.value)} disabled={o.disabled}>{o.label}</option>)}
    </select>
  );
}

export function NumberInput({ value, onChange, min, max, step = 1, suffix }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string }) {
  return (
    <div className="relative">
      <input type="number" className={cx(inputCls, suffix && 'pr-10')} value={Number.isFinite(value) ? value : 0} min={min} max={max} step={step}
        onChange={e => onChange(Number(e.target.value))} />
      {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">{suffix}</span>}
    </div>
  );
}

export function Slider({ value, onChange, min, max, step = 1 }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number }) {
  return <input type="range" className="w-full accent-indigo-600" value={value} min={min} max={max} step={step} onChange={e => onChange(Number(e.target.value))} />;
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="text-center py-8 px-4">
      {icon && <div className="text-3xl mb-2">{icon}</div>}
      <div className="font-medium text-slate-700">{title}</div>
      {text && <div className="text-sm text-slate-500 mt-1 max-w-md mx-auto">{text}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

const AVATAR_COLORS = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#0ea5e9', '#ef4444', '#22c55e', '#f97316', '#64748b'];
export function avatarColor(seed: string) { let h = 0; for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) | 0; return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length]; }

export function Avatar({ name, size = 32, ring }: { name: string; size?: number; ring?: string }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  return (
    <div className="rounded-full flex items-center justify-center text-white font-semibold shrink-0" style={{ width: size, height: size, background: avatarColor(name), fontSize: size * 0.38, boxShadow: ring ? `0 0 0 2px white, 0 0 0 4px ${ring}` : undefined }}>{initials}</div>
  );
}

export function LogoMark({ logo, size = 36 }: { logo: LogoT; size?: number }) {
  const s = size;
  const shape = logo.shape === 'circle' ? <circle cx={s / 2} cy={s / 2} r={s / 2} fill={logo.color} />
    : logo.shape === 'square' ? <rect width={s} height={s} rx={s * 0.22} fill={logo.color} />
      : logo.shape === 'diamond' ? <rect x={s * 0.15} y={s * 0.15} width={s * 0.7} height={s * 0.7} rx={s * 0.1} fill={logo.color} transform={`rotate(45 ${s / 2} ${s / 2})`} />
        : <polygon points={[0, 1, 2, 3, 4, 5].map(i => { const a = Math.PI / 3 * i - Math.PI / 2; return `${s / 2 + s / 2 * Math.cos(a)},${s / 2 + s / 2 * Math.sin(a)}`; }).join(' ')} fill={logo.color} />;
  return (
    <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} className="shrink-0">
      {shape}
      <text x="50%" y="53%" dominantBaseline="middle" textAnchor="middle" fill="white" fontWeight="700" fontSize={s * (logo.initials.length > 2 ? 0.3 : 0.38)} fontFamily="inherit">{logo.initials}</text>
    </svg>
  );
}

export function KV({ k, v, className }: { k: ReactNode; v: ReactNode; className?: string }) {
  return <div className={cx('flex justify-between gap-3 py-1.5 text-sm border-b border-slate-100 last:border-0', className)}><span className="text-slate-500">{k}</span><span className="font-medium text-slate-800 text-right tabular-nums">{v}</span></div>;
}

export function ActionTile({ icon, label, desc, onClick, disabled, hint }: { icon: ReactNode; label: string; desc?: string; onClick: () => void; disabled?: boolean; hint?: string }) {
  return (
    <button onClick={onClick} disabled={disabled} title={hint}
      className="group text-left flex gap-2.5 items-start p-2.5 rounded-lg border border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors disabled:opacity-45 disabled:cursor-not-allowed">
      <span className="text-lg leading-none mt-0.5">{icon}</span>
      <span className="min-w-0"><span className="block text-[13px] font-medium text-slate-800 group-hover:text-indigo-700">{label}</span>{desc && <span className="block text-[11px] text-slate-500 leading-snug mt-0.5">{desc}</span>}</span>
    </button>
  );
}

export function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return <button onClick={onClick} className={cx('px-2.5 py-1 rounded-full text-xs font-medium border transition-colors', active ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300')}>{children}</button>;
}

export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto', className)}>
      {/* première colonne vide (cases à cocher) : on garde aussi la suivante visible sur téléphone */}
      <table className={cx('tbl w-full text-sm', head[0] === '' && 'tbl-2')}>
        <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-b border-slate-200">{head.map((h, i) => <th key={i} className="py-2 px-2 font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

/** Longues listes : n'affiche que les premières lignes, avec un bouton pour en voir plus */
export function useLimit(total: number, step = 60): [number, ReactNode] {
  const [n, setN] = useState(step);
  const more = total > n
    ? <div className="flex justify-center py-2"><Button size="sm" variant="ghost" onClick={() => setN(n + step * 2)}>Afficher plus ({(total - n).toLocaleString('fr-FR')} restants)</Button></div>
    : null;
  return [n, more];
}
