.DEFAULT_GOAL := help
export KML SLUG TITLE TOUR OUTPUT

.PHONY: help setup dev build check test verify maps refresh-maps add-tour resolve-kml browser-setup pdf
help:
	@printf '%s\n' \
	  'make setup                  Install locked npm dependencies' \
	  'make dev                    Start Astro development server' \
	  'make build                  Check saved maps and build dist/' \
	  'make verify                 Types, unit tests and production build' \
	  'make test                   Browser tests (TEST_PORT=4337 if needed)' \
	  'make add-tour KML="..." SLUG=river-loop TITLE="River Loop"' \
	  'make maps TOUR=river-loop    Generate close-ups; fetch only missing road data' \
	  'make refresh-maps TOUR=...   Explicitly refresh road geometry' \
	  'make resolve-kml KML="wrapper.kml" OUTPUT="full.kml"' \
	  'make browser-setup          Install Chromium for PDF previews/tests' \
	  'make pdf TOUR=galena-to-potosi    Build and export PDF with turn maps'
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
add-tour:
	npm run tour:add -- --kml "$$KML" --slug "$$SLUG" --title "$$TITLE"
resolve-kml:
	npm run kml:resolve -- --input "$$KML" --output "$$OUTPUT"
browser-setup:
	npx playwright install chromium
pdf: build
	npm run pdf:preview -- --tour "$$TOUR" --turn-maps
