import { COMMON, type Currency } from "./fx";

export const CARD_STORAGE_KEY = "huiguan.cards.v1";
export const MAX_CARDS = 8;
// null means automatic defaults, which follow the current base and provider.
export type CardSelection = string[] | null;

export function restoreCards(value: unknown): CardSelection {
  if (!Array.isArray(value)) return null;
  const codes: string[] = [];
  for (const code of value) {
    if (typeof code === "string" && /^[A-Z]{3}$/.test(code) && !codes.includes(code)) codes.push(code);
    if (codes.length === MAX_CARDS) break;
  }
  return codes.length ? codes : null;
}

export function defaultCards(base: string, currencies: Currency[]): string[] {
  const available = new Set(currencies.map(c => c.code));
  const first = COMMON.filter(code => code !== base && (!available.size || available.has(code)));
  return [...new Set([...first, ...available])].filter(code => code !== base).slice(0, 4);
}

// Filtering is display-only. A temporary provider gap or a base change must
// never remove cards from the stored order, even when every card is hidden.
export function visibleCards(cards: CardSelection, base: string, currencies: Currency[]): string[] {
  const available = new Set(currencies.map(c => c.code));
  const visible = cards?.filter(code => code !== base && (!available.size || available.has(code)));
  return visible?.length ? visible : defaultCards(base, currencies);
}

export function appendCards(cards: string[], additions: string[], base: string, currencies: Currency[]): string[] {
  const available = new Set(currencies.map(c => c.code));
  return restoreCards([...cards, ...additions.filter(code => code !== base && available.has(code))]) ?? [];
}

export function moveCard(cards: string[], from: number, to: number): string[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 ||
      from >= cards.length || to >= cards.length || from === to) return cards;
  const next = [...cards];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function findCards(currencies: Currency[], base: string, selected: string[], search: string): Currency[] {
  const query = search.trim().toLowerCase();
  return currencies.filter(c => c.code !== base && !selected.includes(c.code) &&
    `${c.code} ${c.name} ${c.englishName}`.toLowerCase().includes(query));
}
