export type Coordinate = [number, number];
export type IconType =
  'star' | 'flag' | 'parking' | 'camp' | 'view' | 'bed' | 'pin' | 'warning';
export interface LegendItem {
  id: string;
  label: string;
  iconType: IconType;
  color: string;
  lineStyle?: 'solid' | 'dashed';
  kmlStyles: string[];
}

export function routeStyle(category: string, legend: LegendItem[]) {
  const item = legend.find((item) => item.id === category);
  return {
    color: item?.color ?? '#a61c24',
    dashArray:
      item?.lineStyle === 'dashed' ||
      (!item?.lineStyle && category === 'return')
        ? '9 6'
        : undefined,
  };
}

export function withBase(
  path: string,
  base = import.meta.env.BASE_URL,
): string {
  return `${base.replace(/\/$/, '')}/${path.replace(/^\/+/, '')}`;
}

export function navigationLinks(navigation: {
  origin: Coordinate;
  destination: Coordinate;
  waypoints: Coordinate[];
}) {
  const google = new URL('https://www.google.com/maps/dir/');
  google.search = new URLSearchParams({
    api: '1',
    origin: navigation.origin.join(','),
    destination: navigation.destination.join(','),
    travelmode: 'driving',
    ...(navigation.waypoints.length
      ? {
          waypoints: navigation.waypoints
            .map((point) => point.join(','))
            .join('|'),
        }
      : {}),
  }).toString();
  // Apple link intentionally uses endpoints only; multi-stop URL support varies by device.
  const apple = new URL('https://maps.apple.com/');
  apple.search = new URLSearchParams({
    saddr: navigation.origin.join(','),
    daddr: navigation.destination.join(','),
    dirflg: 'd',
  }).toString();
  return { google: google.href, apple: apple.href };
}
