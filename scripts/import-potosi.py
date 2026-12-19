"""Import a resolved My Maps export, preserving geometry and removing duplicate pins.

Usage: python3 scripts/import-potosi.py /path/to/resolved-export.kml
NetworkLink-only files must first be resolved to their actual KML data.
"""

import argparse
from copy import deepcopy
from html import escape
import math
from pathlib import Path
import xml.etree.ElementTree as ET

NS = "http://www.opengis.net/kml/2.2"
K = {"k": NS}
ET.register_namespace("", NS)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("source", type=Path)
args = parser.parse_args()
root = ET.parse(args.source).getroot()
placemarks = root.findall(".//k:Placemark", K)
if not any(p.find(".//k:LineString", K) is not None for p in placemarks):
    raise SystemExit("Expected resolved route geometry, not a NetworkLink-only export.")

project = Path(__file__).resolve().parents[1]
imports = project / "public/routes/imports"
imports.mkdir(parents=True, exist_ok=True)
(imports / "potosi-my-maps-original.kml").write_bytes(args.source.read_bytes())
output = ET.Element(f"{{{NS}}}kml")
document = ET.SubElement(output, f"{{{NS}}}Document")
ET.SubElement(document, f"{{{NS}}}name").text = "Galena–Potosi scenic round trip"
ET.SubElement(document, f"{{{NS}}}description").text = (
    "Geometry and original waypoint coordinates from the supplied My Maps tour. "
    "Duplicate directions-layer pins removed; category metadata added. "
    "Follow the printed handout, club signs, and current road conditions."
)
seen = set()
lines = []
authored_points = [
    p
    for folder in root.findall(".//k:Folder", K)
    if not folder.findtext("k:name", "", K).startswith("Directions from ")
    for p in folder.findall("k:Placemark", K)
    if p.find(".//k:Point", K) is not None
]
authored_coordinates = [
    tuple(map(float, p.findtext(".//k:Point/k:coordinates", "", K).split(",")[:2]))
    for p in authored_points
]
folders = {
    id(p): folder.findtext("k:name", "", K)
    for folder in root.findall(".//k:Folder", K)
    for p in folder.findall("k:Placemark", K)
}
for original in placemarks:
    name = original.findtext("k:name", "", K).strip()
    line = original.find(".//k:LineString/k:coordinates", K)
    folder = folders.get(id(original), "")
    is_return = "Return" in folder or "Return" in name or name.startswith("Finish:")
    category = "return" if is_return else "outbound"
    if line is not None:
        line_points = [
            tuple(map(float, item.split(",")[:2]))
            for item in (line.text or "").split()
        ]
        lines.append((category, line_points))
    else:
        point = original.find(".//k:Point/k:coordinates", K)
        if point is None:
            continue
        coordinate = tuple(map(float, point.text.strip().split(",")[:2]))
        # Directions layers rename and slightly snap existing authored pins.
        # Keep their geometry but prefer the original authored waypoint.
        if folder.startswith("Directions from ") and any(
            math.hypot(coordinate[0] - lng, coordinate[1] - lat) < 0.0006
            for lng, lat in authored_coordinates
        ):
            continue
        if (name, category) in seen:
            continue
        seen.add((name, category))
        if name.startswith("CLUB SIGN") or "SIGN!" in name:
            category = "club-sign"
        elif "Grotto" in name or name.upper().startswith(("LUNCH", "OPTIONAL STOP:")):
            category = "stop"
    placemark = deepcopy(original)
    # The local category legend replaces remote style/image references.
    for style in placemark.findall("k:styleUrl", K):
        placemark.remove(style)
    extended = placemark.find("k:ExtendedData", K)
    if extended is None:
        extended = ET.SubElement(placemark, f"{{{NS}}}ExtendedData")
    field = ET.SubElement(extended, f"{{{NS}}}Data", {"name": "category"})
    ET.SubElement(field, f"{{{NS}}}value").text = category
    document.append(placemark)
ET.indent(output, space="  ")
ET.ElementTree(output).write(
    project / "public/routes/galena-to-potosi.kml",
    encoding="utf-8",
    xml_declaration=True,
)

# A self-contained, tile-free vector overview of the exact imported linework.
all_points = [point for _, line in lines for point in line]
cos_lat = math.cos(math.radians(42.55))
min_x = min(p[0] * cos_lat for p in all_points)
max_x = max(p[0] * cos_lat for p in all_points)
min_y = min(p[1] for p in all_points)
max_y = max(p[1] for p in all_points)
scale = min(470 / (max_x - min_x), 270 / (max_y - min_y))

def xy(lng, lat):
    return 55 + (lng * cos_lat - min_x) * scale, 35 + (max_y - lat) * scale

svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 350" role="img" aria-labelledby="title desc">',
    '<title id="title">Potosi scenic route overview</title>',
    '<desc id="desc">Saved My Maps outbound route in red, return route in blue. Overview only; use the written directions for turns.</desc>',
    '<rect width="600" height="350" fill="#fff"/>',
]
for category, line in lines:
    points = " ".join(f"{x:.2f},{y:.2f}" for x, y in (xy(*p) for p in line))
    color = "#a61c24" if category == "outbound" else "#245c9a"
    dash = ' stroke-dasharray="7 5"' if category == "return" else ""
    svg.append(f'<polyline points="{points}" fill="none" stroke="{color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"{dash}/>')
for label, lng, lat, dx, dy in [
    ("Galena", -90.429017, 42.416674, 8, 16),
    ("Potosi", -90.725617, 42.676605, -45, -10),
    ("Banfield Bridge", -90.6528916, 42.6305225, -100, 16),
    ("Dickeyville", -90.577545, 42.607524, -70, 18),
    ("Cuba City", -90.43077, 42.609374, 8, -4),
    ("Hazel Green", -90.435903, 42.53272, 8, 4),
]:
    x, y = xy(lng, lat)
    svg.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="3.5" fill="#222"/>')
    svg.append(f'<text x="{x+dx:.2f}" y="{y+dy:.2f}" font-family="sans-serif" font-size="13" fill="#222">{escape(label)}</text>')
svg.extend([
    '<path d="M25 332h25" stroke="#a61c24" stroke-width="4"/><text x="57" y="336" font-family="sans-serif" font-size="12">Outbound</text>',
    '<path d="M160 332h25" stroke="#245c9a" stroke-width="4" stroke-dasharray="7 5"/><text x="192" y="336" font-family="sans-serif" font-size="12">Return</text>',
    '</svg>',
])
images = project / "public/images"
images.mkdir(parents=True, exist_ok=True)
(images / "potosi-route-overview.svg").write_text("\n".join(svg) + "\n")
print(f"Imported {len(seen)} unique waypoints and {len(lines)} route lines without changing coordinates.")
