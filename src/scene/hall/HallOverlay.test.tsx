import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { fixtureSeries, makeSeries, makeWork } from '@/components/gallery/testFixtures';
import type { SeriesWithWorks } from '@/lib/data/types';
import { HallOverlay, type HallOverlayWork } from './HallOverlay';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const series: SeriesWithWorks[] = [
  ...fixtureSeries,
  makeSeries({ id: 's-3', slug: 'night-of-specs', title: 'Kiroween 2025: Night of Specs', overline: 'ERA 02', works: [makeWork({ slug: 'spec', seriesId: 's-3' })] }),
];

const works: HallOverlayWork[] = series.flatMap((se, seriesIndex) =>
  se.works.map((w) => ({ slug: w.slug, title: w.title, author: w.author, seriesIndex })),
);

function Harness({ initial = 0, focused = false }: { initial?: number; focused?: boolean }) {
  const [index, setIndex] = useState(initial);
  const n = series.length;
  return (
    <HallOverlay
      series={series}
      activeIndex={index}
      facingIndex={2}
      works={works}
      focused={focused}
      onPrev={() => setIndex((i) => (i - 1 + n) % n)}
      onNext={() => setIndex((i) => (i + 1) % n)}
    />
  );
}

describe('HallOverlay', () => {
  it('shows the active series title, overline and the Enter link', () => {
    render(<Harness />);
    expect(screen.getByTestId('hall-overlay')).toBeInTheDocument();
    expect(screen.getByTestId('hall-title')).toHaveTextContent('Kiro 2025: First Haunting');
    expect(screen.getByText(series[0].overline)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ENTER THE COLLECTION →' })).toHaveAttribute('href', '/series/first-haunting');
  });

  it('prev / next buttons change the active series (wrapping)', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Next series' }));
    expect(screen.getByTestId('hall-title')).toHaveTextContent('Kiro 2026: Crew of Spirits');
    expect(screen.getByRole('link', { name: 'ENTER THE COLLECTION →' })).toHaveAttribute('href', '/series/crew-of-spirits');
    fireEvent.click(screen.getByRole('button', { name: 'Previous series' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous series' }));
    expect(screen.getByTestId('hall-title')).toHaveTextContent('Kiroween 2025: Night of Specs');
    // only one live title even while the old one fades out
    expect(screen.getAllByTestId('hall-title')).toHaveLength(1);
  });

  it('shows the counter, the hints and the focused hint', () => {
    const { rerender } = render(<Harness />);
    expect(screen.getByLabelText(`3 of ${works.length}`)).toBeInTheDocument();
    expect(screen.getByText('SCROLL OR DRAG TO WALK ROUND')).toBeInTheDocument();
    expect(screen.getByText('CLICK A PAINTING TO LOOK CLOSER')).toBeInTheDocument();
    rerender(<Harness focused />);
    expect(screen.getByText('CLICK AGAIN TO OPEN · ESC TO STEP BACK')).toBeInTheDocument();
  });

  it('lists every painting as a link and reports keyboard focus', () => {
    const onFocusWork = vi.fn();
    render(<HallOverlay series={series} activeIndex={0} facingIndex={0} works={works} focused={false} onPrev={() => {}} onNext={() => {}} onFocusWork={onFocusWork} />);
    const nav = screen.getByRole('navigation', { name: 'Paintings in the hall' });
    const links = nav.querySelectorAll('a');
    expect(links).toHaveLength(works.length);
    expect(links[1]).toHaveAttribute('href', `/artwork/${works[1].slug}`);
    fireEvent.focus(links[1]);
    expect(onFocusWork).toHaveBeenCalledWith(1);
  });
});
