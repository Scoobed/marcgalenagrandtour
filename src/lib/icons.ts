import type { IconType } from './tours';

const paths: Record<IconType, string> = {
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>',
  flag: '<path d="M5 21V4m0 0c5-4 9 4 14 0v10c-5 4-9-4-14 0"/>',
  parking: '<path d="M8 21V4h5a5 5 0 0 1 0 10H8"/>',
  camp: '<path d="m3 20 9-17 9 17H3Zm5 0 4-8 4 8M10 3l4 0"/>',
  view: '<path d="m2 19 7-12 4 6 3-4 6 10H2Z"/><circle cx="17" cy="5" r="2"/>',
  bed: '<path d="M3 19V6m0 9h18v4m0-4V9H9v6M3 9h6v6"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  warning: '<path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5m0 3v.1"/>',
};

// Only fixed SVG paths are returned. Imported KML markup is never interpolated.
export function iconSVG(type: IconType): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[type] ?? paths.pin}</svg>`;
}

export function routeSVG(style: 'solid' | 'dashed'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12H22" fill="none" stroke="currentColor" stroke-width="3"${style === 'dashed' ? ' stroke-dasharray="5 3"' : ''}/></svg>`;
}
