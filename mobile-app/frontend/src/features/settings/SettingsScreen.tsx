'use client';

import { useState, type ReactElement } from 'react';
import { Chip } from '@ruby/design';
import { useRead } from '@/shared/phone/useRead';
import { Header } from '@/shared/ui/Header';
import { LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import module from '@/shared/ui/Module.module.css';
import { PhoneCards } from './PhoneCards';
import { ReceiptWordsForm } from './ReceiptWordsForm';

const tabs = [
  ['receipt', 'Receipt'],
  ['devices', 'Printer and sync'],
] as const;

export default function SettingsScreen(): ReactElement {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>('receipt');
  const { value, problem, reload } = useRead('readReceiptWords', null);
  return (
    <>
      <Header title="Settings">
        <div role="group" aria-label="Settings" className={module['tabs']}>
          {tabs.map(([name, label]) => (
            <Chip key={name} isOn={tab === name} onChoose={() => setTab(name)}>
              {label}
            </Chip>
          ))}
        </div>
      </Header>
      <main key={tab} className={module['cards']}>
        {tab === 'devices' && <PhoneCards />}
        {tab === 'receipt' && problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
        {tab === 'receipt' && !value && problem === null && <LoadingMessage />}
        {tab === 'receipt' && value && <ReceiptWordsForm saved={value} onSaved={reload} />}
      </main>
    </>
  );
}
