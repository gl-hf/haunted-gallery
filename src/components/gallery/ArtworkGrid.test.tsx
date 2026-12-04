import { render, screen, within } from '@testing-library/react';
import { ArtworkGrid } from './ArtworkGrid';
import { SeriesWorksList } from './SeriesWorksList';
import { fixtureSeries } from './testFixtures';

describe('ArtworkGrid', () => {
  it('renders works grouped by series with captions and links', () => {
    render(<ArtworkGrid series={fixtureSeries} />);
    const grid = screen.getByTestId('artwork-grid');

    expect(within(grid).getByRole('heading', { name: 'Kiro 2025: First Haunting' })).toBeInTheDocument();
    expect(within(grid).getByRole('heading', { name: 'Kiro 2026: Crew of Spirits' })).toBeInTheDocument();

    const boo = within(grid).getByRole('link', { name: /Boo/ });
    expect(boo).toHaveAttribute('href', '/artwork/boo');
    expect(boo).toHaveTextContent('Ada Spectre, 2025');

    const img = within(boo).getByRole('img', { name: 'Boo' });
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('width', '400');
    expect(img).toHaveAttribute('height', '500');

    const enter = within(grid).getAllByRole('link', { name: 'ENTER THE COLLECTION →' });
    expect(enter.map((a) => a.getAttribute('href'))).toEqual(['/series/first-haunting', '/series/crew-of-spirits']);
  });

  it('can hide the series headings', () => {
    render(<ArtworkGrid series={fixtureSeries} headings={false} />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(3);
  });
});

describe('SeriesWorksList', () => {
  it('lists numbered works with author and year', () => {
    render(<SeriesWorksList series={fixtureSeries[0]} />);
    const rows = within(screen.getByTestId('series-works-list')).getAllByRole('link');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute('href', '/artwork/boo');
    expect(rows[0]).toHaveTextContent(/01\s*Boo\s*Ada Spectre\s*2025/);
    expect(rows[1]).toHaveTextContent(/02\s*Peek\s*Bram Wisp\s*2024/);
  });
});
