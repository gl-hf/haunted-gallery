import { act, fireEvent, render, screen } from '@testing-library/react';
import { REVEAL_IMAGE_MS, RevealImage } from './RevealImage';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function flushFrame() {
  await act(async () => {
    vi.advanceTimersByTime(20);
  });
}

describe('RevealImage', () => {
  it('renders the image with its alt text', () => {
    render(<RevealImage src="/seed/a.webp" alt="A quiet ghost" width={800} height={1000} />);
    const img = screen.getByAltText('A quiet ghost');
    expect(img).toHaveAttribute('src', '/seed/a.webp');
    expect(screen.getByTestId('reveal-image')).toHaveAttribute('data-state', 'pending');
  });

  it('plays after load and ends with the plain, opaque image', async () => {
    render(<RevealImage src="/seed/a.webp" alt="A quiet ghost" width={800} height={1000} priority />);
    const root = screen.getByTestId('reveal-image');
    fireEvent.load(screen.getByAltText('A quiet ghost'));
    await flushFrame();
    expect(root).toHaveAttribute('data-state', 'playing');
    expect(root.querySelector('svg')).not.toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(REVEAL_IMAGE_MS + 50);
    });
    expect(root).toHaveAttribute('data-state', 'done');
    expect(root.querySelector('svg')).toBeNull();
    const img = screen.getByAltText('A quiet ghost');
    expect(img).toBeVisible();
    expect(img).toHaveAttribute('loading', 'eager');
  });

  it('still reveals when the load event never fires', async () => {
    render(<RevealImage src="/seed/b.webp" alt="b" width={10} height={10} />);
    await act(async () => {
      vi.advanceTimersByTime(2600);
    });
    await flushFrame();
    await act(async () => {
      vi.advanceTimersByTime(REVEAL_IMAGE_MS + 50);
    });
    expect(screen.getByTestId('reveal-image')).toHaveAttribute('data-state', 'done');
  });
});
