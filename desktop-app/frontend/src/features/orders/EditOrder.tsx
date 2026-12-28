'use client';

import { useState, type ReactElement } from 'react';
import { canMoveStage, formatRupees, orderStages, toPaisa } from '@ruby/business-rules';
import type { OrderChangeRequest, OrderView } from '@ruby/desktop-backend/bridge';
import { Button, Chip, classNames, Drawer, FieldGroup, Icon, stageNames, TextField } from '@ruby/design';
import { useStatus } from '@/shared/counter/CounterProvider';
import { businessDay, timeOf } from '@/shared/format/dates';
import { phoneText } from '@/shared/format/text';
import { useMenu } from '@/shared/menu/MenuProvider';
import {
  canUndo,
  draftOf,
  isAnythingChanged,
  moneyOf,
  needsReason,
  toChange,
  type OrderDraft,
} from '@/shared/orders/orderChange';
import { orderTypeList, orderTypeNames, placeLabel, placeLimit } from '@/shared/orders/orderText';
import { EditItems } from './EditItems';
import styles from './EditOrder.module.css';

interface EditOrderProps {
  readonly order: OrderView;
  readonly onSave: (order: OrderView, change: OrderChangeRequest, canUndo: boolean) => Promise<string | null>;
  readonly onDelete: () => void;
  readonly onClose: () => void;
}

export function EditOrder({ order, onSave, onDelete, onClose }: EditOrderProps): ReactElement {
  const { find } = useMenu();
  const { today } = useStatus();
  const [draft, setDraft] = useState(() => draftOf(order, find));
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const money = moneyOf(order, draft);
  const change = money && toChange(order, draft, money);
  const isReasonNeeded = change !== null && needsReason(order, change);
  const missing = missingIn(draft, isReasonNeeded);
  const isReady = missing === null && change !== null && isAnythingChanged(order, change);
  const isCancelling = draft.stage === 'cancelled';
  const label = placeLabel(draft.orderType);
  const set = (part: Partial<OrderDraft>): void => {
    setProblem(null);
    setDraft((now) => ({ ...now, ...part }));
  };

  const save = async (): Promise<void> => {
    if (!isReady || isBusy) return;
    setIsBusy(true);
    const answer = await onSave(order, change, canUndo(order, change));
    setIsBusy(false);
    if (answer === null) onClose();
    else setProblem(answer);
  };

  return (
    <Drawer
      title={`Edit ${order.orderNumber}`}
      subtitle={`${businessDay(order.businessDate, today)}, ${timeOf(order.createdAt)}`}
      onClose={onClose}
      footer={
        <>
          <div className={styles['sum']}>
            <p role="status" className={styles['note']}>
              {problem ?? missing ?? moneyNote(money?.differencePaisa ?? 0)}
            </p>
            <p className={styles['total']}>{formatRupees(money?.totalPaisa ?? toPaisa(0))}</p>
          </div>
          <div className={styles['buttons']}>
            <Button look="dangerOutline" size="large" onClick={onDelete}>
              Delete
            </Button>
            <Button look="ink" size="large" isWide disabled={!isReady || isBusy} onClick={() => void save()}>
              Save changes
            </Button>
          </div>
        </>
      }
    >
      <fieldset disabled={isCancelling} className={styles['fields']}>
        <FieldGroup label="Order type">
          {orderTypeList.map((type) => (
            <Chip
              key={type}
              isOn={type === draft.orderType}
              onChoose={() => set({ orderType: type, place: type === draft.orderType ? draft.place : '' })}
            >
              {orderTypeNames[type]}
            </Chip>
          ))}
        </FieldGroup>
        <div>
          <p className={styles['heading']}>Items</p>
          <EditItems lines={draft.lines} onChange={(lines) => set({ lines })} />
        </div>
      </fieldset>
      <FieldGroup label="Stage">
        {orderStages.map((stage) => (
          <button
            key={stage}
            type="button"
            aria-pressed={stage === draft.stage}
            disabled={stage !== order.stage && !canMoveStage(order.stage, stage)}
            // A cancelled order keeps its items as they were, so unsaved changes of them are dropped here.
            onClick={() => (stage === 'cancelled' ? set({ ...draftOf(order, find), stage }) : set({ stage }))}
            className={classNames(styles['stage'], stage === draft.stage && styles[stage])}
          >
            <Icon name={stage} size={18} weight={2} />
            {stageNames[stage]}
          </button>
        ))}
      </FieldGroup>
      {isCancelling && <p className={styles['help']}>A cancelled order keeps its items and stays in the list.</p>}
      <fieldset disabled={isCancelling} className={styles['fields']}>
        <FieldGroup label="Payment">
          <Chip isOn={!draft.isPaid} onChoose={() => set({ isPaid: false })}>
            Unpaid
          </Chip>
          <Chip isOn={draft.isPaid} onChoose={() => set({ isPaid: true })}>
            Paid
          </Chip>
        </FieldGroup>
        {label !== null && (
          <TextField
            label={label}
            maxLength={placeLimit(draft.orderType)}
            value={draft.place}
            onChange={(place) => set({ place })}
          />
        )}
        <TextField
          label="Customer phone"
          placeholder="Optional"
          inputMode="tel"
          value={draft.phone}
          onChange={(phone) => set({ phone: phoneText(phone) })}
        />
      </fieldset>
      {isReasonNeeded && (
        <TextField
          label="Reason for this change"
          placeholder="Customer changed the order"
          maxLength={100}
          value={draft.reason}
          onChange={(reason) => set({ reason })}
        />
      )}
    </Drawer>
  );
}

function missingIn(draft: OrderDraft, isReasonNeeded: boolean): string | null {
  if (draft.lines.length === 0) return 'Add an item, or delete the order.';
  if (draft.stage !== 'cancelled' && draft.orderType === 'delivery' && draft.place.trim() === '') {
    return 'Write the delivery address.';
  }
  return isReasonNeeded && draft.reason.trim() === '' ? 'Write the reason.' : null;
}

function moneyNote(difference: number): string {
  if (difference > 0) return `Collect ${formatRupees(toPaisa(difference))} from the customer.`;
  if (difference < 0) return `Give ${formatRupees(toPaisa(-difference))} back to the customer.`;
  return '';
}
