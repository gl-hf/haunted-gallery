import { signOut } from '@/app/admin/actions';
import s from './admin.module.css';

/** Signed in, but not listed in `admins`: no CRUD UI, only a way out. */
export function NotAdminNotice({ email }: { email?: string | null }) {
  return (
    <section className={s.notice} data-testid="not-admin-notice" aria-labelledby="not-admin-title">
      <p className={s.overline}>Access</p>
      <h1 id="not-admin-title" className={s.noticeTitle}>
        Not on the list
      </h1>
      <p className={s.noticeLead}>
        This account is not an admin.
        {email ? (
          <>
            {' '}
            You are signed in as <em>{email}</em>.
          </>
        ) : null}{' '}
        Ask the gallery owner to add your user id to the <span className={s.code}>admins</span> table.
      </p>
      <form action={signOut}>
        <button type="submit" className={s.button}>
          Sign out
        </button>
      </form>
    </section>
  );
}
