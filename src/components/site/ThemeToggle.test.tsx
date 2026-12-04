import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { THEME_STORAGE_KEY, parseChoice } from '@/lib/theme';
import { useThemeStore } from '@/stores/theme';
import { ThemeToggle } from './ThemeToggle';

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.theme = 'light';
    useThemeStore.setState({ theme: 'light', choice: null, flickering: false });
  });

  it('flips data-theme on <html> and persists the choice', async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    await user.click(screen.getByRole('button', { name: 'Switch to haunted mode' }));
    expect(document.documentElement.dataset.theme).toBe('haunted');
    expect(parseChoice(localStorage.getItem(THEME_STORAGE_KEY))?.theme).toBe('haunted');

    const back = screen.getByRole('button', { name: 'Switch to light mode' });
    await user.click(back);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(screen.getByRole('button', { name: 'Switch to haunted mode' })).toBeInTheDocument();
  });
});
