import { eur } from '../../engine/core';
import { equipmentFactor } from '../../engine/systems/projects';
import { IT_UPGRADES, fixIncident, upgradeIT } from '../../engine/systems/strategy';
import { TRAININGS } from '../../engine/data/world';
import { train } from '../../engine/systems/hr';
import { round } from '../../engine/core';
import { useGame, run } from '../../store/gameStore';
import { ActionTile, Badge, Button, Card, Progress, Stat } from '../components/ui';
import { DeptHeader, NewsCard, ProblemsCard, StaffList, useS } from './shared';

export function IT() {
  const s = useS();
  const push = useGame(st => st.pushModal);
  const incident = s.it.incidentUntil > s.day;
  const staff = s.employees.filter(e => !e.isFounder && e.status === 'actif');
  const avgDigital = staff.length ? staff.reduce((a, e) => a + e.digital, 0) / staff.length : 0;
  const digitalCost = TRAININGS.find(t => t.id === 'digital')!.cost * staff.length;
  return (
    <div>
      <DeptHeader s={s} dept="it" icon="🖥️" title="Informatique & systèmes d'information" missions="Équiper les équipes, sécuriser le système d'information et automatiser : chaque investissement augmente la productivité de tous les départements." />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-4">
        <Stat label="Facteur de productivité" value={`×${equipmentFactor(s).toFixed(2)}`} tone={incident ? 'bad' : 'good'} sub={incident ? 'incident en cours !' : 'appliqué à toute la production'} />
        <Stat label="Cybersécurité" value={`${s.it.security}/3`} tone={s.it.security === 0 ? 'warn' : 'good'} />
        <Stat label="Aisance numérique" value={Math.round(avgDigital)} sub="moyenne des salariés" />
        <Stat label="Coût mensuel SI" value={eur((s.employees.length * (38 + s.it.software * 22) + s.it.servers * 450 + s.it.security * 300 + s.it.automation * 400) * s.market.costIndex, true)} />
      </div>
      {incident && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-center justify-between gap-3">
          <div className="text-sm text-rose-800">⚠️ Incident informatique en cours : productivité fortement réduite.</div>
          <Button variant="danger" onClick={() => run(st => fixIncident(st))}>Gérer l'incident ({eur(800 + s.employees.length * 80)})</Button>
        </div>
      )}
      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="Investissements informatiques" className="lg:col-span-2">
          <div className="space-y-3">
            {(Object.keys(IT_UPGRADES) as (keyof typeof IT_UPGRADES)[]).map(k => {
              const u = IT_UPGRADES[k]; const lvl = s.it[k];
              const cost = lvl < u.max ? round(u.cost(s, lvl), 100) : 0;
              return (
                <div key={k} className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-sm"><span className="font-medium">{u.label}</span><span className="text-slate-500 tabular-nums">niveau {lvl}/{u.max}</span></div>
                    <Progress value={lvl / u.max} className="mt-1" />
                    <div className="text-[11px] text-slate-500 mt-0.5">{u.effect}</div>
                  </div>
                  <Button size="sm" variant="primary" disabled={lvl >= u.max} onClick={() => run(st => upgradeIT(st, k))}>{lvl >= u.max ? 'Max' : eur(cost, true)}</Button>
                </div>
              );
            })}
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="Autres actions">
            <div className="grid gap-2">
              <ActionTile icon="🎓" label="Former aux outils numériques" desc={`Tous les salariés actifs — ${eur(digitalCost)}`} onClick={() => run(st => train(st, staff.map(e => e.id), 'digital'))} />
              <ActionTile icon="🧑‍💻" label="Recruter un·e technicien·ne IT" desc="Réduit les pannes et incidents" onClick={() => push({ type: 'recruit', preset: { role: 'it' } })} />
              <ActionTile icon="🏠" label="Télétravail" desc={s.remoteWork ? 'Activé' : 'Nécessite équipement 2 et sécurité 1'} onClick={() => useGame.getState().open('rh', 'politique')} />
            </div>
          </Card>
          <ProblemsCard s={s} dept="it" />
        </div>
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Équipe informatique"><StaffList s={s} dept="it" /></Card>
        <NewsCard s={s} dept="it" />
      </div>
      <div className="mt-3"><Badge color="slate">Les pannes et cyberattaques sont des événements aléatoires dont la probabilité baisse avec les serveurs, la sécurité et le personnel IT.</Badge></div>
    </div>
  );
}
