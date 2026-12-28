import type { ReactElement } from 'react';
import { Button } from '@ruby/design';
import styles from './Message.module.css';

export { LoadingMessage } from './Loading';

/** Shown where a list would be when it has nothing in it. */
export const EmptyMessage = ({ children }: { readonly children: string }): ReactElement => (
  <p className={styles['empty']}>{children}</p>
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
