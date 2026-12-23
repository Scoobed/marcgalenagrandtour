# Galena Grand Tour

A static, multi-tour scenic-driving field guide built with Astro 7, validated Markdown content collections, Leaflet, and vanilla CSS. No server, Jekyll, paid APIs, map keys, externally hosted fonts, or Google Maps SDK. Google/Apple navigation links work without API keys.

### Language conventions

Use **American English (`en-US`)** for visitor text, printable guides, helper messages, and documentation—for example, **program, meter, color, center, organizer,** and **traveling**. Dates use month-day order and event times use AM/PM. Preserve official business/place names and original imported source documents. Unit tests check authored text for common non-US spellings; generated assets, dependencies, and original KML data are excluded.

## Run locally

Use Node **24.24.0 LTS** (see `.nvmrc`) and npm **12.2.3**. CI uses the same versions. With nvm installed, run `nvm install && nvm use`, then `npm install --global npm@12.2.3`.

```sh
npm ci
npm run dev
```

Open the local URL printed by Astro. `npm run build` writes the static site to `dist/`; `npm run preview` serves the result.

## Everyday commands

`make help` lists the supported workflow. No Make dependency is required if you prefer the underlying npm scripts.

```sh
make setup                         # npm ci
make dev                           # local development
make build                         # check local map assets, then build dist/
make verify                        # type checks, unit tests, production build
TEST_PORT=4337 make test            # browser/PDF smoke tests
make browser-setup                 # install Chromium once for PDF previews
make pdf TOUR=galena-to-potosi      # build + eight-page PDF in artifacts/
```

Routine builds do not contact Overpass or generate raster-tile archives. Checked-in source data and local close-up SVGs make site rebuilding reproducible. The full-page OpenStreetMap view still loads its normal viewport while preparing an actual print/PDF.

## Your supplied Galena KMLs

- `public/routes/galena-basecamp.kml` is an unchanged copy of **Galena_Tour_Updated-v4.kml**. It powers **Welcome to Galena**, with all six source locations, original coordinates, addresses, and ExtendedData `Callout` labels.
- Five earlier/original exports, including v4, are preserved byte-for-byte under `public/routes/source/`. They are downloadable static files, not duplicate tours.
- The source contains **Point placemarks only**, not a road route. The site does not fabricate connecting lines. East Galena Town Hall is categorized as Registration; its popup and guide also describe limited trailer parking.
- **Welcome to Galena** displays its full locations-map sheet on the webpage as well as in the PDF, including the two enlarged insets and location callouts. The sheet loads when it approaches the viewport, offers a retry if tiles fail, and scrolls sideways on smaller screens without shrinking its labels. It reuses the same map view for print rather than adding a duplicate PDF page. The full guide remains four Letter-landscape pages: arrival notes, the composite map, and the two supplied annotated pictures. `make map-pdf TOUR=galena-basecamp` remains a one-page export.
- Source icon URLs, base64 images, KML balloons, and styles are not executed or fetched. Local SVG markers replace them. The `kmlStyles` mappings in Markdown associate each source `styleUrl` with a category.
- **An Independent Tour Thru Wisconsin Farmland to Potosi** uses the updated **Potosi Tour.docx** and the newly supplied **On Your Own Tours - Tour Potosi Wisconsin (1).kml** link, resolved on December 19, 2026. It contains 22 retained source waypoints, six explicitly named club-sign pins, two outbound road sections via Indian Creek / Banfield / Long Branch / River Lane, and one return section. All **2,712 geometry coordinates** are preserved.

### Potosi route sources

The supplied `On Your Own Tours - Tour Potosi Wisconsin (1).kml` is a **NetworkLink wrapper**, not embedded road geometry. Its link resolves to the same public My Maps tour referenced by the handout:

<https://www.google.com/maps/d/viewer?mid=1bf048lUM-oMMF1JI-GHd-OStpfyVhhI>

`public/routes/imports/potosi-network-link.kml` preserves the supplied wrapper; `potosi-my-maps-original.kml` in that directory preserves the resolved export byte-for-byte. The published `public/routes/galena-to-potosi.kml` removes duplicate directions-layer pins, including renamed/slightly snapped copies of authored points, and adds category metadata without changing any retained coordinates. Direction-only landmarks such as Rustic Road 99 remain. Outbound is red, return is blue dashed; the outbound legend button toggles both outbound sections together.

