import { render, screen } from '@testing-library/react';
import { AdminHeader } from './AdminHeader';

vi.mock('@/app/admin/actions', () => ({ signOut: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/admin/series' }));

describe('AdminHeader', () => {
  it('shows CRUD links and Sign out to admins', () => {
    render(<AdminHeader configured signedIn isAdmin />);
    expect(screen.getByRole('link', { name: 'Series' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Artworks' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument();
  });

  it('shows only Sign out to a signed-in non-admin (§11.3)', () => {
    render(<AdminHeader configured signedIn isAdmin={false} />);
    expect(screen.queryByRole('link', { name: 'Series' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Artworks' })).toBeNull();
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument();
  });

  it('shows neither to anonymous visitors or in static mode', () => {
    const { rerender } = render(<AdminHeader configured signedIn={false} isAdmin={false} />);
    expect(screen.queryByRole('button', { name: /sign out/i })).toBeNull();
    rerender(<AdminHeader configured={false} signedIn={false} isAdmin={false} />);
    expect(screen.queryByRole('link', { name: 'Series' })).toBeNull();
    expect(screen.getByRole('link', { name: /view site/i })).toBeInTheDocument();
  });
});
