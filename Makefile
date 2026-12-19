.DEFAULT_GOAL := help
export KML SLUG TITLE TOUR OUTPUT ROUTE

.PHONY: help setup dev build check test verify maps refresh-maps directions refresh-directions add-tour resolve-kml browser-setup pdf map-pdf
help:
	@printf '%s\n' \
	  'make setup                  Install locked npm dependencies' \
	  'make dev                    Start Astro development server' \
	  'make build                  Check saved maps and build dist/' \
	  'make verify                 Types, unit tests and production build' \
	  'make test                   Browser tests (TEST_PORT=4337 if needed)' \
	  'make add-tour KML="..." SLUG=river-loop TITLE="River Loop"' \
	  'make maps TOUR=river-loop    Generate close-ups; fetch only missing road data' \
	  'make directions TOUR=...    Generate cached route-matched draft directions' \
	  'make refresh-maps TOUR=...   Explicitly refresh road geometry' \
	  'make resolve-kml KML="wrapper.kml" OUTPUT="full.kml"' \
	  'make browser-setup          Install Chromium for PDF previews/tests' \
	  'make pdf TOUR=galena-to-potosi    Build and export PDF with turn maps' \
	  'make pdf TOUR=farewell-dinner ROUTE=outbound-direct    Print one dinner route' \
	  'make map-pdf TOUR=galena-basecamp    Export the one-page locations map sheet'
setup:
	npm ci
dev:
	npm run dev
build:
	npm run build
check:
	npm run check
test:
	npm run test:e2e
verify:
	npm run validate
maps:
	@if [ -n "$$TOUR" ]; then npm run maps -- --tour "$$TOUR"; else npm run maps; fi
refresh-maps:
	@if [ -n "$$TOUR" ]; then npm run maps -- --tour "$$TOUR" --refresh; else npm run maps -- --refresh; fi
directions:
	@if [ -n "$$TOUR" ]; then npm run directions -- --tour "$$TOUR"; else npm run directions; fi
refresh-directions:
	@if [ -n "$$TOUR" ]; then npm run directions -- --tour "$$TOUR" --refresh; else npm run directions -- --refresh; fi
add-tour:
	npm run tour:add -- --kml "$$KML" --slug "$$SLUG" --title "$$TITLE"
resolve-kml:
	npm run kml:resolve -- --input "$$KML" --output "$$OUTPUT"
browser-setup:
	npx playwright install chromium
pdf: build
	@if [ -n "$$ROUTE" ]; then npm run pdf:preview -- --tour "$$TOUR" --route "$$ROUTE" --turn-maps; else npm run pdf:preview -- --tour "$$TOUR" --turn-maps; fi
map-pdf: build
	npm run pdf:preview -- --tour "$${TOUR:-galena-basecamp}" --map-only
