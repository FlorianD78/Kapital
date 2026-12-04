import { useEffect, useRef, useState } from 'react';
import { useGame, run, autoSlot } from '../../store/gameStore';
import { eur, formatDate, shortDate } from '../../engine/core';
import { CLIENT_SECTORS } from '../../engine/data/sectors';
import { retainClient, upsellClient } from '../../engine/systems/commercial';
import { Badge, Button, KV, Modal } from '../components/ui';
import { CampaignModal, ProspectModal, QuoteModal } from './CommercialModals';
import { EmployeeModal, RecruitModal } from './PeopleModals';
import { ProjectModal, statusColor } from './ProjectModal';

export function ModalHost() {
  const modals = useGame(st => st.modals);
  const m = modals[modals.length - 1];
  if (!m) return null;
  switch (m.type) {
    case 'campaign': return <CampaignModal preset={m.preset} />;
    case 'quote': return <QuoteModal id={m.id} />;
    case 'prospect': return <ProspectModal id={m.id} />;
    case 'recruit': return <RecruitModal preset={m.preset} />;
    case 'employee': return <EmployeeModal id={m.id} />;
    case 'project': return <ProjectModal id={m.id} />;
    case 'client': return <ClientModal id={m.id} />;
    case 'saves': return <SavesModal />;
    case 'help': return <HelpModal />;
    case 'confirm': return <ConfirmModal title={m.title} text={m.text} onConfirm={m.onConfirm} />;
    default: return null;
  }
}

function ConfirmModal({ title, text, onConfirm }: { title: string; text: string; onConfirm: () => void }) {
  const close = useGame(st => st.popModal);
  return (
    <Modal title={title} onClose={close} width="max-w-md" footer={<><Button variant="ghost" onClick={close}>Annuler</Button><Button variant="danger" onClick={() => { close(); onConfirm(); }}>Confirmer</Button></>}>
      <p className="text-slate-700">{text}</p>
    </Modal>
  );
}

