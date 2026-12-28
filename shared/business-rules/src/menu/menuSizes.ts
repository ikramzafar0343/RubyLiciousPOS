export const sizeSets = ['one', 'mediumLarge', 'singleMeal', 'people'] as const;
export type SizeSet = (typeof sizeSets)[number];

/** The sizes of each set, in the order of their prices. An item with one price has no size name. */
export const sizeNames: Readonly<Record<SizeSet, readonly (string | null)[]>> = {
  one: [null],
  mediumLarge: ['Medium', 'Large'],
  singleMeal: ['Single', 'Meal'],
  people: ['2 people', '3 people', '4 people', '5 people', '6 people'],
};
