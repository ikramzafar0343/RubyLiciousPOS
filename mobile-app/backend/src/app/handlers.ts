import { businessDate, RuleError } from '@ruby/business-rules';
import type { ManagerProof } from '@ruby/contracts';
import {
  findOrder,
  read,
  readDrawerMoney,
  readMenu,
  readOrderLists,
  readOrdersInReview,
  readDevice,
  write,
} from '@ruby/mobile-database';
import type { ActionInputs, ActionName, ActionResults } from '../bridge/index.ts';
import { changeOrder } from '../features/orders/changeOrder.ts';
import { saveNewOrder } from '../features/orders/saveNewOrder.ts';
import { finishPrint, readPrints, startPrint } from '../features/printing/prints.ts';
import { setUpPhone } from '../features/setup/setUpPhone.ts';
import { endShift, moveCash, requireShift, startShift } from '../features/shifts/shifts.ts';
import type { Actor } from '../features/staff/approval.ts';
import type { PhoneApp } from './phoneApp.ts';

type Handlers = {
  readonly [Name in ActionName]: (app: PhoneApp, input: ActionInputs[Name]) => Promise<ActionResults[Name]>;
};

/** A wrong manager PIN, or a person who has to wait after too many of them. */
export class PinRefused extends Error {
  readonly code: string;
  readonly waitSeconds: number;

  constructor(kind: 'pinWrong' | 'locked', waitSeconds: number) {
    super(kind === 'pinWrong' ? 'Wrong PIN. Try again' : 'Too many wrong PINs');
    this.code = kind;
    this.waitSeconds = waitSeconds;
  }
}

/** Every action checks here who is signed in and what that person may do. The screen is never trusted. */
export const handlers: Handlers = {
  readStatus: (app) => app.status(),
  touch: async (app) => {
    await app.session.touch();
    return undefined;
  },
  wake: (app) => {
    app.retrySync();
    return Promise.resolve(undefined);
  },
  setUp: async (app, { code }) => {
    const result = await setUpPhone(app.database, app.cloud, code, app.closing.signal);
    if (result.kind === 'ready') await app.connect();
    return result;
  },
  signIn: async (app, { staffId, pin }) => {
    const result = await app.session.signIn(staffId, pin);
    if (result.kind === 'signedIn') await app.tidyUp();
    return result;
  },
  signOut: async (app) => {
    await app.session.signOut();
    return undefined;
  },

  startShift: async (app, input) => {
    await startShift(app.database, input, await app.session.requireStaff(), app.now());
    app.wakeSync();
    return undefined;
  },
  readShift: async (app) => {
    await app.session.requireStaff();
    return read(app.database, async (tables) => {
      const shift = await requireShift(tables);
      const nameOf = async (staffId: string): Promise<string> => (await tables.get('staff', staffId))?.name ?? '';
      const movements = [];
      for (const movement of shift.movements.toReversed()) {
        movements.push({ ...movement, staffName: await nameOf(movement.staffId) });
      }
      return {
        shiftId: shift.shiftId,
        openedAt: shift.openedAt,
        openedByName: await nameOf(shift.openedBy),
        money: await readDrawerMoney(tables, shift),
        movements,
      };
    });
  },
  moveCash: async (app, { manager, ...movement }) => {
    await moveCash(app.database, movement, await actorOf(app, manager), app.now());
    app.wakeSync();
    return undefined;
  },
  closeShift: async (app, input) => {
    const answer = await endShift(app.database, input, await app.session.requireStaff(), app.now());
    app.wakeSync();
    return answer;
  },

  readMenu: async (app) => {
    await app.session.requireStaff();
    return read(app.database, readMenu);
  },
  readCart: async (app) => {
    await app.session.requireStaff();
    return read(app.database, (tables) => tables.setting('cart'));
  },
  saveCart: async (app, { cart }) => {
    await app.session.requireStaff();
    await write(app.database, (tables) => tables.saveSetting('cart', cart));
    return undefined;
  },
  isOrderSaved: async (app, { orderId }) => {
    await app.session.requireStaff();
    return read(app.database, async (tables) => (await tables.get('orders', orderId)) !== undefined);
  },
  saveOrder: async (app, order) => {
    const { staffId } = await app.session.requireStaff();
    const result = await saveNewOrder(app.database, order, staffId, app.now());
    app.wakeSync();
    return result;
  },
  readOrders: async (app) => {
    await app.session.requireStaff();
    return read(app.database, async (tables) =>
      readOrderLists(tables, businessDate(app.now(), (await readDevice(tables)).dayEndMinutes)),
    );
  },
  readReview: async (app) => {
    await app.session.requireStaff();
    return read(app.database, readOrdersInReview);
  },
  readOrder: async (app, { orderId }) => {
    await app.session.requireStaff();
    const order = await read(app.database, (tables) => findOrder(tables, orderId));
    if (!order) throw new RuleError('orderNotFound', 'This order is not here any more');
    return order;
  },
  readReceipt: async (app, { orderId }) => {
    await app.session.requireStaff();
    return read(app.database, async (tables) => {
      const order = await findOrder(tables, orderId);
      const record = await tables.get('orders', orderId);
      if (!order || !record) throw new RuleError('orderNotFound', 'This order is not here any more');
      const staffName = (await tables.get('staff', record.createdBy))?.name ?? '';
      const payments = record.payments.map(({ method, amountPaisa, tenderedPaisa }) => {
        return { method, amountPaisa, tenderedPaisa };
      });
      return { order, staffName, payments };
    });
  },
  changeOrder: async (app, { change, manager }) => {
    const result = await changeOrder(app.database, change, await actorOf(app, manager), app.now(), app.isOnline());
    app.wakeSync();
    return result;
  },

  startPrint: async (app, input) => startPrint(app.database, input, await app.session.requireStaff(), app.now()),
  finishPrint: async (app, input) => {
    await finishPrint(app.database, input);
    return undefined;
  },
  readPrints: async (app, { orderId }) => {
    await app.session.requireStaff();
    return read(app.database, (tables) => readPrints(tables, orderId));
  },
  choosePaperWidth: async (app, { columns }) => {
    await app.session.requireStaff();
    await write(app.database, (tables) => tables.saveSetting('printColumns', columns));
    return undefined;
  },
};

/** Checks the manager's PIN again for every action, also when it is only a repeat. */
async function actorOf(app: PhoneApp, proof: ManagerProof | null): Promise<Actor> {
  const staff = await app.session.requireStaff();
  if (!proof) return { staff, manager: null };
  const check = await app.session.checkManager(proof.staffId, proof.pin);
  if (check.kind !== 'right') throw new PinRefused(check.kind, check.waitSeconds);
  return { staff, manager: check.staff };
}
