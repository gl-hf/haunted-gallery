import { flashText, type Flash } from '@/lib/admin/flash';
import s from './admin.module.css';

/** One-line confirmation after a save or delete (`?saved=` / `?deleted=`), e.g. `SAVED — NIGHT-OF-SPECS`. */
export function FlashNotice({ flash }: { flash: Flash | null }) {
  if (!flash) return null;
  return (
    <p className={s.flash} role="status" data-testid="admin-flash">
      {flashText(flash)}
    </p>
  );
}
