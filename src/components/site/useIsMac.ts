'use client';
import { useSyncExternalStore } from 'react';

const noopSubscribe = () => () => {};

export function detectMac(nav: Pick<Navigator, 'platform' | 'userAgent'> | undefined): boolean {
  if (!nav) return false;
  return /Mac|iPhone|iPad|iPod/i.test(nav.platform || nav.userAgent || '');
}

/** True on Apple platforms. Server snapshot is false, so SSR renders "Ctrl K" and the client corrects it. */
export function useIsMac(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => detectMac(typeof navigator === 'undefined' ? undefined : navigator),
    () => false,
  );
}
