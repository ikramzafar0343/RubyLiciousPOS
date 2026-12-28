'use client';

import { useEffect, useState } from 'react';

export interface PinWait {
  readonly message: string | null;
  readonly isWaiting: boolean;
  readonly wrongPin: (waitSeconds: number, text: string) => void;
  readonly clear: () => void;
}

/** After too many wrong PINs the phone makes the person wait. This only counts the seconds down. */
export function usePinWait(): PinWait {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => {
      setSecondsLeft(secondsLeft - 1);
      if (secondsLeft === 1) setText(null);
    }, 1_000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  return {
    message: secondsLeft > 0 ? `Too many wrong PINs. Wait ${waitText(secondsLeft)}.` : text,
    isWaiting: secondsLeft > 0,
    wrongPin: (waitSeconds, wrongText) => {
      setSecondsLeft(Math.ceil(waitSeconds));
      setText(wrongText);
    },
    clear: () => {
      setSecondsLeft(0);
      setText(null);
    },
  };
}

function waitText(seconds: number): string {
  if (seconds > 90) return `${Math.ceil(seconds / 60)} minutes`;
  return seconds === 1 ? '1 second' : `${seconds} seconds`;
}
