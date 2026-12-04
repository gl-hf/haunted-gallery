import { fireEvent, render, screen } from '@testing-library/react';
import { mergeTags, TagInput } from './TagInput';

const control = { id: 'field-tags', name: 'tags', 'aria-invalid': undefined, 'aria-describedby': undefined };

function hiddenValue(container: HTMLElement) {
  return (container.querySelector('input[type="hidden"][name="tags"]') as HTMLInputElement).value;
}

describe('TagInput', () => {
  it('turns comma input into removable pills', () => {
    const { container } = render(<TagInput control={control} defaultTags={['kiro']} />);
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Ghost, Spooky,' } });
    expect(screen.getAllByRole('listitem').map((li) => li.firstChild?.textContent)).toEqual(['kiro', 'ghost', 'spooky']);
    expect(hiddenValue(container)).toBe('kiro, ghost, spooky');

    fireEvent.click(screen.getByRole('button', { name: 'Remove tag ghost' }));
    expect(hiddenValue(container)).toBe('kiro, spooky');
  });

  it('adds on Enter without submitting and includes the draft in the hidden value', () => {
    const { container } = render(<TagInput control={control} />);
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'portrait' } });
    expect(hiddenValue(container)).toBe('portrait');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('listitem')).toHaveTextContent('portrait');
    expect(input).toHaveValue('');
  });

  it('mergeTags follows parseTags limits', () => {
    expect(mergeTags(['a'], 'A, b')).toEqual(['a', 'b']);
    expect(mergeTags([], 'x'.repeat(33))).toBeNull();
  });
});
