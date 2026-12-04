import Link from 'next/link';
import { signOut } from '@/app/admin/actions';
import { AdminNavLink } from './AdminNavLink';
import s from './admin.module.css';

/** Minimal admin header: mono brand, serif links, sign-out form (server action). */
export function AdminHeader({ signedIn, configured }: { signedIn: boolean; configured: boolean }) {
  return (
    <header className={s.header}>
      <Link href="/admin" className={s.brand}>
        Haunted Gallery — Admin
      </Link>
      <nav className={s.nav} aria-label="Admin">
        {signedIn && configured ? (
          <>
            <AdminNavLink href="/admin/series">Series</AdminNavLink>
            <AdminNavLink href="/admin/artworks">Artworks</AdminNavLink>
          </>
        ) : null}
        <Link href="/" className={s.navLink} target="_blank" rel="noreferrer">
          View site <span aria-hidden="true">↗</span>
          <span className="visually-hidden"> (opens in a new tab)</span>
        </Link>
        {signedIn && configured ? (
          <form action={signOut} className={s.navForm}>
            <button type="submit" className={s.navButton}>
              Sign out
            </button>
          </form>
        ) : null}
      </nav>
    </header>
  );
}
