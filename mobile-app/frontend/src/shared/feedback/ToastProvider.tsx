'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { classNames } from '@ruby/design';
import styles from './ToastProvider.module.css';

interface Toast {
  readonly id: number;
  readonly text: string;
  readonly isProblem: boolean;
  readonly undo: (() => void) | null;
}

export interface Feedback {
  readonly say: (text: string, undo?: () => void) => void;
  readonly warn: (text: string) => void;
}

const FeedbackContext = createContext<Feedback | null>(null);
const shownMs = 7_000;

/** One short message at the bottom. A step that can be undone offers it here (UI-19). */
export function ToastProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const [toast, setToast] = useState<Toast | null>(null);
  const show = useCallback((text: string, isProblem: boolean, undo: (() => void) | null) => {
    setToast((last) => ({ id: (last?.id ?? 0) + 1, text, isProblem, undo }));
  }, []);
  const feedback = useMemo<Feedback>(
    () => ({ say: (text, undo) => show(text, false, undo ?? null), warn: (text) => show(text, true, null) }),
    [show],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), shownMs);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <FeedbackContext value={feedback}>
      {children}
      <div role={toast?.isProblem ? 'alert' : 'status'} className={styles['place']}>
        {toast && (
          <div key={toast.id} className={classNames(styles['toast'], toast.isProblem && styles['problem'])}>
            {toast.text}
            {toast.undo && (
              <button
                type="button"
                className={styles['undo']}
                onClick={() => {
                  setToast(null);
                  toast.undo?.();
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </FeedbackContext>
  );
}

export function useFeedback(): Feedback {
  const feedback = useContext(FeedbackContext);
  if (!feedback) throw new Error('Feedback is not available here');
  return feedback;
}
