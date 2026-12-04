import { useState } from 'react';
import { eur, shortDate } from '../../engine/core';
import { CLIENT_SECTORS } from '../../engine/data/sectors';
import { retainClient, upsellClient } from '../../engine/systems/commercial';
import { isActive } from '../../engine/systems/projects';
import { useGame, run } from '../../store/gameStore';
import { Badge, Button, Card, Empty, Pill, Stat, Table, useLimit } from '../components/ui';
import { companyById } from '../../engine/lookup';
import type { Project } from '../../engine/types';
import { useS } from './shared';

export function Clients() {
  const s = useS();
  const push = useGame(st => st.pushModal);
  const [filter, setFilter] = useState<'clients' | 'portefeuille'>('clients');
  const clients = s.companies.filter(c => c.isClient).sort((a, b) => b.totalBilled - a.totalBilled);
  const portfolio = s.prospects.filter(p => p.status === 'portefeuille');
  const top = clients[0];
  const avgSat = clients.filter(c => c.satisfaction >= 0);
  // projets regroupés par client en une passe (et non un filtre par client)
  const byClient = new Map<string, Project[]>();
  for (const p of s.projects) { let l = byClient.get(p.companyId); if (!l) byClient.set(p.companyId, l = []); l.push(p); }
  const [limC, moreC] = useLimit(clients.length, 80);
  const [limP, moreP] = useLimit(portfolio.length, 80);
  return (
    <div>
      <div className="mb-4"><h2 className="text-xl font-semibold">Portefeuille clients</h2><p className="text-sm text-slate-500">Fiches clients, historique des contrats, satisfaction et fidélisation.</p></div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-4">
        <Stat label="Clients" value={clients.length} />
        <Stat label="Facturé au total" value={eur(clients.reduce((a, c) => a + c.totalBilled, 0), true)} />
        <Stat label="Satisfaction moyenne" value={avgSat.length ? `${Math.round(avgSat.reduce((a, c) => a + c.satisfaction, 0) / avgSat.length)}/100` : '—'} />
        <Stat label="Premier client" value={top ? top.name : '—'} sub={top ? eur(top.totalBilled, true) : undefined} />
      </div>
      <div className="flex gap-1.5 mb-3"><Pill active={filter === 'clients'} onClick={() => setFilter('clients')}>Clients ({clients.length})</Pill><Pill active={filter === 'portefeuille'} onClick={() => setFilter('portefeuille')}>Prospects en portefeuille ({portfolio.length})</Pill></div>
      {filter === 'clients' && (clients.length ? (
        <Card padded={false}>
          <Table head={['Client', 'Secteur', 'Taille', 'Projets', 'Facturé', 'Satisfaction', 'Fidélité', '']}>
            {clients.slice(0, limC).map(c => {
              const projs = byClient.get(c.id) ?? [];
              return (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-2 px-2"><button className="font-medium hover:underline text-left" onClick={() => push({ type: 'client', id: c.id })}>{c.name}</button><div className="text-[11px] text-slate-500">{c.city}</div></td>
                  <td className="px-2 text-xs">{CLIENT_SECTORS.find(x => x.id === c.sector)?.icon} {CLIENT_SECTORS.find(x => x.id === c.sector)?.name}</td>
                  <td className="px-2"><Badge>{c.size}</Badge></td>
                  <td className="px-2 text-xs">{projs.filter(isActive).length} en cours · {projs.filter(p => p.status === 'livré' || p.status === 'terminé').length} terminés</td>
                  <td className="px-2 tabular-nums">{eur(c.totalBilled)}</td>
                  <td className="px-2"><Badge color={c.satisfaction < 0 ? 'slate' : c.satisfaction >= 65 ? 'green' : c.satisfaction >= 45 ? 'amber' : 'red'}>{c.satisfaction < 0 ? 'n/d' : Math.round(c.satisfaction)}</Badge></td>
                  <td className="px-2 tabular-nums">{Math.round(c.loyalty)}</td>
                  <td className="px-2 text-right whitespace-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => run(st => retainClient(st, c.id))}>Fidéliser</Button>
                    <Button size="sm" variant="subtle" onClick={() => { const r = run(st => upsellClient(st, c.id)); if (r?.ok && r.id) push({ type: 'quote', id: r.id }); }}>Proposer +</Button>
                  </td>
                </tr>
              );
            })}
          </Table>
          {moreC}
        </Card>
      ) : <Empty icon="🤝" title="Pas encore de client" text="Signez votre premier contrat depuis la direction commerciale." />)}
      {filter === 'portefeuille' && (portfolio.length ? (
        <Card padded={false}>
          <Table head={['Entreprise', 'Secteur', 'Taille', 'Intérêt', 'Dernier contact', '']}>
            {portfolio.slice(0, limP).map(p => { const c = companyById(s, p.companyId)!; return (
              <tr key={p.id}><td className="py-2 px-2 font-medium">{c.name}</td><td className="px-2 text-xs">{CLIENT_SECTORS.find(x => x.id === c.sector)?.name}</td><td className="px-2"><Badge>{c.size}</Badge></td><td className="px-2">{Math.round(p.interest)}</td><td className="px-2 text-xs">{shortDate(p.lastContactDay)}</td><td className="px-2 text-right"><Button size="sm" onClick={() => push({ type: 'prospect', id: p.id })}>Ouvrir</Button></td></tr>
            ); })}
          </Table>
          {moreP}
        </Card>
      ) : <Empty icon="🗂️" title="Portefeuille vide" text="Conservez des prospects prometteurs : ils pourront revenir avec un besoin." />)}
    </div>
  );
}
