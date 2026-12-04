import Link from 'next/link';
import s from './Footer.module.css';

/** Hidden automatically on full-viewport scene pages (see `[data-fullbleed]` in globals.css). */
export function Footer() {
  return (
    <footer className={s.footer} data-site-footer>
      <p className={s.copy}>© Haunted Gallery. 2026</p>
      <p className={s.credit}>Built with Kiro for Kiroween</p>
      <p className={s.links}>
        <Link href="/info">Info</Link>
        <span aria-hidden="true"> · </span>
        <Link href="/admin">Admin</Link>
      </p>
    </footer>
  );
}
