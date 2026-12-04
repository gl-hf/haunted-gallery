'use client';
/** Header scene picker: icon button + popover menu of ENABLED_SCENES → useBackdropStore.setScene. */
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { sound } from '@/sound';
import { useBackdropStore } from '@/stores/backdrop';
import { SCENE_LABELS, type BackdropSceneId } from './contracts';
import { ENABLED_SCENES } from './enabled';
import s from './ScenePicker.module.css';

function MountainGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true" focusable="false">
      <path d="M1.5 14.5 6.5 6l3 5 2-3 5 6.5z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx="13" cy="4" r="1.6" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

export function ScenePicker() {
  const scene = useBackdropStore((st) => st.scene);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();

  // Click outside closes.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  // Focus the active item when the menu opens.
  useEffect(() => {
    if (!open) return;
    const i = Math.max(0, ENABLED_SCENES.indexOf(scene));
    itemRefs.current[i]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (ENABLED_SCENES.length < 2) return null;

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  const choose = (id: BackdropSceneId) => {
    sound.play('ui-long');
    useBackdropStore.getState().setScene(id);
    close(true);
  };

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = itemRefs.current.filter((el): el is HTMLButtonElement => el !== null);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (e.key === 'ArrowDown') next = (i + 1) % items.length;
    else if (e.key === 'ArrowUp') next = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    } else if (e.key === 'Tab') {
      close(false);
      return;
    }
    if (next >= 0) {
      e.preventDefault();
      items[next]?.focus();
    }
  };

  return (
    <div ref={rootRef} className={s.root} data-testid="scene-picker">
      <button
        ref={buttonRef}
        type="button"
        className={s.trigger}
        aria-label="Choose a scene"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-open={open || undefined}
        onMouseEnter={() => sound.play('ui-short')}
        onClick={() => {
          sound.play('click');
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <MountainGlyph />
      </button>
      {open ? (
        <div id={menuId} role="menu" aria-label="Scene" className={s.menu} onKeyDown={onMenuKey}>
          {ENABLED_SCENES.map((id, i) => {
            const active = id === scene;
            return (
              <button
                key={id}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className={s.item}
                data-active={active || undefined}
                data-scene-id={id}
                tabIndex={active ? 0 : -1}
                onMouseEnter={() => sound.play('ui-short')}
                onClick={() => choose(id)}
              >
                <span className={s.check} aria-hidden="true">
                  {active ? '✓' : ''}
                </span>
                <span className={s.text}>
                  <span className={s.title}>{SCENE_LABELS[id].title}</span>
                  <span className={s.caption}>{SCENE_LABELS[id].caption}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export default ScenePicker;
