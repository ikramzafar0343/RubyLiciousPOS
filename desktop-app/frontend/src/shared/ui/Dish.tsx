'use client';

import { useState, type ReactElement } from 'react';
import { pictureAddress } from '@/shared/menu/pictures';
import { initialsOf } from '@/shared/format/text';
import styles from './Dish.module.css';

interface DishProps {
  readonly picture: string | null;
  /** The first letters are shown when there is no picture. */
  readonly name: string;
  readonly size: 40 | 44 | 48 | 60 | 164;
}

/** The picture of a dish. Its name is always written next to it, so it is not read aloud. */
export function Dish({ picture, name, size }: DishProps): ReactElement {
  const [broken, setBroken] = useState<string | null>(null);
  if (picture === null || broken === picture) {
    return (
      <span aria-hidden="true" className={styles['letters']} data-size={size}>
        {initialsOf(name)}
      </span>
    );
  }
  return (
    <img
      src={pictureAddress(picture)}
      alt=""
      width={size}
      height={size}
      draggable={false}
      onError={() => setBroken(picture)}
      className={styles['dish']}
    />
  );
}
