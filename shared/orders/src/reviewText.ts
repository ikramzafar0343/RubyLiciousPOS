const reasons: Readonly<Record<string, string>> = {
  overpaid: 'more money was taken than the total',
  partlyPaid: 'less money was taken than the total',
  paidAndCancelled: 'it is cancelled, but money was taken',
  refundedTooMuch: 'more money was given back than taken',
  cancelledAndCompleted: 'one counter cancelled it and another handed it over',
  editedOnBoth: 'two counters changed the items, and the first change is used',
};

/** Why a manager must look at something, in plain words. */
export const reviewText = (reason: string): string =>
  reasons[reason] ?? 'the cloud did not use this work. Tell your support person';
