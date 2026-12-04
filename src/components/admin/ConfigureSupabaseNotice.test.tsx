import { render, screen, within } from '@testing-library/react';
import { ConfigureSupabaseNotice } from './ConfigureSupabaseNotice';

describe('ConfigureSupabaseNotice', () => {
  it('renders the sleeping admin notice with setup steps', () => {
    render(<ConfigureSupabaseNotice />);
    const notice = screen.getByTestId('supabase-notice');
    expect(within(notice).getByRole('heading', { level: 1 })).toHaveTextContent(/admin is sleeping/i);
    const steps = within(notice).getAllByRole('listitem');
    expect(steps).toHaveLength(5);
    expect(notice).toHaveTextContent('supabase/migrations/0001_init.sql');
    expect(notice).toHaveTextContent('.env.example');
    expect(notice).toHaveTextContent('NEXT_PUBLIC_SUPABASE_URL');
    expect(notice).toHaveTextContent(/insert into admins/);
    expect(notice).toHaveTextContent('npm run seed:supabase');
  });

  it('offers no write actions', () => {
    render(<ConfigureSupabaseNotice />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
