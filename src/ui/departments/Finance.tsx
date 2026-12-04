import { metrics } from '../cached';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { GameState, LedgerCategory } from '../../engine/types';
import { eur, formatDate, monthIndex, pct, shortDate } from '../../engine/core';
import { PREMISES_MAP } from '../../engine/data/premises';
import { collectInvoice, loanOffer, maxLoan, monthlyFixedCosts, remindInvoice, repayLoan, takeLoan } from '../../engine/systems/finance';
import { isActive, progress, projectMargin } from '../../engine/systems/projects';
import { can, gateMessage } from '../../engine/systems/progression';
import { costReductionPlan, fundraising } from '../../engine/systems/strategy';
import { useGame, run } from '../../store/gameStore';
import { ActionTile, Badge, Button, Card, Field, KV, NumberInput, Select, Slider, Stat, Table, Tabs, cx, useLimit } from '../components/ui';
import { axisEur, tooltipEur } from './Dashboard';
import { DeptHeader, NewsCard, ProblemsCard, useS } from './shared';
import { DelegationPanel } from './Delegation';

type Tab = 'vue' | 'comptes' | 'factures' | 'financement' | 'rentabilité' | 'prévisions' | 'délégation';
const PIE_COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ef4444', '#0ea5e9', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#64748b', '#84cc16', '#a855f7'];

export function Finance() {
  const s = useS();
  const tab0 = useGame(st => st.tab) as Tab | undefined;
  const [tab, setTab] = useState<Tab>(tab0 && ['vue', 'comptes', 'factures', 'financement', 'rentabilité', 'prévisions', 'délégation'].includes(tab0) ? tab0 : tab0 === 'prêts' as any ? 'financement' : 'vue');
  const m = useMemo(() => metrics(s), [s]);
  const overdue = s.invoices.filter(i => i.status === 'en retard' || i.status === 'impayée');
  return (
    <div>
      <DeptHeader s={s} dept="finance" icon="💶" title="Direction financière" missions="Piloter la trésorerie, les budgets, les financements et la rentabilité. Toute opération a une conséquence réelle sur les comptes." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'vue', label: 'Vue d\'ensemble' }, { id: 'comptes', label: 'Compte de résultat & bilan' }, { id: 'factures', label: 'Factures & créances', count: overdue.length }, { id: 'financement', label: 'Financement' }, { id: 'rentabilité', label: 'Rentabilité des projets' }, { id: 'prévisions', label: 'Prévisions' }, { id: 'délégation', label: s.delegation.finance.enabled ? 'Délégation ●' : 'Délégation' }]} />
      <div className="pt-4">
        {tab === 'vue' && <Overview s={s} m={m} setTab={setTab} />}
        {tab === 'comptes' && <Accounts s={s} />}
        {tab === 'factures' && <Invoices s={s} />}
        {tab === 'financement' && <Funding s={s} />}
        {tab === 'rentabilité' && <Profitability s={s} />}
        {tab === 'prévisions' && <Forecast s={s} />}
        {tab === 'délégation' && <DelegationPanel s={s} dept="finance" />}
      </div>
    </div>
  );
}

