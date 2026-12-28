import { isUuid } from '@ruby/business-rules';

/** The pictures of the approved design. They are part of the app, so they work offline. */
export const pictureNames = [
  'zinger',
  'zcheese',
  'zpizza',
  'fillet',
  'cpatty',
  'ccpatty',
  'grill',
  'gcheese',
  'anda',
  'danda',
  'canda',
  'cdanda',
  'ddshami',
  'cddshami',
  'pitta',
  'beef',
  'beefd',
  'nuggets',
  'shawarma',
  'platter',
  'wrap',
  'roll',
  'sandwich',
  'fries',
  'tea',
  'coldcoffee',
  'mango',
  'shake',
  'icshake',
  'juice',
  'mint',
  'deal',
] as const;

/** A photo that a manager added has an ID for a name and comes from the database of this device. */
export const pictureAddress = (picture: string): string =>
  isUuid(picture) ? `/saved-pictures/${picture}.webp` : `/pictures/${picture}.webp`;

const categoryPictures: Readonly<Record<string, string>> = {
  All: 'zinger',
  Burgers: 'beefd',
  Shawarma: 'shawarma',
  'Wraps & rolls': 'roll',
  Sandwiches: 'sandwich',
  'Fries & nuggets': 'fries',
  'Tea & coffee': 'tea',
  Shakes: 'icshake',
  'Juices & sodas': 'mint',
  Deals: 'deal',
};

/** The categories of the approved menu. They stay to choose from when a category becomes empty. */
export const menuCategories: readonly string[] = Object.keys(categoryPictures).filter((name) => name !== 'All');

export const categoryPicture = (category: string, firstItem: string): string => categoryPictures[category] ?? firstItem;
