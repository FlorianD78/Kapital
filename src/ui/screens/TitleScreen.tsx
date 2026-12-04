import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useGame } from '../../store/gameStore';
import { CloudLine } from '../modals/ModalHost';
import type { Difficulty, Logo, SectorId } from '../../engine/types';
import { SECTORS } from '../../engine/data/sectors';
import { PREMISES } from '../../engine/data/premises';
import { CAPITAL_OPTIONS, COUNTRIES, DIFFICULTY_INFO } from '../../engine/data/world';
import { eur } from '../../engine/core';
import { Badge, Button, Card, Field, LogoMark, Select, cx, inputCls } from '../components/ui';

export function TitleScreen() {
  const [mode, setMode] = useState<'menu' | 'new'>('menu');
  const saves = useGame(s => s.saves);
  const refresh = useGame(s => s.refreshSaves);
  const loadFrom = useGame(s => s.loadFrom);
  const del = useGame(s => s.deleteSave);
  const importJSON = useGame(s => s.importJSON);
  const cloud = useGame(s => s.cloud);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { refresh(); }, [refresh]);
  if (mode === 'new') return <NewGameWizard onCancel={() => setMode('menu')} />;
  return (
    <div className="min-h-full bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl">
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-3 mb-3">
            <svg width="52" height="52" viewBox="0 0 52 52"><rect width="52" height="52" rx="14" fill="#6366f1" /><path d="M14 38V22l12-8 12 8v16H30v-9h-8v9z" fill="white" /></svg>
            <h1 className="text-4xl sm:text-5xl font-bold text-white tracking-tight">Kapital</h1>
          </div>
          <p className="text-indigo-200">Créez votre entreprise, décrochez vos premiers clients et bâtissez un groupe international.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Card className="!bg-white/95">
            <h2 className="font-semibold text-lg">Nouvelle partie</h2>
            <p className="text-sm text-slate-500 mt-1">Choisissez votre secteur, votre capital et vos premiers locaux.</p>
            <Button variant="primary" size="lg" className="mt-4 w-full" onClick={() => setMode('new')}>Créer mon entreprise</Button>
            <button className="mt-3 w-full text-sm text-indigo-600 hover:underline" onClick={() => file.current?.click()}>Importer une sauvegarde (.json)</button>
            <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={async e => {
              const f = e.target.files?.[0]; if (!f) return; importJSON(await f.text());
            }} />
          </Card>
          <Card className="!bg-white/95">
            <h2 className="font-semibold text-lg">Continuer</h2>
            {!saves.length && <p className="text-sm text-slate-500 mt-1">{cloud === 'connecting' ? 'Recherche de vos sauvegardes en ligne…' : 'Aucune sauvegarde trouvée. Si vous avez un fichier .json, utilisez « Importer une sauvegarde ».'}</p>}
            <div className="mt-2 space-y-2 max-h-72 overflow-y-auto">
              {saves.map(sv => (
                <div key={sv.slot} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{sv.company} <Badge>{sv.slot.startsWith('auto') ? 'auto' : `emplacement ${sv.slot}`}</Badge></div>
                    <div className="text-xs text-slate-500">{sv.dateLabel} · {eur(sv.cash, true)}</div>
                  </div>
                  <Button size="sm" variant="primary" onClick={() => loadFrom(sv.slot)}>Charger</Button>
                  <Button size="sm" variant="ghost" onClick={() => { if (confirm('Supprimer cette sauvegarde ?')) del(sv.slot); }}>✕</Button>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <div className="text-center mt-6"><CloudLine status={cloud} dark /></div>
      </div>
    </div>
  );
}

const LOGO_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#0f172a', '#14b8a6', '#f97316'];

function NewGameWizard({ onCancel }: { onCancel: () => void }) {
  const newGame = useGame(s => s.newGame);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('Nova Solutions');
  const [ceo, setCeo] = useState('Camille Martin');
  const [slogan, setSlogan] = useState('');
  const [logo, setLogo] = useState<Logo>({ initials: 'NS', color: '#6366f1', shape: 'hex' });
  const [countryId, setCountryId] = useState('FR');
  const country = COUNTRIES.find(c => c.id === countryId)!;
  const [region, setRegion] = useState(country.regions[0].name);
  const regionObj = country.regions.find(r => r.name === region) ?? country.regions[0];
  const [city, setCity] = useState(regionObj.cities[0]);
  const [sector, setSector] = useState<SectorId>('software');
  const [capital, setCapital] = useState(100000);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [premisesId, setPremisesId] = useState(3);
  const sec = SECTORS.find(s => s.id === sector)!;
  const steps = ['Identité', 'Secteur', 'Capital & difficulté', 'Locaux', 'Récapitulatif'];
  const prem = PREMISES.find(p => p.id === premisesId)!;
  const upfront = sec.startupCost + prem.rent * 2;

  const autoInitials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || 'BE';

  return (
    <div className="min-h-full bg-slate-100 flex items-start sm:items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-4xl bg-white rounded-2xl shadow-xl overflow-hidden">
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center gap-3">
          <LogoMark logo={logo} size={36} />
          <div className="flex-1"><div className="font-semibold">{name || 'Nouvelle entreprise'}</div><div className="text-xs text-slate-400">Création d'entreprise — étape {step + 1}/{steps.length}</div></div>
          <button className="text-sm text-slate-300 hover:text-white" onClick={onCancel}>Annuler</button>
        </div>
        <div className="flex gap-1 px-6 pt-4">{steps.map((t, i) => <div key={t} className="flex-1"><div className={cx('h-1.5 rounded-full', i <= step ? 'bg-indigo-500' : 'bg-slate-200')} /><div className={cx('text-[11px] mt-1 hidden sm:block', i === step ? 'text-indigo-700 font-medium' : 'text-slate-400')}>{t}</div></div>)}</div>
        <div className="p-6 min-h-[420px]">
          {step === 0 && (
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Nom de l'entreprise"><input className={inputCls} value={name} onChange={e => { setName(e.target.value); setLogo({ ...logo, initials: autoInitials(e.target.value) }); }} /></Field>
              <Field label="Nom du dirigeant (vous)"><input className={inputCls} value={ceo} onChange={e => setCeo(e.target.value)} /></Field>
              <Field label="Slogan (facultatif)"><input className={inputCls} value={slogan} placeholder="Ex. : L'excellence au quotidien" onChange={e => setSlogan(e.target.value)} /></Field>
              <Field label="Initiales du logo"><input className={inputCls} maxLength={3} value={logo.initials} onChange={e => setLogo({ ...logo, initials: e.target.value.toUpperCase() })} /></Field>
              <Field label="Pays"><Select value={countryId} onChange={v => { setCountryId(v); const c = COUNTRIES.find(x => x.id === v)!; setRegion(c.regions[0].name); setCity(c.regions[0].cities[0]); }} options={COUNTRIES.map(c => ({ value: c.id, label: c.name }))} /></Field>
              <Field label="Région"><Select value={region} onChange={v => { setRegion(v); setCity(country.regions.find(r => r.name === v)!.cities[0]); }} options={country.regions.map(r => ({ value: r.name, label: r.name }))} /></Field>
              <Field label="Ville d'implantation" hint={`Coût de la vie local : ×${regionObj.costMult.toFixed(2)} sur les salaires`}><Select value={city} onChange={setCity} options={regionObj.cities.map(c => ({ value: c, label: c }))} /></Field>
              <Field label="Identité visuelle">
                <div className="flex flex-wrap gap-2 items-center">
                  {LOGO_COLORS.map(c => <button key={c} onClick={() => setLogo({ ...logo, color: c })} className={cx('w-7 h-7 rounded-full border-2', logo.color === c ? 'border-slate-900' : 'border-white')} style={{ background: c }} />)}
                  <span className="w-2" />
                  {(['circle', 'square', 'hex', 'diamond'] as const).map(sh => <button key={sh} onClick={() => setLogo({ ...logo, shape: sh })} className={cx('rounded-lg p-0.5 border-2', logo.shape === sh ? 'border-indigo-500' : 'border-transparent')}><LogoMark logo={{ ...logo, shape: sh }} size={30} /></button>)}
                </div>
              </Field>
            </div>
          )}
          {step === 1 && (
            <div>
              <p className="text-sm text-slate-500 mb-3">Le secteur détermine vos clients, les besoins du marché, les métiers, les coûts, les marges et les difficultés.</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {SECTORS.map(s => (
                  <button key={s.id} onClick={() => setSector(s.id)} className={cx('text-left p-3 rounded-xl border-2 transition-colors flex flex-col justify-start', sector === s.id ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 hover:border-slate-300')}>
                    <div className="flex items-center gap-2"><span className="text-2xl">{s.icon}</span><span className="font-semibold text-sm">{s.name}</span></div>
                    <p className="text-xs text-slate-500 mt-1.5 leading-snug">{s.pitch}</p>
                    <div className="flex flex-wrap gap-1 mt-2"><Badge color="indigo">~{s.unitPrice} €/unité</Badge><Badge color={s.startupCost > 15000 ? 'amber' : 'green'}>Démarrage {eur(s.startupCost, true)}</Badge>{s.storage && <Badge>Stockage</Badge>}</div>
                  </button>
                ))}
              </div>
              <div className="mt-4 p-3 bg-slate-50 rounded-lg text-sm">
                <b>{sec.icon} {sec.name}</b> — métiers : {sec.roles.map(r => r.name).join(', ')}. Prestations : {sec.needs.map(n => n.name.replace(' {domain}', '').replace(' de gestion', ' métier')).join(', ')}. <span className="text-slate-500">{sec.difficultyNote}</span>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <div className="text-sm font-medium mb-2">Capital de départ</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {CAPITAL_OPTIONS.map(c => (
                    <button key={c.amount} onClick={() => setCapital(c.amount)} className={cx('p-3 rounded-xl border-2 text-center', capital === c.amount ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 hover:border-slate-300')}>
                      <div className="font-semibold tabular-nums">{eur(c.amount, true)}</div><div className="text-xs text-slate-500">{c.label}</div>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-sm font-medium mb-2">Niveau de difficulté</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(Object.keys(DIFFICULTY_INFO) as Difficulty[]).map(d => (
                    <button key={d} onClick={() => setDifficulty(d)} className={cx('p-3 rounded-xl border-2 text-left', difficulty === d ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 hover:border-slate-300')}>
                      <div className="font-semibold">{DIFFICULTY_INFO[d].label}</div><div className="text-xs text-slate-500 mt-0.5">{DIFFICULTY_INFO[d].desc}</div>
                      <div className="text-[11px] text-slate-400 mt-1">Coûts ×{DIFFICULTY_INFO[d].cost} · budgets ×{DIFFICULTY_INFO[d].budget}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {step === 3 && (
            <div className="grid sm:grid-cols-3 gap-3">
              {PREMISES.filter(p => p.minTier === 0).map(p => (
                <button key={p.id} onClick={() => setPremisesId(p.id)} className={cx('text-left p-4 rounded-xl border-2', premisesId === p.id ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 hover:border-slate-300')}>
                  <div className="text-2xl">{p.id === 1 ? '🏠' : p.id === 2 ? '🧑‍💻' : '🏢'}</div>
                  <div className="font-semibold mt-1">{p.name}</div>
                  <div className="text-xs text-slate-500 mt-1">{p.desc}</div>
                  <div className="mt-3 space-y-1 text-xs">
                    <div className="flex justify-between"><span>Postes</span><b>{p.desks} (max {p.maxDesks})</b></div>
                    <div className="flex justify-between"><span>Loyer</span><b>{p.rent ? eur(p.rent) + '/mois' : 'Gratuit'}</b></div>
                    <div className="flex justify-between"><span>Image</span><b className={p.image < 0 ? 'text-rose-600' : ''}>{p.image > 0 ? '+' : ''}{p.image}</b></div>
                  </div>
                </button>
              ))}
            </div>
          )}
          {step === 4 && (
            <div className="grid sm:grid-cols-2 gap-6">
              <div className="space-y-1 text-sm">
                <div className="flex items-center gap-3 mb-3"><LogoMark logo={logo} size={56} /><div><div className="text-xl font-semibold">{name}</div>{slogan && <div className="text-slate-500 italic">« {slogan} »</div>}</div></div>
                <Row k="Dirigeant" v={ceo} /><Row k="Implantation" v={`${city}, ${region} (${country.name})`} /><Row k="Secteur" v={`${sec.icon} ${sec.name}`} />
                <Row k="Difficulté" v={DIFFICULTY_INFO[difficulty].label} /><Row k="Locaux" v={prem.name} />
              </div>
              <div className="bg-slate-50 rounded-xl p-4 text-sm space-y-1">
                <div className="font-semibold mb-2">Plan de financement initial</div>
                <Row k="Capital apporté" v={eur(capital)} />
                <Row k={`Équipement de démarrage`} v={`− ${eur(sec.startupCost)}`} />
                {prem.rent > 0 && <Row k="Dépôt de garantie (2 mois)" v={`− ${eur(prem.rent * 2)}`} />}
                <div className="border-t border-slate-200 my-1" />
                <Row k="Trésorerie de départ" v={<b className={capital - upfront < 0 ? 'text-rose-600' : 'text-emerald-700'}>{eur(capital - upfront)}</b>} />
                <p className="text-xs text-slate-500 pt-2">Vous démarrez seul·e. Prospectez depuis la direction commerciale, recrutez via les RH, puis affectez vos équipes aux projets signés.</p>
              </div>
            </div>
          )}
        </div>
        <div className="flex justify-between px-6 py-4 border-t border-slate-100 bg-slate-50">
          <Button variant="ghost" onClick={() => step ? setStep(step - 1) : onCancel()}>{step ? '← Précédent' : 'Annuler'}</Button>
          {step < steps.length - 1
            ? <Button variant="primary" onClick={() => setStep(step + 1)} disabled={step === 0 && (!name.trim() || !ceo.trim())}>Suivant →</Button>
            : <Button variant="success" size="lg" disabled={capital - upfront < 0} onClick={() => newGame({ name, ceo, slogan, logo, city, region, country: country.name, sector, capital, difficulty, premisesId })}>🚀 Immatriculer l'entreprise</Button>}
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: ReactNode }) { return <div className="flex justify-between gap-3"><span className="text-slate-500">{k}</span><span className="font-medium text-right">{v}</span></div>; }
