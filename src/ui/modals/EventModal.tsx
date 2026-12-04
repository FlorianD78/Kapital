import { useGame } from '../../store/gameStore';
import { formatDate } from '../../engine/core';
import { cx } from '../components/ui';

export function EventModal() {
  const s = useGame(st => st.game!);
  const choose = useGame(st => st.chooseEvent);
  const open = useGame(st => st.open);
  const ev = s.pendingEvents[0];
  if (!ev || s.gameOver) return null;
  const tone = ev.tone === 'positif' ? 'from-emerald-500 to-teal-500' : ev.tone === 'négatif' ? 'from-rose-500 to-orange-500' : 'from-indigo-500 to-sky-500';
  const icon = ev.tone === 'positif' ? '✨' : ev.tone === 'négatif' ? '⚡' : '📌';
  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden animate-[pop_.2s_ease-out]">
        <div className={cx('bg-gradient-to-r text-white px-5 py-4', tone)}>
          <div className="text-xs opacity-90">{formatDate(ev.day, true)} · Événement{s.pendingEvents.length > 1 ? ` (1/${s.pendingEvents.length})` : ''}</div>
          <div className="text-lg font-semibold flex items-center gap-2">{icon} {ev.title}</div>
        </div>
        <div className="p-5">
          <p className="text-slate-700 whitespace-pre-line">{ev.text}</p>
          <div className="mt-5 space-y-2">
            {ev.choices.map((c, i) => (
              <button key={i} onClick={() => {
                choose(ev.id, i);
                if (ev.defId === 'star_candidate' && i === 0) open('rh', 'recrutement');
                if ((ev.defId === 'big_prospect' && i === 0) || ev.defId === 'big_tender') open('commercial', 'opportunités');
              }} className="w-full text-left p-3 rounded-xl border-2 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 transition-colors">
                <div className="font-medium text-slate-800">{c.label}</div>
                {c.detail && <div className="text-xs text-slate-500 mt-0.5">{c.detail}</div>}
              </button>
            ))}
          </div>
          <div className="text-[11px] text-slate-400 mt-3">Le temps est suspendu tant que la décision n'est pas prise.</div>
        </div>
      </div>
    </div>
  );
}

