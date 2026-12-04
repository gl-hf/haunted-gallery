import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fc from 'fast-check';
import { ReadMore, truncateAtWord } from './ReadMore';

const LONG = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');

describe('ReadMore', () => {
  it('renders short text in full without a toggle', () => {
    render(<ReadMore text="A short line." />);
    expect(screen.getByText('A short line.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('clamps long text and expands / collapses with aria-expanded', async () => {
    const user = userEvent.setup();
    render(<ReadMore text={LONG} limit={80} />);
    const button = screen.getByRole('button', { name: 'Read more +' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/word59/)).not.toBeInTheDocument();

    await user.click(button);
    const less = screen.getByRole('button', { name: 'Read less −' });
    expect(less).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/word59/)).toBeInTheDocument();
    expect(document.getElementById(less.getAttribute('aria-controls') ?? '')).not.toBeNull();

    await user.click(less);
    expect(screen.getByRole('button', { name: 'Read more +' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/word59/)).not.toBeInTheDocument();
  });

  it('marks the cut with a single ellipsis', () => {
    const { container } = render(<ReadMore text={LONG} limit={80} />);
    const text = container.textContent ?? '';
    expect(text).toContain('… Read more +');
    expect(text).not.toContain('……');
  });

  it('keeps paragraphs when expanded', async () => {
    const user = userEvent.setup();
    const { container } = render(<ReadMore text={`${LONG}\n\nSecond paragraph.`} limit={50} />);
    await user.click(screen.getByRole('button'));
    expect(container.querySelectorAll('p')).toHaveLength(2);
  });
});

describe('truncateAtWord', () => {
  it('never exceeds the limit and is a prefix of the flattened text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), fc.integer({ min: 10, max: 300 }), (text, limit) => {
        const flat = text.replace(/\s+/g, ' ').trim();
        const out = truncateAtWord(text, limit);
        expect(out.length).toBeLessThanOrEqual(limit);
        expect(flat.startsWith(out)).toBe(true);
      }),
    );
  });

  it('cuts on a word boundary', () => {
    expect(truncateAtWord('alpha beta gamma delta', 13)).toBe('alpha beta');
  });
});
