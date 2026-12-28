'use client';

import { useState, type ReactElement } from 'react';
import { Chip } from '@ruby/design';
import { useRead } from '@/shared/counter/useRead';
import { LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { Screen, ScrollArea } from '@/shared/ui/Screen';
import { ActivityList } from './ActivityList';
import { PrinterAndSync } from './PrinterAndSync';
import { ReceiptWordsForm } from './ReceiptWordsForm';
import { ReviewList } from './ReviewList';
import { StaffList } from './StaffList';

const tabs = [
  ['staff', 'Staff and PINs'],
  ['receipt', 'Receipt'],
  ['devices', 'Printer and sync'],
  ['review', 'Needs review'],
  ['activity', 'Activity'],
] as const;

export function SettingsScreen(): ReactElement {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>('staff');
  const { value, problem, reload } = useRead('readSettings', null);
  return (
    <Screen
      title="Settings"
      subtitle="Only managers can open this."
      filters={tabs.map(([name, label]) => (
        <Chip key={name} isOn={tab === name} onChoose={() => setTab(name)}>
          {label}
        </Chip>
      ))}
    >
      {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
      {!value && problem === null && <LoadingMessage />}
      {value && (
        <ScrollArea>
          {tab === 'staff' && <StaffList />}
          {tab === 'receipt' && <ReceiptWordsForm saved={value.receipt} onSaved={reload} />}
          {tab === 'devices' && <PrinterAndSync saved={value.printer} onSaved={reload} />}
          {tab === 'review' && <ReviewList />}
          {tab === 'activity' && <ActivityList />}
        </ScrollArea>
      )}
    </Screen>
  );
}
