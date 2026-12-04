import { act, render } from '@testing-library/react';
import { useBackdropStore } from '@/stores/backdrop';
import { useSceneStore } from '@/stores/scene';
import { useThemeStore } from '@/stores/theme';
import { SoundBridge } from './SoundBridge';
import { sound, useSoundState } from './index';

const h = vi.hoisted(() => ({ toneFactory: vi.fn() }));
vi.mock('tone', async () => {
  h.toneFactory();
  const { createFakeTone } = await import('./testing/fakeTone');
  return createFakeTone();
});

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

function StateProbe() {
  const { enabled, muted } = useSoundState();
  return <span data-testid="state">{`${enabled ? 'on' : 'off'}/${muted ? 'muted' : 'live'}`}</span>;
}

afterEach(() => {
  vi.restoreAllMocks();
  setHidden(false);
});

describe('SoundBridge', () => {
  it('syncs theme, focus ducking and visibility without importing tone', () => {
    const setTheme = vi.spyOn(sound, 'setTheme');
    const setPaused = vi.spyOn(sound, 'setPaused');
    const duck = vi.spyOn(sound, 'duck');
    const { unmount } = render(<SoundBridge />);

    expect(setTheme).toHaveBeenLastCalledWith('light');
    act(() => useThemeStore.getState().applyAuto('haunted'));
    expect(setTheme).toHaveBeenLastCalledWith('haunted');

    act(() => useSceneStore.getState().setFocusedArtworkId('a1'));
    expect(duck).toHaveBeenLastCalledWith(true);
    act(() => useSceneStore.getState().setPointer(0.2, 0.1)); // unrelated change: no duck call
    expect(duck).toHaveBeenCalledTimes(1);
    act(() => useSceneStore.getState().setFocusedArtworkId(null));
    expect(duck).toHaveBeenLastCalledWith(false);

    setHidden(true);
    expect(setPaused).toHaveBeenLastCalledWith(true);
    setHidden(false);
    expect(setPaused).toHaveBeenLastCalledWith(false);

    unmount();
    expect(h.toneFactory).not.toHaveBeenCalled();
  });

  it('plays the scene soundscape only while a backdrop is visible and clears the source when it hides', () => {
    act(() => useBackdropStore.getState().setVisible(false));
    const setScene = vi.spyOn(sound, 'setScene');
    const setSceneSource = vi.spyOn(sound, 'setSceneSource');
    const { unmount } = render(<SoundBridge />);
    // no backdrop visible on mount → no scene
    expect(setScene).toHaveBeenLastCalledWith(null);
    expect(sound.currentScene).toBeNull();
    // choosing a scene while hidden keeps it silent
    act(() => useBackdropStore.getState().setScene('meadow'));
    expect(setScene).toHaveBeenLastCalledWith(null);
    // backdrop appears → its scene plays
    act(() => useBackdropStore.getState().setVisible(true));
    expect(setScene).toHaveBeenLastCalledWith('meadow');
    expect(sound.currentScene).toBe('meadow');
    expect(setSceneSource).not.toHaveBeenCalled();
    // switching scene while visible follows immediately
    act(() => useBackdropStore.getState().setScene('mountains'));
    expect(setScene).toHaveBeenLastCalledWith('mountains');
    // backdrop hides → source cleared first, then scene off
    act(() => useBackdropStore.getState().setVisible(false));
    expect(setSceneSource).toHaveBeenLastCalledWith(null);
    expect(setSceneSource.mock.invocationCallOrder.at(-1)!).toBeLessThan(setScene.mock.invocationCallOrder.at(-1)!);
    expect(setScene).toHaveBeenLastCalledWith(null);
    expect(sound.currentScene).toBeNull();
    unmount();
    act(() => useBackdropStore.getState().setVisible(true));
    act(() => useBackdropStore.getState().setScene('space'));
    expect(setScene).not.toHaveBeenCalledWith('space');
    act(() => useBackdropStore.getState().setVisible(false));
    expect(h.toneFactory).not.toHaveBeenCalled();
  });

  it('mounting while a backdrop is already visible starts its scene', () => {
    act(() => {
      useBackdropStore.getState().setScene('space');
      useBackdropStore.getState().setVisible(true);
    });
    const setScene = vi.spyOn(sound, 'setScene');
    const { unmount } = render(<SoundBridge />);
    expect(setScene).toHaveBeenLastCalledWith('space');
    unmount();
    act(() => useBackdropStore.getState().setVisible(false));
    sound.setScene(null);
  });

  it('useSoundState follows enabled/muted', async () => {
    const { getByTestId } = render(<StateProbe />);
    expect(getByTestId('state').textContent).toBe('off/live');
    act(() => sound.setMuted(true));
    expect(getByTestId('state').textContent).toBe('off/muted');
    await act(async () => {
      await sound.enable('light');
    });
    expect(h.toneFactory).toHaveBeenCalledTimes(1);
    expect(getByTestId('state').textContent).toBe('on/muted');
    act(() => sound.disable());
    expect(getByTestId('state').textContent).toBe('off/muted');
  });
});
