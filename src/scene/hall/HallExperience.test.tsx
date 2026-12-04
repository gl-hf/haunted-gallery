import { act, fireEvent, render, screen } from '@testing-library/react';
import { fixtureSeries, makeSeries, makeWork } from '@/components/gallery/testFixtures';
import type { SeriesWithWorks } from '@/lib/data/types';
import { useSceneStore } from '@/stores/scene';

const push = vi.fn();
const prefetch = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, prefetch }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// The WebGL side is covered by e2e; here we test the DOM wiring (keys, buttons, store, overlay).
vi.mock('@/scene/shell/SceneCanvas', () => ({
  SceneCanvas: ({ label }: { label?: string }) => <div data-testid="scene-root" role="img" aria-label={label} />,
  useIsHaunted: () => false,
}));
vi.mock('./HallScene', () => ({ HallScene: () => null }));

const { HallExperience } = await import('./HallExperience');

const series: SeriesWithWorks[] = [
  ...fixtureSeries,
  makeSeries({ id: 's-3', slug: 'night-of-specs', title: 'Night of Specs', works: [makeWork({ slug: 'spec', id: 'w-spec', seriesId: 's-3' })] }),
];

const title = () => screen.getByTestId('hall-title').textContent;
const key = (k: string) => act(() => void fireEvent.keyDown(document.body, { key: k }));

beforeEach(() => {
  push.mockReset();
  useSceneStore.setState({ activeSeriesIndex: 0, focusedArtworkId: null });
  window.history.replaceState(null, '', '/');
});

describe('HallExperience (DOM wiring)', () => {
  it('starts on the first series and labels the canvas', () => {
    render(<HallExperience series={series} />);
    expect(title()).toBe('Kiro 2025: First Haunting');
    expect(screen.getByRole('img', { name: /4 paintings in 3 series/ })).toBeInTheDocument();
  });

  it('Next / Previous series buttons rotate to the neighbouring series (wrapping)', () => {
    render(<HallExperience series={series} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next series' }));
    expect(title()).toBe('Kiro 2026: Crew of Spirits');
    fireEvent.click(screen.getByRole('button', { name: 'Previous series' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous series' }));
    expect(title()).toBe('Night of Specs');
  });

  it('PageDown changes series, arrows move the counter, Enter looks closer then opens, Escape steps back', () => {
    render(<HallExperience series={series} />);
    const counter = () => screen.getByLabelText(/of 4$/).getAttribute('aria-label');
    key('PageDown');
    expect(title()).toBe('Kiro 2026: Crew of Spirits');
    expect(counter()).toBe('3 of 4');

    key('Enter');
    expect(useSceneStore.getState().focusedArtworkId).toBe('w-crew');
    expect(screen.getByText('CLICK AGAIN TO OPEN · ESC TO STEP BACK')).toBeInTheDocument();
    key('Escape');
    expect(useSceneStore.getState().focusedArtworkId).toBeNull();
    expect(screen.getByText('CLICK A PAINTING TO LOOK CLOSER')).toBeInTheDocument();

    key('ArrowRight');
    expect(counter()).toBe('4 of 4');
    expect(title()).toBe('Night of Specs');
    key('Enter');
    key('Enter');
    expect(push).toHaveBeenCalledWith('/artwork/spec');
  });

  it('?focus=<slug> starts focused on that painting and clears the focus on unmount', () => {
    window.history.replaceState(null, '', '/?focus=peek');
    const { unmount } = render(<HallExperience series={series} />);
    expect(useSceneStore.getState().focusedArtworkId).toBe('w-peek');
    key('Enter');
    expect(push).toHaveBeenCalledWith('/artwork/peek');
    unmount();
    expect(useSceneStore.getState().focusedArtworkId).toBeNull();
  });

  it('focusing a hidden painting link looks closer at it', () => {
    render(<HallExperience series={series} />);
    const link = screen.getByRole('link', { name: /^The Crew/ });
    fireEvent.focus(link);
    expect(useSceneStore.getState().focusedArtworkId).toBe('w-crew');
  });
});
