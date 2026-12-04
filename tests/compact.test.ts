import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { compactState } from '../src/engine/compact';
import { metrics } from '../src/engine/systems/finance';
import { isActive } from '../src/engine/systems/projects';

const FIXTURE = '/home/claude/qa/fixture.json';

describe('allègement de l\'état', () => {
  it.skipIf(!existsSync(FIXTURE))('garde les totaux, les projets en cours et les factures à encaisser', () => {
    const s = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    s.day += 900; // vieillit artificiellement la partie
    const m0 = metrics(s);
    const active0 = s.projects.filter(isActive).length;
    const unpaid0 = s.invoices.filter((i: any) => i.status !== 'payée').length;
    compactState(s);
    const m1 = metrics(s);
    expect(m1.revenue12).toBe(m0.revenue12);
    expect(m1.receivables).toBe(m0.receivables);
    expect(s.projects.filter(isActive).length).toBe(active0);
    expect(s.invoices.filter((i: any) => i.status !== 'payée').length).toBe(unpaid0);
    const ids = new Set(s.projects.map((p: any) => p.id));
    for (const e of s.employees) for (const a of e.assignments) expect(ids.has(a)).toBe(true);
  });
});
