import assert from 'node:assert/strict';
import { test } from 'vitest';
import { calculateOrderTotals, formatRupees, rupees, toPaisa } from '@ruby/business-rules';
import type { OrderLinePayload } from '@ruby/contracts';
import { encodeDrawer, encodePaper, withoutCommands } from './encodePaper.ts';
import { changedTicketLines, firstTicketLines, kitchenPaper } from './kitchenTicket.ts';
import { shiftPaper } from './otherPapers.ts';
import type { Paper, PaperColumns } from './paper.ts';
import { drawingKey, textsToDraw } from './pictures.ts';
import { cleanText } from './printText.ts';
import { isFinishedAnswer, isStatusAnswer, readFault } from './printerStatus.ts';
import { receiptPaper, type ReceiptInput, type ReceiptOrder } from './receipt.ts';

const none = toPaisa(0);
const line = (
  itemName: string,
  price: number,
  quantity = 1,
  parts: Partial<OrderLinePayload> = {},
): OrderLinePayload => ({
  lineId: 'line',
  menuItemId: 'item',
  itemName,
  sizeName: null,
  unitPricePaisa: rupees(price),
  quantity,
  discountPaisa: none,
  note: null,
  ...parts,
});

function orderOf(lines: readonly OrderLinePayload[], parts: Partial<ReceiptOrder> = {}): ReceiptOrder {
  const amounts = { lines, discountPaisa: none, chargesPaisa: none, taxPaisa: none, ...parts };
  const { totalPaisa } = calculateOrderTotals(amounts);
  return {
    orderNumber: 'D1-001',
    orderType: 'takeaway',
    stage: 'kitchen',
    tableName: null,
    customerPhone: null,
    deliveryAddress: null,
    refundedPaisa: none,
    staffName: 'Test cashier',
    ...amounts,
    totalPaisa,
    keptPaisa: totalPaisa,
    payments: [{ method: 'cash', amountPaisa: totalPaisa, tenderedPaisa: toPaisa(totalPaisa + 50_000) }],
    ...parts,
  };
}

const heading = {
  name: 'Ruby Licious',
  tagline: 'We serve better',
  address: '',
  phone: '0300-4000557',
  instagram: '@ruby_licious',
  message: 'Free delivery',
};
const inputOf = (order: ReceiptOrder, copyNumber = 1): ReceiptInput => ({
  heading,
  order,
  orderedAt: '28 Dec 2026, 2:43\u202Fpm',
  copyNumber,
});

/** Reads the bytes as a simple printer does, and gives the printed lines. */
function printed(paper: Paper, columns: PaperColumns = 48): string[] {
  const bytes = encodePaper(paper, columns);
  assert.deepEqual([...bytes.slice(0, 2)], [0x1b, 0x40], 'starts clean');
  let text = '';
  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes[index] ?? 0;
    if (byte === 0x1b) index += bytes[index + 1] === 0x40 ? 1 : 2;
    else if (byte === 0x1d) index += bytes[index + 1] === 0x56 ? 3 : 2;
    else text += String.fromCharCode(byte);
  }
  return text.trimEnd().split('\n');
}

test('a receipt shows every part, and the amounts at the right edge', () => {
  const lines = [line('Zinger Burger', 400, 2, { sizeName: 'Single', note: 'Chipotle sauce' }), line('Karak Tea', 150)];
  assert.deepEqual(printed(receiptPaper(inputOf(orderOf(lines)))), [
    'Ruby Licious',
    'We serve better',
    '0300-4000557',
    '-'.repeat(48),
    'D1-001',
    'Takeaway',
    '28 Dec 2026, 2:43 pm',
    'Served by Test cashier',
    '-'.repeat(48),
    '2 x Zinger Burger, Single, Chipotle sauce    800',
    '1 x Karak Tea                                150',
    '-'.repeat(48),
    'TOTAL                                     Rs 950',
    'Cash                                    Rs 1,450',
    'Change                                    Rs 500',
    'Paid',
    '',
    'Free delivery',
    '@ruby_licious',
  ]);
});

test('an unpaid, a cancelled and a second paper say so', () => {
  const unpaid = orderOf([line('Fries', 250)], { keptPaisa: none, payments: [] });
  const bill = printed(receiptPaper(inputOf(unpaid)));
  assert.equal(bill.filter((text) => text === 'UNPAID: NOT A RECEIPT').length, 2);
  assert.ok(bill.includes(`To pay${' '.repeat(36)}Rs 250`));
  const cancelled = orderOf([line('Fries', 250)], { stage: 'cancelled', keptPaisa: none, refundedPaisa: rupees(250) });
  const refund = printed(receiptPaper(inputOf(cancelled)));
  assert.ok(refund.includes('CANCELLED: NOT A RECEIPT') && refund.some((text) => text.startsWith('Given back')));
  assert.ok(!refund.includes('Paid'));
  assert.ok(printed(receiptPaper(inputOf(orderOf([line('Fries', 250)]), 3))).includes('DUPLICATE, COPY 3'));
});

test('a paper that does not add up, or an amount without room, is refused', () => {
  const wrong = orderOf([line('Fries', 250)], { totalPaisa: rupees(200) });
  assert.throws(() => receiptPaper(inputOf(wrong)), { code: 'totalDoesNotMatch' });
  const huge: Paper = [{ kind: 'amount', text: 'x', amount: 'Rs 1'.padEnd(30, '0'), size: 'normal', isBold: false }];
  assert.throws(() => encodePaper(huge, 42), { code: 'amountCannotPrint' });
});