The import is a local snapshot; it is not refreshed automatically at build time. To update it, download the link's full KML to a temporary file and run `python3 scripts/import-potosi.py /path/to/full-export.kml`. Python 3 is needed only for this optional authoring step, not normal builds. The importer also regenerates the tile-free SVG print overview. If the upstream map changes its place names or legs, review the import categories and Markdown directions before publishing.

The Word handout is authoritative for the written directions and visitor details, not for replacing KML geometry. It gives an approximate 30-mile outbound estimate, not a verified round-trip total or travel time. Its first ~2 miles conflicts with the KML's ~4 miles; CR-HH is 3.2 versus 3.3 miles; and the return junction is a **right turn from Main St** in Word but a **left turn from Brewery Hollow Rd** in the KML note. The guide prominently flags these for organizer review. The River Lane turn direction is unspecified in Word and is not guessed.

Three instructions remain text-only because reliable maneuver coordinates are absent: Main St → Indian Creek, Indian Creek → Banfield, and US-61 → CR-HH. The Banfield Bridge and grotto landmarks are not substituted for road-fork coordinates. The Long Branch fork is described within the following coordinate-backed US-61 step. Admission prices ($10 general / $8 seniors), the lunch beverage offer, free museum details and availability are attributed to the handout and marked for confirmation. No road survey or current venue verification is implied.

### Galena to Field of Dreams

`src/content/tours/galena-to-field-of-dreams.md` adds the guide at `/tours/galena-to-field-of-dreams/`, with a home-page card and a link from Monday's existing group-tour schedule entry. The supplied KMZ's embedded KML is preserved byte-for-byte at `public/routes/imports/field-of-dreams-original.kml`. The working `public/routes/galena-to-field-of-dreams.kml` adds categories, removes exact duplicate named pins, and applies the explicitly requested removal of unintended reversals.

The original archive retains all **10,392 line coordinates**. The corrected working map retains **10,074** of those coordinates across six alternatives, plus all 24 distinct source pins. `scripts/lib/field-route-corrections.ts` records source fingerprints and exact shared-coordinate splice points. No replacement road segment is invented. Inbound 1 loses its two road U-turns and roughly 6.15 miles of retracing; Outbound 1 and 2 end at their first arrival instead of continuing on 0.08-mile and 0.06-mile out-and-backs. The intended New Melleray Abbey visit and access road are retained.

- **Outbound 1–3:** three separate solid-color alternatives from DeSoto House Hotel to Field of Dreams.
- **Inbound 1:** a purple dashed line from Field of Dreams via the source Dyersville, Epworth and New Melleray Abbey waypoints to Galena.
- **Inbound 2:** an orange dashed line starting at 110 11th St NE in **Dyersville**, not the movie site.
- **Inbound 3 · Direct:** a teal dashed line starting in **Dyersville**, not the movie site. “Direct” is the source label, not a live fastest-route calculation.

Choose one alternative per direction; matching option numbers do not imply paired round trips. No Field of Dreams → Dyersville connector has been invented. Activities are mapped places, not a required stop sequence. Confirm admission, opening hours, access and your chosen departure points with the organizer.

The six **Show … on map** buttons isolate one working line; **Show all locations** restores the complete map. The top print button produces the two-page comparison guide. Each **Print … map** button produces one Letter-landscape sheet with that route and nearby source places. The original Google map has not been edited and may still contain the old reversals, so this guide no longer links to it as the active route. Use the corrected local KML download; direct Google/Apple GPS links can still recalculate different roads.

The provided Word document is extracted into `data/provided-directions/galena-to-field-of-dreams.json`, preserving its original 125 instructions, distances, summaries and paragraph references. The active guide omits ten redundant instructions and renders **115** corrected maneuvers (19/18/14 outbound, 36/21/7 inbound). Changed routes show corrected source-line distance estimates and withdraw obsolete document travel-time estimates. The Word document and its office lock file are not modified.

Each route's provided-directions section offers **Print these directions** and **Print directions with turn maps**. Turn cards are grouped by alternative, four per landscape page; another route's instructions never enter the selected packet. All 115 local street diagrams label the circle **APPROXIMATE MANEUVER AREA — VERIFY LOCATION**, because centers are derived from document distances and source-waypoint anchors rather than supplied intersection coordinates. Unresolvable steps retain review cards instead of guessed positions. The existing Potosi and dinner map labels remain unchanged.

