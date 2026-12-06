// Groupe : agences (locaux, direction, équipes), organigramme et comptes par entité.
import { useState, type ReactNode } from 'react';
import type { Employee, GameState, Level, RecruitCampaign, Site } from '../../engine/types';
import { eur, shortDate } from '../../engine/core';
import { ALL_ROLES, roleName } from '../../engine/data/sectors';
import { CHANNELS, LEVEL_INFO } from '../../engine/data/world';
import { DESK_COST } from '../../engine/data/premises';
import {
  SITE_FORMATS, addSiteDesks, appointDirector, director, enlargeSite, entityRanking, entityReport, groupAlerts, removeDirector, setSitePolicy,
  siteComfortCost, siteNeeds, siteStaff, upgradeSiteComfort,
} from '../../engine/systems/agencies';
import {
  SUB_STRATEGIES, appointSubCeo, buyMinority, ceoCandidates, injectCapital, removeSubCeo, sellStake, setSubPolicy, subGrowth, subValue, upstreamCash,
} from '../../engine/systems/subsidiaries';
import { sellSubsidiary } from '../../engine/systems/strategy';
import { SECTOR_MAP } from '../../engine/data/sectors';
import type { SubStrategy, Subsidiary } from '../../engine/types';
import { closeAgency } from '../../engine/systems/strategy';
import { useGame, run } from '../../store/gameStore';
import { Avatar, Badge, Button, Card, Empty, Field, NumberInput, Pill, Progress, Select, Slider, Stat, Table, Tabs, cx } from '../components/ui';
import { useS } from './shared';

type Tab = 'pilotage' | 'agences' | 'filiales' | 'organigramme' | 'comptes';

export function Group() {
  const s = useS();
  const [tab, setTab] = useState<Tab>(s.sites.length || s.subsidiaries.length ? 'pilotage' : 'organigramme');
  const alerts = groupAlerts(s).filter(a => a.level !== 'info').length;
  return (
    <div>
      <div className="flex items-start gap-4 mb-4">
        <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-2xl shadow-sm">🏛️</div>
        <div><h2 className="text-xl font-semibold">Groupe & agences</h2><p className="text-sm text-slate-500 max-w-2xl">Vos établissements, leurs directeurs et leurs équipes, la hiérarchie de l'entreprise et les comptes de chaque entité. Les agences s'ouvrent dans Stratégie.</p></div>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'pilotage', label: 'Pilotage', count: alerts || undefined }, { id: 'agences', label: 'Agences', count: s.sites.length }, { id: 'filiales', label: 'Filiales', count: s.subsidiaries.length }, { id: 'organigramme', label: 'Organigramme' }, { id: 'comptes', label: 'Comptes par entité' }]} />
      <div className="mt-4">
        {tab === 'pilotage' && <Pilotage s={s} go={setTab} />}
        {tab === 'agences' && <Agencies s={s} />}
        {tab === 'filiales' && <Subsidiaries s={s} />}
        {tab === 'organigramme' && <OrgChart s={s} />}
        {tab === 'comptes' && <Accounts s={s} />}
      </div>
    </div>
  );
}

// ── Agences ──
function Agencies({ s }: { s: GameState }) {
  const open = useGame(st => st.open);
  if (!s.sites.length) return <Empty icon="🏙️" title="Aucune agence" text="Ouvrez une agence dans une autre région (ou à l'étranger) depuis Stratégie : elle apporte des postes, une présence locale auprès des clients de la région et pourra avoir son propre directeur." action={<Button variant="primary" onClick={() => open('strategie')}>Aller à Stratégie</Button>} />;
  const rep = entityReport(s, 12);
  return <div className="space-y-4">{s.sites.map(site => <AgencyCard key={site.id} s={s} site={site} row={rep.rows.find(r => r.key === site.id)} />)}</div>;
}

