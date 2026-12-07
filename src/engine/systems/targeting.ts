// Ciblage commercial : mesure du rendement de la prospection par segment (secteur client × taille)
// et choix des campagnes que lance la délégation commerciale.
import type { ClientCompany, ClientSectorId, ClientSize, Employee, GameState, ProspectionCampaign, SegmentStat } from '../types';
import { CLIENT_SECTORS, SIZE_INFO, SECTOR_MAP } from '../data/sectors';
import { sectorAffinity } from '../generators';
import { campaignCapacity, campaignForecast, launchCampaign, salesCapacity } from './commercial';
import { capacityReport } from './capacity';
import { companyById } from '../lookup';
import { deskCapacity } from './finance';
import { eur } from '../core';

export const segKey = (sector: string, size: string) => `${sector}|${size}`;
const SIZE_FACTOR = (z: ClientSize) => SIZE_INFO[z].workMult * SIZE_INFO[z].budgetMult;
const ACTIVE = ['nouveau', 'contacté', 'rdv', 'besoin'];

function stat(s: GameState, c: ClientCompany): SegmentStat {
  s.salesStats ??= {};
  return (s.salesStats[segKey(c.sector, c.size)] ??= { leads: 0, cost: 0, opps: 0, won: 0, revenue: 0, margin: 0 });
}
export function recordLead(s: GameState, c: ClientCompany, cost: number) { const st = stat(s, c); st.leads++; st.cost += cost; }
export function recordOpportunity(s: GameState, c: ClientCompany) { stat(s, c).opps++; }
export function recordWin(s: GameState, c: ClientCompany, revenue: number, margin: number) { const st = stat(s, c); st.won++; st.revenue += revenue; st.margin += margin; }

export const sectorName = (id: string) => CLIENT_SECTORS.find(x => x.id === id)?.name ?? id;
export const segmentLabel = (sector: string, size: ClientSize) => size === 'ADMIN' ? SIZE_INFO.ADMIN.label : `${sectorName(sector)} · ${SIZE_INFO[size].label}`;

export function accessibleSizes(s: GameState): ClientSize[] {
  return (['TPE', 'PME', 'ETI', 'GE', 'ADMIN'] as ClientSize[]).filter(z => SIZE_INFO[z].minTier <= s.tier);
}

/** Tous les segments prospectables (les administrations forment un segment à part) */
export function eligibleSegments(s: GameState, sectors?: ClientSectorId[], sizes?: ClientSize[]) {
  const out: { sector: ClientSectorId; size: ClientSize }[] = [];
  for (const size of accessibleSizes(s)) {
    if (sizes?.length && !sizes.includes(size)) continue;
    if (size === 'ADMIN') { if (!sectors?.length || sectors.includes('public')) out.push({ sector: 'public', size }); continue; }
    for (const c of CLIENT_SECTORS) {
      if (c.id === 'public') continue;
      if (sectors?.length && !sectors.includes(c.id)) continue;
      out.push({ sector: c.id, size });
    }
  }
  return out;
}

export interface SegmentReport {
  sector: ClientSectorId; size: ClientSize; key: string;
  leads: number; closed: number; cost: number; opps: number; won: number; revenue: number; margin: number;
  costPerLead: number;      // coût actuel d'un prospect sur ce segment
  marginPerLead: number;    // marge attendue par prospect (observé + a priori)
  roi: number;              // marge attendue par euro de prospection
  observedRoi: number | null;
  confidence: number;       // 0-1 : part de l'estimation qui vient des résultats réels
  score: number;            // roi + prime d'exploration des segments peu testés
}

