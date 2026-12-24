/** The app's icons: simple line drawings, always next to a word, so screen readers skip them. */
const PATHS = {
  start: 'M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6',
  dashboard: 'M4 13h6V4H4zM14 20h6V4h-6zM4 20h6v-4H4z',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1.5-4 4.5-5 8-5s6.500 1 8 5',
  results: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  saved: 'M6 4h12v16l-6-4-6 4z',
  tracker: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z',
  resume: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  letter: 'M3 6h18v12H3zM3 7l9 7 9-7',
  interview: 'M4 5h16v11H9l-5 4z',
  settings:
    'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  check: 'M4 12.500l5 5L20 6.500',
  star: 'M12 3.500l2.700 5.500 6 .9-4.300 4.200 1 6-5.400-2.800-5.400 2.800 1-6L3.300 9.900l6-.9z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2',
  move: 'M4 12h15M13 6l6 6-6 6',
  document: 'M5 4h14v16H5zM8 9h8M8 13h5M14.500 16.500l1 1 2-2.500',
  question:
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .8-1 1.700M12 16.700v.1',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM6 6l12 12',
  send: 'M4 12l16-8-5 16-3.500-6.500z',
  trophy: 'M8 4h8v6a4 4 0 0 1-8 0zM8 6H5c0 3 1 4 3 4.500M16 6h3c0 3-1 4-3 4.500M12 14v4M8.500 20h7',
  cross: 'M6 6l12 12M18 6L6 18',
  filter: 'M4 6h16M7 12h10M10 18h4',
} as const;
export type IconName = keyof typeof PATHS;

const SVG = 'http://www.w3.org/2000/svg';

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', class: 'icon-svg', 'aria-hidden': 'true' })) {
    svg.setAttribute(key, value);
  }
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