function AgencyCard({ s, site, row }: { s: GameState; site: Site; row?: ReturnType<typeof entityReport>['rows'][number] }) {
  const push = useGame(st => st.pushModal);
  const [n, setN] = useState(2);
  const [pick, setPick] = useState('');
  const fmt = SITE_FORMATS[site.format];
  const staff = siteStaff(s, site.id);
  const d = director(s, site);
  const needs = siteNeeds(s, site);
  const projects = s.projects.filter(p => p.siteId === site.id && !['livré', 'annulé', 'terminé'].includes(p.status)).length;
  const eligible = s.employees.filter(e => !e.isFounder && !e.isHead && e.level !== 'junior' && (!s.sites.some(x => x.directorId === e.id) || site.directorId === e.id))
    .sort((a, b) => Number(b.siteId === site.id) - Number(a.siteId === site.id) || Number(!!b.managerTrained) - Number(!!a.managerTrained) || b.skill - a.skill);
  const p = site.policy;
  const set = (patch: Partial<Site['policy']>) => run(st => setSitePolicy(st, site.id, patch));
  const next = fmt.next ? SITE_FORMATS[fmt.next] : null;
  return (
    <Card title={<span className="flex items-center gap-2">📍 Agence de {site.city} <Badge color="indigo">{fmt.label}</Badge>{site.international && <Badge color="amber">🌍 International</Badge>}<span className="text-xs font-normal text-slate-400">ouverte le {shortDate(site.openedDay)} · {site.region}</span></span>}
      action={<Button size="sm" variant="ghost" onClick={() => push({ type: 'confirm', title: 'Fermer l\'agence', text: `Fermer l'agence de ${site.city} ? 3 mois de loyer de préavis ; ses ${staff.length} salariés sont rattachés au siège.`, onConfirm: () => run(st => closeAgency(st, site.id), { confirmed: true }) })}>Fermer</Button>}>
      <div className="grid grid-cols-2 md:grid-cols-6 gap-2 mb-3">
        <Stat label="Effectif" value={`${staff.length}/${site.desks}`} tone={staff.length > site.desks ? 'bad' : undefined} sub={`max ${fmt.maxDesks} postes`} />
        <Stat label="Confort" value={`${site.comfort}/5`} />
        <Stat label="Loyer" value={eur(site.rent, true)} sub="par mois" />
        <Stat label="Projets en cours" value={projects} />
        <Stat label="CA 12 mois" value={eur(row?.revenue ?? 0, true)} />
        <Stat label="Contribution 12 mois" value={eur(row?.result ?? 0, true)} tone={(row?.result ?? 0) >= 0 ? 'good' : 'bad'} sub={row?.revenue ? `${Math.round(row.margin * 100)} % du CA` : 'pas encore de CA'} />
      </div>
      <div className="grid lg:grid-cols-3 gap-4 [&>*]:min-w-0">
        {/* Direction */}
        <div>
          <div className="text-sm font-semibold text-slate-700 mb-2">Direction</div>
          {d ? (
            <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-2.5">
              <Avatar name={`${d.firstName} ${d.lastName}`} size={36} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium">{d.firstName} {d.lastName}</div>
                <div className="text-[11px] text-slate-500">{roleName(d.role)} · {LEVEL_INFO[d.level].label} · compétence {d.skill}{d.managerTrained ? ' · formé·e au management' : ''}</div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => run(st => removeDirector(st, site.id))}>Retirer</Button>
            </div>
          ) : <div className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2 mb-2">Pas de directeur : l'équipe locale est moins motivée (−3 satisfaction) et personne ne recrute pour l'agence.</div>}
          <div className="flex gap-2 mt-2">
            <Select className="flex-1" value={pick} onChange={setPick} options={[{ value: '', label: d ? 'Changer de directeur…' : 'Choisir un directeur…' }, ...eligible.map(e => ({ value: e.id, label: `${e.firstName} ${e.lastName} — ${roleName(e.role)}, ${LEVEL_INFO[e.level].label}, ${e.skill}${e.managerTrained ? ' 🎓' : ''}${e.siteId === site.id ? ' (sur place)' : ''}` }))]} />
            <Button variant="primary" disabled={!pick} onClick={() => run(st => appointDirector(st, site.id, pick), { onOk: () => setPick('') })}>Nommer</Button>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Confirmé·e au moins. Un·e chef·fe de projet ou commercial·e formé·e au management fait un bon directeur : il recrute plus vite et motive mieux.</p>
          <div className="text-sm font-semibold text-slate-700 mt-4 mb-2">Politique de l'agence</div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.recruit} onChange={e => set({ recruit: e.target.checked })} />Le directeur recrute son équipe selon la charge</label>
          {p.recruit && (
            <div className="space-y-2 mt-2">
              <Field label={`Embaucher au-delà de ${p.loadMax} % de charge`}><Slider value={p.loadMax} onChange={v => set({ loadMax: v })} min={60} max={110} step={5} /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Niveau"><Select value={p.level} onChange={v => set({ level: v as Level })} options={(Object.keys(LEVEL_INFO) as Level[]).map(l => ({ value: l, label: LEVEL_INFO[l].label }))} /></Field>
                <Field label="Canal"><Select value={p.channel} onChange={v => set({ channel: v as RecruitCampaign['channel'] })} options={(Object.keys(CHANNELS) as RecruitCampaign['channel'][]).map(c => ({ value: c, label: CHANNELS[c].label }))} /></Field>
              </div>
              {s.internationalUnlocked && <div className="flex gap-1.5"><Pill active={!p.international} onClick={() => set({ international: false })}>Vivier national</Pill><Pill active={p.international} onClick={() => set({ international: true })}>🌍 International</Pill></div>}
            </div>
          )}
        </div>
        {/* Équipe et charge */}
        <div>
          <div className="text-sm font-semibold text-slate-700 mb-2">Équipe locale & plan de charge</div>
          {needs.length ? (
            <Table head={['Métier', 'Équipe', 'Besoin', 'Charge']}>
              {needs.map(x => (
                <tr key={x.role}>
                  <td className="py-1 px-2 text-xs">{ALL_ROLES[x.role]?.icon} {x.name}</td>
                  <td className="px-2 tabular-nums text-xs">{x.staff}{x.arriving ? <span className="text-slate-400"> +{x.arriving}</span> : null}{x.offers ? <span className="text-indigo-500"> ({x.offers} offre{x.offers > 1 ? 's' : ''})</span> : null}</td>
                  <td className={cx('px-2 tabular-nums text-xs', x.needed > x.staff + x.arriving + x.offers && 'text-amber-700 font-medium')}>{x.needed}</td>
                  <td className="px-2"><div className="w-16"><Progress value={Math.min(1, x.load)} color={x.load > 1 ? 'red' : x.load > 0.85 ? 'amber' : 'green'} /></div></td>
                </tr>
              ))}
            </Table>
          ) : <div className="text-xs text-slate-500">Aucun projet rattaché pour l'instant. Les clients de la région {site.international ? 'à l\'étranger' : site.region} sont rattachés à cette agence quand ils signent.</div>}
          <div className="flex flex-wrap gap-1 mt-2">
            {staff.filter(e => e.id !== d?.id).slice(0, 24).map(e => <span key={e.id} className="text-[11px] bg-slate-100 rounded px-1.5 py-0.5">{ALL_ROLES[e.role]?.icon} {e.firstName}</span>)}
            {staff.length > 25 && <span className="text-[11px] text-slate-400">+{staff.length - 25}</span>}
          </div>
          <p className="text-[11px] text-slate-500 mt-2">Les projets des clients de la région sont staffés en priorité avec l'équipe locale. Un salarié change d'établissement depuis sa fiche.</p>
        </div>
        {/* Locaux */}
        <div>
          <div className="text-sm font-semibold text-slate-700 mb-2">Locaux</div>
          <div className="text-xs text-slate-600 mb-1">{site.desks} postes équipés · {fmt.maxDesks} au plus</div>
          <Progress value={site.desks / fmt.maxDesks} />
          {site.desks < fmt.maxDesks && (
            <>
              <div className="mt-2 text-xs text-slate-600">Ajouter {Math.min(n, fmt.maxDesks - site.desks)} poste(s) — {eur(Math.min(n, fmt.maxDesks - site.desks) * DESK_COST * (1 + (s.it.equipment - 1) * 0.15))}</div>
              <Slider value={Math.min(n, fmt.maxDesks - site.desks)} onChange={setN} min={1} max={Math.max(1, fmt.maxDesks - site.desks)} />
              <Button className="mt-1 w-full" onClick={() => run(st => addSiteDesks(st, site.id, Math.min(n, fmt.maxDesks - site.desks)))}>Ajouter des postes</Button>
            </>
          )}
          <Button className="mt-2 w-full" disabled={site.comfort >= 5} onClick={() => run(st => upgradeSiteComfort(st, site.id))}>{site.comfort >= 5 ? 'Confort maximal ✓' : `Améliorer le confort (${eur(siteComfortCost(site), true)})`}</Button>
          {next && <Button className="mt-2 w-full" onClick={() => push({ type: 'confirm', title: 'Agrandir l\'agence', text: `Passer en ${next.label.toLowerCase()} : jusqu'à ${next.maxDesks} postes, loyer ${eur(next.rent * (site.international ? 1.6 : 1) * s.market.costIndex, true)}/mois, travaux ${eur(next.upgradeCost * (site.international ? 1.4 : 1), true)}.`, onConfirm: () => run(st => enlargeSite(st, site.id), { confirmed: true }) })}>Agrandir : {next.label.toLowerCase()} ({next.maxDesks} postes)</Button>}
          <div className="text-sm font-semibold text-slate-700 mt-4 mb-1">Journal</div>
          {site.log.length ? site.log.slice(0, 6).map((l, i) => <div key={i} className="text-[11px] text-slate-600 py-0.5"><span className="text-slate-400">{shortDate(l.day)}</span> {l.text}</div>) : <div className="text-[11px] text-slate-400">Rien pour l'instant.</div>}
        </div>
      </div>
    </Card>
  );
}

