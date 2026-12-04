// Index id → objet pour les listes parcourues en boucle (projets, salariés).
// Le cache est lié au tableau lui-même et à sa longueur : un ajout (push) ou un remplacement du tableau
// (filter lors d'un licenciement, nouvelle copie après une action) le reconstruit automatiquement.
import type { ClientCompany as Company, Employee, GameState, Invoice, Opportunity, Project, Prospect } from './types';

type Index<T> = { len: number; map: Map<string, T> };
const cache = new WeakMap<object, Index<any>>();

function indexOf<T extends { id: string }>(arr: T[]): Map<string, T> {
  let c = cache.get(arr);
  if (c && c.len < arr.length) {
    // le même tableau a grandi : ce sont des ajouts en fin (push), on complète l'index
    for (let i = c.len; i < arr.length; i++) c.map.set(arr[i].id, arr[i]);
    c.len = arr.length;
  } else if (!c || c.len !== arr.length) {
    c = { len: arr.length, map: new Map(arr.map(x => [x.id, x])) };
    cache.set(arr, c);
  }
  return c.map;
}

export const companyById = (s: GameState, id: string | undefined): Company | undefined => (id ? indexOf(s.companies).get(id) : undefined);
export const invoiceById = (s: GameState, id: string | undefined): Invoice | undefined => (id ? indexOf(s.invoices).get(id) : undefined);
export const opportunityById = (s: GameState, id: string | undefined): Opportunity | undefined => (id ? indexOf(s.opportunities).get(id) : undefined);
export const prospectById = (s: GameState, id: string | undefined): Prospect | undefined => (id ? indexOf(s.prospects).get(id) : undefined);
export const projectById = (s: GameState, id: string | undefined): Project | undefined => (id ? indexOf(s.projects).get(id) : undefined);
export const employeeById = (s: GameState, id: string | undefined): Employee | undefined => (id ? indexOf(s.employees).get(id) : undefined);
