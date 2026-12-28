'use client';

import { createContext, useCallback, useContext, useState, type ReactElement, type ReactNode } from 'react';
import type { ManagerProof } from '@ruby/contracts';
import type { ActionAnswer } from '@ruby/mobile-backend/bridge';
import { ManagerPinDialog, type PinOutcome } from './ManagerPinDialog';

type Run<Value> = (manager: ManagerProof | null) => Promise<ActionAnswer<Value>>;
/** Asks for a manager's PIN only when the phone says that this step needs one. */
type WithApproval = <Value>(what: string, run: Run<Value>, isAlways?: boolean) => Promise<ActionAnswer<Value>>;

interface Request {
  readonly what: string;
  readonly send: (proof: ManagerProof) => Promise<PinOutcome>;
  readonly cancel: () => void;
}

const ApprovalContext = createContext<WithApproval | null>(null);
const cancelled = { ok: false, code: 'approvalCancelled', message: 'Nothing was changed', waitSeconds: 0 } as const;

export function ApprovalProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const [request, setRequest] = useState<Request | null>(null);

  const withApproval = useCallback<WithApproval>(async (what, run, isAlways = false) => {
    if (!isAlways) {
      const first = await run(null);
      if (first.ok || first.code !== 'managerNeeded') return first;
    }
    return new Promise((resolve) => {
      const finish = (answer: Awaited<ReturnType<typeof run>>): void => {
        setRequest(null);
        resolve(answer);
      };
      setRequest({
        what,
        cancel: () => finish(cancelled),
        send: async (proof) => {
          const answer = await run(proof);
          if (!answer.ok && (answer.code === 'pinWrong' || answer.code === 'locked')) {
            return { isDone: false, waitSeconds: answer.waitSeconds };
          }
          finish(answer);
          return { isDone: true, waitSeconds: 0 };
        },
      });
    });
  }, []);

  return (
    <ApprovalContext value={withApproval}>
      {children}
      {request && <ManagerPinDialog what={request.what} onSend={request.send} onCancel={request.cancel} />}
    </ApprovalContext>
  );
}

export function useApproval(): WithApproval {
  const withApproval = useContext(ApprovalContext);
  if (!withApproval) throw new Error('Manager approval is not available here');
  return withApproval;
}
