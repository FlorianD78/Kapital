// Corrections issues de l'analyse de la partie « Flo Corp ».
import { describe, expect, it } from 'vitest';
import { useGame } from '../src/store/gameStore';
import { comfortCost, upgradeComfort } from '../src/engine/systems/strategy';
import { advanceDay } from '../src/engine/simulation';

const params = { name: 'Flo Corp', ceo: 'Flo', slogan: '', logo: { initials: 'FC', color: '#ec4899', shape: 'circle' as const }, city: 'Rennes', region: 'Bretagne', country: 'France', sector: 'tech' as const, capital: 100000, difficulty: 'normal' as const, premisesId: 3, seed: 1 };

describe('Garde-fous', () => {
  it('le confort coûte selon le nombre réel de postes', () => {
    useGame.getState().newGame(params);
    const s = useGame.getState().game!;
    expect(s.premises.desks).toBe(6);
    expect(comfortCost(s)).toBe(15000); // 2 500 €/poste × 6 (au lieu de 35 000 €)
  });

  it('une grosse dépense demande confirmation avant d\'être appliquée', () => {
    useGame.getState().newGame(params);
    useGame.setState({ game: { ...useGame.getState().game!, cash: 30000 } });
    const r = useGame.getState().act(s => upgradeComfort(s));
    expect(r?.ok).toBe(false);
    expect(useGame.getState().game!.premises.comfort).toBe(3); // rien n'est appliqué
    const modal = useGame.getState().modals[useGame.getState().modals.length - 1];
    expect(modal?.type).toBe('confirm');
    expect((modal as any).text).toContain('50 %');
    (modal as any).onConfirm();
    expect(useGame.getState().game!.premises.comfort).toBe(4);
    expect(useGame.getState().game!.cash).toBe(15000);
  });

  it('une petite dépense passe sans confirmation', () => {
    useGame.getState().newGame(params);
    useGame.setState({ modals: [] });
    const r = useGame.getState().act(s => upgradeComfort(s));
    expect(r?.ok).toBe(true);
    expect(useGame.getState().modals.length).toBe(0);
  });

  it('un prospect contacté sans intérêt passe en perdu', () => {
    useGame.getState().newGame(params);
    const s = structuredClone(useGame.getState().game!);
    s.companies.push({ id: 'cx', name: 'X', sector: 'finance', size: 'TPE', city: 'Rennes', region: 'Bretagne', revenue: 1, headcount: 2, budgetFactor: 1, priceSensitivity: 1, paymentDelay: 0, unpaidRisk: 0, satisfaction: -1, loyalty: 30, isClient: false, firstContactDay: 0, totalBilled: 0, contracts: [], nextNeedDay: -1, potential: 1, notes: [] });
    s.prospects.push({ id: 'px', companyId: 'cx', status: 'contacté', interest: 0, quality: 'standard', source: 'campagne', createdDay: 0, lastContactDay: 0, log: [] });
    advanceDay(s);
    expect(s.prospects.find(p => p.id === 'px')!.status).toBe('perdu');
  });
});
