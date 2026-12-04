'use client';
/**
 * Keyboard / screen-reader equivalents of the 3D ghosts that are visible right now (requirement 4.10).
 * Visually hidden until focused.
 */
import { usePeekRegistry } from './ghosts/peekRegistry';
import s from './haunted.module.css';

export function SceneGhostButtons() {
  const peeking = usePeekRegistry((st) => st.peeking);
  const ids = Object.keys(peeking);
  if (!ids.length) return null;
  return (
    <div className={s.sceneCatch}>
      {ids.map((id) => (
        <button key={id} type="button" className={s.sceneCatchButton} aria-label="Catch the ghost" data-testid={`ghost-${id}`} onClick={() => peeking[id]?.()}>
          Catch the ghost
        </button>
      ))}
    </div>
  );
}
