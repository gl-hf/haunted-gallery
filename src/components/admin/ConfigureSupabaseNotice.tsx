import s from './admin.module.css';

/** Shown on every admin page in static mode (no Supabase env vars). Offers no write actions. */
export function ConfigureSupabaseNotice() {
  return (
    <section className={s.notice} data-testid="supabase-notice" aria-labelledby="supabase-notice-title">
      <p className={s.overline}>Static mode — the gallery runs on the bundled seed</p>
      <h1 id="supabase-notice-title" className={s.noticeTitle}>
        Admin is sleeping
      </h1>
      <p className={s.noticeLead}>
        The public gallery works without a backend. To sign in, upload works and edit series, connect a free Supabase
        project. Changes then appear in the hall without a redeploy.
      </p>
      <ol className={s.steps} aria-label="Setup steps">
        <li className={s.step}>
          <span>
            Create a project at <span className={s.code}>supabase.com</span>.
          </span>
        </li>
        <li className={s.step}>
          <span>
            In the SQL editor, run <span className={s.code}>supabase/migrations/0001_init.sql</span>.
          </span>
        </li>
        <li className={s.step}>
          <span>
            Copy <span className={s.code}>.env.example</span> to <span className={s.code}>.env.local</span> and set{' '}
            <span className={s.code}>NEXT_PUBLIC_SUPABASE_URL</span>,{' '}
            <span className={s.code}>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</span> (or the legacy{' '}
            <span className={s.code}>NEXT_PUBLIC_SUPABASE_ANON_KEY</span>; and{' '}
            <span className={s.code}>SUPABASE_SERVICE_ROLE_KEY</span> for the seed script only). Restart the server.
          </span>
        </li>
        <li className={s.step}>
          <span>
            Create a user under Authentication → Users, then run{' '}
            <span className={s.code}>insert into admins (user_id) select id from auth.users where email = &apos;you@example.com&apos;;</span>
          </span>
        </li>
        <li className={s.step}>
          <span>
            Run <span className={s.code}>npm run seed:supabase</span> to copy the seed series and works into the project.
          </span>
        </li>
      </ol>
    </section>
  );
}
