import type { SVGProps } from 'react';

const paths = {
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  server: <path d="M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01M12 7.5h4M12 16.5h4" />,
  agent: <path d="M12 3v3M6 6h12v10H6zM9.5 10.5v1.5M14.5 10.5v1.5M9 20h6M12 16v4M3 10v3M21 10v3" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  shield: <path d="M12 3 5 6v5.5c0 4.4 2.9 7.8 7 9.5 4.1-1.7 7-5.1 7-9.5V6z" />,
  queue: <path d="M4 6h16M4 12h16M4 18h10" />,
  report: <path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h4" />,
  branch: (
    <path d="M7 5v14M7 12h6a4 4 0 0 0 4-4V7M7 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M17 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M7 17.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3" />
  ),
  clock: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7.5V12l3 2" />,
  mic: <path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M6 11a6 6 0 0 0 12 0M12 17v4" />,
  folder: <path d="M3 6h7l2 2h9v11H3z" />,
  group: (
    <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M17.5 14.8c2.1.7 3.5 2.6 3.5 5.2" />
  ),
  home: <path d="M4 11 12 4l8 7v9h-6v-6h-4v6H4z" />,
  settings: (
    <path d="M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5" />
  ),
  sun: (
    <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5" />,
  screen: <path d="M3 5h18v11H3zM9 20h6M12 16v4" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  link: <path d="M10 14 20 4M14 4h6v6M18 13v7H4V6h7" />,
  send: <path d="M4 12 20 4l-4 16-4.5-6.5zM11.5 13.5 20 4" />,
  image: <path d="M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15 9h.01" />,
  search: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4" />,
  copy: <path d="M8 8h12v12H8zM16 8V4H4v12h4" />,
  warn: <path d="M12 4 2.5 20h19zM12 10v4M12 17h.01" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  github: (
    <path d="M9 19c-4 1.3-4-2-6-2.5M15 21.5v-3.6c0-1 .1-1.5-.5-2 2.8-.3 5.5-1.4 5.5-6a4.7 4.7 0 0 0-1.3-3.3 4.3 4.3 0 0 0-.1-3.3s-1-.3-3.6 1.4a12 12 0 0 0-6 0C6.500 3 5.500 3.300 5.500 3.300a4.300 4.300 0 0 0-.1 3.300A4.700 4.700 0 0 0 4 9.900c0 4.600 2.700 5.700 5.500 6-.6.6-.6 1.200-.5 2v3.600" />
  ),
  logout: <path d="M10 4H4v16h6M14 8l4 4-4 4M18 12H9" />,
  play: <path d="M7 4.500v15l12-7.500z" />,
  language: (
    <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c2.500 2.600 3.800 5.600 3.800 9s-1.300 6.400-3.800 9c-2.500-2.600-3.800-5.600-3.800-9S9.500 5.600 12 3" />
  ),
  print: <path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z" />,
} as const;

export type IconName = keyof typeof paths;

export function Icon({
  name,
  size = 18,
  ...rest
}: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {paths[name]}
    </svg>
  );
}

/** The mark as a drawing: one line through three nodes, between two brackets. */
export function Mark({ size = 28, ...rest }: { size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth={4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M14 14 5.500 24 14 34M34 14 42.500 24 34 34" />
      <path strokeWidth={3} d="M24 14v5.500M24 28.500V34" />
      <circle className="mark-1" strokeWidth={3.2} cx="24" cy="10" r="3.600" />
      <circle className="mark-2" strokeWidth={3.2} cx="24" cy="24" r="3.600" />
      <circle className="mark-3" strokeWidth={3.2} cx="24" cy="38" r="3.600" />
    </svg>
  );
}
