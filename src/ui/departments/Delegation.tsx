import { eur } from '../../engine/core';
import { socialClimate } from '../../engine/systems/social';
import { staffingNeeds } from '../cached';
// Réglages de délégation d'un département + journal des actions du responsable.

import { appointHead } from '../../engine/systems/hr';
import type { GameState, Level, RecruitCampaign } from '../../engine/types';
import { shortDate } from '../../engine/core';
import { CHANNELS, LEVEL_INFO } from '../../engine/data/world';
import { DELEG_INFO, delegationStatus, headcountByRole, setDelegation, type DelegDept } from '../../engine/systems/delegation';
import { useGame, run } from '../../store/gameStore';
import { Avatar, Badge, Button, Card, Field, NumberInput, Pill, Select, Slider, cx } from '../components/ui';
import { roleOptions } from '../modals/PeopleModals';
import { CLIENT_SECTORS, SIZE_INFO } from '../../engine/data/sectors';
import { accessibleSizes, campaignPlan, segmentLabel } from '../../engine/systems/targeting';
import { campaignCapacity } from '../../engine/systems/commercial';
import type { ClientSectorId, ClientSize } from '../../engine/types';

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button disabled={disabled} onClick={() => onChange(!on)} role="switch" aria-checked={on}
      className={cx('relative w-11 h-6 rounded-full transition-colors shrink-0 disabled:opacity-40', on ? 'bg-emerald-500' : 'bg-slate-300')}>
      <span className={cx('absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all', on ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value} onChange={e => onChange(e.target.checked)} />{label}</label>;
}