// ── Organigramme ──
const DEPTS: { id: string; label: string; role: string }[] = [
  { id: 'operations', label: 'Opérations', role: 'pm' }, { id: 'commercial', label: 'Commercial', role: 'sales' },
  { id: 'rh', label: 'Ressources humaines', role: 'hr' }, { id: 'finance', label: 'Finance', role: 'finance' },
];

function Person({ e, title, big }: { e: Employee; title?: string; big?: boolean }) {
  const open = useGame(st => st.pushModal);
  return (
    <button onClick={() => open({ type: 'employee', id: e.id })} className={cx('flex items-center gap-2 text-left rounded-lg border bg-white hover:border-indigo-300', big ? 'p-2.5 border-indigo-200' : 'p-1.5 border-slate-200')}>
      <Avatar name={`${e.firstName} ${e.lastName}`} size={big ? 34 : 24} />
      <div className="min-w-0"><div className={cx('font-medium truncate', big ? 'text-sm' : 'text-xs')}>{e.firstName} {e.lastName}</div><div className="text-[10px] text-slate-500 truncate">{title ?? `${roleName(e.role)} · ${LEVEL_INFO[e.level].label}`}</div></div>
    </button>
  );
}

function Team({ people, max = 12 }: { people: Employee[]; max?: number }) {
  const [all, setAll] = useState(false);
  const list = all ? people : people.slice(0, max);
  return (
    <div className="grid gap-1 mt-1.5 pl-3 border-l-2 border-slate-200">
      {list.map(e => <Person key={e.id} e={e} />)}
      {people.length > max && <button className="text-[11px] text-indigo-600 text-left" onClick={() => setAll(!all)}>{all ? 'Réduire' : `+${people.length - max} autres`}</button>}
      {!people.length && <div className="text-[11px] text-slate-400">—</div>}
    </div>
  );
}

