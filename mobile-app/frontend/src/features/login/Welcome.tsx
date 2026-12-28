'use client';

import type { ReactElement, ReactNode } from 'react';
import { Button, HatPattern } from '@ruby/design';
import styles from './Welcome.module.css';

interface WelcomeProps {
  readonly text: string;
  readonly children?: ReactNode;
}

/** The brand page around the PIN, the start of a shift and the first setup. */
export function Welcome({ text, children }: WelcomeProps): ReactElement {
  return (
    <main className={styles['welcome']}>
      <HatPattern />
      <div className={styles['brand']}>
        <img src="/logo.webp" alt="Ruby Licious" width={116} height={116} />
        <div>
          <h1 className={styles['promise']}>We serve better</h1>
          <p role="status" className={styles['text']}>
            {text}
          </p>
        </div>
      </div>
      {children !== undefined && <div className={styles['area']}>{children}</div>}
    </main>
  );
}

interface MessageProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly button?: string;
  readonly onPress?: () => void;
}

/** Something that stops the app, and what to do about it. */
export function Message({ title, children, button, onPress }: MessageProps): ReactElement {
  return (
    <div role="alert" className={styles['form']}>
      <h2 className={styles['title']}>{title}</h2>
      <p className={styles['help']}>{children}</p>
      {button !== undefined && (
        <Button look="ink" size="large" isWide onClick={onPress}>
          {button}
        </Button>
      )}
    </div>
  );
}
