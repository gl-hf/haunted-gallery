'use client';
/**
 * Ghost hunt HUD (requirements 5.2, 5.3): bottom-centre `SPIRITS 03 —— 07`; once all are caught,
 * a softly pulsing `THE LAST SPIRIT AWAITS →` link to /secret. Catches are announced politely.
 */
import Link from 'next/link';
import { Counter } from '@/components/ui/primitives';
import { sound } from '@/sound';
import { GHOST_TOTAL, selectCaughtCount, useGhostStore } from '@/stores/ghosts';
import s from './haunted.module.css';

export function GhostCounter({ showSecretLink = true }: { showSecretLink?: boolean }) {
  const count = useGhostStore(selectCaughtCount);
  const unlocked = useGhostStore((st) => st.unlocked);
  const last = useGhostStore((st) => st.lastCaught);

  return (
    <div className={s.counterWrap} data-testid="ghost-counter">
      <span key={last?.at ?? 0} className={last ? s.bump : undefined}>
        <Counter label="SPIRITS" current={count} total={GHOST_TOTAL} className={s.counter} />
      </span>
      {unlocked && showSecretLink ? (
        <Link href="/secret" className={s.awaits} onMouseEnter={() => sound.play('creak')} onClick={() => sound.play('enter')}>
          THE LAST SPIRIT AWAITS →
        </Link>
      ) : null}
      <span className={s.visuallyHidden} aria-live="polite">
        {last ? (unlocked ? 'All spirits caught. The last spirit awaits.' : `Ghost caught. ${count} of ${GHOST_TOTAL}.`) : ''}
      </span>
    </div>
  );
}
