import { render, screen } from '@testing-library/react';
import type { ArtworkWithSeries } from '@/lib/data/types';

vi.mock('@/sound', () => ({ sound: { play: vi.fn() } }));
vi.mock('@/scene/reveal/RevealImage', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  RevealImage: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import { GHOST_IDS, useGhostStore } from '@/stores/ghosts';
import { SecretGate } from './SecretGate';

const secret: ArtworkWithSeries = {
  artwork: {
    id: 'a',
    seriesId: 's',
    slug: 'the-last-spirit',
    title: 'The Last Spirit',
    description: 'One.\n\nTwo.',
    author: 'Unknown Hand',
    year: 2026,
    tags: ['secret'],
    imageUrl: '/seed/the-last-spirit.webp',
    thumbUrl: '/seed/the-last-spirit-thumb.webp',
    blinkUrl: null,
    width: 1280,
    height: 1600,
    sortOrder: 99,
    isSecret: true,
  },
  series: { id: 's', slug: 'kiro-2026-crew-of-spirits', title: 'Crew of Spirits', overline: 'ERA 03', year: 2026, description: '', sortOrder: 3 },
};

describe('SecretGate', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/secret');
    useGhostStore.setState({ caught: [], unlocked: false, hydrated: false, persistent: true, lastCaught: null });
  });

  it('is locked with fewer than 7 ghosts and never renders the image', () => {
    localStorage.setItem('hg:ghosts', JSON.stringify({ v: 1, caught: ['hall-1', 'page-1', 'line-1'] }));
    render(<SecretGate secret={secret} />);
    expect(screen.getByTestId('secret-locked')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /the last spirit is hiding/i })).toBeInTheDocument();
    expect(screen.getByText(/03 —— 07 FOUND/)).toBeInTheDocument();
    expect(screen.getByText('Some spirits only come out at night.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('reveals the artwork when all ghosts are caught', () => {
    localStorage.setItem('hg:ghosts', JSON.stringify({ v: 1, caught: GHOST_IDS }));
    render(<SecretGate secret={secret} />);
    expect(screen.getByTestId('secret-artwork')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The Last Spirit' })).toBeInTheDocument();
    expect(screen.getByText('Unknown Hand')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'The Last Spirit' })).toBeInTheDocument();
  });

  it('?demo=unlock reveals it immediately', () => {
    window.history.replaceState(null, '', '/secret?demo=unlock');
    render(<SecretGate secret={secret} />);
    expect(screen.getByTestId('secret-artwork')).toBeInTheDocument();
  });

  it('handles a missing secret artwork', () => {
    useGhostStore.getState().unlockAll();
    render(<SecretGate secret={null} />);
    expect(screen.getByText('The last spirit has wandered off.')).toBeInTheDocument();
  });
});