export function DelegationPanel({ s, dept }: { s: GameState; dept: DelegDept }) {
  const push = useGame(st => st.pushModal);
  const st = delegationStatus(s, dept);
  const rules = s.delegation[dept];
  const set = (patch: any) => run(g => setDelegation(g, dept, patch));
  const logs = s.delegationLog.filter(l => l.dept === dept).slice(0, 12);
  return (
    <div className="grid lg:grid-cols-5 gap-4">
      <Card className="lg:col-span-3" title={`Délégation — ${DELEG_INFO[dept].label}`} action={<Toggle on={rules.enabled} onChange={v => set({ enabled: v })} />}>
        <p className="text-sm text-slate-600">{DELEG_INFO[dept].desc}</p>
        <div className={cx('mt-3 rounded-lg px-3 py-2 text-sm flex items-center gap-2', st.active ? 'bg-emerald-50 text-emerald-800' : rules.enabled ? 'bg-amber-50 text-amber-900' : 'bg-slate-100 text-slate-600')}>
          {st.head && <Avatar name={`${st.head.firstName} ${st.head.lastName}`} size={24} />}
          <span className="flex-1">{st.active ? '● Active — ' : rules.enabled ? '⏸ En pause — ' : ''}{st.reason}</span>
          {st.head && <Button size="sm" variant="ghost" onClick={() => push({ type: 'employee', id: st.head!.id })}>Fiche</Button>}
          {!st.head && (() => {
            const cand = s.employees.filter(e => e.role === DELEG_INFO[dept].role && e.level !== 'junior').sort((a, b) => b.skill - a.skill)[0];
            return cand
              ? <Button size="sm" variant="primary" onClick={() => run(g => appointHead(g, cand.id))}>Nommer {cand.firstName}</Button>
              : <Button size="sm" variant="primary" onClick={() => push({ type: 'recruit', preset: { role: DELEG_INFO[dept].role, level: 'confirmé' } })}>Recruter</Button>;
          })()}
        </div>
        <p className="text-[11px] text-slate-500 mt-1.5">Un responsable compétent traite plus de dossiers par jour et se trompe moins. La formation au management renforce son efficacité.</p>
        <div className="mt-4 space-y-4">
          {dept === 'operations' && <OpsRules s={s} set={set} />}
          {dept === 'rh' && <HRRules s={s} set={set} />}
          {dept === 'commercial' && <SalesRules s={s} set={set} />}
          {dept === 'finance' && <FinRules s={s} set={set} />}
        </div>
      </Card>
      <Card className="lg:col-span-2" title="Ce que le responsable a fait">
        {!logs.length && <div className="text-sm text-slate-500">Aucune action pour l'instant.</div>}
        <ul className="space-y-2">
          {logs.map((l, i) => <li key={i} className="text-[13px] text-slate-700 flex gap-2"><span className="text-[11px] text-slate-400 tabular-nums w-10 shrink-0 pt-0.5">{shortDate(l.day)}</span><span>{l.text}</span></li>)}
        </ul>
      </Card>
    </div>
  );
}

function OpsRules({ s, set }: { s: GameState; set: (p: any) => void }) {
  const r = s.delegation.operations;
  return (
    <>
      <Field label={`Taille maximale d'équipe par projet : ${r.maxTeam}`}><Slider value={r.maxTeam} onChange={v => set({ maxTeam: v })} min={1} max={20} /></Field>
      <Field label="Projets simultanés par salarié" hint="1 = concentration totale ; 2 ou 3 = plus de projets couverts mais −8 % d'efficacité par projet supplémentaire.">
        <div className="flex gap-1.5">{[1, 2, 3].map(n => <Pill key={n} active={r.maxProjectsPerPerson === n} onClick={() => set({ maxProjectsPerPerson: n })}>{n}</Pill>)}</div>
      </Field>
      <div className="space-y-1.5">
        <Check label="Accélérer automatiquement les projets en retard (et revenir au rythme normal ensuite)" value={r.autoAccelerate} onChange={v => set({ autoAccelerate: v })} />
        <Check label="Nommer un chef de projet sur chaque projet (si disponible)" value={r.autoPM} onChange={v => set({ autoPM: v })} />
        <Check label="M'affecter aussi (dirigeant) sur les projets ponctuels, 2 au plus" value={r.includeFounder} onChange={v => set({ includeFounder: v })} />
        <Check label="Organiser les livraisons dès la fin de la recette" value={r.autoDeliver} onChange={v => set({ autoDeliver: v })} />
      </div>
    </>
  );
}

function HRRules({ s, set }: { s: GameState; set: (p: any) => void }) {
  const r = s.delegation.rh;
  const counts = headcountByRole(s);
  const roles = roleOptions(s);
  const setTarget = (role: string, v: number) => set({ targets: { ...r.targets, [role]: Math.max(0, v) } });
  const needs = staffingNeeds(s, r.loadMax / 100);
  return (
    <>
      <Field label="Dimensionnement des équipes">
        <div className="flex gap-1.5 flex-wrap">
          <Pill active={r.mode === 'charge'} onClick={() => set({ mode: 'charge' })}>Selon le plan de charge</Pill>
          <Pill active={r.mode === 'cibles'} onClick={() => set({ mode: 'cibles' })}>Effectifs fixés à la main</Pill>
        </div>
      </Field>
      {r.mode === 'charge' ? (
        <div>
          <Field label={`Recruter quand l'équipe dépasse ${r.loadMax} % de sa capacité`} hint="Charge = contrats récurrents + projets en cours + 50 % des opportunités ouvertes. La surcharge doit durer 2 semaines avant une embauche ; le RH signale aussi les sureffectifs, sans jamais licencier.">
            <Slider value={r.loadMax} onChange={v => set({ loadMax: v })} min={60} max={100} step={5} />
          </Field>
          <div className="grid sm:grid-cols-2 gap-1.5 mt-2">
            {needs.map(n => {
              const diff = n.needed - n.staff - n.arriving;
              return (
                <div key={n.role} className="flex items-center gap-2 text-sm bg-white border border-slate-200 rounded-lg px-2 py-1">
                  <span className="flex-1 truncate">{n.name}</span>
                  <span className="text-xs text-slate-500 tabular-nums">{Math.round(n.loadWithPipeline * 100)} %</span>
                  <span className={cx('text-xs tabular-nums font-medium', diff > 0 ? 'text-amber-700' : n.surplus > 0 ? 'text-sky-700' : 'text-emerald-700')}>
                    {n.staff}{n.arriving ? `+${n.arriving}` : ''} → {n.needed}{diff > 0 ? ` (+${diff})` : n.surplus > 0 ? ` (${n.surplus} de trop)` : ''}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Les postes support (commercial, RH, finance…) restent à recruter vous-même.</p>
        </div>
      ) : (
      <div>
        <div className="flex items-center justify-between mb-1"><span className="text-xs font-medium text-slate-600">Effectif cible par métier</span><Button size="sm" variant="ghost" onClick={() => set({ targets: counts })}>Figer l'effectif actuel</Button></div>
        <div className="grid sm:grid-cols-2 gap-1.5">
          {roles.map(ro => {
            const target = r.targets[ro.id] ?? 0, have = counts[ro.id] ?? 0;
            return (
              <div key={ro.id} className="flex items-center gap-2 text-sm bg-white border border-slate-200 rounded-lg px-2 py-1">
                <span className="flex-1 truncate">{ro.icon} {ro.name}</span>
                <span className={cx('text-xs tabular-nums', have < target ? 'text-amber-700' : 'text-slate-400')}>{have}/</span>
                <button className="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200" onClick={() => setTarget(ro.id, target - 1)}>−</button>
                <span className="w-5 text-center tabular-nums font-medium">{target}</span>
                <button className="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200" onClick={() => setTarget(ro.id, target + 1)}>+</button>
              </div>
            );
          })}
        </div>
      </div>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Niveau recherché"><Select value={r.level} onChange={(v: Level) => set({ level: v })} options={(Object.keys(LEVEL_INFO) as Level[]).map(l => ({ value: l, label: LEVEL_INFO[l].label }))} /></Field>
        <Field label="Canal de recrutement"><Select value={r.channel} onChange={(v: RecruitCampaign['channel']) => set({ channel: v })} options={(Object.keys(CHANNELS) as RecruitCampaign['channel'][]).map(c => ({ value: c, label: CHANNELS[c].label }))} /></Field>
        <Field label={`Dépassement salarial max : +${r.maxOverPct} %`} hint="Au-dessus des prétentions du candidat."><Slider value={r.maxOverPct} onChange={v => set({ maxOverPct: v })} min={0} max={20} /></Field>
        <Field label={`Congés automatiques au-delà de ${r.fatigueLeave} de fatigue`} hint="Jamais plus de 15 % de l'effectif absent."><Slider value={r.fatigueLeave} onChange={v => set({ fatigueLeave: v })} min={50} max={95} step={5} /></Field>
      </div>
      <Check label="Lancer les campagnes de recrutement pour atteindre l'effectif cible (dans la limite de la réserve de trésorerie)" value={r.autoRecruit} onChange={v => set({ autoRecruit: v })} />
      <SocialRules s={s} set={set} />
      <p className="text-[11px] text-slate-500">Le responsable RH fait passer les entretiens, propose les offres au meilleur rapport compétence/prétentions et décline les candidatures inutiles. En mode plan de charge, il dimensionne les équipes de production tout seul.</p>
    </>
  );
}

function SalesRules({ s, set }: { s: GameState; set: (p: any) => void }) {
  const r = s.delegation.commercial;
  return (
    <>
      <Field label="Devis">
        <div className="flex gap-1.5 flex-wrap">
          <Pill active={r.quoteMode === 'validation'} onClick={() => set({ quoteMode: 'validation' })}>Préparés, je valide</Pill>
          <Pill active={r.quoteMode === 'auto'} onClick={() => set({ quoteMode: 'auto' })}>Envoyés et négociés automatiquement</Pill>
        </div>
      </Field>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label={`Prix proposé : ${r.pricePct} % du budget estimé du client`} hint="Au-dessus de 100 %, moins de devis signés mais plus de CA par contrat. La réputation aide à faire passer un prix élevé."><Slider value={r.pricePct} onChange={v => set({ pricePct: v })} min={85} max={115} /></Field>
        <Field label={`Marge minimale : ${Math.round(r.minMargin * 100)} %`}><Slider value={r.minMargin} onChange={v => set({ minMargin: v })} min={0} max={0.6} step={0.05} /></Field>
        <Field label={`Remise maximale en négociation : ${Math.round(r.maxDiscount * 100)} %`}><Slider value={r.maxDiscount} onChange={v => set({ maxDiscount: v })} min={0} max={0.3} step={0.01} /></Field>
        <Field label={`Contacter les prospects dont l'intérêt est ≥ ${r.minInterest}`}><Slider value={r.minInterest} onChange={v => set({ minInterest: v })} min={0} max={70} step={5} /></Field>
      </div>
      <ProspectionRules s={s} set={set} />
      <p className="text-[11px] text-slate-500">Le responsable estime le budget du client (avec une erreur d'autant plus faible qu'il est compétent), relève le prix si la marge minimale n'est pas tenue, allonge le délai selon la charge réelle des équipes et refuse de chiffrer quand le carnet de commandes est plein. Les appels d'offres restent toujours à votre validation.</p>
    </>
  );
}

const TERRITORIES = [['local', 'Local'], ['région', 'Région'], ['national', 'National'], ['international', 'International']] as const;

function ProspectionRules({ s, set }: { s: GameState; set: (p: any) => void }) {
  const r = s.delegation.commercial;
  const toggle = <T,>(list: T[], v: T) => list.includes(v) ? list.filter(x => x !== v) : [...list, v];
  const plan = campaignPlan(s);
  const running = s.campaigns.filter(c => c.auto && c.endDay > s.day);
  const maxC = Math.max(1, campaignCapacity(s));
  return (
    <div className="border-t border-slate-200 pt-3 mt-1">
      <div className="text-sm font-semibold text-slate-700 mb-2">Prospection automatique</div>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Budget par campagne de 10 jours" hint="0 = pas de campagne automatique."><NumberInput value={r.campaignBudget} onChange={v => set({ campaignBudget: Math.max(0, v) })} step={500} suffix="€" /></Field>
        <Field label={`Campagnes en parallèle : ${Math.min(r.maxCampaigns, maxC)}`} hint={`Jusqu'à ${maxC} selon le nombre de commerciaux ; chacune mobilise au moins un commercial.`}>
          <Slider value={Math.min(r.maxCampaigns, maxC)} onChange={v => set({ maxCampaigns: v })} min={1} max={Math.max(2, maxC)} />
        </Field>
      </div>
      <Field label="Ciblage">
        <div className="flex gap-1.5 flex-wrap">
          <Pill active={r.targeting === 'auto'} onClick={() => set({ targeting: 'auto' })}>Automatique : segments les plus rentables</Pill>
          <Pill active={r.targeting === 'manuel'} onClick={() => set({ targeting: 'manuel' })}>Je choisis les cibles</Pill>
        </div>
      </Field>
      {r.targeting === 'manuel' && (
        <>
          <Field label="Secteurs clients" hint="Aucun sélectionné = tous les secteurs.">
            <div className="flex gap-1.5 flex-wrap">{CLIENT_SECTORS.map(c => <Pill key={c.id} active={r.sectors.includes(c.id)} onClick={() => set({ sectors: toggle<ClientSectorId>(r.sectors, c.id) })}>{c.icon} {c.name}</Pill>)}</div>
          </Field>
          <Field label="Tailles" hint="Aucune sélectionnée = toutes les tailles accessibles.">
            <div className="flex gap-1.5 flex-wrap">{accessibleSizes(s).map(z => <Pill key={z} active={r.sizes.includes(z)} onClick={() => set({ sizes: toggle<ClientSize>(r.sizes, z) })}>{SIZE_INFO[z].label}</Pill>)}</div>
          </Field>
        </>
      )}
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Territoire">
          <div className="flex gap-1.5 flex-wrap">{TERRITORIES.filter(([id]) => id !== 'international' || s.internationalUnlocked).map(([id, label]) => <Pill key={id} active={r.territory === id} onClick={() => set({ territory: id })}>{label}</Pill>)}</div>
        </Field>
        <Field label="Besoins recherchés">
          <div className="flex gap-1.5 flex-wrap">
            <Pill active={r.needFocus === 'capacité'} onClick={() => set({ needFocus: 'capacité' })}>Selon les équipes disponibles</Pill>
            <Pill active={r.needFocus === 'tous'} onClick={() => set({ needFocus: 'tous' })}>Tous</Pill>
          </div>
        </Field>
        <Field label="Qualité des fichiers">
          <div className="flex gap-1.5 flex-wrap">{(['auto', 'standard', 'qualifié', 'premium'] as const).map(q => <Pill key={q} active={r.quality === q} onClick={() => set({ quality: q })}>{q === 'auto' ? 'Auto' : q}</Pill>)}</div>
        </Field>
      </div>
      {r.campaignBudget > 0 && (
        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600 mt-1 space-y-0.5">
          {running.map(c => <div key={c.id}>▶ En cours : <b>{c.name.replace('Ciblage ', '')}</b> ({c.prospectsFound} prospects, jusqu'au {shortDate(c.endDay)})</div>)}
          {plan.plans.map(p => <div key={p.sector + p.size}>➜ Prochaine : <b>{segmentLabel(p.sector, p.size)}</b>{p.needType !== 'tous' ? ` · ${p.needType}` : ''} · {p.quality} — {p.why}</div>)}
          {plan.blocked && <div className="text-amber-700">⏸ En attente : {plan.blocked}.</div>}
        </div>
      )}
      <p className="text-[11px] text-slate-500 mt-2">En automatique, le responsable mesure pour chaque segment (secteur × taille) la marge signée par euro de prospection et réinvestit là où elle est la plus forte, en testant régulièrement les segments peu explorés. « Selon les équipes disponibles » oriente vers les besoins qui occupent les métiers les moins chargés. Qualité auto : fichiers premium quand les commerciaux n'arrivent plus à contacter tous les prospects. Pas de nouvelle campagne si la file de prospects à contacter dépasse 6 fois la capacité de l'équipe.</p>
    </div>
  );
}

function FinRules({ s, set }: { s: GameState; set: (p: any) => void }) {
  const r = s.delegation.finance;
  return (
    <>
      <Field label={`Relancer les factures ${r.remindAfter} jours après l'échéance (puis chaque semaine)`}><Slider value={r.remindAfter} onChange={v => set({ remindAfter: v })} min={1} max={30} /></Field>
      <Check label="Confier les impayés à un organisme de recouvrement" value={r.autoCollect} onChange={v => set({ autoCollect: v })} />
      {r.autoCollect && <Field label={`Recouvrement ${r.collectAfter} jours après l'échéance`}><Slider value={r.collectAfter} onChange={v => set({ collectAfter: v })} min={30} max={120} step={5} /></Field>}
    </>
  );
}

export function DelegationSummary({ s }: { s: GameState }) {
  const open = useGame(st => st.open);
  const views: Record<DelegDept, [string, string]> = { operations: ['operations', 'délégation'], rh: ['rh', 'délégation'], commercial: ['commercial', 'délégation'], finance: ['finance', 'délégation'] };
  return (
    <Card title="Délégation aux responsables">
      <div className="space-y-2">
        {(Object.keys(DELEG_INFO) as DelegDept[]).map(d => {
          const st = delegationStatus(s, d);
          return (
            <button key={d} onClick={() => open(views[d][0] as any, views[d][1])} className="w-full flex items-center gap-2 text-left text-sm p-2 rounded-lg border border-slate-200 bg-white hover:border-indigo-300">
              <span className="flex-1"><b>{DELEG_INFO[d].label}</b><span className="block text-[11px] text-slate-500 truncate">{st.reason}</span></span>
              <Badge color={st.active ? 'green' : s.delegation[d].enabled ? 'amber' : 'slate'}>{st.active ? 'active' : s.delegation[d].enabled ? 'en pause' : 'manuel'}</Badge>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function SocialRules({ s, set }: { s: GameState; set: (p: any) => void }) {
  const p = s.delegation.rh.social;
  const setP = (patch: Partial<typeof p>) => set({ social: { ...p, ...patch } });
  const c = socialClimate(s);
  return (
    <div className="border-t border-slate-200 pt-3 mt-1">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-semibold text-slate-700">Politique sociale</span>
        <Check label="Confier au responsable RH" value={p.enabled} onChange={v => setP({ enabled: v })} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
        <MiniStat label="Satisfaction moyenne" value={`${Math.round(c.satisfaction)}/100`} tone={c.satisfaction < 50 ? 'bad' : c.satisfaction < 62 ? 'warn' : 'good'} />
        <MiniStat label="Prêts à partir (< 40)" value={c.atRisk} tone={c.atRisk ? 'bad' : 'good'} />
        <MiniStat label="Sous-payés (> 8 %)" value={c.underpaid} tone={c.underpaid ? 'warn' : 'good'} />
        <MiniStat label="Sans augmentation > 1 an" value={c.noRaise} tone={c.noRaise ? 'warn' : 'good'} />
      </div>
      {p.enabled && (
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={`Enveloppe d'augmentations : ${p.raiseBudgetPct} % de la masse salariale par an`} hint={`${eur(c.budget, true)} cette année, ${eur(c.spent, true)} engagés. Promotions comprises.`}>
            <Slider value={p.raiseBudgetPct} onChange={v => setP({ raiseBudgetPct: v })} min={0} max={10} step={0.5} />
          </Field>
          <Field label={`Augmentation maximale : ${p.maxRaisePct} % par personne`}><Slider value={p.maxRaisePct} onChange={v => setP({ maxRaisePct: v })} min={2} max={20} /></Field>
          <Field label={`Qualité de vie : ${eur(p.wellbeingPerHead)} par salarié et par mois`} hint={`Soit ${eur(p.wellbeingPerHead * c.headcount, true)}/mois. Effet maximal vers 100 €. 0 = budget laissé tel quel.`}>
            <Slider value={p.wellbeingPerHead} onChange={v => setP({ wellbeingPerHead: v })} min={0} max={150} step={10} />
          </Field>
          <Field label={`Contre-proposition aux démissions : jusqu'à +${p.counterMaxPct} %`} hint="Seulement pour les éléments clés : responsables, seniors et experts, tiers le plus compétent du métier.">
            <Slider value={p.counterMaxPct} onChange={v => setP({ counterMaxPct: v })} min={5} max={25} />
          </Field>
          <Check label="Promouvoir dès que la compétence le permet" value={p.autoPromote} onChange={v => setP({ autoPromote: v })} />
          <Check label="Entretiens annuels" value={p.reviews} onChange={v => setP({ reviews: v })} />
          <Check label="Traiter les démissions sans me solliciter" value={p.counterOffers} onChange={v => setP({ counterOffers: v })} />
          <Check label="Prime collective si le moral passe sous 45 (au plus 2 fois par an)" value={p.moraleBonus} onChange={v => setP({ moraleBonus: v })} />
        </div>
      )}
      {p.enabled && (
        <div className="border-t border-slate-100 pt-3 mt-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-slate-700">Plan de formation</span>
            <Check label="Inscrire les salariés automatiquement" value={p.training} onChange={v => setP({ training: v })} />
          </div>
          <div className="grid grid-cols-3 gap-2 mb-3">
            <MiniStat label="À former" value={c.trainable} tone={c.trainable > c.headcount * 0.3 ? 'warn' : 'good'} />
            <MiniStat label="En formation" value={c.inTraining} tone="good" />
            <MiniStat label="Budget consommé" value={`${eur(c.trainingSpent, true)} / ${eur(c.trainingBudget, true)}`} tone={c.trainingSpent >= c.trainingBudget * 0.95 ? 'warn' : 'good'} />
          </div>
          {p.training && (
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={`Budget formation : ${p.trainingBudgetPct} % de la masse salariale par an`} hint="Repère légal et usuel : 1 à 2 %. Séparé de l'enveloppe d'augmentations.">
                <Slider value={p.trainingBudgetPct} onChange={v => setP({ trainingBudgetPct: v })} min={0} max={5} step={0.25} />
              </Field>
              <Field label={`Absents simultanés : ${p.trainingMaxAbsentPct} % de l'effectif au plus`} hint="Personne n'est envoyé en formation s'il travaille sur un projet en retard ou s'il est épuisé.">
                <Slider value={p.trainingMaxAbsentPct} onChange={v => setP({ trainingMaxAbsentPct: v })} min={2} max={20} />
              </Field>
            </div>
          )}
          <p className="text-[11px] text-slate-500 mt-2">Priorités : management pour les responsables et futurs responsables, puis certifications et expertises pour les salariés proches d'une promotion, puis outils numériques et juniors.</p>
        </div>
      )}
      <p className="text-[11px] text-slate-500 mt-2">Chaque jour, le responsable RH traite d'abord les salariés prêts à partir et sous-payés, puis les promotions, les révisions annuelles (personne ne reste plus d'un an sans augmentation) et les entretiens. Il ne dépasse jamais l'enveloppe annuelle.</p>
    </div>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string | number; tone: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-2 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={cx('text-sm font-semibold tabular-nums', tone === 'bad' ? 'text-rose-600' : tone === 'warn' ? 'text-amber-700' : 'text-emerald-700')}>{value}</div>
    </div>
  );
}
