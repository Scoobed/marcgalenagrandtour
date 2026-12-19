import L from 'leaflet';
import { iconSVG } from '../lib/icons';
import type { Waypoint } from '../lib/kml';
import type { LegendItem } from '../lib/tours';
import {
  placeCallout,
  type MapBox,
  type PrintCallout,
  type PrintInset,
} from '../lib/map-details';

export const PRINT_MAP_OPTIONS: L.MapOptions = {
  zoomControl: false,
  dragging: false,
  scrollWheelZoom: false,
  doubleClickZoom: false,
  touchZoom: false,
  boxZoom: false,
  keyboard: false,
  fadeAnimation: false,
  zoomAnimation: false,
  zoomSnap: 0,
};

export function loadPrintTiles(map: L.Map, detail = 'overview'): Promise<void> {
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });
  return new Promise<void>((resolve, reject) => {
    const clear = () => {
      window.clearTimeout(timeout);
      tiles.off('load', loaded);
      tiles.off('tileerror', failed);
      map.off('unload', removed);
    };
    const loaded = () => {
      clear();
      resolve();
    };
    const removed = () => {
      clear();
      reject(
        new Error(
          'The print map was reinitialized before its tiles finished loading.',
        ),
      );
    };
    const failed = () => {
      clear();
      reject(
        new Error(
          detail === 'overview'
            ? 'OpenStreetMap print tiles could not load. Check your connection and click Print to retry.'
            : `OpenStreetMap detail map (${detail}) tiles could not load. Check your connection and click Print to retry.`,
        ),
      );
    };
    const timeout = window.setTimeout(() => {
      clear();
      reject(
        new Error(
          `OpenStreetMap ${detail === 'overview' ? 'print tiles' : `detail map (${detail})`} timed out. Check your connection and click Print to retry.`,
        ),
      );
    }, 20000);
    tiles.on('load', loaded);
    tiles.on('tileerror', failed);
    map.once('unload', removed);
    tiles.addTo(map);
  });
}

export interface InsetView {
  config: PrintInset;
  map: L.Map;
  panel: HTMLElement;
  canvas: HTMLElement;
  waypoints: Waypoint[];
}

export function createInsetViews(
  root: HTMLElement,
  configs: PrintInset[],
  waypoints: Waypoint[],
  legend: LegendItem[],
): InsetView[] {
  const views: InsetView[] = [];
  try {
    for (const config of configs) {
      const canvas = Array.from(
        root.querySelectorAll<HTMLElement>('[data-print-inset-canvas]'),
      ).find((node) => node.dataset.printInsetCanvas === config.id);
      const panel = canvas?.closest<HTMLElement>('[data-print-inset]');
      if (!canvas || !panel)
        throw new Error(`Missing detail map element for ${config.title}.`);
      canvas
        .querySelectorAll('.print-callout-layer')
        .forEach((node) => node.remove());
      panel.dataset.ready = 'false';
      const selected = waypoints.filter((point) =>
        config.categories.includes(point.category),
      );
      if (!selected.length)
        throw new Error(
          `No source locations found for ${config.title}. Check the KML categories.`,
        );
      const map = L.map(canvas, PRINT_MAP_OPTIONS);
      views.push({ config, map, panel, canvas, waypoints: selected });
      const bounds = L.latLngBounds([]);
      selected.forEach((point) => {
        bounds.extend(point.coordinate);
        const category = legend.find((item) => item.id === point.category);
        const symbol = document.createElement('span');
        symbol.className = 'legend-icon print-symbol';
        symbol.style.setProperty(
          '--marker-color',
          category?.color ?? '#343f3b',
        );
        symbol.innerHTML = iconSVG(category?.iconType ?? 'pin');
        const marker = L.marker(point.coordinate, {
          icon: L.divIcon({
            html: symbol,
            className: 'print-inset-marker',
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          }),
          title: point.name,
        }).addTo(map);
        if (config.labelLocations) {
          const label = document.createElement('span');
          label.textContent = point.name.split(/\s+—\s+/)[0] ?? point.name;
          marker
            .bindTooltip(label, {
              permanent: true,
              direction: 'auto',
              className: 'print-inset-location-label',
              opacity: 1,
            })
            .openTooltip();
        }
      });
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 18, animate: false });
      canvas.dataset.zoom = String(map.getZoom());
    }
    return views;
  } catch (error) {
    views.forEach((view) => view.map.remove());
    throw error;
  }
}

export function addDetailExtents(overview: L.Map, views: InsetView[]) {
  views.forEach((view, index) => {
    const rectangle = L.rectangle(view.map.getBounds(), {
      color: '#a61c24',
      weight: 1.5,
      dashArray: '6 4',
      fill: false,
      interactive: false,
      className: 'print-detail-extent',
    }).addTo(overview);
    rectangle
      .getElement()
      ?.setAttribute('data-print-inset-area', view.config.id);
    const badge = document.createElement('span');
    badge.textContent = String.fromCharCode(65 + index);
    badge.className = 'print-detail-badge';
    L.marker(view.map.getBounds().getNorthWest(), {
      icon: L.divIcon({
        html: badge,
        className: 'print-detail-marker',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      }),
      interactive: false,
    }).addTo(overview);
  });
}