export function OrgChart({ s }: { s: GameState }) {
  const ceo = s.employees.find(e => e.isFounder);
  const hq = siteStaff(s, null).filter(e => !e.isFounder);
  const production = hq.filter(e => ALL_ROLES[e.role]?.production);
  const byRole = (people: Employee[]) => Object.entries(people.reduce<Record<string, Employee[]>>((a, e) => { (a[e.role] ??= []).push(e); return a; }, {}));
  const box = (title: ReactNode, children: ReactNode, tone = 'bg-white') => <div className={cx('rounded-xl border border-slate-200 p-3', tone)}><div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{title}</div>{children}</div>;
  return (
    <div>
      <div className="flex justify-center mb-3">{ceo && <Person e={ceo} big title={`Dirigeant·e · ${s.company.name}`} />}</div>
      <div className="text-center text-[11px] text-slate-400 mb-3">↓ rendent compte au dirigeant : les responsables de département du siège et les directeurs d'agence</div>
      {box(`Siège — ${s.company.city} (${hq.length + (ceo ? 1 : 0)})`, (
        <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-3">
          {DEPTS.map(dp => {
            const head = hq.find(e => e.isHead && ALL_ROLES[e.role]?.dept === dp.id);
            const team = hq.filter(e => ALL_ROLES[e.role]?.dept === dp.id && e !== head);
            return (
              <div key={dp.id}>
                <div className="text-xs font-semibold mb-1">{dp.label}</div>
                {head ? <Person e={head} big title={`Responsable · ${roleName(head.role)}`} /> : <div className="text-[11px] text-amber-700 bg-amber-50 rounded p-1.5">Pas de responsable</div>}
                <Team people={team} />
              </div>
            );
          })}
          <div>
            <div className="text-xs font-semibold mb-1">Production <span className="font-normal text-slate-400">(pilotée par les Opérations)</span></div>
            {byRole(production).map(([role, people]) => <div key={role} className="mb-2"><div className="text-[11px] text-slate-500">{ALL_ROLES[role]?.icon} {roleName(role)} · {people.length}</div><Team people={people} max={4} /></div>)}
            {!production.length && <div className="text-[11px] text-slate-400">—</div>}
          </div>
        </div>
      ), 'bg-slate-50')}
      {s.sites.length > 0 && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
          {s.sites.map(site => {
            const d = director(s, site);
            const team = siteStaff(s, site.id).filter(e => e.id !== d?.id);
            return <div key={site.id}>{box(`Agence de ${site.city} (${team.length + (d ? 1 : 0)})`, (
              <>
                {d ? <Person e={d} big title={`Directeur·rice d'agence · ${roleName(d.role)}`} /> : <div className="text-[11px] text-amber-700 bg-amber-50 rounded p-1.5">Direction vacante</div>}
                {byRole(team).map(([role, people]) => <div key={role} className="mt-2"><div className="text-[11px] text-slate-500">{ALL_ROLES[role]?.icon} {roleName(role)} · {people.length}</div><Team people={people} max={4} /></div>)}
                {!team.length && <div className="text-[11px] text-slate-400 mt-2">Aucun salarié sur place.</div>}
              </>
            ))}</div>;
          })}
        </div>
      )}
    </div>
  );
}

