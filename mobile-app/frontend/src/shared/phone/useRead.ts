'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActionInputs, ActionName, ActionResults } from '@ruby/mobile-backend/bridge';
import { ask } from './bridge';

export interface Reading<Value> {
  /** The newest data. It stays while newer data is being read. */
  readonly value: Value | null;
  readonly problem: string | null;
  readonly reload: () => Promise<void>;
}

/** Reads from the phone now, and again whenever the input or `version` changes. */
export function useRead<Name extends ActionName>(
  name: Name,
  input: ActionInputs[Name],
  version: string | number = '',
): Reading<ActionResults[Name]> {
  const [value, setValue] = useState<ActionResults[Name] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const question = useRef(0);
  const inputText = JSON.stringify(input);

  const reload = useCallback(() => {
    question.current += 1;
    const mine = question.current;
    return ask(name, JSON.parse(inputText) as ActionInputs[Name]).then((answer) => {
      // An older answer that comes late must not replace a newer one.
      if (question.current !== mine) return;
      setProblem(answer.ok ? null : answer.message);
      if (answer.ok) setValue(answer.value);
    });
  }, [name, inputText]);

  useEffect(() => {
    void reload();
  }, [reload, version]);

  return { value, problem, reload };
}
