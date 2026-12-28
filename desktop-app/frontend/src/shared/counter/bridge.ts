import type { ActionAnswer, ActionInput, ActionName, ActionResults, CounterBridge } from '@ruby/desktop-backend/bridge';

declare global {
  interface Window {
    /** Provided by the preload script of the Windows app. */
    readonly counter?: CounterBridge;
  }
}

/** The PC behind this screen. Pages are also built without a PC, so it is asked for only when needed. */
export function thisCounter(): CounterBridge {
  const { counter } = window;
  if (!counter) throw new Error('This screen works only inside the Ruby Licious app');
  return counter;
}

export type Failure = Extract<ActionAnswer<never>, { ok: false }>;

/** Asks the PC to do one thing. The answer is typed by the name of the action. */
export async function ask<Name extends ActionName>(
  name: Name,
  input: ActionInput<Name>,
): Promise<ActionAnswer<ActionResults[Name]>> {
  // TypeScript cannot follow that an action and its input belong together, so it is said once, here.
  const action = thisCounter()[name] as (input: ActionInput<Name>) => Promise<ActionAnswer<ActionResults[Name]>>;
  return action(input);
}