function Overview({ s, m, setTab }: { s: GameState; m: ReturnType<typeof metrics>; setTab: (t: Tab) => void }) {
  const push = useGame(st => st.pushModal);
  const fixed = monthlyFixedCosts(s);
  const last = s.months.slice(-3);
  const breakdown: Record<string, number> = {};
  for (const mo of last) for (const [k, v] of Object.entries(mo.byCategory)) if (v! < 0 && !['Remboursement emprunt', 'Investissements'].includes(k)) breakdown[k] = (breakdown[k] ?? 0) - v!;
  const pie = Object.entries(breakdown).map(([name, value]) => ({ name, value: Math.round(value) })).sort((a, b) => b.value - a.value);
  const months = s.months.slice(-12).map(x => ({ mois: x.label, Encaissements: Math.round(x.cashIn), Décaissements: Math.round(x.cashOut), CA: Math.round(x.revenue) }));
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2.5 mb-4">
        <Stat label="Trésorerie" value={eur(s.cash, true)} tone={s.cash < 0 ? 'bad' : 'good'} sub={`${Math.round(m.runwayDays)} j d'autonomie`} />
        <Stat label="CA 12 mois" value={eur(m.revenue12, true)} sub={`mois : ${eur(m.revenueMonth, true)}`} />
        <Stat label="Résultat net 12 m" value={eur(m.profit12, true)} tone={m.profit12 >= 0 ? 'good' : 'bad'} />
        <Stat label="Marge brute" value={pct(m.grossMargin)} sub={`nette ${pct(m.netMargin, 1)}`} />
        <Stat label="Créances" value={eur(m.receivables, true)} tone={m.overdue ? 'warn' : undefined} sub={`${eur(m.overdue, true)} en retard`} />
        <Stat label="Dettes" value={eur(m.debt, true)} sub={`${s.loans.length} prêt(s)`} />
        <Stat label="Valorisation" value={eur(m.valuation, true)} />
      </div>
      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="Flux de trésorerie mensuels" className="lg:col-span-2">
          <div className="h-60"><ResponsiveContainer><BarChart data={months}><CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="mois" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} tickFormatter={axisEur} width={44} /><Tooltip formatter={tooltipEur} /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar isAnimationActive={false} dataKey="Encaissements" fill="#10b981" radius={[4, 4, 0, 0]} /><Bar isAnimationActive={false} dataKey="Décaissements" fill="#f43f5e" radius={[4, 4, 0, 0]} /><Bar isAnimationActive={false} dataKey="CA" fill="#6366f1" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </Card>
        <Card title="Répartition des charges (3 mois)">
          <div className="h-60">{pie.length ? <ResponsiveContainer><PieChart><Pie data={pie} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2} isAnimationActive={false}>{pie.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}</Pie><Tooltip formatter={tooltipEur} /></PieChart></ResponsiveContainer> : <div className="text-sm text-slate-500 p-4">Pas encore de charges.</div>}</div>
        </Card>
      </div>
      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="Actions financières">
          <div className="grid gap-2">
            <ActionTile icon="🏦" label="Contracter un prêt" desc={`Capacité ${eur(maxLoan(s), true)}`} onClick={() => setTab('financement')} />
            <ActionTile icon="📨" label="Relancer les factures en retard" desc={`${s.invoices.filter(i => i.status === 'en retard' || i.status === 'impayée').length} facture(s)`} onClick={() => run(st => { let n = 0; for (const i of st.invoices.filter(i => i.status === 'en retard' || i.status === 'impayée')) if (remindInvoice(st, i.id).ok) n++; return n ? { ok: true, message: `${n} relance(s) envoyée(s).` } : { ok: false, error: 'Aucune facture échue à relancer.' }; })} />
            <ActionTile icon="📊" label="Compte de résultat & bilan" desc="Par mois et par année" onClick={() => setTab('comptes')} />
            <ActionTile icon="🧮" label="Analyser la rentabilité des projets" desc="Marges réelles et prévues" onClick={() => setTab('rentabilité')} />
            <ActionTile icon="🔮" label="Prévisions de trésorerie" desc="90 prochains jours" onClick={() => setTab('prévisions')} />
            <ActionTile icon="🎚️" label="Budgets des départements" desc="Depuis la direction générale" onClick={() => useGame.getState().open('direction')} />
            <ActionTile icon="🚀" label="Préparer une levée de fonds" desc={can(s, 'fundraising') ? 'Ouvrir le capital' : gateMessage('fundraising')} onClick={() => setTab('financement')} />
            <ActionTile icon="✂️" label="Réduire certaines dépenses" desc="Plan d'économies" onClick={() => push({ type: 'confirm', title: 'Plan d\'économies', text: 'Budgets −40 %, frais −12 % pendant 4 mois, motivation −5.', onConfirm: () => run(st => costReductionPlan(st), { confirmed: true }) })} />
          </div>
        </Card>
        <Card title="Charges fixes mensuelles">
          <KV k="Masse salariale chargée" v={eur(m.payrollMonthly)} />
          <KV k="Loyers" v={eur(fixed.rent)} />
          <KV k="Énergie & charges" v={eur(fixed.utilities)} />
          <KV k="Logiciels & hébergement" v={eur(fixed.software)} />
          <KV k="Assurances & frais divers" v={eur(fixed.misc)} />
          <KV k="Taxes" v={eur(fixed.taxes)} />
          <KV k="Budgets départements" v={eur(fixed.budgets)} />
          <KV k="Échéances d'emprunt" v={eur(s.loans.reduce((a, l) => a + l.monthly, 0))} />
          <KV k={<b>Total</b>} v={<b>{eur(m.fixedMonthly)}</b>} />
          <div className="mt-3">
            <Field label={`Réserve de trésorerie (alerte) : ${eur(s.cashReserve)}`}><Slider value={s.cashReserve} onChange={v => run(st => { st.cashReserve = v; })} min={0} max={Math.max(50000, Math.round(m.fixedMonthly * 6 / 1000) * 1000)} step={1000} /></Field>
          </div>
        </Card>
        <ProblemsCard s={s} dept="finance" />
      </div>
      <NewsCard s={s} dept="finance" />
    </>
  );
}

