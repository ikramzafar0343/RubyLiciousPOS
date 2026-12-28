'use client';

import { useEffect, useState } from 'react';
import { isUuid } from '@ruby/business-rules';
import { pictureAddress } from '@ruby/orders';
import { ask } from '@/shared/phone/bridge';
import { useStatus } from '@/shared/phone/PhoneProvider';

/** A photo never changes, a new one gets a new ID. So each is read once and stays open for every screen. */
const opened = new Map<string, string>();

/** Where the picture of a dish is. Null for a photo of the staff that is not on this phone yet. */
export function usePictureAddress(picture: string | null): string | null {
  const { feedPosition } = useStatus().sync;
  const [, setCount] = useState(0);
  const photoId = picture !== null && isUuid(picture) && !opened.has(picture) ? picture : null;

  useEffect(() => {
    if (photoId === null) return;
    let isGone = false;
    void ask('readPicture', { pictureId: photoId }).then((answer) => {
      if (!answer.ok || answer.value === null) return;
      if (!opened.has(photoId)) {
        opened.set(photoId, URL.createObjectURL(new Blob([answer.value], { type: 'image/webp' })));
      }
      if (!isGone) setCount((count) => count + 1);
    });
    return () => {
      isGone = true;
    };
  }, [photoId, feedPosition]);

  if (picture === null) return null;
  return isUuid(picture) ? (opened.get(picture) ?? null) : pictureAddress(picture);
}
