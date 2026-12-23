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
