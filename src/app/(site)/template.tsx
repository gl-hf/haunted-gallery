import type { ReactNode } from 'react';

/**
 * Re-mounted on every navigation, so each page crossfades in (360ms; 160ms under reduced motion).
 * Opacity only: a transform here would break `position: fixed` scene stages.
 */
export default function SiteTemplate({ children }: { children: ReactNode }) {
  return <div className="page-fade">{children}</div>;
}
