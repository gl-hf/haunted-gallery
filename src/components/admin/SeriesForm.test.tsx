import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ActionResult } from '@/lib/admin/forms';

const saveSeries = vi.fn<(prev: unknown, data: FormData) => Promise<ActionResult>>();
vi.mock('@/app/admin/actions', () => ({ saveSeries: (prev: unknown, data: FormData) => saveSeries(prev, data) }));

const { SeriesForm } = await import('./SeriesForm');

describe('SeriesForm', () => {
  beforeEach(() => saveSeries.mockReset());

  it('derives the slug from the title until the slug is edited', () => {
    render(<SeriesForm />);
    const title = screen.getByLabelText('Title');
    const slug = screen.getByLabelText('Slug');
    fireEvent.change(title, { target: { value: 'Night of Specs!' } });
    expect(slug).toHaveValue('night-of-specs');
    fireEvent.change(slug, { target: { value: 'custom' } });
    fireEvent.change(title, { target: { value: 'Something else' } });
    expect(slug).toHaveValue('custom');
  });

  it('shows field errors returned by the server and keeps the typed values', async () => {
    saveSeries.mockResolvedValue({ ok: false, message: 'Some fields need attention.', fieldErrors: { slug: ['Slug already in use'] } });
    const { container } = render(<SeriesForm />);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'First Haunting' } });
    fireEvent.submit(container.querySelector('form')!);

    expect(await screen.findByText('Slug already in use')).toBeInTheDocument();
    expect(screen.getByLabelText('Slug')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Some fields need attention.');
    expect(screen.getByLabelText('Title')).toHaveValue('First Haunting');

    const sent = saveSeries.mock.calls[0]![1];
    expect(sent.get('slug')).toBe('first-haunting');
    expect(sent.get('id')).toBeNull();
  });

  it('defaults a new series to the given order and keeps the stored one when editing', () => {
    const { unmount } = render(<SeriesForm defaultSortOrder={5} />);
    expect(screen.getByLabelText('Order')).toHaveValue(5);
    unmount();
    render(<SeriesForm defaultSortOrder={5} series={{ id: 'abc', slug: 's', title: 'T', overline: '', year: 2025, description: '', sortOrder: 1 }} />);
    expect(screen.getByLabelText('Order')).toHaveValue(1);
  });

  it('sends the id when editing', async () => {
    saveSeries.mockResolvedValue({ ok: false, message: 'x' });
    const { container } = render(
      <SeriesForm series={{ id: 'abc', slug: 's', title: 'T', overline: '', year: 2025, description: '', sortOrder: 1 }} />,
    );
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(saveSeries).toHaveBeenCalled());
    expect(saveSeries.mock.calls[0]![1].get('id')).toBe('abc');
  });
});
