import { act, fireEvent, render, screen } from '@testing-library/react';
import { ConfirmButton, CONFIRM_TIMEOUT_MS } from './ConfirmButton';

describe('ConfirmButton', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('requires two clicks to confirm', () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton onConfirm={onConfirm} aria-label="Delete series Night" />);
    const button = screen.getByRole('button', { name: 'Delete series Night' });

    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(button).toHaveTextContent('CONFIRM DELETE?');
    expect(button).toHaveAttribute('data-armed', 'true');

    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(button).toHaveTextContent('DELETE');
  });

  it('disarms after 4 seconds', () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton onConfirm={onConfirm} />);
    const button = screen.getByRole('button');

    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(CONFIRM_TIMEOUT_MS - 1);
    });
    expect(button).toHaveTextContent('CONFIRM DELETE?');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(button).toHaveTextContent('DELETE');
    expect(button).toHaveAttribute('data-armed', 'false');

    // A click after the timeout only re-arms.
    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('disarms on Escape and supports a custom confirm label', () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton onConfirm={onConfirm} confirmLabel="CONFIRM? DELETES 3 WORKS" />);
    const button = screen.getByRole('button');
    fireEvent.click(button);
    expect(button).toHaveTextContent('CONFIRM? DELETES 3 WORKS');
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(button).toHaveTextContent('DELETE');
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
