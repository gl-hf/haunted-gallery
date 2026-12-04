'use client';
import { useEffect } from 'react';
import s from '@/components/admin/admin.module.css';

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[admin]', error.digest ?? error.message);
  }, [error]);
  return (
    <section className={s.notice} role="alert">
      <p className={s.overline}>Admin</p>
      <h1 className={s.noticeTitle}>The archive is resting</h1>
      <p className={s.noticeLead}>Something went wrong while talking to the database. Nothing was changed.</p>
      <div>
        <button type="button" className={s.button} onClick={reset}>
          Try again
        </button>
      </div>
    </section>
  );
}
