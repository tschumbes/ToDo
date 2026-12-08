import type { Category } from '../domain/types';

/** Standardkategorien – feste IDs, damit zwei Geräte beim ersten Start keine Duplikate erzeugen */
export const DEFAULT_CATEGORIES: Omit<Category, 'createdAt'>[] = [
  { id: 'privat', name: 'Privat', color: 'violet', icon: 'heart', order: 0 },
  { id: 'haushalt', name: 'Haushalt', color: 'teal', icon: 'home', order: 1 },
  { id: 'arbeit', name: 'Arbeit', color: 'blue', icon: 'briefcase', order: 2 },
  { id: 'einkaufen', name: 'Einkaufen', color: 'orange', icon: 'shopping-cart', order: 3 },
  { id: 'finanzen', name: 'Finanzen', color: 'green', icon: 'wallet', order: 4 },
  { id: 'gesundheit', name: 'Gesundheit', color: 'pink', icon: 'heart-pulse', order: 5 },
  { id: 'sonstiges', name: 'Sonstiges', color: 'slate', icon: 'circle-dot', order: 6 },
];
