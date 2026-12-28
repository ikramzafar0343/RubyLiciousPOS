'use client';

import { useRef, useState, type SyntheticEvent } from 'react';
import type { ActionAnswer } from '@ruby/desktop-backend/bridge';

interface Submit {
  readonly problem: string | null;
  readonly isBusy: boolean;
  readonly submit: (event?: SyntheticEvent) => void;
}

/** Sends a form once. A second click while it is being saved does nothing, and a failure keeps the form. */
export function useSubmit<Value>(send: () => Promise<ActionAnswer<Value>>, onDone?: (value: Value) => void): Submit {
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isRunning = useRef(false);

  const run = async (): Promise<void> => {
    if (isRunning.current) return;
    isRunning.current = true;
    setIsBusy(true);
    setProblem(null);
    const answer = await send();
    isRunning.current = false;
    setIsBusy(false);
    if (answer.ok) onDone?.(answer.value);
    else setProblem(answer.message);
  };

  return {
    problem,
    isBusy,
    submit: (event) => {
      event?.preventDefault();
      void run();
    },
  };
}
