import type { MenuItem } from '@ruby/desktop-backend/bridge';

/** Categories in the order of the menu. */
export const categoriesOf = (items: readonly MenuItem[]): string[] => [...new Set(items.map((item) => item.category))];

export const itemsIn = (items: readonly MenuItem[], category: string | null): readonly MenuItem[] =>
  category === null ? items : items.filter((item) => item.category === category);

/** Every typed word must be somewhere in the name, heading or category. */
export function matches({ name, heading, category }: MenuItem, typed: string): boolean {
  const text = `${name} ${heading} ${category}`.toLowerCase();
  return typed
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export function groupByHeading(items: readonly MenuItem[]): ReadonlyArray<readonly [string, readonly MenuItem[]]> {
  const groups = new Map<string, MenuItem[]>();
  for (const item of items) {
    const group = groups.get(item.heading);
    if (group) group.push(item);
    else groups.set(item.heading, [item]);
  }
  return [...groups];
}