To refresh the guide from another full KML export:

```sh
node scripts/import-field-of-dreams.ts --source "/path/to/full.kml"
python3 scripts/import-field-directions.py --source "Driving Directions for Galena to Field of Dreams.docx"
node scripts/field-directions.ts
make maps TOUR=galena-to-field-of-dreams
make verify
TEST_PORT=4337 make test
make pdf TOUR=galena-to-field-of-dreams
make pdf TOUR=galena-to-field-of-dreams ROUTE=inbound-2
```

The importer rejects unexpected layers or changed correction source fingerprints instead of silently restoring removed reversals. Review correction anchors when importing a revised export. Keep both KMLs, the provided-directions JSON, cached road geometry and generated SVGs in the repository. `routeMapPrint: true`, `providedDirections: true` and `turnMapAppendix: true` preserve map-only printing while adding selected-route instruction packets. `npm run provided-directions:check` checks document/KML/rendered-content freshness during builds; Python is only required for explicit Word imports. `npm run pdf:preview -- --tour galena-to-field-of-dreams --route inbound-1 --directions` exports instructions and map without cards; `make pdf TOUR=galena-to-field-of-dreams ROUTE=inbound-1` includes the cards. A route's `data-route-summary` supplies its printed map note. Existing dinner PDFs retain their draft labels and turn-map options.

### Farewell dinner routes

`src/content/tours/farewell-dinner.md` adds the Thursday, May 20 farewell dinner at Chestnut Mountain Resort, 6 PM–8:30 PM, with a link from the event schedule. Its saved map has **two alternative outbound routes**, not two consecutive legs:

- **Great River Road outbound:** red solid line, including the Casper Bluff and River/Sand Hill source landmarks.
- **Direct outbound:** blue solid line, labeled “Shortest” in the original export.
- **Return to Galena:** a separate green dashed line to DeSoto House Hotel.

Route buttons isolate one option in the interactive map; **Show all locations** restores the full view. The two-page Letter-landscape printout includes all three lines and an explicit color/pattern legend, even if one route was isolated on screen. Shared roads can overlap.

The source export contains geometry and places but no written driving maneuvers or travel times. The site now includes **draft, automatically generated directions** for all three routes, recovered by matching the saved trace to OpenStreetMap roads with OSRM—not by asking for a new shortest route. Every list and route-specific PDF remains labeled **DRAFT — organizer review required**. The scenic access-spur movement that could not be resolved reliably is a marked manual-instructions step, not a guessed turn. Unnamed resort/connector roads are also flagged.

The original full export and supplied NetworkLink are archived under `public/routes/imports/farewell-dinner-*`. The normalized `public/routes/farewell-dinner.kml` preserves all 1,640 line coordinates, keeps the four original base locations, and removes duplicate directions-layer pins. To refresh from a newly exported full KML:

```sh
node scripts/import-farewell-dinner.ts --source /path/to/full-export.kml --wrapper "/path/to/original-link.kml"
make directions TOUR=farewell-dinner
make maps TOUR=farewell-dinner
make verify
make pdf TOUR=farewell-dinner
```

The generic NetworkLink resolver also accepts Google My Maps `/maps/d/u/0/kml`-style links, while keeping the same HTTPS/Google-host restrictions.

### Generate or refresh dinner directions

```sh
make directions TOUR=farewell-dinner
make maps TOUR=farewell-dinner
make verify
```

Directions are an explicit authoring step. The generator uses at most 10 simplified trace coordinates per request, with overlapping sections, at no more than one request per second. It caches all OSRM responses under `data/directions/farewell-dinner/matches/` and writes a source-fingerprinted `manifest.json`. Re-running the command uses those cached responses; regular builds and CI make no matching requests.

Checks reject dropped trace points, excessive snapping, low confidence, gaps, reversed travel order, and geometry that deviates from the complete saved KML. Maneuvers from overlapping sections are merged, artificial chunk departures/arrivals are removed, and distances are approximate miles/feet along the source line. The original KML coordinates are never replaced. A matcher-collapsed access spur is explicitly marked for manual instructions; a shape check is not proof of safe or legal property access.

