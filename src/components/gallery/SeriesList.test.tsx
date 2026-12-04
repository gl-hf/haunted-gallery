import { fireEvent, render, screen, within } from '@testing-library/react';
import { SeriesList } from './SeriesList';
import { fixtureSeries } from './testFixtures';

describe('SeriesList', () => {
  it('renders one hairline row per series with count caption and link', () => {
    render(<SeriesList series={fixtureSeries} />);
    const list = screen.getByTestId('series-list');
    const links = within(list).getAllByRole('link');
    expect(links).toHaveLength(2);

    expect(links[0]).toHaveAttribute('href', '/series/first-haunting');
    expect(links[0]).toHaveTextContent('Kiro 2025: First Haunting');
    expect(links[0]).toHaveTextContent('2 WORKS — TAP TO OPEN');
    expect(links[0]).toHaveTextContent('ERA 01 — 2025');

    expect(links[1]).toHaveAttribute('href', '/series/crew-of-spirits');
    expect(links[1]).toHaveTextContent('1 WORK — TAP TO OPEN');
  });

  it('shows a floating thumb preview on mouse hover and hides it on leave', () => {
    const { container } = render(<SeriesList series={fixtureSeries} />);
    const link = screen.getAllByRole('link')[0];
    fireEvent.mouseMove(link, { clientX: 100, clientY: 200 });
    const img = container.querySelector('img[aria-hidden="true"]');
    expect(img).toHaveAttribute('src', '/seed/boo-thumb.webp');
    fireEvent.mouseLeave(screen.getByTestId('series-list'));
    expect(container.querySelector('img[aria-hidden="true"]')).toBeNull();
  });
});