test('2,000 random receipts keep every amount whole, on its own line, inside the paper', () => {
  let seed = 11;
  const next = (limit: number): number => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) % limit;
  for (let count = 0; count < 2_000; count += 1) {
    const lines = Array.from({ length: 1 + next(6) }, (_, index) => {
      const name = Array.from({ length: 1 + next(7) }, () => 'w'.repeat(1 + next(count % 10 === 0 ? 60 : 12)));
      return line(`N${index} ${name.join(' ')}`, 1 + next(90_000), 1 + next(99));
    });
    const order = orderOf(lines);
    const columns = count % 2 === 0 ? 48 : 42;
    const rows = printed(receiptPaper(inputOf(order)), columns);
    assert.ok(rows.every((row) => row.length <= columns));
    lines.forEach((item, index) => {
      const amount = formatRupees(toPaisa(item.unitPricePaisa * item.quantity)).replace('Rs ', '');
      const row = rows.find(
        (text) => text.startsWith(`${item.quantity} x N${index} `) || text.includes(` x N${index}  `),
      );
      assert.ok(row?.endsWith(` ${amount}`), `${row} | ${amount}`);
    });
    assert.ok(rows.some((row) => row.startsWith('TOTAL') && row.endsWith(` ${formatRupees(order.totalPaisa)}`)));
  }
});

test('a name cannot give the printer a command', () => {
  assert.equal(cleanText('Tea\u001Bp\u0000\n\u202E  \u201Chot\u201D \u2013 now\u2026'), 'Tea p "hot" - now...');
  const bytes = encodePaper(receiptPaper(inputOf(orderOf([line('A\u0010\u0014\u0001B', 5)]))), 48);
  assert.equal(Buffer.from(bytes).indexOf(Buffer.of(0x10)), -1);
});

test('Urdu is a picture, and without the picture nothing is printed', () => {
  const paper = receiptPaper(inputOf(orderOf([line('\u0628\u0631\u06AF\u0631', 400)])));
  assert.throws(() => encodePaper(paper, 48), { code: 'textCannotPrint' });
  const [drawing, ...others] = textsToDraw(paper);
  assert.ok(drawing && others.length === 0);
  const picture = { widthBytes: 72, height: 100, dots: new Uint8Array(7_200).fill(0x10) };
  const pictures = { logo: null, texts: new Map([[drawingKey(drawing), picture]]) };
  const bytes = Buffer.from(encodePaper(paper, 48, pictures));
  assert.ok(bytes.includes(Buffer.of(0x1d, 0x76, 0x30, 0, 72, 0, 96, 0)) && bytes.includes(Buffer.of(72, 0, 4, 0)));
  assert.ok(bytes.includes(Buffer.from('400\n')), 'the amount follows its name');
  assert.throws(() => encodePaper(paper, 42, pictures), { code: 'pictureCannotPrint' });
});

test('a picture never contains a real-time command', () => {
  const safe = withoutCommands(Uint8Array.of(0x10, 0x04, 0x10, 0x10, 0x05, 0x10, 0x14, 0x10));
  assert.deepEqual([...safe], [0, 0x04, 0x10, 0, 0x05, 0, 0x14, 0x10]);
});

test('the kitchen sees dishes without prices, and later only what changed', () => {
  const zinger = line('Zinger Burger', 400, 2, { sizeName: 'Single' });
  const ticket = { orderNumber: 'D1-002', orderType: 'dine_in', tableName: '4', sentAt: 'now', copyNumber: 1 } as const;
  const first = printed(kitchenPaper({ ...ticket, lines: firstTicketLines([zinger]) }));
  assert.deepEqual(first.slice(0, 7), [
    'KITCHEN: NOT A RECEIPT',
    'D1-002',
    'Dine in, table 4',
    'now',
    '-'.repeat(48),
    '2 x Zinger Burger',
    'Single',
  ]);
  assert.ok(!first.join(' ').includes('400'));
  const changes = changedTicketLines(
    [zinger, line('Tea', 100), line('Fries', 250)],
    [{ ...zinger, quantity: 3 }, line('Fries', 300), line('Cola', 90)],
  );
  assert.deepEqual(
    changes.map(({ change, quantity, name }) => `${change} ${quantity} ${name}`),
    ['add 1 Zinger Burger', 'cancel 1 Tea', 'add 1 Cola'],
  );
  const second = printed(kitchenPaper({ ...ticket, lines: changes }));
  assert.ok(second.includes('CHANGED ORDER') && second.includes('CANCEL 1 x Tea'));
});

test('a shift report shows the difference', () => {
  const money = {
    openingPaisa: rupees(5_000),
    takenPaisa: rupees(3_000),
    refundedPaisa: rupees(100),
    putInPaisa: none,
    takenOutPaisa: rupees(900),
  };
  const report = { counterName: 'D1', openedBy: 'A', openedAt: '1', closedBy: 'B', closedAt: '2', money };
  const rows = printed(shiftPaper({ ...report, countedPaisa: rupees(6_950) }, 1));
  assert.match(rows.at(-1) ?? '', /^Short by +Rs 50$/);
});

test('the answers of a printer are read bit by bit', () => {
  assert.equal(readFault(1, 0x12), null);
  assert.equal(readFault(1, 0x1a), 'offline');
  assert.equal(readFault(2, 0x16), 'coverOpen');
  assert.equal(readFault(2, 0x32), 'paperOut');
  assert.equal(readFault(3, 0x1a), 'printerError');
  assert.equal(readFault(4, 0x72), 'paperOut');
  assert.equal(readFault(4, 0x1e), null, 'paper is nearly finished, but it still prints');
  assert.ok(isStatusAnswer(0x12) && !isStatusAnswer(0x00) && isFinishedAnswer(0x00) && !isFinishedAnswer(0x12));
  assert.deepEqual([...encodeDrawer().slice(2)], [0x1b, 0x70, 0, 25, 250]);
});
