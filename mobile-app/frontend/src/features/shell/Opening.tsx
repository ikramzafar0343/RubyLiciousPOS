'use client';

import type { ReactElement } from 'react';
import { HatPattern } from '@ruby/design';
import styles from './Opening.module.css';

/** The first thing on the screen while the app opens. It goes as soon as the app is ready, never later. */
export const Opening = (): ReactElement => (
  <main className={styles['opening']}>
    <HatPattern />
    <div className={styles['middle']}>
      <img src="/logo.webp" alt="" width={148} height={148} className={styles['logo']} />
      <h1 className={styles['name']}>Ruby Licious</h1>
      <p className={styles['promise']}>We serve better</p>
      <span aria-hidden="true" className={styles['track']}>
        <span className={styles['bar']} />
      </span>
      <p role="status" className={styles['text']}>
        Opening…
      </p>
    </div>
  </main>
);