Generated instructions are not field-verified. An organizer must confirm entrances, parking access, turnarounds, street names, access restrictions, and current conditions before distribution. `draft` means the automated matching checks passed, not organizer approval; `needs-review` additionally marks unresolved maneuvers. The data validator does not accept a field-approved status.

To intentionally request new road-matching results rather than reuse snapshots, run `make refresh-directions TOUR=farewell-dinner`, then regenerate maps and review every changed step. The default service is the free FOSSGIS OSRM endpoint; `DIRECTIONS_MATCH_URL` can select another HTTPS OSRM matching service without URL-embedded credentials. Public service limits and availability apply. Attribution and a map-issue link appear with the drafts.

Enable this workflow for a reviewed source route using `generatedDirections: true`, `turnMapAppendix: true`, `kind: driving`, and `printLayout: letter-landscape`. Give route legend entries a `lineStyle`, and optionally add a `directionNotes` mapping from route category to organizer-review notes. Keep generated manifests, cached responses, road extracts, and SVGs in the repository.

### Print one dinner route

The top print button preserves the two-page route-comparison guide. Each draft route section has:

- **Print this route:** that route's numbered directions and full-page map, with other alternatives omitted.
- **Print this route with turn maps:** the same route plus its own close-up cards. The scenic manual-review step has a review card instead of a fabricated map/instruction.

```sh
make pdf TOUR=farewell-dinner ROUTE=outbound-scenic
make pdf TOUR=farewell-dinner ROUTE=outbound-direct
make pdf TOUR=farewell-dinner ROUTE=return
```

These save route-specific `*-turns.pdf` files under `artifacts/`. After a build, `npm run pdf:preview -- --tour farewell-dinner --route outbound-direct` exports the directions/map without turn cards; add `--turn-maps` for cards. Without `ROUTE`, the dinner command still exports the original comparison guide.

## Visual references and program content

The supplied `IMG_1882.HEIC`–`IMG_1888.HEIC` booklet photographs informed the cream-paper newspaper design, serif masthead, ruled columns, burgundy/gold accents, Model A theme, and event overview for **May 16–20, 2027**. Only a web-sized, metadata-stripped crop of the supplied event poster is published at `public/images/galena-tour-poster.jpg`; full registration pages and contact details are not published.

Edit `src/data/event.ts` for program summaries and destination notes, `src/pages/index.astro` and `src/layouts/Layout.astro` for event branding/dates, and `src/styles/editorial.css` for the newspaper treatment. These are independent of the automatic tour collection. Program summaries are based on the printed references, not a live schedule; confirm details with the organizer. Prices, availability, and registration/payment processing are intentionally omitted.

The official name is **2027 National Driving and Membership Meet**. The detailed May 16–20 schedule is transcribed from `IMG_1889.HEIC`, including registration hours, tour departures, committee meetings, seminars and venues. The internal meeting-agenda date and old-business notes are not published. Unspecified times and alternative rooms remain marked for confirmation.

## Add any number of tours

Each `.md` file under `src/content/tours/` becomes a tour page automatically and appears on the home page. No page or map code changes are needed. Use unique, lowercase, hyphenated filenames; `river-loop.md` becomes `/tours/river-loop/`.

1. Place a plain, uncompressed KML file at `public/routes/river-loop.kml`.
2. Copy an existing Markdown guide to `src/content/tours/river-loop.md`.
3. Change the title, metadata, KML path, categories, navigation coordinates, and body.
4. Run `npm run validate` and preview the result. Review every turn and check road access before publishing.
5. Push the files to your GitHub repository’s `main` branch.

### Recommended: scaffold a guide from a new KML

```sh
make add-tour KML="/path/to/new tour.kml" SLUG=river-loop TITLE="River Loop"
```

This copies the KML to `public/routes/river-loop.kml` and creates `src/content/tours/river-loop.md`. Existing files are never overwritten. You may also point it at a KML already dropped into the matching `public/routes/` path. The equivalent npm command is `npm run tour:add -- --kml "/path/to/new tour.kml" --slug river-loop --title "River Loop"`.

The generated guide is deliberately labeled **DRAFT**. A route line and unordered placemarks do not provide reliable driving maneuvers: author/review the directions, mileage, endpoints, public access, and categories before publishing. The helper does not invent turn instructions or silently follow embedded NetworkLinks.