// ── Comptes par entité ──
function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="text-[10px] text-slate-300">—</span>;
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 70},${22 - ((v - min) / (max - min || 1)) * 20}`).join(' ');
  return <svg width="72" height="24" className="text-indigo-500"><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>;
}

export function Accounts({ s }: { s: GameState }) {
  const [n, setN] = useState(12);
  const rep = entityReport(s, n);
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <span className="text-sm text-slate-600">Période :</span>
        {[1, 3, 12].map(k => <Pill key={k} active={n === k} onClick={() => setN(k)}>{k === 1 ? 'dernier mois' : `${k} derniers mois`}</Pill>)}
        <span className="text-xs text-slate-400 ml-2">{rep.months} mois clos disponibles</span>
      </div>
      <Card>
        <Table head={['Entité', 'Effectif', 'CA', 'Salaires chargés', 'Mises à disposition', 'Loyers', 'Achats & sous-traitance', 'Frais de structure', 'Résultat', 'Marge', 'Tendance CA']}>
          {rep.rows.map(r => (
            <tr key={r.key} className={r.kind === 'filiale' ? 'bg-slate-50/60' : undefined}>
              <td className="py-1.5 px-2 text-sm whitespace-nowrap">{r.kind === 'siège' ? '🏢' : r.kind === 'agence' ? '📍' : '🏗️'} {r.name}{r.ownership !== undefined && r.ownership < 1 && <span className="text-[10px] text-slate-400"> ({Math.round(r.ownership * 100)} %)</span>}</td>
              <td className="px-2 tabular-nums">{r.headcount}</td>
              <td className="px-2 tabular-nums">{eur(r.revenue, true)}</td>
              <td className="px-2 tabular-nums text-slate-600">{r.kind === 'filiale' ? '—' : eur(r.salaries, true)}</td>
              <td className="px-2 tabular-nums text-slate-600">{r.kind === 'filiale' || !Math.round(r.transfer) ? '—' : `${r.transfer > 0 ? '+' : '−'}${eur(Math.abs(r.transfer), true)}`}</td>
              <td className="px-2 tabular-nums text-slate-600">{r.kind === 'filiale' ? '—' : eur(r.rent, true)}</td>
              <td className="px-2 tabular-nums text-slate-600">{r.kind === 'filiale' ? '—' : eur(r.purchases, true)}</td>
              <td className="px-2 tabular-nums text-slate-600">{r.kind === 'siège' ? eur(r.overhead, true) : '—'}</td>
              <td className={cx('px-2 tabular-nums font-medium', r.result >= 0 ? 'text-emerald-700' : 'text-red-600')}>{eur(r.result, true)}</td>
              <td className="px-2 tabular-nums text-xs">{r.revenue ? pct(r.margin) : '—'}</td>
              <td className="px-2"><Spark values={r.series.map(x => x.revenue)} /></td>
            </tr>
          ))}
          <tr className="border-t-2 border-slate-200 font-semibold">
            <td className="py-1.5 px-2">Groupe (consolidé, quote-part des filiales)</td><td className="px-2 tabular-nums">{rep.rows.reduce((a, r) => a + r.headcount, 0)}</td>
            <td className="px-2 tabular-nums">{eur(rep.total.revenue, true)}</td><td colSpan={5} />
            <td className={cx('px-2 tabular-nums', rep.total.result >= 0 ? 'text-emerald-700' : 'text-red-600')}>{eur(rep.total.result, true)}</td><td colSpan={2} />
          </tr>
        </Table>
        <p className="text-[11px] text-slate-500 mt-2">Agences : contribution directe (CA des projets rattachés − salaires chargés, loyer et achats de l'agence). Quand un salarié travaille sur un projet d'un autre établissement, son coût est refacturé à cet établissement (« mises à disposition » : + coût reçu, − coût refacturé). Le siège porte en plus les frais de structure du groupe (marketing, informatique, énergie, logiciels, taxes, prospection, recrutement…). Filiales : résultat d'exploitation mensuel, à 100 %. Historique par entité disponible à partir de cette version.</p>
      </Card>
    </div>
  );
}

// ── Pilotage du groupe ──
const pctFmt = (v: number) => `${v >= 0 ? '' : '−'}${Math.abs(Math.round(v * 100))} %`;
const KIND_ICON = { siège: '🏢', agence: '📍', filiale: '🏗️' } as const;

export function Pilotage({ s, go }: { s: GameState; go: (t: Tab) => void }) {
  const alerts = groupAlerts(s);
  const rank = entityRanking(s);
  if (!s.sites.length && !s.subsidiaries.length) return <Empty icon="🏛️" title="Un seul établissement" text="Ouvrez une agence ou créez / rachetez une filiale dans Stratégie : vous suivrez ici leurs résultats, leurs alertes et leur classement." />;
  const withRev = rank.filter(r => r.revenue > 0);
  const best = withRev[0];
  const growth = [...withRev].filter(r => r.growth !== null).sort((a, b) => (b.growth ?? 0) - (a.growth ?? 0))[0];
  const worst = withRev.length > 1 ? withRev[withRev.length - 1] : undefined;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Stat label="Meilleure marge (trimestre)" value={best ? `${KIND_ICON[best.kind]} ${best.name}` : '—'} sub={best ? `${pctFmt(best.margin)} · ${eur(best.result, true)}` : 'pas encore de trimestre clos'} tone="good" />
        <Stat label="Plus forte croissance" value={growth ? `${KIND_ICON[growth.kind]} ${growth.name}` : '—'} sub={growth?.growth != null ? `CA ${growth.growth >= 0 ? '+' : ''}${pctFmt(growth.growth)} vs trimestre précédent` : 'il faut 6 mois clos'} />
        <Stat label="À surveiller" value={worst ? `${KIND_ICON[worst.kind]} ${worst.name}` : '—'} sub={worst ? `${pctFmt(worst.margin)} · ${eur(worst.result, true)}` : '—'} tone={worst && worst.result < 0 ? 'bad' : undefined} />
      </div>
      <Card title={`Alertes du groupe${alerts.length ? ` (${alerts.length})` : ''}`}>
        {alerts.length ? (
          <div className="space-y-1.5">
            {alerts.map(a => (
              <button key={a.key} onClick={() => go(a.key.startsWith('sub') ? 'filiales' : 'agences')} className={cx('w-full text-left text-sm rounded-lg px-3 py-2 flex gap-2', a.level === 'danger' ? 'bg-rose-50 text-rose-800' : a.level === 'alerte' ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-600')}>
                <span>{a.level === 'info' ? 'ℹ️' : '⚠️'}</span><span className="flex-1">{a.text}</span><span className="text-xs opacity-60">→</span>
              </button>
            ))}
          </div>
        ) : <div className="text-sm text-emerald-700">✅ Aucune alerte : toutes les entités tournent.</div>}
        <p className="text-[11px] text-slate-500 mt-2">Les nouvelles alertes (perte 3 mois de suite, agence sans directeur ou pleine) sont aussi notifiées à la clôture du mois.</p>
      </Card>
      <Card title="Classement des entités — dernier trimestre clos">
        <Table head={['Entité', 'CA', 'Croissance', 'Résultat', 'Marge', 'CA / pers. / an', 'Effectif']}>
          {rank.map((r, i) => (
            <tr key={r.key}>
              <td className="py-1.5 px-2 whitespace-nowrap text-sm"><span className="text-slate-400 tabular-nums mr-1">{i < 3 && r.revenue > 0 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}.`}</span>{KIND_ICON[r.kind]} {r.name}</td>
              <td className="px-2 tabular-nums">{eur(r.revenue, true)}</td>
              <td className={cx('px-2 tabular-nums text-xs', r.growth == null ? 'text-slate-400' : r.growth >= 0 ? 'text-emerald-700' : 'text-rose-600')}>{r.growth == null ? '—' : `${r.growth >= 0 ? '+' : ''}${pctFmt(r.growth)}`}</td>
              <td className={cx('px-2 tabular-nums font-medium', r.result >= 0 ? 'text-emerald-700' : 'text-rose-600')}>{eur(r.result, true)}</td>
              <td className="px-2 tabular-nums text-xs">{r.revenue ? pctFmt(r.margin) : '—'}</td>
              <td className="px-2 tabular-nums text-xs">{r.revenuePerHead ? eur(r.revenuePerHead, true) : '—'}</td>
              <td className="px-2 tabular-nums">{r.headcount}</td>
            </tr>
          ))}
        </Table>
        <p className="text-[11px] text-slate-500 mt-2">Classement par marge. Siège : après frais de structure du groupe ; agences : contribution directe ; filiales : résultat (dirigeant compris), à 100 %. Croissance : CA des 3 derniers mois clos comparé aux 3 précédents.</p>
      </Card>
    </div>
  );
}

