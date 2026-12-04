import { act, fireEvent, render, screen } from '@testing-library/react';
import { useSceneStore } from '@/stores/scene';
import { useLoadingStore } from './loadingStore';
import { GATE_TIMING } from './gate';

const nav = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));

const soundMock = vi.hoisted(() => ({ enable: vi.fn(async () => {}), disable: vi.fn(), play: vi.fn() }));
vi.mock('@/sound', () => ({ sound: soundMock }));

import { EntryGate } from './EntryGate';

function setUrl(path: string) {
  window.history.replaceState(null, '', path);
  nav.pathname = path.split('?')[0];
}

async function passPreloader() {
  await act(async () => {
    vi.advanceTimersByTime(GATE_TIMING.minPreloadMs + GATE_TIMING.settleMs + 300);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  setUrl('/');
  useSceneStore.setState({ phase: 'loading' });
  useLoadingStore.setState({ pending: 0 });
  soundMock.enable.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('EntryGate', () => {
  it('skips immediately when already entered this session', () => {
    sessionStorage.setItem('hg:entered', '1');
    render(<EntryGate />);
    expect(screen.queryByTestId('entry-gate')).toBeNull();
    expect(useSceneStore.getState().phase).toBe('entered');
  });

  it('skips with ?gate=0', () => {
    setUrl('/?gate=0');
    render(<EntryGate />);
    expect(screen.queryByTestId('entry-gate')).toBeNull();
    expect(useSceneStore.getState().phase).toBe('entered');
  });

  it('skips under /admin', () => {
    setUrl('/admin/login');
    render(<EntryGate />);
    expect(screen.queryByTestId('entry-gate')).toBeNull();
    expect(useSceneStore.getState().phase).toBe('entered');
  });

  it('shows the preloader, then the sound gate with focus on "with sound"', async () => {
    render(<EntryGate />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    await passPreloader();
    expect(screen.getByRole('dialog', { name: 'ENTER THE GALLERY' })).toBeInTheDocument();
    expect(useSceneStore.getState().phase).toBe('gate');
    expect(screen.getByRole('button', { name: 'ENTER WITH SOUND' })).toHaveFocus();
  });

  it('waits for pending scene loads (up to the cap)', async () => {
    useLoadingStore.setState({ pending: 1 });
    render(<EntryGate />);
    await passPreloader();
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(GATE_TIMING.capMs);
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('"in silence" enters, stores the session flag, then unmounts after the fade', async () => {
    render(<EntryGate />);
    await passPreloader();
    fireEvent.click(screen.getByRole('button', { name: 'ENTER IN SILENCE' }));
    expect(useSceneStore.getState().phase).toBe('entered');
    expect(sessionStorage.getItem('hg:entered')).toBe('1');
    expect(soundMock.enable).not.toHaveBeenCalled();
    expect(soundMock.disable).toHaveBeenCalled(); // records 'off' so a reload does not bring sound back
    expect(screen.getByTestId('entry-gate')).toHaveAttribute('data-mode', 'leaving');
    await act(async () => {
      vi.advanceTimersByTime(GATE_TIMING.leaveMs + 10);
    });
    expect(screen.queryByTestId('entry-gate')).toBeNull();
  });

  it('"with sound" calls sound.enable(theme) and enters', async () => {
    render(<EntryGate />);
    await passPreloader();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'ENTER WITH SOUND' }));
    });
    expect(soundMock.enable).toHaveBeenCalledWith('light');
    expect(useSceneStore.getState().phase).toBe('entered');
    expect(sessionStorage.getItem('hg:entered')).toBe('1');
  });

  it('still enters when sound fails to start', async () => {
    soundMock.enable.mockRejectedValueOnce(new Error('blocked'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<EntryGate />);
    await passPreloader();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'ENTER WITH SOUND' }));
    });
    expect(useSceneStore.getState().phase).toBe('entered');
    warn.mockRestore();
  });
});