function monthProfit(s: GameState, m: GameState['months'][number]) {
  if (m.index !== monthIndex(s.day)) return m.profit;
  const costs = Object.entries(m.byCategory).reduce((a, [k, v]) => a + (v! < 0 && !EXCLUDE.includes(k as LedgerCategory) ? -v! : 0), 0);
  return m.revenue + Math.max(0, m.byCategory['Filiales'] ?? 0) + Math.max(0, m.byCategory['Autres recettes'] ?? 0) - costs;
}

const REV: LedgerCategory[] = ['Contrats', 'Prestations', 'Abonnements', 'Maintenance', 'Filiales', 'Autres recettes'];
const EXCLUDE: LedgerCategory[] = ['Apport en capital', 'Emprunt', 'Remboursement emprunt', 'Investissements'];

function Accounts({ s }: { s: GameState }) {
  const years = Array.from(new Set(s.months.map(m => 2027 + Math.floor(m.index / 12))));
  const [year, setYear] = useState(years[years.length - 1]);
  const months = s.months.filter(m => 2027 + Math.floor(m.index / 12) === year);
  const cats = Array.from(new Set(months.flatMap(m => Object.keys(m.byCategory)))) as LedgerCategory[];
  const expCats = cats.filter(c => !REV.includes(c) && !EXCLUDE.includes(c));
  const sumCat = (c: LedgerCategory) => months.reduce((a, m) => a + (m.byCategory[c] ?? 0), 0);
  const revenue = months.reduce((a, m) => a + m.revenue, 0);
  const otherRev = Math.max(0, sumCat('Filiales')) + Math.max(0, sumCat('Autres recettes'));
  const totalExp = expCats.reduce((a, c) => a - Math.min(0, sumCat(c)), 0) + Math.max(0, -sumCat('Filiales'));
  const m = metrics(s);
  const premisesValue = s.premises.owned ? (PREMISES_MAP[s.premises.typeId].price ?? 0) : 0;
  const retained = s.months.reduce((a, x) => a + x.profit, 0);
  const capital = s.company.initialCapital + s.capTable.rounds.reduce((a, r) => a + r.amount, 0);
  return (
    <div className="grid lg:grid-cols-5 gap-4">
      <Card title="Compte de résultat" className="lg:col-span-3" action={<Select value={year} onChange={setYear} options={years.map(y => ({ value: y, label: `Exercice ${y}` }))} className="!w-40 !py-1" />}>
        <Table head={['', ...months.map(m => m.label.split(' ')[0]), 'Total']}>
          <tr className="font-semibold bg-indigo-50/50"><td className="py-1.5 px-2">Chiffre d'affaires</td>{months.map(m => <td key={m.index} className="px-2 tabular-nums text-right">{eur(m.revenue, true)}</td>)}<td className="px-2 text-right tabular-nums">{eur(revenue, true)}</td></tr>
          {expCats.map(c => <tr key={c}><td className="py-1 px-2 text-slate-600">{c}</td>{months.map(m => <td key={m.index} className="px-2 tabular-nums text-right text-slate-600">{m.byCategory[c] ? eur(m.byCategory[c]!, true) : '—'}</td>)}<td className="px-2 text-right tabular-nums">{eur(sumCat(c), true)}</td></tr>)}
          {otherRev > 0 && <tr><td className="py-1 px-2 text-slate-600">Autres produits</td>{months.map(m => <td key={m.index} className="px-2 text-right tabular-nums text-slate-600">{eur(Math.max(0, m.byCategory['Filiales'] ?? 0) + Math.max(0, m.byCategory['Autres recettes'] ?? 0), true)}</td>)}<td className="px-2 text-right tabular-nums">{eur(otherRev, true)}</td></tr>}
          <tr className="font-semibold border-t-2 border-slate-300"><td className="py-1.5 px-2">Résultat</td>{months.map(m => { const p = monthProfit(s, m); return <td key={m.index} className={cx('px-2 tabular-nums text-right', p < 0 ? 'text-rose-600' : 'text-emerald-700')}>{eur(p, true)}</td>; })}<td className="px-2 text-right tabular-nums">{eur(revenue + otherRev - totalExp, true)}</td></tr>
        </Table>
        <p className="text-[11px] text-slate-500 mt-2">Le chiffre d'affaires est comptabilisé à la facturation ; les charges à leur paiement. Le mois en cours est provisoire. L'impôt sur les sociétés est calculé à la clôture de l'exercice.</p>
      </Card>
      <Card title="Bilan simplifié" className="lg:col-span-2">
        <div className="text-xs font-semibold text-slate-500 uppercase mb-1">Actif</div>
        <KV k="Trésorerie" v={eur(s.cash)} />
        <KV k="Créances clients" v={eur(m.receivables)} />
        <KV k="Immobilier" v={eur(premisesValue)} />
        <KV k="Participations (filiales)" v={eur(s.subsidiaries.reduce((a, x) => a + x.price, 0))} />
        <KV k={<b>Total actif</b>} v={<b>{eur(s.cash + m.receivables + premisesValue + s.subsidiaries.reduce((a, x) => a + x.price, 0))}</b>} />
        <div className="text-xs font-semibold text-slate-500 uppercase mt-3 mb-1">Passif</div>
        <KV k="Capital & primes" v={eur(capital)} />
        <KV k="Résultats cumulés" v={eur(retained)} />
        <KV k="Dettes financières" v={eur(m.debt)} />
        <KV k="Fonds propres estimés" v={<b>{eur(m.equity)}</b>} />
        <p className="text-[11px] text-slate-500 mt-2">Bilan indicatif (hors amortissements et dettes fournisseurs).</p>
      </Card>
      <Journal s={s} />
    </div>
  );
}

