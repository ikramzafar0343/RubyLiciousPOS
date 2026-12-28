import type { ReactElement, ReactNode } from 'react';
import { ConnectionPill } from './ConnectionPill';
import styles from './Screen.module.css';

interface ScreenProps {
  readonly title: string;
  readonly subtitle: string;
  /** Shown in the header, before the connection button. */
  readonly tools?: ReactNode;
  /** A row of filters under the header. */
  readonly filters?: ReactNode;
  readonly children: ReactNode;
}

/** The light area of every module: a header that stays and a content area that scrolls. */
export function Screen({ title, subtitle, tools, filters, children }: ScreenProps): ReactElement {
  return (
    <main className={styles['screen']}>
      <header className={styles['header']}>
        <div className={styles['titles']}>
          <h1 className={styles['title']}>{title}</h1>
          <p className={styles['subtitle']}>{subtitle}</p>
        </div>
        {tools}
        <ConnectionPill />
      </header>
      {filters !== undefined && <div className={styles['filters']}>{filters}</div>}
      {children}
    </main>
  );
}

/** The part of a screen that scrolls. */
export function ScrollArea({ children }: { readonly children: ReactNode }): ReactElement {
  return <div className={styles['scroll']}>{children}</div>;
}

export const FilterDivider = (): ReactElement => <span aria-hidden="true" className={styles['divider']} />;
