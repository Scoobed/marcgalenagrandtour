"""Extract the supplied Field of Dreams DOCX without modifying the document."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--source", required=True, type=Path)
args = parser.parse_args()
namespace = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
with ZipFile(args.source) as archive:
    info = archive.getinfo("word/document.xml")
    if info.file_size > 15_000_000:
        raise SystemExit("Word document XML exceeds the authoring size limit.")
    xml = archive.read(info)
    if b"<!DOCTYPE" in xml.upper() or b"<!ENTITY" in xml.upper():
        raise SystemExit("XML entities and document types are not accepted.")
    root = ET.fromstring(xml)


def paragraph_text(paragraph):
    result = []
    for node in paragraph.iter():
        if node.tag == namespace + "t":
            result.append(node.text or "")
        elif node.tag in (namespace + "br", namespace + "cr"):
            result.append("\n")
        elif node.tag == namespace + "tab":
            result.append(" ")
    return "".join(result).strip()


paragraphs = [paragraph_text(p) for p in root.iter(namespace + "p")]
routes = {}
route = None
leg = None
pending = None
instruction = re.compile(r"^(Head |Turn |Slight |Continue |Take |Merge |Make |At the traffic circle|Keep )")
for index, text in enumerate(paragraphs):
    if not text:
        continue
    heading = re.match(r"^(Inbound|Outbound) - Option #([1-3])", text)
    summary = re.search(r"Drive [\d,.]+ mi, .+", text, re.S)
    if heading:
        category = heading[1].lower() + "-" + heading[2]
        if category in routes:
            raise SystemExit(f"Duplicate route heading: {category}")
        route = {
            "category": category,
            "heading": text[:summary.start()].strip() if summary else text,
            "summary": summary[0].strip() if summary else "",
            "legs": [],
        }
        routes[category] = route
        leg = None
        pending = None
    elif route is not None:
        if summary:
            route["summary"] = summary[0].strip()
        elif text.endswith("USA"):
            leg = {"address": text, "summary": "", "steps": []}
            route["legs"].append(leg)
            pending = None
        elif instruction.match(text):
            if leg is None:
                raise SystemExit(f"Instruction before an address at paragraph {index}")
            displayed = re.sub(r"(?<=\S)(Entering (?:Illinois|Iowa|Wisconsin)|Continue to follow )", r"\n\1", text)
            pending = {"instruction": displayed, "sourceText": text, "distanceAfter": None, "paragraph": index}
            leg["steps"].append(pending)
        elif re.fullmatch(r"[\d,.]+ (mi|ft)", text):
            if pending is None or pending["distanceAfter"] is not None:
                raise SystemExit(f"Unpaired distance at paragraph {index}: {text}")
            pending["distanceAfter"] = text
            pending = None
        elif re.match(r"^[\d,.]+ (mi|ft),", text):
            if leg is None:
                raise SystemExit(f"Leg summary without an address: {text}")
            leg["summary"] = text
        else:
            raise SystemExit(f"Unrecognized document paragraph {index}: {text}")

order = [f"{direction}-{option}" for direction in ("outbound", "inbound") for option in range(1, 4)]
if set(routes) != set(order):
    raise SystemExit("The document must contain exactly the six expected route headings.")
for item in routes.values():
    if not item["summary"] or not any(part["steps"] for part in item["legs"]):
        raise SystemExit(f"Missing summary or instructions for {item['category']}")
    if item["legs"] and not item["legs"][-1]["steps"]:
        item["destination"] = item["legs"].pop()["address"]
    if any(not part["steps"] for part in item["legs"]):
        raise SystemExit(f"Empty intermediate leg in {item['category']}")
data = {
    "version": 1,
    "document": args.source.name,
    "documentSha256": hashlib.sha256(args.source.read_bytes()).hexdigest(),
    "routes": [routes[key] for key in order],
}
project = Path(__file__).resolve().parents[1]
output = project / "data/provided-directions/galena-to-field-of-dreams.json"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
for item in data["routes"]:
    print(item["category"], sum(len(part["steps"]) for part in item["legs"]), "maneuvers")
print("Saved", output)