// ── Filiales ──
function Subsidiaries({ s }: { s: GameState }) {
  const open = useGame(st => st.open);
  if (!s.subsidiaries.length) return <Empty icon="🏗️" title="Aucune filiale" text="Créez une filiale ou rachetez une entreprise depuis Stratégie : vous pourrez ensuite nommer son dirigeant, fixer sa stratégie et décider de ce qu'elle remonte au groupe." action={<Button variant="primary" onClick={() => open('strategie')}>Aller à Stratégie</Button>} />;
  return <div className="space-y-4">{s.subsidiaries.map(sub => <SubsidiaryCard key={sub.id} s={s} sub={sub} />)}</div>;
}

function SubsidiaryCard({ s, sub }: { s: GameState; sub: Subsidiary }) {
  const push = useGame(st => st.pushModal);
  const [cand, setCand] = useState('');
  const [amount, setAmount] = useState(100000);
  const [stake, setStake] = useState(10);
  const h = sub.history ?? [];
  const last = h.at(-1);
  const strat = sub.strategy ?? 'équilibre';
  const value = subValue(sub);
  const cands = ceoCandidates(s, sub);
  const maxStake = Math.max(0, Math.floor((sub.ownership - 0.51) * 100 + 1e-6));
  const payout = sub.payoutPct ?? 100;
  return (
    <Card title={<span className="flex items-center gap-2 flex-wrap">🏗️ {sub.name} <Badge>{SECTOR_MAP[sub.sector].short}</Badge>{sub.ownership < 1 && <Badge color="amber">{Math.round(sub.ownership * 100)} % détenus</Badge>}</span>}
      action={<Button size="sm" variant="ghost" onClick={() => push({ type: 'confirm', title: 'Cession', text: `Céder ${sub.name} ? Valeur estimée ${eur(value * sub.ownership, true)} (le prix final varie de −15 % à +10 %).`, onConfirm: () => run(st => sellSubsidiary(st, sub.id), { confirmed: true }) })}>Céder</Button>}>
      <div className="grid grid-cols-2 md:grid-cols-6 gap-2 mb-3">
        <Stat label="CA du mois" value={eur(last?.revenue ?? sub.monthlyRevenue, true)} sub={`${eur(sub.monthlyRevenue * 12, true)}/an`} />
        <Stat label="Résultat du mois" value={eur(last?.profit ?? 0, true)} tone={(last?.profit ?? 0) >= 0 ? 'good' : 'bad'} sub={`marge ${pctFmt(sub.margin)}`} />
        <Stat label="Croissance" value={`${pctFmt(subGrowth(sub))}/an`} sub={`base ${pctFmt(sub.growth)}`} />
        <Stat label="Effectif" value={sub.headcount} />
        <Stat label="Trésorerie" value={eur(sub.cash ?? 0, true)} sub={`dont réserves ${eur(Math.max(0, sub.retained ?? 0), true)}`} />
        <Stat label="Valeur (100 %)" value={eur(value, true)} sub={`part du groupe ${eur(value * sub.ownership, true)}`} />
      </div>
      {h.length > 1 && (
        <div className="flex items-center gap-4 text-[11px] text-slate-500 mb-3">
          <span className="flex items-center gap-1">CA <Spark values={h.map(x => x.revenue)} /></span>
          <span className="flex items-center gap-1">Résultat <Spark values={h.map(x => x.profit)} /></span>
          <span>{h.length} mois d'historique</span>
        </div>
      )}
      <div className="grid lg:grid-cols-3 gap-4 [&>*]:min-w-0">
        <div>
          <div className="text-sm font-semibold text-slate-700 mb-2">Dirigeant</div>
          {sub.ceo ? (
            <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-2.5">
              <Avatar name={sub.ceo.name} size={36} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium">{sub.ceo.name}</div>
                <div className="text-[11px] text-slate-500">compétence {sub.ceo.skill} · profil {SUB_STRATEGIES[sub.ceo.style].label.toLowerCase()} · {eur(sub.ceo.salary, true)}/an{sub.ceo.style === strat ? ' · ✓ aligné sur la stratégie' : ''}</div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => push({ type: 'confirm', title: 'Remplacer le dirigeant', text: `Mettre fin au mandat de ${sub.ceo!.name} ? Indemnités : ${eur(sub.ceo!.salary * 0.5, true)}.`, onConfirm: () => run(st => removeSubCeo(st, sub.id), { confirmed: true }) })}>Retirer</Button>
            </div>
          ) : (
            <>
              <div className="text-xs text-slate-500 mb-2">Pas de dirigeant nommé : la filiale suit sa trajectoire sans impulsion. Un bon dirigeant ajoute de la croissance et de la marge ; aligné sur la stratégie, encore plus.</div>
              <Select value={cand} onChange={setCand} options={[{ value: '', label: 'Choisir un profil…' }, ...cands.map(c => ({ value: c.id, label: `${c.name} — ${c.origin}, compétence ${c.skill}, ${SUB_STRATEGIES[c.style].label.toLowerCase()}, ${eur(c.salary, true)}/an` }))]} />
              <Button className="mt-2 w-full" variant="primary" disabled={!cand} onClick={() => { const c = cands.find(x => x.id === cand); push({ type: 'confirm', title: 'Nommer le dirigeant', text: c?.internal ? `${c.name} quitte le siège pour diriger ${sub.name}.` : `Honoraires du cabinet : ${eur((c?.salary ?? 0) * 0.2, true)}. Son salaire est payé par la filiale.`, onConfirm: () => run(st => appointSubCeo(st, sub.id, cand), { confirmed: true, onOk: () => setCand('') }) }); }}>Nommer</Button>
            </>
          )}
          <div className="text-sm font-semibold text-slate-700 mt-4 mb-2">Stratégie</div>
          <div className="flex gap-1.5 flex-wrap">{(Object.keys(SUB_STRATEGIES) as SubStrategy[]).map(k => <Pill key={k} active={strat === k} onClick={() => run(st => setSubPolicy(st, sub.id, { strategy: k }))}>{SUB_STRATEGIES[k].label}</Pill>)}</div>
          <p className="text-[11px] text-slate-500 mt-1">{SUB_STRATEGIES[strat].desc}</p>
        </div>
        <div>
          <div className="text-sm font-semibold text-slate-700 mb-2">Remontée au groupe</div>
          <Field label={`Dividende mensuel : ${payout} % du résultat`} hint={payout < 100 ? `La filiale garde ${100 - payout} % de ses bénéfices : sa trésorerie finance sa croissance (jusqu'à +5 pts par an).` : 'Tout le bénéfice remonte chaque mois au groupe.'}>
            <Slider value={payout} onChange={v => run(st => setSubPolicy(st, sub.id, { payoutPct: v }))} min={0} max={100} step={10} />
          </Field>
          <Button className="mt-2 w-full" disabled={Math.min((sub.cash ?? 0) - sub.monthlyRevenue, sub.retained ?? 0) < 1000} onClick={() => run(st => upstreamCash(st, sub.id))}>Dividende exceptionnel</Button>
          <p className="text-[11px] text-slate-500 mt-1">Remonte les bénéfices mis en réserve, au-delà d'un mois de CA que la filiale garde. Le capital injecté ne se distribue pas.</p>
        </div>
        <div>
          <div className="text-sm font-semibold text-slate-700 mb-2">Capital</div>
          <Field label="Augmentation de capital" hint="L'argent reste dans la filiale et accélère sa croissance ; s'il y a des minoritaires, la part du groupe augmente.">
            <div className="flex gap-2"><div className="flex-1"><NumberInput value={amount} onChange={v => setAmount(Math.max(0, v))} step={50000} suffix="€" /></div><Button onClick={() => run(st => injectCapital(st, sub.id, amount))}>Injecter</Button></div>
          </Field>
          {maxStake >= 5 && (
            <Field label={`Ouvrir le capital : céder ${Math.min(stake, maxStake)} %`} hint={`≈ ${eur(value * Math.min(stake, maxStake) / 100 * 0.95, true)} (décote de minorité 5 %). Le groupe garde au moins 51 %.`}>
              <div className="flex gap-2 items-center"><div className="flex-1"><Slider value={Math.min(stake, maxStake)} onChange={setStake} min={5} max={maxStake} step={5} /></div><Button onClick={() => push({ type: 'confirm', title: 'Ouvrir le capital', text: `Céder ${Math.min(stake, maxStake)} % de ${sub.name} à un investisseur ?`, onConfirm: () => run(st => sellStake(st, sub.id, Math.min(stake, maxStake) / 100), { confirmed: true }) })}>Céder</Button></div>
            </Field>
          )}
          {sub.ownership < 1 && <Button className="mt-2 w-full" onClick={() => push({ type: 'confirm', title: 'Racheter les minoritaires', text: `Racheter ${Math.round((1 - sub.ownership) * 100)} % de ${sub.name} pour ${eur(value * (1 - sub.ownership) * 1.1, true)} (prime de contrôle 10 %) ?`, onConfirm: () => run(st => buyMinority(st, sub.id), { confirmed: true }) })}>Racheter les minoritaires ({Math.round((1 - sub.ownership) * 100)} %)</Button>}
        </div>
      </div>
    </Card>
  );
}
