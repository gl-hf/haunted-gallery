import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/sound', () => ({ sound: { play: vi.fn() } }));
const pathname = { value: '/gallery' };
vi.mock('next/navigation', () => ({ usePathname: () => pathname.value }));

import { useGhostStore } from '@/stores/ghosts';
import { useSceneStore } from '@/stores/scene';
import { useThemeStore } from '@/stores/theme';
import { DomGhosts } from './DomGhosts';
import { Flicker, FLICKER_MS } from './Flicker';
import { HauntedOverlay } from './HauntedOverlay';
import { useBlink } from './useBlink';

function resetStores() {
  localStorage.clear();
  useGhostStore.setState({ caught: [], unlocked: false, hydrated: true, persistent: true, lastCaught: null });
  useThemeStore.setState({ theme: 'light', choice: null, flickering: false });
  useSceneStore.setState({ phase: 'entered' });
}

describe('HauntedOverlay', () => {
  beforeEach(() => {
    resetStores();
    window.history.replaceState(null, '', '/gallery');
  });

  it('renders no effects in the light theme', () => {
    const { container } = render(<HauntedOverlay />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing under /admin, even when haunted', () => {
    pathname.value = '/admin/series';
    useThemeStore.setState({ theme: 'haunted', flickering: true });
    const { container } = render(<HauntedOverlay />);
    expect(container).toBeEmptyDOMElement();
    pathname.value = '/gallery';
  });

  it('?demo=unlock marks every ghost caught', () => {
    window.history.replaceState(null, '', '/gallery?demo=unlock');
    render(<HauntedOverlay />);
    expect(useGhostStore.getState().unlocked).toBe(true);
  });
});

describe('Flicker', () => {
  beforeEach(resetStores);

  it('plays while flickering and clears the flag after the transition', () => {
    vi.useFakeTimers();
    try {
      useThemeStore.setState({ flickering: true });
      render(<Flicker />);
      expect(screen.getByTestId('haunt-flicker')).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(FLICKER_MS);
      });
      expect(useThemeStore.getState().flickering).toBe(false);
      expect(screen.queryByTestId('haunt-flicker')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('DomGhosts', () => {
  beforeEach(() => {
    resetStores();
    useThemeStore.setState({ theme: 'haunted' });
  });

  it('with ?ghosts=now a ghost peeks as a button and can be caught', async () => {
    window.history.replaceState(null, '', '/gallery?ghosts=now');
    render(<DomGhosts location="page" />);
    const ghost = await screen.findByTestId('ghost-page-1');
    expect(ghost.tagName).toBe('BUTTON');
    expect(ghost).toHaveAccessibleName('Catch the ghost');
    expect(screen.queryByTestId('ghost-page-2')).toBeNull(); // one page ghost per visit
    await userEvent.click(ghost);
    expect(useGhostStore.getState().caught).toEqual(['page-1']);
  });

  it('can be caught with the keyboard', async () => {
    window.history.replaceState(null, '', '/info?ghosts=now');
    useGhostStore.setState({ caught: ['page-1'] });
    render(<DomGhosts location="page" />);
    const ghost = await screen.findByTestId('ghost-page-2');
    ghost.focus();
    await userEvent.keyboard('{Enter}');
    expect(useGhostStore.getState().caught).toEqual(['page-1', 'page-2']);
  });

  it('hosts nothing when the location is cleared', () => {
    useGhostStore.setState({ caught: ['page-1', 'page-2'] });
    const { container } = render(<DomGhosts location="page" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('useBlink', () => {
  beforeEach(resetStores);

  it('blinks for ~120 ms within 4–12 s while haunted', () => {
    vi.useFakeTimers();
    try {
      useThemeStore.setState({ theme: 'haunted' });
      const { result } = renderHook(() => useBlink(true, 'portrait-1'));
      expect(result.current).toBe(false);
      let blinkedAt = -1;
      for (let t = 0; t <= 12_000; t += 20) {
        act(() => {
          vi.advanceTimersByTime(20);
        });
        if (result.current) {
          blinkedAt = t;
          break;
        }
      }
      expect(blinkedAt).toBeGreaterThanOrEqual(3980);
      act(() => {
        vi.advanceTimersByTime(120);
      });
      expect(result.current).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never blinks in the light theme', () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useBlink(true, 'portrait-1'));
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(result.current).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
