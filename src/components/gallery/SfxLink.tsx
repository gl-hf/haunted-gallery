'use client';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { sound, type SfxId } from '@/sound';

type Props = ComponentProps<typeof Link> & { hoverSfx?: SfxId | null; clickSfx?: SfxId | null };

/** next/link with the hover / click sounds, usable from server components. */
export function SfxLink({ hoverSfx = 'ui-short', clickSfx = 'click', onMouseEnter, onClick, ...props }: Props) {
  return (
    <Link
      {...props}
      onMouseEnter={(e) => {
        if (hoverSfx) sound.play(hoverSfx);
        onMouseEnter?.(e);
      }}
      onClick={(e) => {
        if (clickSfx) sound.play(clickSfx);
        onClick?.(e);
      }}
    />
  );
}