/** Prospects de campagne encore en cours, par segment : leur issue n'est pas encore connue */
function openLeads(s: GameState) {
  const m = new Map<string, number>();
  for (const p of s.prospects) {
    if (p.source !== 'campagne' || !ACTIVE.includes(p.status)) continue;
    const c = companyById(s, p.companyId); if (!c) continue;
    const k = segKey(c.sector, c.size); m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

const PRIOR_WEIGHT = 15;     // une estimation a priori « vaut » 15 prospects clos

/** Rendement attendu de chaque segment, du plus intéressant au moins intéressant */
export function segmentReport(s: GameState, opts: { territory?: string; quality?: ProspectionCampaign['quality']; salesIds?: string[]; sectors?: ClientSectorId[]; sizes?: ClientSize[] } = {}): SegmentReport[] {
  const territory = opts.territory ?? 'région';
  const quality = opts.quality ?? 'qualifié';
  const salesIds = opts.salesIds?.length ? opts.salesIds : salesPool(s).map(e => e.id);
  const open = openLeads(s);
  const stats = s.salesStats ?? {};
  // références globales, normalisées sur une PME
  let closedAll = 0, wonAll = 0, normMargin = 0;
  for (const [k, st] of Object.entries(stats)) {
    const size = k.split('|')[1] as ClientSize;
    closedAll += Math.max(0, st.leads - (open.get(k) ?? 0));
    wonAll += st.won; normMargin += st.margin / SIZE_FACTOR(size);
  }
  const conv0 = (wonAll + 0.06 * 40) / (closedAll + 40);
  const defaultDeal = SECTOR_MAP[s.company.sector].unitPrice * 120 * 0.25;
  const deal0 = (normMargin + defaultDeal * 3) / (wonAll + 3);

  return eligibleSegments(s, opts.sectors, opts.sizes).map(({ sector, size }) => {
    const key = segKey(sector, size);
    const st = stats[key] ?? { leads: 0, cost: 0, opps: 0, won: 0, revenue: 0, margin: 0 };
    const closed = Math.max(0, st.leads - (open.get(key) ?? 0));
    const aff = sectorAffinity(s, sector);
    const prior = conv0 * deal0 * SIZE_FACTOR(size) * Math.pow(aff, 1.5);
    const marginPerLead = (st.margin + prior * PRIOR_WEIGHT) / (closed + PRIOR_WEIGHT);
    const costPerLead = campaignForecast(s, { sizes: [size], targetSector: sector, territory, budget: 10000, quality, salesIds, startDay: 0, endDay: 10 }).costPerLead;
    const roi = marginPerLead / Math.max(1, costPerLead);
    const closedCost = st.leads ? st.cost * closed / st.leads : 0;
    const observedRoi = closed >= 10 && closedCost > 0 ? st.margin / closedCost : null;
    const confidence = closed / (closed + PRIOR_WEIGHT);
    return { sector, size, key, leads: st.leads, closed, cost: st.cost, opps: st.opps, won: st.won, revenue: st.revenue, margin: st.margin, costPerLead, marginPerLead, roi, observedRoi, confidence, score: roi * (1 + 0.5 * (1 - confidence)) };
  }).sort((a, b) => b.score - a.score);
}

// ── Besoins à cibler selon la capacité libre ──
/** Part de capacité encore disponible par métier (charge + pipeline), sous le plafond de la délégation */
/** La délégation RH recrute selon la charge et il reste des postes de travail : la production suivra les ventes */
export function productionCanGrow(s: GameState) {
  const rh = s.delegation.rh;
  return rh.enabled && rh.mode === 'charge' && rh.autoRecruit && s.employees.some(e => e.isHead && e.role === 'hr') && s.employees.length < deskCapacity(s);
}

function freeShare(s: GameState) {
  const ceiling = productionCanGrow(s) ? 1 : 0.85;
  const rep = capacityReport(s);
  const m = new Map<string, number>();
  for (const r of rep.roles) {
    const cap = r.capacity + r.upcoming;
    m.set(r.role, cap > 0 ? (cap * ceiling - r.demand - r.pipeline) / cap : -1);
  }
  return m;
}

/** Type de besoin à cibler : celui qui occupe les métiers les plus disponibles. null = toutes les équipes sont pleines */
export function needFocus(s: GameState, size: ClientSize): { type: string; fit: number } | 'tous' | null {
  const free = freeShare(s);
  const byType = new Map<string, { w: number; fit: number }>();
  for (const sid of [s.company.sector, ...s.company.secondarySectors]) {
    for (const tpl of SECTOR_MAP[sid].needs) {
      if (tpl.sizes && !tpl.sizes.includes(size)) continue;
      const fit = Object.entries(tpl.mix).reduce((a, [role, w]) => a + w * Math.max(-1, Math.min(1, free.get(role) ?? -1)), 0);
      const cur = byType.get(tpl.type) ?? { w: 0, fit: 0 };
      byType.set(tpl.type, { w: cur.w + 1, fit: cur.fit + fit });
    }
  }
  const types = [...byType.entries()].map(([type, v]) => ({ type, fit: v.fit / v.w })).sort((a, b) => b.fit - a.fit);
  if (!types.length || types[0].fit <= 0.02) return null;
  const worst = types[types.length - 1].fit;
  // cibler seulement si un métier est nettement plus disponible que les autres
  if (types.length > 1 && types[0].fit > 0.1 && (worst < 0.05 || types[0].fit - worst > 0.2)) return types[0];
  return 'tous';
}

// ── Pilotage par la délégation ──
export function salesPool(s: GameState): Employee[] {
  // les commerciaux d'une agence dirigée qui prospecte sa région restent à la disposition de leur directeur
  const local = new Set(s.sites.filter(x => x.directorId && x.policy.prospect).map(x => x.id));
  return s.employees.filter(e => e.role === 'sales' && e.status === 'actif' && !(e.siteId && local.has(e.siteId)));
}

/** Prospects en attente de premier contact que la délégation traitera */
export function contactBacklog(s: GameState) {
  const min = s.delegation.commercial.minInterest;
  return s.prospects.filter(p => p.status === 'nouveau' && !p.pending && p.interest >= min).length;
}

export function autoQuality(s: GameState): ProspectionCampaign['quality'] {
  const r = s.delegation.commercial;
  if (r.quality !== 'auto') return r.quality;
  // quand les commerciaux sont le goulot, mieux vaut moins de prospects mais plus chauds
  return contactBacklog(s) > salesCapacity(s) * 3 ? 'premium' : 'qualifié';
}

export type CampaignPlan = { sector: ClientSectorId; size: ClientSize; needType: string; quality: ProspectionCampaign['quality']; seg?: SegmentReport; why: string };

/** Ce que la délégation lancerait maintenant, ou la raison pour laquelle elle s'abstient */
export function campaignPlan(s: GameState): { plans: CampaignPlan[]; blocked?: string } {
  const r = s.delegation.commercial;
  if (r.campaignBudget <= 0) return { plans: [], blocked: 'budget de campagne à 0' };
  const activeAuto = s.campaigns.filter(c => c.endDay > s.day && c.auto);
  const activeAll = s.campaigns.filter(c => c.endDay > s.day);
  const slots = Math.min(r.maxCampaigns - activeAuto.length, campaignCapacity(s) - activeAll.length);
  if (slots <= 0) return { plans: [], blocked: activeAuto.length ? undefined : 'capacité de campagnes atteinte' };
  const busy = new Set(activeAll.flatMap(c => c.salesIds));
  const free = salesPool(s).filter(e => !busy.has(e.id));
  if (!free.length) return { plans: [], blocked: 'aucun commercial disponible' };
  if (s.cash - r.campaignBudget < s.cashReserve) return { plans: [], blocked: 'trésorerie sous la réserve' };
  if (contactBacklog(s) > salesCapacity(s) * 6) return { plans: [], blocked: `file de prospects à contacter pleine (${contactBacklog(s)})` };
  const quality = autoQuality(s);
  const manual = r.targeting === 'manuel';
  const segs = segmentReport(s, { territory: r.territory, quality, salesIds: free.map(e => e.id), sectors: manual ? r.sectors : undefined, sizes: manual ? r.sizes : undefined });
  if (!segs.length) return { plans: [], blocked: 'aucun segment accessible dans le ciblage choisi' };
  const running = new Set(activeAuto.map(c => segKey(c.targetSector, c.sizes[0])));
  const plans: CampaignPlan[] = [];

  for (const seg of segs) {
    if (plans.length >= Math.min(slots, free.length)) break;
    if (running.has(seg.key)) continue;
    let needType = 'tous';
    if (r.needFocus === 'capacité') {
      const f = needFocus(s, seg.size);
      // équipes pleines : on ne restreint pas les besoins, les devis s'adapteront (délais, refus)
      if (f !== null && f !== 'tous') needType = f.type;
    }
    const why = seg.observedRoi !== null
      ? `${seg.observedRoi.toFixed(1).replace('.', ',')} € de marge par € investi (mesuré sur ${seg.closed} prospects)`
      : seg.closed ? `prometteur, encore peu testé (${seg.closed} prospects)` : 'segment à explorer';
    plans.push({ sector: seg.sector, size: seg.size, needType, quality, seg, why });
  }
  return { plans };
}

export function runCampaigns(s: GameState): string[] {
  const r = s.delegation.commercial;
  const { plans } = campaignPlan(s);
  if (!plans.length) return [];
  const busy = new Set(s.campaigns.filter(c => c.endDay > s.day).flatMap(c => c.salesIds));
  const free = salesPool(s).filter(e => !busy.has(e.id)).sort((a, b) => b.skill - a.skill);
  const out: string[] = [];
  plans.forEach((p, i) => {
    // répartition des commerciaux libres entre les campagnes
    const salesIds = free.filter((_, j) => j % plans.length === i).map(e => e.id);
    if (!salesIds.length) return;
    const name = `Ciblage ${segmentLabel(p.sector, p.size)}${p.needType !== 'tous' ? ` · ${p.needType}` : ''}`;
    const res = launchCampaign(s, { name, targetSector: p.sector, territory: r.territory, sizes: [p.size], needType: p.needType, budget: r.campaignBudget, days: 10, salesIds, quality: p.quality });
    if (res.ok) {
      const c = s.campaigns[s.campaigns.length - 1]; c.auto = true;
      out.push(`campagne « ${segmentLabel(p.sector, p.size)} » (${eur(r.campaignBudget, true)}, ${p.why})`);
    }
  });
  return out;
}
