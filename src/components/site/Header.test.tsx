import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Header, isNavActive } from './Header';
import { useSearchStore } from './searchStore';
import { detectMac } from './useIsMac';

const pathname = vi.hoisted(() => ({ value: '/' }));
vi.mock('next/navigation', () => ({
  usePathname: () => pathname.value,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

describe('Header', () => {
  beforeEach(() => {
    pathname.value = '/';
    useSearchStore.setState({ open: false });
  });

  it('renders logo, main nav, search, mute and theme toggles', () => {
    render(<Header />);
    expect(screen.getByRole('link', { name: 'Haunted Gallery, index' })).toHaveAttribute('href', '/');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Index', '/'],
      ['Gallery', '/gallery'],
      ['Artists', '/artists'],
      ['Info', '/info'],
    ]);
    expect(screen.getByRole('button', { name: 'Search' })).toHaveTextContent('Ctrl K');
    expect(screen.getByRole('button', { name: 'Unmute sound' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Switch to haunted mode' })).toBeInTheDocument();
  });

  it('marks the active section', () => {
    pathname.value = '/artists';
    render(<Header />);
    const artists = screen.getByRole('link', { name: 'Artists' });
    expect(artists).toHaveAttribute('aria-current', 'page');
    expect(artists).toHaveAttribute('data-active', 'true');
    expect(screen.getByRole('link', { name: 'Index' })).not.toHaveAttribute('data-active');
  });

  it('opens the search palette from the pill', async () => {
    const user = userEvent.setup();
    render(<Header />);
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(useSearchStore.getState().open).toBe(true);
  });
});

describe('isNavActive', () => {
  it('maps routes to sections', () => {
    expect(isNavActive('/', '/')).toBe(true);
    expect(isNavActive('/gallery', '/')).toBe(false);
    expect(isNavActive('/series/x', '/gallery')).toBe(true);
    expect(isNavActive('/artwork/x', '/gallery')).toBe(true);
    expect(isNavActive('/info', '/info')).toBe(true);
    expect(isNavActive('/information', '/info')).toBe(false);
  });
});

describe('detectMac', () => {
  it('recognises Apple platforms', () => {
    expect(detectMac({ platform: 'MacIntel', userAgent: '' })).toBe(true);
    expect(detectMac({ platform: '', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)' })).toBe(true);
    expect(detectMac({ platform: 'Win32', userAgent: 'Windows' })).toBe(false);
    expect(detectMac(undefined)).toBe(false);
  });
});
