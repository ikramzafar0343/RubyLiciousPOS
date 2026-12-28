'use client';

import { useState, type ReactElement } from 'react';
import { initialsOf } from '@ruby/orders';
import styles from './Dish.module.css';
import { usePictureAddress } from './usePictureAddress';

interface DishProps {
  readonly picture: string | null;
  /** The first letters are shown when there is no picture. */
  readonly name: string;
  readonly size: 40 | 44 | 48 | 60 | 124;
}

/** The picture of a dish. Its name is always written next to it, so it is not read aloud. */
export function Dish({ picture, name, size }: DishProps): ReactElement {
  const [broken, setBroken] = useState<string | null>(null);
  const address = usePictureAddress(picture);
  if (address === null || broken === address) {
    return (
      <span aria-hidden="true" className={styles['letters']} data-size={size}>
        {initialsOf(name)}
      </span>
    );
  }
  return (
    <img
      src={address}
      alt=""
      width={size}
      height={size}
      draggable={false}
      onError={() => setBroken(address)}
      className={styles['dish']}
    />
  );
}
