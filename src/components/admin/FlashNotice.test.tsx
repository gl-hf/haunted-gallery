import { render, screen } from '@testing-library/react';
import { parseFlash } from '@/lib/admin/flash';
import { FlashNotice } from './FlashNotice';

describe('FlashNotice', () => {
  it('announces a save as a status line', () => {
    render(<FlashNotice flash={{ type: 'saved', slug: 'night-of-specs' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('SAVED — NIGHT-OF-SPECS');
  });

  it('announces a delete', () => {
    render(<FlashNotice flash={{ type: 'deleted', kind: 'artwork' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('ARTWORK DELETED');
  });

  it('renders nothing for a missing or rejected param', () => {
    const { container } = render(<FlashNotice flash={parseFlash({ saved: '<b>hi</b>' })} />);
    expect(container).toBeEmptyDOMElement();
  });
});
