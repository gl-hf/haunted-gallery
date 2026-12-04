'use client';
import { Suspense, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { ViewToggle } from '@/components/ui/primitives';
import s from './ViewSwitch.module.css';

export type SceneView = 'gallery' | 'list';

const OPTIONS: { value: SceneView; label: string }[] = [
  { value: 'gallery', label: 'GALLERY' },
  { value: 'list', label: 'LIST' },
];

export function parseView(raw: string | null | undefined): SceneView {
  return raw === 'list' ? 'list' : 'gallery';
}

/** Returns `search` with `view` set (list) or removed (gallery), other params untouched. */
export function withView(search: string, view: SceneView): string {
  const sp = new URLSearchParams(search);
  if (view === 'list') sp.set('view', 'list');
  else sp.delete('view');
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

interface Props {
  /** Full-viewport scene (rendered inside a fixed stage under the header). */
  gallery: ReactNode;
  /** Document-flow list view. */
  list: ReactNode;
  label?: string;
}

/**
 * GALLERY / LIST switch for scene pages. The choice lives in `?view=list`, updated with
 * history.replaceState (Next syncs useSearchParams with it), so no server round trip.
 */
export function ViewSwitch(props: Props) {
  return (
    <Suspense fallback={<ViewFrame {...props} view="gallery" onChange={() => {}} />}>
      <ViewSwitchFromUrl {...props} />
    </Suspense>
  );
}

function ViewSwitchFromUrl(props: Props) {
  const params = useSearchParams();
  const view = parseView(params.get('view'));
  const onChange = (next: SceneView) => {
    if (next === view) return;
    const { pathname, search, hash } = window.location;
    window.history.replaceState(null, '', `${pathname}${withView(search, next)}${hash}`);
  };
  return <ViewFrame {...props} view={view} onChange={onChange} />;
}

function ViewFrame({ gallery, list, label = 'View', view, onChange }: Props & { view: SceneView; onChange: (v: SceneView) => void }) {
  return (
    <>
      <div className={s.toggleBar}>
        <ViewToggle value={view} options={OPTIONS} onChange={onChange} label={label} />
      </div>
      {view === 'gallery' ? (
        <div key="gallery" className={s.stage} data-fullbleed data-view="gallery">
          {gallery}
        </div>
      ) : (
        <div key="list" className={s.list} data-view="list">
          {list}
        </div>
      )}
    </>
  );
}

/** Padding wrapper for 2D content shown inside the full-viewport stage (WebGL fallback). */
export function StageScroll({ children }: { children: ReactNode }) {
  return <div className={s.stageScroll}>{children}</div>;
}