export function insetObstacles(
  canvas: HTMLElement,
  views: InsetView[],
): MapBox[] {
  const frame = canvas.getBoundingClientRect();
  return views.map(({ panel }) => {
    const rectangle = panel.getBoundingClientRect();
    return {
      x: rectangle.left - frame.left,
      y: rectangle.top - frame.top,
      width: rectangle.width,
      height: rectangle.height,
    };
  });
}

export function drawPrintCallouts(
  map: L.Map,
  canvas: HTMLElement,
  configs: PrintCallout[],
  waypoints: Waypoint[],
  legend: LegendItem[],
  context: string,
  obstacles: MapBox[] = [],
) {
  canvas
    .querySelectorAll('.print-callout-layer')
    .forEach((node) => node.remove());
  if (!configs.length) return;
  const layer = document.createElement('div');
  layer.className = 'print-callout-layer';
  canvas.append(layer);
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  const size = map.getSize();
  svg.setAttribute('viewBox', `0 0 ${size.x} ${size.y}`);
  svg.setAttribute('width', String(size.x));
  svg.setAttribute('height', String(size.y));
  svg.setAttribute('class', 'print-callout-leaders');
  svg.setAttribute('aria-hidden', 'true');
  const defs = document.createElementNS(namespace, 'defs');
  svg.append(defs);
  layer.append(svg);
  const blocked = [
    ...obstacles,
    ...waypoints.map((point) => {
      const pixel = map.latLngToContainerPoint(point.coordinate);
      return { x: pixel.x - 15, y: pixel.y - 15, width: 30, height: 30 };
    }),
  ];
  configs.forEach((config) => {
    const matches = waypoints.filter(
      (point) => point.category === config.category,
    );
    if (matches.length !== 1)
      throw new Error(
        `Callout ${config.label} requires exactly one source location. Check its KML category.`,
      );
    const point = matches[0]!;
    const pixel = map.latLngToContainerPoint(point.coordinate);
    const color =
      legend.find((item) => item.id === point.category)?.color ?? '#343f3b';
    const box = document.createElement('div');
    box.className = 'print-location-callout';
    box.dataset.calloutCategory = config.category;
    box.dataset.calloutMap = context;
    box.dataset.sourceLat = String(point.coordinate[0]);
    box.dataset.sourceLng = String(point.coordinate[1]);
    box.style.setProperty('--callout-color', color);
    const heading = document.createElement('strong');
    heading.textContent = `${config.number} · ${config.label}`;
    const detail = document.createElement('span');
    detail.textContent = config.detail;
    box.append(heading, detail);
    if (point.address) {
      const address = document.createElement('small');
      address.textContent = point.address;
      box.append(address);
    }
    layer.append(box);
    const placement = placeCallout(
      context === 'overview' ? config.overviewPosition : config.detailPosition,
      { width: box.offsetWidth, height: box.offsetHeight },
      { width: size.x, height: size.y },
      blocked,
    );
    box.style.left = `${placement.x}px`;
    box.style.top = `${placement.y}px`;
    blocked.push(placement);
    const anchor = {
      x: Math.max(
        placement.x + 10,
        Math.min(placement.x + placement.width - 10, pixel.x),
      ),
      y: Math.max(
        placement.y + 10,
        Math.min(placement.y + placement.height - 10, pixel.y),
      ),
    };
    if (pixel.x < placement.x) anchor.x = placement.x;
    else if (pixel.x > placement.x + placement.width)
      anchor.x = placement.x + placement.width;
    if (pixel.y < placement.y) anchor.y = placement.y;
    else if (pixel.y > placement.y + placement.height)
      anchor.y = placement.y + placement.height;
    const length = Math.hypot(pixel.x - anchor.x, pixel.y - anchor.y) || 1;
    const end = {
      x: pixel.x - ((pixel.x - anchor.x) / length) * 12,
      y: pixel.y - ((pixel.y - anchor.y) / length) * 12,
    };
    const markerId = `callout-arrow-${context}-${config.category}`;
    const arrow = document.createElementNS(namespace, 'marker');
    for (const [name, value] of Object.entries({
      id: markerId,
      markerWidth: '9',
      markerHeight: '9',
      refX: '9',
      refY: '4.5',
      orient: 'auto',
      markerUnits: 'userSpaceOnUse',
    }))
      arrow.setAttribute(name, value);
    const triangle = document.createElementNS(namespace, 'path');
    triangle.setAttribute('d', 'M0 0L9 4.5L0 9Z');
    triangle.setAttribute('fill', color);
    arrow.append(triangle);
    defs.append(arrow);
    const path = `M${anchor.x},${anchor.y} L${end.x},${end.y}`;
    const halo = document.createElementNS(namespace, 'path');
    halo.setAttribute('d', path);
    halo.setAttribute('stroke', '#fff');
    halo.setAttribute('stroke-width', '6');
    halo.setAttribute('fill', 'none');
    const leader = document.createElementNS(namespace, 'path');
    leader.setAttribute('d', path);
    leader.setAttribute('stroke', color);
    leader.setAttribute('stroke-width', '3');
    leader.setAttribute('fill', 'none');
    leader.setAttribute('marker-end', `url(#${markerId})`);
    leader.setAttribute('class', 'print-callout-leader');
    leader.setAttribute('data-callout-category', config.category);
    svg.append(halo, leader);
  });
}
