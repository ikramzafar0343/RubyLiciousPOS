import type { ReactElement } from 'react';
import { Button } from '@ruby/design';
import styles from './Message.module.css';

/** Shown where a list would be when it has nothing in it. */
export const EmptyMessage = ({ children }: { readonly children: string }): ReactElement => (
  <p className={styles['empty']}>{children}</p>
);

/** Reading takes a few milliseconds, so this is seen only on a slow PC. */
export const LoadingMessage = (): ReactElement => (
  <p role="status" className={styles['loading']}>
    Opening…
  </p>
);

interface ProblemMessageProps {
  readonly text: string;
  readonly onRetry: () => void;
}

export const ProblemMessage = ({ text, onRetry }: ProblemMessageProps): ReactElement => (
  <div role="alert" className={styles['problem']}>
    <p>{text}</p>
    <Button onClick={onRetry}>Try again</Button>
  </div>
);