For a Google My Maps NetworkLink-only export, resolve it explicitly first:

```sh
make resolve-kml KML="/path/to/wrapper.kml" OUTPUT="/path/to/full-tour.kml"
make add-tour KML="/path/to/full-tour.kml" SLUG=river-loop TITLE="River Loop"
```

The resolver permits only public HTTPS Google My Maps KML URLs and refuses to overwrite its output. Other providers should be exported directly as full KML. No arbitrary embedded URL is fetched by normal builds or browsers.

The minimum frontmatter structure is:

```yaml
---
title: 'River Loop'
subtitle: 'Your description of this tour.'
totalDistance: 'Organizer-verified distance'
estimatedTime: 'Organizer-verified travel time'
kmlFile: '/routes/river-loop.kml'
kind: driving
demonstration: false
order: 3
notice: 'Confirm current road conditions before departure.'
navigation:
  origin: [42.41466, -90.4296417]
  destination: [42.4123805, -90.4281869]
  waypoints: []
legendItems:
  - id: host-hotel
    label: Host Hotel
    iconType: star
    color: '#a61c24'
    kmlStyles: [style-host-hotel]
---
```

Use `kind: basecamp` for a locations-only guide. `demonstration` defaults to `false`; `order` defaults to `10` and controls home-page ordering. Lower numbers come first. `notice` is required and appears both on screen and in print. All coordinates in Markdown and navigation metadata are **[latitude, longitude]**. Colors must be quoted six-digit hex strings; legend IDs must be unique. Supported icons: `star`, `flag`, `parking`, `camp`, `view`, `bed`, `pin`, `warning`.

For scenic tours, add `navigation.scenicMapUrl` with the HTTPS custom map URL; it becomes the primary map link and generates a local QR code at build time. Add `printLayout: letter-landscape` and optionally `printMap: /images/your-route-overview.svg` for a compact static overview. Copy the Potosi `.route-columns` / `.route-leg` structure for outbound and return directions. The shared print layout adds a full-width OpenStreetMap after the written guide. Long guides may need additional pages; check every new tour's print preview rather than clipping or shrinking directions indiscriminately.

### Directions in plain Markdown

Use ordinary Markdown headings, paragraphs, and lists. To make a step interactive, add an HTML button with `data-turn`, `data-lat`, and `data-lng`. Do not use JSX expressions or `<TurnStep>` in `.md` files.

```html
<ol class="turn-list">
  <li>
    <button data-turn data-lat="42.4123805" data-lng="-90.4281869">
      <span class="step-distance">0.4 MI</span
      ><strong>Turn toward registration</strong
      ><span>Add your verified turn note here.</span>
    </button>
  </li>
</ol>
```

Keep each HTML list block unindented, with a blank line before and after it. HTML text must escape `&` as `&amp;` and `<` as `&lt;`. A build-time plugin validates coordinate ranges and adds `type="button"` and the `turn-step` class. Clicking or keyboard-activating a step flies to its coordinates and opens its text. Reduced-motion preferences are honored.

The guide remains readable and printable without JavaScript. KML downloads and external navigation links also work without JavaScript. Markdown is trusted repository content: do not accept unreviewed HTML from public submissions.

### View turn-by-turn maps on the website

The left pane of Potosi, Field of Dreams and Farewell Dinner includes **View turn-by-turn maps** below the interactive map. The panel is hidden and its street diagrams are not requested until opened. Potosi can show the complete tour or either direction; guides with alternatives show one selected route at a time. Opening follows the currently highlighted route when possible, and the selector lets you choose another set of cards.

The viewer and PDF appendix share the same extracted instructions, map manifest and card renderer. Draft/approximate-location warnings and missing-location review cards are retained. Street diagrams can be opened at full size; Escape closes the panel and returns focus to its toggle. Failed image loads offer a retry, and old requests cannot reopen a closed panel or replace the state of a newly selected route.

This screen viewer does not open the print dialog or change print-route selection. Its panel is hidden during printing so it cannot duplicate appendix pages. Print preparation remains separate and still waits for the PDF's own images. Welcome to Galena remains locations-only, with its on-screen composite locations sheet rather than invented driving turns.

### Printable step-by-step maps

Potosi now has two print choices:

- **Print Letter landscape sheet** produces three pages: all outbound/return directions, visitor details and source notes, then the full route map.
- **Print with turn maps** adds five pages of numbered cards, four cards per landscape page: **eight pages total**. All 20 written steps remain present; 17 include a close-up, while the three steps without reliable coordinates are explicitly marked instead of guessing their locations.

Cards are extracted from the same `.turn-list` HTML as the on-screen guide. There is no separate list of directions to keep synchronized. They retain leg order, instruction text, segment distances, and club-sign warnings.

For another driving guide:

1. Set `printLayout: letter-landscape` and `turnMapAppendix: true` in its frontmatter.
2. Wrap each leg in `<section class="route-leg" data-route-category="outbound">`, using the actual KML category (`outbound`, `return`, or your own ID). Its `h2` supplies the leg label. The route overlay is taken from that category, not calculated by a GPS service.
3. Put every reviewed step in an `<ol class="turn-list">`. Use a coordinate-backed `data-turn` button, or a `.turn-step` div when the location is unknown.
4. Run the explicit authoring command:

```sh
make maps TOUR=river-loop
make verify
```

`make maps` fetches **road geometry and names**, not map tiles, from the free Overpass API only for new/changed frames. It stores a reusable OSM extract at `data/turn-maps/river-loop.osm.json` and attributed SVGs plus a fingerprint manifest under `public/turn-maps/river-loop/`. Include **both directories** when committing/pushing your tour. Normal `make build` and GitHub Actions only validate these local assets; neither needs access to the Overpass service. Re-running `make maps` after editing instruction text or KML can reuse the cached geometry.

Each map is north-up, with street labels, a scale bar, a circle at the supplied turn coordinate, and arrows following the saved KML point order. These are street diagrams—not Street View photos, live traffic, or independently surveyed turn verification. Review the supplied route/coordinates and written maneuvers together before distribution.

The default view extends 250 meters north/south of the turn and proportionally farther east/west. To show more context, add `data-map-radius="400"` to that step’s button; values from 75 to 1500 meters are supported. The current framing supports latitudes within 85° of the equator. Regenerate after a framing change.

Builds fail with an actionable message if a turn's text, coordinates, leg category, framing or KML has changed without regenerating its assets, or if a local map is missing. This prevents stale close-ups silently entering a PDF.

To explicitly refresh existing road data:

```sh
make refresh-maps TOUR=river-loop
```

The public Overpass service is best-effort. If it returns an error, retry later; previously generated maps remain available. `OVERPASS_URL` may select another HTTPS Overpass endpoint or your own instance. No API key or paid service is required, and CI never calls this endpoint.

**“Missing turn maps” during authoring:** generate directions first (for a generated-directions guide), then run `make maps TOUR=your-tour`. If the main Overpass service returns HTTP 502, a public alternative is `OVERPASS_URL=https://overpass.private.coffee/api/interpreter make maps TOUR=your-tour`. Include the generated `public/turn-maps/` assets and cached `data/turn-maps/` extract in your repository. Do not disable freshness checks to hide missing or stale maps.

### Export a PDF from the command line

```sh
make pdf TOUR=galena-to-potosi
make pdf TOUR=galena-basecamp
```

`make pdf` builds first, starts an isolated temporary preview server, waits for print assets, writes a PDF under ignored `artifacts/`, and shuts its server down. It does not interrupt an existing development server. Run `make browser-setup` once if Chromium is missing. The eight-page Potosi output is `artifacts/galena-to-potosi-turns.pdf`; Galena has no turn appendix and is a four-page guide including its annotated pictures.

The equivalent command after a build is `npm run pdf:preview -- --tour galena-to-potosi --turn-maps`. Omit `--turn-maps` for the standard three-page Potosi export, use `--route` for a dinner direction sequence, or provide `--output /path/to/file.pdf`. Because the expanded route map uses OpenStreetMap tiles, full PDF preparation needs internet access. The appendix itself uses only local SVG files and makes no map-service requests.

### KML categories and supported geometry

KML supports Points, LineStrings, folders, and MultiGeometry containing those types, with standard or prefixed XML namespaces. Altitude is ignored. Category resolution:

1. An ExtendedData `Data` or SchemaData `SimpleData` named `category`, whose value matches a Markdown legend `id`.
2. A placemark `styleUrl` mapped by a legend item’s `kmlStyles` list (IDs without `#`), including a StyleMap’s `normal` pair.
3. A neutral uncategorized pin, always visible and reported in the map status.

