import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ConfigureSupabaseNotice } from '@/components/admin/ConfigureSupabaseNotice';
import { LoginForm } from '@/components/admin/LoginForm';
import { NotAdminNotice } from '@/components/admin/NotAdminNotice';
import { getAdminContext } from '@/lib/admin/auth';
import { safeAdminNext } from '@/lib/admin/paths';
import s from '@/components/admin/admin.module.css';

export const metadata: Metadata = { title: 'Sign in' };

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const ctx = await getAdminContext();
  if (ctx.status === 'unconfigured') return <ConfigureSupabaseNotice />;

  const raw = (await searchParams).next;
  const next = safeAdminNext(Array.isArray(raw) ? raw[0] : raw);
  if (ctx.status === 'admin') redirect(next);
  if (ctx.status === 'forbidden') return <NotAdminNotice email={ctx.user.email} />;

  return (
    <section className={s.login} aria-labelledby="login-title">
      <div className={s.pageHeadText}>
        <p className={s.overline}>Artists only</p>
        <h1 id="login-title" className={s.loginTitle}>
          Sign in
        </h1>
      </div>
      <LoginForm next={next} />
    </section>
  );
}
