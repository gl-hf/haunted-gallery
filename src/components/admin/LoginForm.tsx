'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { safeAdminNext } from '@/lib/admin/paths';
import { Field } from './Field';
import s from './admin.module.css';

function friendlyAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Wrong email or password.';
  if (/email not confirmed/i.test(message)) return 'Confirm your email address first.';
  if (/rate limit|too many/i.test(message)) return 'Too many attempts. Wait a minute and try again.';
  return 'Could not sign in. Please try again.';
}

/** Email + password sign-in through Supabase Auth (browser client sets the session cookies). */
export function LoginForm({ next }: { next?: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get('email') ?? '').trim();
    const password = String(data.get('password') ?? '');
    if (!email || !password) {
      setError('Enter your email and password.');
      return;
    }
    setPending(true);
    setError(null);
    try {
      const { error: authError } = await createSupabaseBrowserClient().auth.signInWithPassword({ email, password });
      if (authError) {
        setError(friendlyAuthError(authError.message));
        setPending(false);
        return;
      }
      router.replace(safeAdminNext(next ?? '/admin'));
      router.refresh();
    } catch {
      setError('Could not reach the sign-in service. Check your connection.');
      setPending(false);
    }
  }

  return (
    <form className={s.loginForm} onSubmit={onSubmit} noValidate aria-busy={pending}>
      <Field name="email" label="Email">
        {(p) => <input {...p} className={s.input} type="email" autoComplete="email" required autoFocus />}
      </Field>
      <Field name="password" label="Password">
        {(p) => <input {...p} className={s.input} type="password" autoComplete="current-password" required />}
      </Field>
      <div className={s.loginActions}>
        <p className={s.formMessage} data-tone={error ? 'error' : undefined} role={error ? 'alert' : undefined} aria-live="polite">
          {error ?? (pending ? 'Signing in…' : 'Admins only')}
        </p>
        <button type="submit" className={s.buttonPrimary} disabled={pending}>
          {pending ? 'Signing in…' : 'Sign in'} <span aria-hidden="true">→</span>
        </button>
      </div>
    </form>
  );
}