For predictable exports, explicitly add:

```xml
<ExtendedData>
  <Data name="category"><value>host-hotel</value></Data>
</ExtendedData>
```

Unknown categories do not disappear. Names, addresses, callouts, and descriptions are inserted as text, not executable HTML. Remote styles, NetworkLinks, GroundOverlays, polygons, `gx:Track`, and KMZ archives are not supported. Export as KML, not KMZ. Separate LineStrings remain separate; the parser never joins unrelated lines.

LineStrings can use the same `category` metadata as markers: their category's legend color and visibility toggle apply to the line too. A NetworkLink-only file produces a helpful error; download the actual linked KML once and store it locally. Browser fetches never follow arbitrary embedded NetworkLinks.

For route legend entries, set `lineStyle: solid` or `lineStyle: dashed`. The interactive map, full-page print map, and route keys use that entry's actual color and pattern; there is no fixed red/blue assumption. An optional `printNote` overrides the full-page map's route-choice note. A Markdown button with `data-focus-route="the-category-id"` can isolate a route option; these controls are hidden in print.

### Export from Google My Maps

1. Open your map in [Google My Maps](https://www.google.com/mymaps).
2. Open the map’s three-dot menu next to the title and choose **Export to KML/KMZ**.
3. Select the full map or desired layer. Enable **Export as KML instead of KMZ** and download the actual data, not a network-link-only export.
4. Rename the file to a URL-safe name and drop it into `public/routes/`.
5. Open it as text to check for `<LineString>` if you expect a driving line. A pins-only export cannot supply a road route. Use a verified directions layer or a separate verified route export.
6. Set `kmlStyles` to match exported style IDs, or add explicit category ExtendedData. Check all locations, instructions, and measured distances against the real road route.

KML coordinate order is **longitude,latitude,altitude**, unlike the Markdown latitude/longitude order.

### GPS links

Google Maps opens start → up to three intermediate waypoints → finish, using the driving mode. Three is a conservative limit for mobile-browser URLs; some clients may still omit intermediate stops. Apple Maps opens **start → finish only**. Neither imports the KML shape or guarantees the scenic alignment. Supply appropriate waypoints and verify the launched route. The Galena basecamp link goes from the host hotel to registration, not all six places. Each map marker also links to navigation to that individual location.

**A custom scenic route is not an endpoint GPS request.** Google/Apple navigation may choose shorter or faster roads and skip the planned backroads. When `navigation.scenicMapUrl` is set, the primary button opens the saved My Maps route, while the secondary direct-GPS buttons and marker popups explicitly warn about recalculation. My Maps displays the custom alignment but does not provide voice-guided navigation along it. Follow the printed turns and club signs; do not handle maps while driving.

## GitHub Pages deployment

1. Create a GitHub repository and push this project (including `package-lock.json`) to its `main` branch. If you choose a different default branch, update `.github/workflows/deploy.yml`.
2. In GitHub **Settings → Pages → Build and deployment**, choose **GitHub Actions**.
3. Push to `main`, or run **Deploy to GitHub Pages** manually from Actions.

The workflow checks types, runs unit tests, reads your Pages URL, builds static HTML, runs Chromium smoke tests, uploads `dist/`, and deploys. Pull requests validate and build without deployment permissions. `public/.nojekyll` is intentionally empty and copied into the published artifact. There is no Jekyll build step.

Actions supplies `PAGES_URL`, so `astro.config.mjs` automatically uses the correct hostname and repository subpath (including user/organization sites). Internal links, bundled assets, and runtime KML fetches respect that base.

To reproduce a project-site deployment locally:

```sh
PAGES_URL=https://your-name.github.io/your-repository npm run build
BASE_PATH=/your-repository npm run preview
TEST_BASE_PATH=/your-repository BASE_PATH=/your-repository npm run test:e2e
```

For a custom domain, configure it in Pages, add your domain to `public/CNAME`, and let Actions read the configured Pages URL. For non-GitHub static hosts, set `SITE_URL=https://your-domain.example` and optionally `BASE_PATH=/subdirectory` at build time.

## Checks and maintenance

```sh
npm run validate
npx playwright install chromium
npm run test:e2e
npm audit
npm run format:check
```

The browser suite uses a production preview and substitutes tiny fixture tiles by default; ordinary tests do not consume community map-server capacity. It verifies the three-page standard and eight-page expanded Potosi PDFs, four-page Welcome guide, one-page map-only sheet, dinner route exports, full text/image presence, no overflowing turn cards, correct leg order, visible attribution, and failure behavior. Its expanded fixture PDF is `test-results/potosi-turn-maps.pdf` (route-map background tiles are intentionally fixtures; appendix street diagrams are real local assets). Unit tests also cover geometry preservation, extraction, framing, stale-map detection, SVG safety, and safe scaffolding.

Use `TEST_PORT=4337 npm run test:e2e` if port 4321 is already serving your development site. For an occasional visual verification with real tiles, run `LIVE_MAP_TILES=1 TEST_PORT=4337 npm run test:e2e -- --grep 'Potosi prints directions'`. This renders a normal map for one PDF; do not run live-tile tests in a load test or routine CI.

Map backgrounds are internet-dependent third-party services: OpenStreetMap, OpenTopoMap, and CARTO Positron. No availability guarantee or offline tile caching is provided. Keep required attributions visible and follow each provider’s usage policy; do not bulk-download tiles. Heavy traffic may require another compliant provider or self-hosted tiles, configured in `src/scripts/tour-map.ts`. On tile failure, route geometry and static directions remain available.

## Project structure

- `src/content.config.ts` — validated tour schema and collection loader
- `src/content/tours/*.md` — all guide content
- `public/routes/*.kml` — route geometry and placemarks
- `src/components/TourMap.astro` — reusable map, legend, navigation, and directions layout
- `src/scripts/tour-map.ts` — browser-only Leaflet integration
- `src/lib/kml.ts` — native XML parsing and safe text extraction
- `src/plugins/turn-steps.mjs` — build-time Markdown turn validation
- `src/styles/global.css`, `src/styles/print.css` — responsive and print styles
- `src/components/TurnAppendix.astro`, `src/styles/turn-appendix.css` — printable turn cards
- `src/lib/turns.ts` — shared extraction and freshness checks
- `scripts/turn-maps.ts`, `data/turn-maps/`, `public/turn-maps/` — cached OSM street diagrams
- `Makefile`, `scripts/add-tour.ts`, `scripts/export-pdf.ts` — authoring and rebuild commands
- `scripts/generate-directions.ts`, `scripts/lib/matching.ts`, `data/directions/` — cached route matching, integrity checks, and draft maneuvers
- `.github/workflows/deploy.yml` — GitHub Pages deployment

Potosi's standard guide uses **three US Letter landscape pages**: driving directions; visitor details, source notes, static overview and QR code; then the full-width OpenStreetMap with all three saved line sections and attribution. **Print with turn maps** appends five card pages. Galena's four-page guide contains arrival notes, its composite locations map, and the two original annotated pictures. All categories appear in print even if hidden on screen.

Interactive and print maps fit a bounding rectangle around the supplied route and waypoints. Fractional zoom avoids rounding down to an unnecessarily wide view; the print view keeps a small safety margin and does not crop points or stretch geography to fill the paper. A north–south route naturally leaves more context at its sides on a landscape sheet. The full-page map is initialized only on demand for printing; there is no bulk tile download or offline tile cache.

**While online, use the website’s “Print Letter landscape sheet” button.** It waits for the OpenStreetMap tiles before opening the print dialog. If tiles fail or time out, it reports the problem and lets you retry rather than silently printing a blank map. Browser Ctrl+P cannot reliably wait for asynchronous tiles: use the site button first. Without JavaScript or internet access, the directions and compact static overview remain available, but the expanded OpenStreetMap cannot load.

Choose **US Letter**, **Landscape**, **100% scale**, and turn browser **headers and footers off** in the print dialog. The named CSS page rule requests the paper size automatically where supported. Save as PDF or print the complete guide for the glovebox. This is not an offline navigation app.

## License

Website code is MIT-licensed; see `LICENSE`. Supplied KML source data and the supplied poster artwork remain the property of their original authors; confirm redistribution rights before publishing. Cached street geometry and names are © OpenStreetMap contributors under ODbL 1.0 (see `data/turn-maps/LICENSE`); generated diagrams include visible attribution. Map data and tiles retain their respective providers’ licenses and attribution requirements.
