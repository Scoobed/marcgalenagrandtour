import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { parseKML, type RouteData } from '../lib/kml';
import { iconSVG } from '../lib/icons';
import type { Coordinate, LegendItem } from '../lib/tours';

class TourMap extends HTMLElement {
  private map?: L.Map;
  private controller?: AbortController;
  private observer?: ResizeObserver;
  private cleanup: (() => void)[] = [];
  private routeData?: RouteData;
  private legend: LegendItem[] = [];
  private printMap?: L.Map;
  private printPromise?: Promise<void>;
  private printReady = false;

  private async prepareTurnImages(): Promise<void> {
    const images = Array.from(
      this.querySelectorAll<HTMLImageElement>('[data-turn-map-src]'),
    );
    let timeout: number | undefined;
    try {
      await Promise.race([
        Promise.all(
          images.map(async (image) => {
            image.src = image.dataset.turnMapSrc!;
            await image.decode();
          }),
        ),
        new Promise<never>((_, reject) => {
          timeout = window.setTimeout(
            () =>
              reject(
                new Error(
                  'Turn maps timed out. Check your connection and retry.',
                ),
              ),
            20000,
          );
        }),
      ]);
    } catch {
      throw new Error(
        'A local turn-map image could not load. Reload the page and try again; the print dialog was not opened.',
      );
    } finally {
      window.clearTimeout(timeout);
    }
  }

  connectedCallback() {
    void this.initialize();
  }

  private preparePrintMap(): Promise<void> {
    if (!this.querySelector('[data-print-map]')) return Promise.resolve();
    if (this.printReady) return Promise.resolve();
    if (this.printPromise) return this.printPromise;
    if (!this.routeData)
      return Promise.reject(
        new Error(
          'Wait for the tour route to finish loading, then try Print again.',
        ),
      );
    this.printPromise = this.loadPrintMap().finally(() => {
      this.printPromise = undefined;
    });
    return this.printPromise;
  }