export function ClientModal({ id }: { id: string }) {
  const s = useGame(st => st.game!);
  const close = useGame(st => st.popModal);
  const push = useGame(st => st.pushModal);
  const c = s.companies.find(x => x.id === id);
  if (!c) return <Modal title="Client" onClose={close}>Introuvable.</Modal>;
  const projects = s.projects.filter(p => p.companyId === c.id);
  const opps = s.opportunities.filter(o => o.companyId === c.id);
  const unpaid = s.invoices.filter(i => i.companyId === c.id && i.status !== 'payée').reduce((a, i) => a + i.amount - i.paidAmount, 0);
  return (
    <Modal title={c.name} icon={CLIENT_SECTORS.find(x => x.id === c.sector)?.icon} onClose={close} width="max-w-3xl"
      footer={c.isClient ? <><Button onClick={() => run(st => retainClient(st, c.id))}>Action de fidélisation</Button><Button variant="primary" onClick={() => { const r = run(st => upsellClient(st, c.id)); if (r?.ok && r.id) push({ type: 'quote', id: r.id }); }}>Proposer des services supplémentaires</Button></> : undefined}>
      <div className="grid sm:grid-cols-2 gap-5">
        <div>
          <KV k="Secteur" v={CLIENT_SECTORS.find(x => x.id === c.sector)?.name} />
          <KV k="Taille" v={`${c.size} · ${c.headcount.toLocaleString('fr-FR')} salariés`} />
          <KV k="Localisation" v={`${c.city} (${c.region})`} />
          <KV k="CA estimé" v={eur(c.revenue, true)} />
          <KV k="Potentiel commercial" v={'★'.repeat(c.potential) + '☆'.repeat(5 - c.potential)} />
          <KV k="Montant total facturé" v={eur(c.totalBilled)} />
          <KV k="Encours non réglé" v={unpaid ? <span className="text-amber-700">{eur(unpaid)}</span> : '—'} />
          <KV k="Délai de paiement habituel" v={`~${c.paymentDelay} j de retard`} />
        </div>
        <div className="space-y-3">
          <div><div className="flex justify-between text-xs"><span className="text-slate-500">Satisfaction</span><b>{c.satisfaction < 0 ? '—' : `${Math.round(c.satisfaction)}/100`}</b></div><div className="h-2 bg-slate-100 rounded-full mt-1"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(0, c.satisfaction)}%` }} /></div></div>
          <div><div className="flex justify-between text-xs"><span className="text-slate-500">Fidélité</span><b>{Math.round(c.loyalty)}/100</b></div><div className="h-2 bg-slate-100 rounded-full mt-1"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${c.loyalty}%` }} /></div></div>
          {c.nextNeedDay > s.day && <div className="text-xs text-emerald-700 bg-emerald-50 rounded-lg px-2 py-1.5">Ce client prépare un nouveau besoin.</div>}
          <div className="text-xs font-semibold text-slate-600">Notes</div>
          <ul className="space-y-1 max-h-28 overflow-y-auto">{c.notes.slice().reverse().map((n, i) => <li key={i} className="text-[12px]"><span className="text-slate-400 mr-1.5">{shortDate(n.day)}</span>{n.text}</li>)}</ul>
        </div>
      </div>
      <div className="mt-4">
        <div className="text-sm font-semibold mb-1.5">Historique des contrats</div>
        {!projects.length && <div className="text-sm text-slate-500">Aucun contrat pour l'instant.</div>}
        <div className="space-y-1">
          {projects.map(p => (
            <button key={p.id} onClick={() => push({ type: 'project', id: p.id })} className="w-full flex items-center gap-2 text-sm p-2 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-left">
              <span className="flex-1 truncate">{p.name.split(' — ')[0]}</span><span className="tabular-nums">{eur(p.contractAmount)}</span><Badge color={statusColor(p.status) as any}>{p.status}</Badge>{p.satisfaction !== undefined && <Badge>sat. {p.satisfaction}</Badge>}
            </button>
          ))}
        </div>
        {opps.filter(o => ['à étudier', 'devis envoyé', 'négociation'].includes(o.status)).map(o => (
          <button key={o.id} onClick={() => push({ type: 'quote', id: o.id })} className="w-full mt-1 flex items-center gap-2 text-sm p-2 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/40 text-left">
            <span className="flex-1">Opportunité : {o.need.name}</span><Badge color="indigo">{o.status}</Badge>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function SavesModal() {
  const close = useGame(st => st.popModal);
  const saves = useGame(st => st.saves);
  const refresh = useGame(st => st.refreshSaves);
  const saveTo = useGame(st => st.saveTo);
  const loadFrom = useGame(st => st.loadFrom);
  const exportJSON = useGame(st => st.exportJSON);
  const importJSON = useGame(st => st.importJSON);
  const quit = useGame(st => st.quit);
  const toast = useGame(st => st.toast);
  const s = useGame(st => st.game!);
  const cloud = useGame(st => st.cloud);
  const file = useRef<HTMLInputElement>(null);
  const [, force] = useState(0);
  const [paste, setPaste] = useState<string | null>(null);
  useEffect(() => { refresh(); }, [refresh]);
  const slot = (k: string) => saves.find(x => x.slot === k);
  return (
    <Modal title="Sauvegardes" icon="💾" onClose={close} width="max-w-xl"
      footer={<><Button variant="ghost" onClick={() => { close(); quit(); }}>Quitter vers le menu</Button></>}>
      <div className="space-y-2">
        {[autoSlot(s), '1', '2', '3'].map(k => {
          const sv = slot(k);
          return (
            <div key={k} className="flex items-center gap-2 p-2.5 rounded-lg bg-white border border-slate-200">
              <div className="w-20 text-xs font-semibold text-slate-500 uppercase">{k.startsWith('auto') ? 'Auto' : `Emplacement ${k}`}</div>
              <div className="flex-1 min-w-0 text-sm">{sv ? <><b>{sv.company}</b> · {sv.dateLabel} · {eur(sv.cash, true)}</> : <span className="text-slate-400">Vide</span>}</div>
              {!k.startsWith('auto') && <Button size="sm" variant="primary" onClick={async () => { await saveTo(k); toast(`Partie sauvegardée (emplacement ${k}).`, 'ok'); force(x => x + 1); }}>Sauvegarder</Button>}
              {sv && <Button size="sm" onClick={async () => { if (await loadFrom(k)) toast('Partie chargée.', 'ok'); }}>Charger</Button>}
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={async () => {
          const json = exportJSON(); if (!json) return;
          const filename = `kapital-${s.company.name.replace(/\W+/g, '-')}-j${s.day}.json`;
          const host = (window as any).claude;
          if (host?.use) {
            // page hébergée comme artefact Claude : passer par la capacité « downloads »
            try { const dl = await host.use('downloads'); if (dl) { await dl.save({ filename, data: json }); return; } } catch { toast('Téléchargement annulé ou refusé : utilisez « Copier (JSON) ».', 'err'); return; }
          }
          const blob = new Blob([json], { type: 'application/json' });
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
        }}>Exporter (.json)</Button>
        <Button onClick={async () => { const json = exportJSON(); if (!json) return; try { await navigator.clipboard.writeText(json); toast('Sauvegarde copiée dans le presse-papiers.', 'ok'); } catch { toast('Copie refusée par le navigateur : utilisez l\'export .json.', 'err'); } }}>Copier (JSON)</Button>
        <Button onClick={() => file.current?.click()}>Importer…</Button>
        <Button variant="ghost" onClick={() => setPaste(paste === null ? '' : null)}>Coller une sauvegarde</Button>
        <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (f && importJSON(await f.text())) toast('Sauvegarde importée.', 'ok'); }} />
      </div>
      {paste !== null && (
        <div className="mt-3">
          <textarea className="w-full h-24 rounded-lg border border-slate-300 p-2 text-xs font-mono" placeholder="Collez ici le contenu JSON d'une sauvegarde" value={paste} onChange={e => setPaste(e.target.value)} />
          <Button size="sm" variant="primary" disabled={!paste.trim()} onClick={() => { if (importJSON(paste)) toast('Sauvegarde importée.', 'ok'); }}>Charger cette sauvegarde</Button>
        </div>
      )}
      <CloudLine status={cloud} />
      <p className="text-xs text-slate-500 mt-1">Sauvegarde automatique toutes les semaines de jeu, propre à chaque partie. L'export JSON reste la copie de secours à garder chez vous.</p>
      <p className="text-xs text-slate-400 mt-1">Partie démarrée le {formatDate(0)} · jour {s.day + 1}</p>
    </Modal>
  );
}

export function CloudLine({ status, dark }: { status: string; dark?: boolean }) {
  const txt: Record<string, [string, string]> = {
    on: ['☁️', 'Sauvegarde en ligne active : vos parties sont conservées dans votre compte Claude, même après une mise à jour du jeu ou sur un autre appareil.'],
    connecting: ['⏳', 'Connexion à la sauvegarde en ligne…'],
    error: ['⚠️', 'Sauvegarde en ligne momentanément indisponible : la partie est gardée dans ce navigateur, nouvel essai automatique. Exportez un .json par sécurité.'],
    off: ['💻', 'Sauvegarde dans ce navigateur (IndexedDB) : elle reste sur cet appareil. Exportez régulièrement un .json pour la retrouver ailleurs ou ne rien perdre.'],
  };
  const [icon, t] = txt[status] ?? txt.off;
  return <p className={`text-xs mt-3 ${dark ? 'text-indigo-200' : status === 'on' ? 'text-emerald-700' : status === 'error' ? 'text-amber-700' : 'text-slate-500'}`}>{icon} {t}</p>;
}

function HelpModal() {
  const close = useGame(st => st.popModal);
  return (
    <Modal title="Comment jouer" icon="❓" onClose={close} width="max-w-2xl">
      <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
        <p><b>Le cycle de l'entreprise :</b> prospection → prospects → contact → rendez-vous → besoin → devis → négociation → contrat → projet → équipe → livraison → facture → encaissement → satisfaction → réputation.</p>
        <p><b>Les locaux</b> sont le cœur du jeu : cliquez sur une pièce pour ouvrir son département, ses indicateurs, ses problèmes et ses actions. Le nombre de postes limite vos recrutements (sauf télétravail).</p>
        <p><b>La production</b> dépend du nombre de salariés affectés, de leur compétence, expérience, motivation, fatigue, de l'équipement informatique et du chef de projet. Au-delà de l'équipe idéale, les gains diminuent.</p>
        <p><b>La qualité</b> dépend des compétences, de l'expérience, de la rigueur, des contrôles qualité, du rythme et de la pression des délais. Elle détermine la satisfaction du client, donc la réputation et les futurs contrats.</p>
        <p><b>La trésorerie</b> n'est pas le chiffre d'affaires : vous êtes payé après facturation, parfois en retard. Les salaires et charges sont payés en fin de mois. 30 jours sous le découvert autorisé = faillite.</p>
        <p><b>La progression</b> se fait par paliers (Petite entreprise, PME, Grande entreprise, Grand groupe) qui débloquent clients, locaux, stratégie, filiales et enfin l'introduction en bourse.</p>
        <p><b>La délégation</b> : nommez des responsables (direction générale) puis activez l'onglet « Délégation » des opérations, des RH, du commercial ou de la finance. Ils gèrent leur service selon vos règles ; vous gardez la main à tout moment.</p>
        <p><b>Raccourcis :</b> Espace = pause/lecture, N = jour suivant, Échap = retour aux locaux.</p>
      </div>
    </Modal>
  );
}
