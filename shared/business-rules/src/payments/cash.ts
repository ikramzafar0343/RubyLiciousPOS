import { addPaisa, rupees, toPaisa, type Paisa } from '../money/paisa.ts';

export interface DrawerMoney {
  readonly openingPaisa: Paisa;
  readonly takenPaisa: Paisa;
  readonly refundedPaisa: Paisa;
  readonly putInPaisa: Paisa;
  readonly takenOutPaisa: Paisa;
}

/** The cash that should be in the drawer now. */
export function expectedInDrawer(money: DrawerMoney): Paisa {
  return toPaisa(
    addPaisa(money.openingPaisa, money.takenPaisa, money.putInPaisa) - money.refundedPaisa - money.takenOutPaisa,
  );
}

/** Up to four amounts a customer is likely to hand over: exact, the next 500, the next 1,000 and one 5,000 note. */
export function likelyCash(totalPaisa: Paisa): Paisa[] {
  if (totalPaisa <= 0) return [];
  const nextStep = (step: number): Paisa => toPaisa(Math.ceil(totalPaisa / rupees(step)) * rupees(step));
  const amounts = [totalPaisa, nextStep(500), nextStep(1_000), rupees(5_000)];
  return [...new Set(amounts)].filter((amount) => amount >= totalPaisa);
}
