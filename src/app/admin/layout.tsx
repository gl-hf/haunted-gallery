import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminHeader } from '@/components/admin/AdminHeader';
import { getAdminContext } from '@/lib/admin/auth';
import s from '@/components/admin/admin.module.css';

export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s — Admin — Haunted Gallery' },
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Admin shell. Uses the root layout's <html>, fonts and tokens, but none of the site chrome:
 * no 3D, no entry gate, no haunted overlay, no sound.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const ctx = await getAdminContext();
  return (
    <div className={s.root} data-admin="">
      <a className="skip-link" href="#admin-main">
        Skip to content
      </a>
      <AdminHeader configured={ctx.status !== 'unconfigured'} signedIn={ctx.status === 'admin' || ctx.status === 'forbidden'} />
      <main id="admin-main" className={s.main} tabIndex={-1}>
        {ctx.status === 'admin' && ctx.role === 'demo' ? (
          <p className={s.demoBanner} role="note" data-testid="demo-banner">
            Demo account — add series and works, edit or delete your own. The original exhibition is protected.
          </p>
        ) : null}
        {children}
      </main>
    </div>
  );
}