function Journal({ s }: { s: GameState }) {
  const [kind, setKind] = useState<'tout' | 'recettes' | 'dépenses'>('tout');
  const rows = s.ledger.filter(l => kind === 'tout' || (kind === 'recettes' ? l.amount > 0 : l.amount < 0)).slice(-150).reverse();
  return (
    <Card title="Journal de trésorerie (recettes et dépenses)" className="lg:col-span-5" action={<div className="flex gap-1">{(['tout', 'recettes', 'dépenses'] as const).map(k => <Button key={k} size="sm" variant={kind === k ? 'primary' : 'ghost'} onClick={() => setKind(k)}>{k}</Button>)}</div>}>
      <div className="max-h-80 overflow-y-auto">
        <Table head={['Date', 'Catégorie', 'Libellé', 'Montant']}>
          {rows.map((l, i) => <tr key={i}><td className="py-1 px-2 text-xs tabular-nums">{shortDate(l.day)}</td><td className="px-2 text-xs">{l.category}</td><td className="px-2 text-xs">{l.label}</td><td className={cx('px-2 tabular-nums text-right', l.amount < 0 ? 'text-rose-600' : 'text-emerald-700')}>{eur(l.amount)}</td></tr>)}
        </Table>
      </div>
    </Card>
  );
}

