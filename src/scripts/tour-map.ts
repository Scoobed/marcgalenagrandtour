import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { parseKML, type RouteData } from '../lib/kml';
import { iconSVG } from '../lib/icons';
import type { Coordinate, LegendItem } from '../lib/tours';
import { routeStyle } from '../lib/tours';
import { projectToLine } from '../lib/route-geometry';
import type { PrintCallout, PrintInset } from '../lib/map-details';
import {
  addDetailExtents,
  createInsetViews,
  drawPrintCallouts,
  insetObstacles,
  loadPrintTiles,
  PRINT_MAP_OPTIONS,
  type InsetView,
} from './print-map-details';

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
  private printReadyFor = '';
  private printInsets: PrintInset[] = [];
  private printCallouts: PrintCallout[] = [];
  private insetViews: InsetView[] = [];

  private async prepareReferenceImages(): Promise<void> {
    const images = Array.from(
      this.querySelectorAll<HTMLImageElement>('[data-reference-image]'),
    );
    if (!images.length) return;
    let timeout: number | undefined;
    try {
      await Promise.race([
        Promise.all(
          images.map(async (image) => {
            image.loading = 'eager';
            await image.decode();
          }),
        ),
        new Promise<never>((_, reject) => {
          timeout = window.setTimeout(
            () => reject(new Error('Image timeout')),
            20000,
          );
        }),
      ]);
    } catch {
      throw new Error(
        'An annotated arrival picture could not load. Reload the page and try again; the print dialog was not opened.',
      );
    } finally {
      window.clearTimeout(timeout);
    }
  }

  private async prepareTurnImages(scope = 'overview'): Promise<void> {
    const images = Array.from(
      this.querySelectorAll<HTMLImageElement>('[data-turn-map-src]'),
    ).filter(
      (image) => scope === 'overview' || image.dataset.turnMapRoute === scope,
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

  private setMapSheetState(state: 'loading' | 'ready' | 'error', text: string) {
    const preview = this.querySelector<HTMLElement>('[data-map-sheet-preview]');
    if (!preview) return;
    preview.dataset.state = state;
    const status = preview.querySelector<HTMLElement>(
      '[data-map-sheet-status]',
    );
    if (status) status.textContent = text;
    preview
      .querySelector('.map-sheet-viewport')
      ?.setAttribute('aria-busy', String(state === 'loading'));
    const retry = preview.querySelector<HTMLButtonElement>(
      '[data-retry-map-sheet]',
    );
    if (retry) {
      retry.hidden = state !== 'error' || !this.routeData;
      retry.disabled = state === 'loading';
    }
  }

  private observeMapSheet() {
    const preview = this.querySelector<HTMLElement>('[data-map-sheet-preview]');
    if (!preview) return;
    const load = () => {
      void this.preparePrintMap('overview').catch((error: unknown) => {
        this.setMapSheetState(
          'error',
          error instanceof Error
            ? error.message
            : 'Locations map unavailable. Use Retry locations map.',
        );
      });
    };
    const retry = preview.querySelector<HTMLButtonElement>(
      '[data-retry-map-sheet]',
    );
    retry?.addEventListener('click', load);
    this.cleanup.push(() => retry?.removeEventListener('click', load));
    if (!('IntersectionObserver' in window)) {
      load();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (this.isConnected && entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          load();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(preview);
    this.cleanup.push(() => observer.disconnect());
  }

  private preparePrintMap(scope = 'overview'): Promise<void> {
    if (!this.querySelector('[data-print-map]')) return Promise.resolve();
    if (this.printReady && this.printReadyFor === scope)
      return Promise.resolve();
    if (this.printPromise) return this.printPromise;
    if (!this.routeData)
      return Promise.reject(
        new Error(
          'Wait for the tour route to finish loading, then try Print again.',
        ),
      );
    this.printPromise = this.loadPrintMap(scope)
      .catch((error: unknown) => {
        this.setMapSheetState(
          'error',
          error instanceof Error
            ? error.message
            : 'Locations map unavailable. Use Retry locations map.',
        );
        throw error;
      })
      .finally(() => {
        this.printPromise = undefined;
      });
    return this.printPromise;
  }

  private applyPrintScope(scope: string) {
    if (
      scope !== 'overview' &&
      !this.routeData?.lines.some((line) => line.category === scope)
    )
      throw new Error('The requested saved route is unavailable.');
    this.dataset.printRoute = scope;
    document.body.dataset.printRoute = scope;
    this.querySelectorAll<HTMLElement>('[data-direction-route]').forEach(
      (section) => {
        section.dataset.printSelected = String(
          scope === section.dataset.directionRoute,
        );
      },
    );
    this.querySelectorAll<HTMLElement>('[data-appendix-route]').forEach(
      (section) => {
        section.dataset.printSelected = String(
          scope === section.dataset.appendixRoute,
        );
      },
    );
  }

  private async loadPrintMap(scope: string): Promise<void> {
    const canvas = this.querySelector<HTMLElement>('[data-print-map]')!;
    const sheet = this.querySelector<HTMLElement>('.expanded-print-map')!;
    const message = this.querySelector<HTMLElement>(
      '[data-print-map-message]',
    )!;
    sheet.dataset.ready = 'false';
    this.printReady = false;
    this.setMapSheetState(
      'loading',
      'Loading the locations map and both enlarged detail maps…',
    );
    message.textContent = 'Preparing printable OpenStreetMap…';
    this.insetViews.forEach((view) => view.map.remove());
    this.insetViews = [];
    this.printMap?.remove();
    const map = L.map(canvas, PRINT_MAP_OPTIONS);
    this.printMap = map;
    const bounds = L.latLngBounds([]);
    const lines = this.routeData!.lines.filter(
      (line) => scope === 'overview' || line.category === scope,
    );
    const waypoints = this.routeData!.waypoints.filter(
      (point) =>
        scope === 'overview' ||
        lines.some(
          (line) =>
            projectToLine(point.coordinate, line.coordinates).distance < 100,
        ),
    );
    const allowedCategories = new Set([
      ...lines.map((line) => line.category),
      ...waypoints.map((point) => point.category),
    ]);
    this.querySelectorAll<HTMLElement>('[data-key-category]').forEach(
      (item) => {
        item.hidden =
          scope !== 'overview' &&
          !allowedCategories.has(item.dataset.keyCategory!);
      },
    );
    const label = this.legend.find((item) => item.id === scope)?.label ?? scope;
    const labels: Record<string, string> =
      this.dataset.generatedDirections === 'true'
        ? {
            'data-print-map-title': `${this.dataset.title} · ${label} — DRAFT`,
            'data-print-map-summary':
              'Saved route only · Draft instructions — organizer approval required',
            'data-print-map-note':
              'DRAFT — organizer review required. Confirm access, entrances, parking, and any marked maneuver before travel.',
            'data-print-map-context': `Only ${label} and nearby source locations are shown. Other route options are omitted from this printout. Matching uses cached OpenStreetMap data, not a field survey.`,
          }
        : {
            'data-print-map-title': `${this.dataset.title} · ${label}`,
            'data-print-map-summary':
              this.dataset.providedDirections === 'true'
                ? 'Selected working route · Approximate map areas require review'
                : 'Selected saved route · Source geometry preserved',
            'data-print-map-note':
              this.querySelector<HTMLElement>(
                `[data-route-option="${scope}"] [data-route-summary]`,
              )?.textContent?.trim() ?? `Only ${label} is shown.`,
            'data-print-map-context':
              this.dataset.providedDirections === 'true'
                ? `Only ${label} and nearby source places are shown. Use the supplied written directions. Turn-map centers are approximate, not verified intersections; confirm access and current road conditions.`
                : `Only ${label} and nearby source places are shown. No turn-by-turn instructions were supplied. Confirm access, parking and current road conditions with the organizer.`,
          };
    for (const [attribute, text] of Object.entries(labels)) {
      const node = this.querySelector<HTMLElement>(`[${attribute}]`);
      if (node)
        node.textContent =
          scope === 'overview'
            ? (node.dataset.overviewText ?? node.textContent)
            : text;
    }
    lines.forEach((line) => {
      const { color, dashArray } = routeStyle(line.category, this.legend);
      L.polyline(line.coordinates, {
        color: '#fff',
        weight: 7,
        opacity: 0.9,
        dashArray,
        lineCap: dashArray ? 'butt' : 'round',
      }).addTo(map);
      L.polyline(line.coordinates, {
        color,
        weight: 4,
        dashArray,
      }).addTo(map);
      line.coordinates.forEach((point) => bounds.extend(point));
    });
    waypoints.forEach((point) => {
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
    this.insetViews =
      scope === 'overview'
        ? createInsetViews(this, this.printInsets, waypoints, this.legend)
        : [];
    this.insetViews.forEach((view) => bounds.extend(view.map.getBounds()));
    map.fitBounds(bounds, { padding: [18, 18], maxZoom: 18, animate: false });
    addDetailExtents(map, this.insetViews);
    drawPrintCallouts(
      map,
      canvas,
      scope === 'overview' ? this.printCallouts : [],
      waypoints,
      this.legend,
      'overview',
      insetObstacles(canvas, this.insetViews),
    );
    this.insetViews.forEach((view) =>
      drawPrintCallouts(
        view.map,
        view.canvas,
        this.printCallouts.filter((callout) =>
          view.config.categories.includes(callout.category),
        ),
        view.waypoints,
        this.legend,
        view.config.id,
      ),
    );
    try {
      await Promise.all([
        loadPrintTiles(map),
        ...this.insetViews.map(async (view) => {
          await loadPrintTiles(view.map, view.config.title);
          view.panel.dataset.ready = 'true';
        }),
      ]);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      this.printReady = true;
      this.printReadyFor = scope;
      sheet.dataset.ready = 'true';
      this.setMapSheetState(
        'ready',
        'Locations map ready. This same sheet is included in the PDF.',
      );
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
    this.insetViews.forEach((view) => view.map.remove());
    this.insetViews = [];
    this.map?.remove();
    this.printMap?.remove();
    this.printMap = undefined;
    this.printReady = false;
    this.printReadyFor = '';
    this.map = undefined;
  }

  private async initialize() {
    if (this.map) return;
    const canvas = this.querySelector<HTMLElement>('[data-map]')!;
    const status = this.querySelector<HTMLElement>('[data-status]')!;
    this.querySelectorAll<HTMLElement>(
      '[data-print-map-title], [data-print-map-summary], [data-print-map-note], [data-print-map-context]',
    ).forEach((node) => {
      node.dataset.overviewText =
        node.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    });
    const printButtons = Array.from(
      this.querySelectorAll<HTMLButtonElement>(
        '[data-print], [data-print-turns], button[data-print-route], button[data-print-map-only]',
      ),
    );
    printButtons.forEach((printButton) =>
      printButton.addEventListener('click', async () => {
        const label = printButton.textContent;
        const includeTurns =
          printButton.hasAttribute('data-print-turns') ||
          printButton.hasAttribute('data-with-turn-maps');
        const scope = printButton.dataset.printRoute ?? 'overview';
        this.dataset.printAppendix = String(includeTurns);
        this.dataset.printDirections = String(
          printButton.hasAttribute('data-with-directions'),
        );
        this.dataset.printState = 'loading';
        printButtons.forEach((button) => {
          button.disabled = true;
        });
        printButton.textContent = 'Preparing print maps…';
        try {
          document.body.dataset.printMapOnly = String(
            printButton.hasAttribute('data-print-map-only') ||
              (this.dataset.routeMapPrint === 'true' &&
                scope !== 'overview' &&
                !printButton.hasAttribute('data-with-directions')),
          );
          this.applyPrintScope(scope);
          if (!printButton.hasAttribute('data-print-map-only'))
            await this.prepareReferenceImages();
          if (includeTurns) await this.prepareTurnImages(scope);
          await this.preparePrintMap(scope);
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
      void this.preparePrintMap(this.dataset.printRoute ?? 'overview').catch(
        () => {},
      );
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
      this.printInsets = JSON.parse(this.dataset.printInsets ?? '[]');
      this.printCallouts = JSON.parse(this.dataset.printCallouts ?? '[]');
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
        const { color, dashArray } = routeStyle(line.category, legend);
        const layer = groups.get(line.category) ?? map;
        L.polyline(line.coordinates, {
          color: '#fff',
          weight: 8,
          opacity: 0.9,
          dashArray,
          lineCap: dashArray ? 'butt' : 'round',
        }).addTo(layer);
        const routeLine = L.polyline(line.coordinates, {
          color,
          weight: 4,
          opacity: 1,
          dashArray,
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
          'Direct GPS to this location (route may differ) ↗';
        destination.target = '_blank';
        destination.rel = 'noopener noreferrer';
        popup.append(destination);
        if (this.dataset.scenicMap) {
          const warning = document.createElement('p');
          warning.textContent =
            'GPS can recalculate away from the saved route. Follow organizer-provided instructions or open the saved tour map.';
          const scenic = document.createElement('a');
          scenic.href = this.dataset.scenicMap;
          scenic.textContent = 'Open saved tour map ↗';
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
        const callout = this.printCallouts.find(
          (item) => item.category === waypoint.category,
        );
        if (callout) {
          const label = document.createElement('span');
          label.textContent = callout.label;
          marker
            .bindTooltip(label, {
              permanent: true,
              direction: 'auto',
              offset: [0, -7],
              className: 'event-location-tooltip',
              opacity: 1,
            })
            .openTooltip();
        }
        bounds.extend(waypoint.coordinate);
      });
      const updateLegend = () =>
        this.querySelectorAll<HTMLButtonElement>('[data-category]').forEach(
          (button) => {
            const group = groups.get(button.dataset.category!);
            if (group)
              button.setAttribute('aria-pressed', String(map.hasLayer(group)));
          },
        );
      const fit = () => {
        groups.forEach((group) => group.addTo(map));
        updateLegend();
        this.dataset.activeRoute = 'all';
        map.fitBounds(bounds, {
          padding: [36, 36],
          maxZoom: 14,
          animate: false,
        });
      };
      fit();
      const fitButton = this.querySelector<HTMLButtonElement>('[data-fit]')!;
      fitButton.disabled = false;
      fitButton.addEventListener('click', () => {
        fit();
        status.textContent = 'All saved routes and mapped places are shown.';
      });
      const routeCategories = new Set(route.lines.map((line) => line.category));
      this.querySelectorAll<HTMLButtonElement>('[data-focus-route]').forEach(
        (button) => {
          const category = button.dataset.focusRoute!;
          const selected = route.lines.filter(
            (line) => line.category === category,
          );
          if (!groups.has(category) || !selected.length) return;
          button.disabled = false;
          button.addEventListener('click', () => {
            routeCategories.forEach((id) => {
              const group = groups.get(id);
              if (!group) return;
              if (id === category) group.addTo(map);
              else map.removeLayer(group);
            });
            updateLegend();
            this.dataset.activeRoute = category;
            const selectedBounds = L.latLngBounds([]);
            selected.forEach((line) =>
              line.coordinates.forEach((point) => selectedBounds.extend(point)),
            );
            map.fitBounds(selectedBounds, {
              padding: [36, 36],
              maxZoom: 14,
              animate: false,
            });
            status.textContent = `Showing ${legend.find((item) => item.id === category)?.label ?? 'the selected route'}. Other route lines are hidden; mapped places remain available. Use Show all locations to restore them.`;
            if (window.matchMedia('(max-width: 850px)').matches)
              canvas.scrollIntoView({
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)')
                  .matches
                  ? 'instant'
                  : 'smooth',
                block: 'center',
              });
          });
        },
      );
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
      this.observeMapSheet();
      const refresh = () => map.invalidateSize();
      window.addEventListener('afterprint', refresh);
      this.cleanup.push(() =>
        window.removeEventListener('afterprint', refresh),
      );
    } catch (error) {
      status.textContent = `Map data unavailable. ${error instanceof Error ? error.message : 'Please try again.'} You can still read the guide or download the KML.`;
      status.classList.add('map-error');
      this.dataset.loaded = 'error';
      this.setMapSheetState(
        'error',
        'Locations map data could not load. Reload the page to retry; the addresses and annotated pictures remain available.',
      );
    } finally {
      window.clearTimeout(timeout);
    }
  }
}

if (!customElements.get('tour-map')) customElements.define('tour-map', TourMap);