  private async loadPrintMap(): Promise<void> {
    const canvas = this.querySelector<HTMLElement>('[data-print-map]')!;
    const sheet = this.querySelector<HTMLElement>('.expanded-print-map')!;
    const message = this.querySelector<HTMLElement>(
      '[data-print-map-message]',
    )!;
    sheet.dataset.ready = 'false';
    message.textContent = 'Preparing printable OpenStreetMap…';
    this.printMap?.remove();
    const map = L.map(canvas, {
      zoomControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      touchZoom: false,
      boxZoom: false,
      keyboard: false,
      fadeAnimation: false,
      zoomAnimation: false,
      // Fit the route rectangle rather than rounding down to a much wider zoom.
      zoomSnap: 0,
    });
    this.printMap = map;
    const bounds = L.latLngBounds([]);
    this.routeData!.lines.forEach((line) => {
      const color =
        this.legend.find((item) => item.id === line.category)?.color ??
        '#a61c24';
      const dashed = line.category === 'return';
      L.polyline(line.coordinates, {
        color: '#fff',
        weight: 7,
        opacity: 0.9,
      }).addTo(map);
      L.polyline(line.coordinates, {
        color,
        weight: 4,
        dashArray: dashed ? '9 6' : undefined,
      }).addTo(map);
      line.coordinates.forEach((point) => bounds.extend(point));
    });
    this.routeData!.waypoints.forEach((point) => {
      bounds.extend(point.coordinate);
      const category = this.legend.find((item) => item.id === point.category);
      if (category) {
        const element = document.createElement('span');
        element.className = 'legend-icon print-symbol';
        element.style.setProperty('--marker-color', category.color);
        element.innerHTML = iconSVG(category.iconType);
        L.marker(point.coordinate, {
          icon: L.divIcon({
            html: element,
            className: 'print-waypoint',
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          }),
        }).addTo(map);
      } else {
        L.circleMarker(point.coordinate, {
          radius: 3,
          color: '#fff',
          weight: 1,
          fillColor: '#333',
          fillOpacity: 1,
        }).addTo(map);
      }
    });
    map.fitBounds(bounds, { padding: [18, 18], maxZoom: 18, animate: false });
    const tiles = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
    );
    try {
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          window.clearTimeout(timeout);
          tiles.off('load', loaded);
          tiles.off('tileerror', failed);
        };
        const loaded = () => {
          cleanup();
          resolve();
        };
        const failed = () => {
          cleanup();
          reject(
            new Error(
              'OpenStreetMap print tiles could not load. Check your connection and click Print to retry.',
            ),
          );
        };
        const timeout = window.setTimeout(() => {
          cleanup();
          reject(
            new Error(
              'OpenStreetMap print tiles timed out. Check your connection and click Print to retry.',
            ),
          );
        }, 20000);
        tiles.on('load', loaded);
        tiles.on('tileerror', failed);
        tiles.addTo(map);
      });
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      this.printReady = true;
      sheet.dataset.ready = 'true';
    } catch (error) {
      message.textContent =
        error instanceof Error
          ? error.message
          : 'Printable OpenStreetMap unavailable.';
      throw error;
    }
  }
  disconnectedCallback() {
    this.controller?.abort();
    this.observer?.disconnect();
    this.cleanup.forEach((fn) => fn());
    this.cleanup = [];
    this.map?.remove();
    this.printMap?.remove();
    this.printMap = undefined;
    this.printReady = false;
    this.map = undefined;
  }

  private async initialize() {
    if (this.map) return;
    const canvas = this.querySelector<HTMLElement>('[data-map]')!;
    const status = this.querySelector<HTMLElement>('[data-status]')!;
    const printButtons = Array.from(
      this.querySelectorAll<HTMLButtonElement>(
        '[data-print], [data-print-turns]',
      ),
    );
    printButtons.forEach((printButton) =>
      printButton.addEventListener('click', async () => {
        const label = printButton.textContent;
        const includeTurns = printButton.hasAttribute('data-print-turns');
        this.dataset.printAppendix = String(includeTurns);
        this.dataset.printState = 'loading';
        printButtons.forEach((button) => {
          button.disabled = true;
        });
        printButton.textContent = 'Preparing print maps…';
        try {
          if (includeTurns) await this.prepareTurnImages();
          await this.preparePrintMap();
          this.dataset.printState = 'ready';
          window.print();
        } catch (error) {
          this.dataset.printState = 'error';
          status.textContent =
            error instanceof Error
              ? error.message
              : 'Print map unavailable. Please retry.';
        } finally {
          printButtons.forEach((button) => {
            button.disabled = false;
          });
          printButton.textContent = label;
        }
      }),
    );
    const beforePrint = () => {
      void this.preparePrintMap().catch(() => {});
    };
    window.addEventListener('beforeprint', beforePrint);
    this.cleanup.push(() =>
      window.removeEventListener('beforeprint', beforePrint),
    );
    this.controller = new AbortController();
    const timeout = window.setTimeout(() => this.controller?.abort(), 20000);
    try {
      const legend: LegendItem[] = JSON.parse(this.dataset.legend ?? '[]');
      this.legend = legend;
      const map = L.map(canvas, {
        scrollWheelZoom: false,
        zoomSnap: 0,
      }).setView([42.43, -90.44], 12);
      this.map = map;
      const osmAttribution =
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
      const streets = L.tileLayer(
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          maxZoom: 19,
          attribution: osmAttribution,
        },
      );
      const topo = L.tileLayer(
        'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
        {
          maxZoom: 17,
          attribution: `${osmAttribution}, SRTM | &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)`,
        },
      );
      const light = L.tileLayer(
        'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
        {
          maxZoom: 20,
          attribution: `${osmAttribution} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
        },
      );
      let tileWarning = false;
      [streets, topo, light].forEach((layer) => {
        layer.on('tileerror', () => {
          tileWarning = true;
          status.textContent =
            'Some background tiles could not load. Try another basemap; locations and directions remain available.';
        });
      });
      streets.addTo(map);
      L.control
        .layers({
          OpenStreetMap: streets,
          OpenTopoMap: topo,
          'CartoDB Positron': light,
        })
        .addTo(map);
      L.control.scale({ imperial: true, metric: true }).addTo(map);
      this.observer = new ResizeObserver(() => map.invalidateSize());
      this.observer.observe(canvas);

      // Direction buttons remain useful even if the route fetch fails.
      this.querySelectorAll<HTMLButtonElement>('[data-turn]').forEach(
        (button) => {
          button.addEventListener('click', () => {
            const coordinate: Coordinate = [
              Number(button.dataset.lat),
              Number(button.dataset.lng),
            ];
            if (
              !coordinate.every(Number.isFinite) ||
              Math.abs(coordinate[0]) > 90 ||
              Math.abs(coordinate[1]) > 180
            )
              return;
            this.querySelector('[data-turn][aria-current]')?.removeAttribute(
              'aria-current',
            );
            button.setAttribute('aria-current', 'step');
            const note = document.createElement('div');
            note.className = 'turn-popup';
            note.textContent = button.textContent?.trim() ?? '';
            const reduced = window.matchMedia(
              '(prefers-reduced-motion: reduce)',
            ).matches;
            map.flyTo(coordinate, 16, {
              animate: !reduced,
              duration: reduced ? 0 : 0.8,
            });
            L.popup().setLatLng(coordinate).setContent(note).openOn(map);
            if (window.matchMedia('(max-width: 850px)').matches) {
              canvas.scrollIntoView({
                behavior: reduced ? 'instant' : 'smooth',
                block: 'center',
              });
            }
          });
        },
      );

      const response = await fetch(this.dataset.route!, {
        signal: this.controller.signal,
      });
      if (!response.ok)
        throw new Error(`Route download failed (HTTP ${response.status}).`);
      const route = parseKML(await response.text(), legend);
      this.routeData = route;
      const groups = new Map<string, L.LayerGroup>();
      legend.forEach((item) => groups.set(item.id, L.layerGroup().addTo(map)));
      const bounds = L.latLngBounds([]);
      route.lines.forEach((line) => {
        const color =
          legend.find((item) => item.id === line.category)?.color ?? '#a61c24';
        const layer = groups.get(line.category) ?? map;
        L.polyline(line.coordinates, {
          color: '#fff',
          weight: 8,
          opacity: 0.9,
        }).addTo(layer);
        const routeLine = L.polyline(line.coordinates, {
          color,
          weight: 4,
          opacity: 1,
        }).addTo(layer);
        const title = document.createElement('span');
        title.textContent = line.name || 'Tour route';
        routeLine.bindTooltip(title);
        line.coordinates.forEach((point) => bounds.extend(point));
      });
      let unclassified = 0;
      route.waypoints.forEach((waypoint) => {
        const category = legend.find((item) => item.id === waypoint.category);
        const markerElement = document.createElement('span');
        markerElement.className = 'waypoint-symbol';
        markerElement.style.setProperty(
          '--marker-color',
          category?.color ?? '#343f3b',
        );
        markerElement.innerHTML = iconSVG(category?.iconType ?? 'pin');
        const popup = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = waypoint.name;
        popup.append(title);
        [waypoint.address, waypoint.description]
          .filter(Boolean)
          .forEach((text) => {
            const paragraph = document.createElement('p');
            paragraph.textContent = text;
            popup.append(paragraph);
          });
        const destination = document.createElement('a');
        const url = new URL('https://www.google.com/maps/dir/');
        url.search = new URLSearchParams({
          api: '1',
          destination: waypoint.coordinate.join(','),
          travelmode: 'driving',
        }).toString();
        destination.href = url.href;
        destination.textContent =
          'Direct GPS to this location (not the scenic route) ↗';
        destination.target = '_blank';
        destination.rel = 'noopener noreferrer';
        popup.append(destination);
        if (this.dataset.scenicMap) {
          const warning = document.createElement('p');
          warning.textContent =
            'GPS can recalculate away from the club route. Follow the written turns or open the custom scenic map.';
          const scenic = document.createElement('a');
          scenic.href = this.dataset.scenicMap;
          scenic.textContent = 'Open custom scenic map ↗';
          scenic.target = '_blank';
          scenic.rel = 'noopener noreferrer';
          popup.append(warning, scenic);
        }
        const marker = L.marker(waypoint.coordinate, {
          icon: L.divIcon({
            html: markerElement,
            className: 'waypoint-marker',
            iconSize: [38, 44],
            iconAnchor: [19, 42],
            popupAnchor: [0, -38],
          }),
          title: waypoint.name,
          alt: waypoint.name,
        }).bindPopup(popup);
        const group = groups.get(waypoint.category);
        if (group) marker.addTo(group);
        else {
          marker.addTo(map);
          unclassified++;
        }
        bounds.extend(waypoint.coordinate);
      });
      const fit = () =>
        map.fitBounds(bounds, {
          padding: [36, 36],
          maxZoom: 14,
          animate: false,
        });
      fit();
      const fitButton = this.querySelector<HTMLButtonElement>('[data-fit]')!;
      fitButton.disabled = false;
      fitButton.addEventListener('click', fit);
      this.querySelectorAll<HTMLButtonElement>('[data-category]').forEach(
        (button) => {
          const group = groups.get(button.dataset.category!);
          if (!group) return;
          button.disabled = false;
          button.addEventListener('click', () => {
            const visible = map.hasLayer(group);
            if (visible) map.removeLayer(group);
            else map.addLayer(group);
            button.setAttribute('aria-pressed', String(!visible));
          });
        },
      );
      if (!tileWarning) {
        status.textContent = `${route.waypoints.length} locations loaded. ${route.lines.length ? `${route.lines.length} route line(s).` : 'Locations only — no driving route supplied.'}${unclassified ? ` ${unclassified} uncategorized location(s) shown as dark pins.` : ''}`;
      }
      this.dataset.loaded = 'true';
      const refresh = () => map.invalidateSize();
      window.addEventListener('afterprint', refresh);
      this.cleanup.push(() =>
        window.removeEventListener('afterprint', refresh),
      );
    } catch (error) {
      status.textContent = `Map data unavailable. ${error instanceof Error ? error.message : 'Please try again.'} You can still read the guide or download the KML.`;
      status.classList.add('map-error');
      this.dataset.loaded = 'error';
    } finally {
      window.clearTimeout(timeout);
    }
  }
}

if (!customElements.get('tour-map')) customElements.define('tour-map', TourMap);