function Invoices({ s }: { s: GameState }) {
  const [all, setAll] = useState(false);
  const list = s.invoices.filter(i => all || i.status !== 'payée').slice().reverse();
  const name = (id: string) => s.companies.find(c => c.id === id)?.name ?? '?';
  return (
    <div>
      <label className="text-xs text-slate-600 flex items-center gap-1.5 mb-2"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Afficher aussi les factures payées</label>
      <Card padded={false}>
        <Table head={['Facture', 'Client', 'Montant', 'Émise', 'Échéance', 'Statut', '']}>
          {list.slice(0, 200).map(i => (
            <tr key={i.id}>
              <td className="py-1.5 px-2 text-xs max-w-xs truncate">{i.label}</td>
              <td className="px-2 text-xs">{name(i.companyId)}</td>
              <td className="px-2 tabular-nums">{eur(i.amount)}</td>
              <td className="px-2 text-xs tabular-nums">{shortDate(i.issuedDay)}</td>
              <td className={cx('px-2 text-xs tabular-nums', s.day > i.dueDay && i.status !== 'payée' && 'text-rose-600 font-medium')}>{shortDate(i.dueDay)}</td>
              <td className="px-2"><Badge color={i.status === 'payée' ? 'green' : i.status === 'émise' ? 'blue' : i.status === 'recouvrement' ? 'violet' : i.status === 'en retard' ? 'amber' : 'red'}>{i.status}</Badge>{i.reminders > 0 && <span className="text-[10px] text-slate-400 ml-1">{i.reminders} relance(s)</span>}</td>
              <td className="px-2 text-right whitespace-nowrap">
                {(i.status === 'en retard' || i.status === 'impayée') && <Button size="sm" onClick={() => run(st => remindInvoice(st, i.id))}>Relancer</Button>}
                {(i.status === 'en retard' || i.status === 'impayée') && s.day >= i.dueDay + 30 && <Button size="sm" variant="ghost" onClick={() => run(st => collectInvoice(st, i.id))}>Recouvrement</Button>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

function Funding({ s }: { s: GameState }) {
  const max = maxLoan(s);
  const [amount, setAmount] = useState(Math.min(50000, Math.max(5000, max)));
  const [months, setMonths] = useState(36);
  const o = loanOffer(s, amount, months);
  const m = metrics(s);
  const [raise, setRaise] = useState(Math.round(m.valuation * 0.15 / 10000) * 10000 || 100000);
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <Card title="Contracter un prêt bancaire">
        <div className="text-sm text-slate-600 mb-2">Capacité d'emprunt actuelle : <b>{eur(max)}</b> (selon votre CA, vos fonds propres et votre palier).</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Montant"><NumberInput value={amount} onChange={setAmount} step={5000} suffix="€" /></Field>
          <Field label="Durée"><Select value={months} onChange={setMonths} options={[12, 24, 36, 60, 84].map(v => ({ value: v, label: `${v} mois` }))} /></Field>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-3">
          <Stat label="Taux" value={`${(o.rate * 100).toFixed(2).replace('.', ',')} %`} />
          <Stat label="Mensualité" value={eur(o.monthly)} />
          <Stat label="Coût du crédit" value={eur(o.monthly * months - amount, true)} />
        </div>
        <Button variant="primary" className="mt-3" onClick={() => run(st => takeLoan(st, amount, months))}>Demander le prêt</Button>
        <div className="text-[11px] text-slate-500 mt-2">Un contrôleur de gestion et un responsable financier améliorent le taux. Remboursement anticipé possible (indemnité 3 %).</div>
      </Card>
      <Card title="Prêts en cours">
        {!s.loans.length && <div className="text-sm text-slate-500">Aucun emprunt.</div>}
        {s.loans.map(l => (
          <div key={l.id} className="p-2.5 rounded-lg border border-slate-200 mb-2">
            <div className="flex justify-between text-sm"><b>{l.label}</b><span className="tabular-nums">{(l.rate * 100).toFixed(2)} %</span></div>
            <div className="text-xs text-slate-500">Restant dû {eur(l.remaining)} · mensualité {eur(l.monthly)} · {l.monthsPaid}/{l.months} échéances · depuis le {formatDate(l.startDay)}</div>
            <Button size="sm" className="mt-1.5" onClick={() => run(st => repayLoan(st, l.id))}>Rembourser par anticipation</Button>
          </div>
        ))}
      </Card>
      <Card title="Levée de fonds">
        {!can(s, 'fundraising') ? <div className="text-sm text-amber-700">{gateMessage('fundraising')}</div> : (
          <>
            <div className="text-sm text-slate-600">Valorisation pré-money estimée : <b>{eur(m.valuation)}</b>. Les investisseurs regardent la croissance ({pct(m.growth)}), la rentabilité et la réputation.</div>
            <div className="flex gap-2 items-end mt-3"><div className="flex-1"><Field label="Montant recherché"><NumberInput value={raise} onChange={setRaise} step={10000} suffix="€" /></Field></div><Button variant="primary" onClick={() => run(st => fundraising(st, raise))}>Lancer le roadshow</Button></div>
            <div className="text-xs text-slate-500 mt-1">Dilution ≈ {pct(raise / (m.valuation + raise), 1)}. Frais ≈ {eur(15000 + raise * 0.03)}.</div>
          </>
        )}
      </Card>
      <Card title="Répartition du capital">
        <KV k="Fondateur" v={pct(s.capTable.founder, 1)} />
        <KV k="Investisseurs" v={pct(s.capTable.investors, 1)} />
        <KV k="Flottant (bourse)" v={pct(s.capTable.public, 1)} />
        {s.capTable.rounds.map((r, i) => <div key={i} className="text-xs text-slate-500 mt-1">{formatDate(r.day)} — {r.label} : {eur(r.amount, true)} pour {pct(r.pct, 1)} (valo {eur(r.valuation, true)})</div>)}
      </Card>
    </div>
  );
}

function Profitability({ s }: { s: GameState }) {
  const push = useGame(st => st.pushModal);
  const list = s.projects.filter(p => p.status !== 'annulé').slice().reverse();
  const [lim, more] = useLimit(list.length, 80);
  return (
    <Card padded={false}>
      <Table head={['Projet', 'Statut', 'Avancement', 'Contrat', 'Coûts engagés', 'Coût prévu', 'Marge', '%']}>
        {list.slice(0, lim).map(p => { const mg = projectMargin(s, p); return (
          <tr key={p.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => push({ type: 'project', id: p.id })}>
            <td className="py-1.5 px-2 text-xs max-w-xs truncate">{p.name}</td>
            <td className="px-2"><Badge>{p.status}</Badge></td>
            <td className="px-2 tabular-nums">{Math.round(progress(p) * 100)} %</td>
            <td className="px-2 tabular-nums">{eur(p.contractAmount, true)}</td>
            <td className="px-2 tabular-nums">{eur(mg.cost, true)}</td>
            <td className="px-2 tabular-nums">{isActive(p) ? eur(mg.forecastCost, true) : '—'}</td>
            <td className={cx('px-2 tabular-nums', mg.margin < 0 ? 'text-rose-600' : 'text-emerald-700')}>{eur(mg.margin, true)}</td>
            <td className={cx('px-2 tabular-nums', mg.marginPct < 0 ? 'text-rose-600' : '')}>{Math.round(mg.marginPct * 100)} %</td>
          </tr>
        ); })}
      </Table>
      {more}
      {!list.length && <div className="p-6 text-center text-sm text-slate-500">Aucun projet.</div>}
    </Card>
  );
}

function Forecast({ s }: { s: GameState }) {
  const m = metrics(s);
  const data = useMemo(() => {
    let cash = s.cash;
    const out: { j: string; Prévision: number }[] = [];
    const daily = m.fixedMonthly / 30;
    for (let d = 1; d <= 90; d++) {
      const day = s.day + d;
      cash -= daily;
      for (const i of s.invoices) if (i.status !== 'payée' && i.expectedPayDay < 99999 && Math.max(i.dueDay, s.day + 1) === day) cash += i.amount - i.paidAmount;
      if (d % 3 === 0) out.push({ j: shortDate(day), Prévision: Math.round(cash) });
    }
    return out;
  }, [s, m.fixedMonthly]);
  const inflow = s.invoices.filter(i => i.status !== 'payée' && i.dueDay <= s.day + 90).reduce((a, i) => a + i.amount - i.paidAmount, 0);
  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <Card title="Trésorerie prévisionnelle à 90 jours" className="lg:col-span-2">
        <div className="h-64"><ResponsiveContainer><LineChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="j" tick={{ fontSize: 11 }} minTickGap={24} /><YAxis tick={{ fontSize: 11 }} tickFormatter={axisEur} width={44} /><Tooltip formatter={tooltipEur} /><Line isAnimationActive={false} dataKey="Prévision" stroke="#6366f1" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div>
        <p className="text-[11px] text-slate-500">Hypothèses : charges fixes actuelles, factures encaissées à leur échéance, aucun nouveau contrat.</p>
      </Card>
      <Card title="Hypothèses">
        <KV k="Trésorerie actuelle" v={eur(s.cash)} />
        <KV k="Encaissements attendus" v={eur(inflow)} />
        <KV k="Charges fixes sur 90 j" v={eur(m.fixedMonthly * 3)} />
        <KV k="Solde prévisionnel" v={<b className={s.cash + inflow - m.fixedMonthly * 3 < 0 ? 'text-rose-600' : 'text-emerald-700'}>{eur(s.cash + inflow - m.fixedMonthly * 3)}</b>} />
      </Card>
    </div>
  );
}
