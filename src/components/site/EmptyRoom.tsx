import { GhostMark } from './icons';
import { ArrowLink } from '@/components/ui/primitives';
import s from './EmptyRoom.module.css';

/** 404 body ("this room is empty"), shared by the root and the site-group not-found pages. */
export function EmptyRoom() {
  return (
    <div className={s.room}>
      <GhostMark width={76} height={60} className={s.ghost} />
      <p className={s.code}>404 — NO ONE HANGS HERE</p>
      <h1 className={s.title}>This room is empty</h1>
      <p className={s.text}>Whatever was on this wall has drifted off. The rest of the gallery is still here.</p>
      <ArrowLink href="/">BACK TO THE INDEX →</ArrowLink>
    </div>
  );
}
