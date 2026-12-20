import type { SVGProps } from 'react';

export type IconName =
  | 'play'
  | 'pause'
  | 'chevron-left'
  | 'chevron-right'
  | 'sun'
  | 'moon'
  | 'list'
  | 'grid'
  | 'crosshair'
  | 'replay'
  | 'close'
  | 'arrow-up'
  | 'step-back'
  | 'step-forward';

const PATHS: Record<IconName, string> = {
  play: 'M5 3.5v9l7.5-4.5z',
  pause: 'M4.5 3.5h2.5v9H4.5zM9 3.5h2.5v9H9z',
  'chevron-left': 'M10 3 5 8l5 5',
  'chevron-right': 'M6 3l5 5-5 5',
  sun: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6 13 13M3 13l1.4-1.4M11.6 4.4 13 3',
  moon: 'M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z',
  list: 'M5 4h9M5 8h9M5 12h9M2 4h.01M2 8h.01M2 12h.01',
  grid: 'M2 2h5v7H2zM8 2h6v4H8zM8 7h6v7H8zM2 10h5v4H2z',
  crosshair: 'M8 1v4M8 11v4M1 8h4M11 8h4M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  replay: 'M3 8a5 5 0 1 0 1.6-3.7M3 2v3h3',
  close: 'M4 4l8 8M12 4l-8 8',
  'arrow-up': 'M8 13V3M4 7l4-4 4 4',
  'step-back': 'M4 3v10M13 3.5v9L6.5 8z',
  'step-forward': 'M12 3v10M3 3.5v9L9.5 8z',
};

const FILLED = new Set<IconName>(['play', 'pause', 'step-back', 'step-forward']);

export interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 16, ...rest }: IconProps) {
  const filled = FILLED.has(name);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
