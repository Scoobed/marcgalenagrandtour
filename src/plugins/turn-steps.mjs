import { visit } from 'unist-util-visit';
import { toText } from 'hast-util-to-text';

// Runs after raw Markdown HTML is parsed, validating plain .md authoring at build time.
export default function turnSteps() {
  return (tree, file) => {
    visit(tree, 'element', (node) => {
      if (!Object.hasOwn(node.properties ?? {}, 'dataTurn')) return;
      const lat = node.properties.dataLat;
      const lng = node.properties.dataLng;
      if (
        node.tagName !== 'button' ||
        lat == null ||
        lng == null ||
        String(lat).trim() === '' ||
        String(lng).trim() === '' ||
        !Number.isFinite(Number(lat)) ||
        Math.abs(Number(lat)) > 90 ||
        !Number.isFinite(Number(lng)) ||
        Math.abs(Number(lng)) > 180 ||
        !toText(node).trim()
      ) {
        file.fail(
          'Turn steps must be nonempty <button data-turn data-lat="…" data-lng="…"> elements with valid coordinates.',
          node,
        );
      }
      node.properties.type = 'button';
      node.properties.className = [
        ...new Set([
          ...(Array.isArray(node.properties.className)
            ? node.properties.className
            : []),
          'turn-step',
        ]),
      ];
    });
  };
}
