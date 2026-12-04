/**
 * Inline SVG icons for the site chrome. 18px, 1.25 stroke, currentColor.
 */
import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 18, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25 * (24 / size)}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </Svg>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="4.25" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </Svg>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6Z" />
    </Svg>
  );
}

export function SpeakerIcon({ muted, ...props }: IconProps & { muted: boolean }) {
  return (
    <Svg {...props}>
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
      {muted ? (
        <path d="m16 9.5 5 5M21 9.5l-5 5" />
      ) : (
        <>
          <path d="M15.5 9.2a4 4 0 0 1 0 5.6" />
          <path d="M18.2 6.6a7.6 7.6 0 0 1 0 10.8" />
        </>
      )}
    </Svg>
  );
}

/**
 * Original Kiro-style ghost mark (rounded body, wavy hem, two oval eyes). Not the official logo asset.
 * Filled with currentColor; eyes are cut out with evenodd.
 */
export function GhostMark({ width = 38, height = 30, className, ...rest }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 38 30"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={className}
      {...rest}
    >
      <path
        fillRule="evenodd"
        d="M7 14.5C7 7.6 12.4 2 19 2s12 5.6 12 12.5V25q-1.5 3-3 0t-3 0q-1.5 3-3 0t-3 0q-1.5 3-3 0t-3 0q-1.5 3-3 0t-3 0ZM13.6 13a2.1 2.9 0 1 0 4.2 0a2.1 2.9 0 1 0-4.2 0Zm6.6 0a2.1 2.9 0 1 0 4.2 0a2.1 2.9 0 1 0-4.2 0Z"
      />
      <path d="M31 15.5c2.6.2 4.4 1.7 5 4-2 .1-3.7-.6-5-1.6zM7 15.5c-2.6.2-4.4 1.7-5 4 2 .1 3.7-.6 5-1.6z" />
    </svg>
  );
}
