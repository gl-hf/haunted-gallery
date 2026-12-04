import { act, fireEvent, render, screen } from '@testing-library/react';
import { makeSeries, makeWork } from '@/components/gallery/testFixtures';
import { ClotheslineOverlay } from './ClotheslineOverlay';
import { DEFAULT_SWAY, SWAY_KEY, parseSway, useLineStore } from './lineStore';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('@/lib/motion', () => ({
  useReducedMotion: () => motion.reduced,
  prefersReducedMotion: () => motion.reduced,
}));
vi.mock('@/sound', () => ({ sound: { play: vi.fn(), setLayer: vi.fn() } }));

const series = makeSeries({
  slug: 'first-haunting',
  title: 'Kiro 2025: First Haunting',
  works: Array.from({ length: 7 }, (_, i) => makeWork({ slug: `work-${i + 1}`, title: `Work ${i + 1}` })),
});

function renderOverlay() {
  return render(<ClotheslineOverlay title={series.title} works={series.works} />);
}

describe('ClotheslineOverlay', () => {
  beforeEach(() => {
    motion.reduced = false;
    localStorage.clear();
    useLineStore.setState({ sway: DEFAULT_SWAY, index: 0, request: null });
  });

  it('shows the title, the works caption and the counter of the centred print', () => {
    renderOverlay();
    const overlay = screen.getByTestId('clothesline-overlay');
    expect(overlay).toHaveTextContent('Kiro 2025: First Haunting');
    expect(overlay).toHaveTextContent('7 WORKS — TAP TO OPEN');
    const counter = screen.getByTestId('clothesline-counter');
    expect(counter).toHaveAttribute('data-current', '1');
    expect(counter).toHaveTextContent('0107');
    expect(screen.getByText('DRAG TO RUN THE LINE')).toBeInTheDocument();

    act(() => useLineStore.getState().setIndex(3));
    expect(counter).toHaveAttribute('data-current', '4');
    expect(counter).toHaveTextContent('0407');
  });

  it('defaults SWAY to 0.5 and persists changes to localStorage', () => {
    renderOverlay();
    const slider = screen.getByRole('slider', { name: 'Sway' });
    expect(slider).toHaveValue('0.5');
    expect(slider).toBeEnabled();
    fireEvent.change(slider, { target: { value: '0.8' } });
    expect(localStorage.getItem(SWAY_KEY)).toBe('0.8');
    expect(useLineStore.getState().sway).toBe(0.8);
    expect(slider).toHaveValue('0.8');
  });

  it('restores the stored SWAY value on mount', () => {
    localStorage.setItem(SWAY_KEY, '0.2');
    renderOverlay();
    expect(screen.getByRole('slider', { name: 'Sway' })).toHaveValue('0.2');
  });

  it('disables SWAY under reduced motion', () => {
    motion.reduced = true;
    renderOverlay();
    const slider = screen.getByRole('slider', { name: 'Sway' });
    expect(slider).toBeDisabled();
    expect(slider).toHaveValue('0');
  });

  it('lists every work as a link and runs the line to a focused one', () => {
    renderOverlay();
    const nav = screen.getByRole('navigation', { name: 'Works on the line' });
    const links = nav.querySelectorAll('a');
    expect(links).toHaveLength(7);
    expect(links[2]).toHaveAttribute('href', '/artwork/work-3');
    fireEvent.focus(links[2]);
    expect(useLineStore.getState().request?.index).toBe(2);
  });

  it('parses stored values defensively', () => {
    expect(parseSway(null)).toBe(DEFAULT_SWAY);
    expect(parseSway('abc')).toBe(DEFAULT_SWAY);
    expect(parseSway('4')).toBe(1);
    expect(parseSway('-1')).toBe(0);
  });
});
