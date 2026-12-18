import { useEffect, useRef } from "react";

import { renderNodePreviewSvg, renderTemplatePreviewSvg, type DiagramEngine } from "@drwr/core";
import { type TemplatePaletteItem } from "@drwr/plugin-selection-groups";

export interface ShapePreviewMountProps {
  readonly engine: DiagramEngine;
  readonly typeId: string;
  readonly className?: string;
  /** When set, renders a multi-object template preview (shape geometry only). */
  readonly templateItem?: TemplatePaletteItem;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** Stable fingerprint so tiles remount when snapshot content changes. */
export function templatePreviewFingerprint(item: TemplatePaletteItem): string {
  const nodes = item.snapshot.nodes
    .map((entry) => {
      const { id, type, bounds } = entry.node;
      return `${String(id)}:${type}:${bounds.x},${bounds.y},${bounds.width}x${bounds.height}`;
    })
    .join(";");
  return `${String(item.templateId)}|n=${item.snapshot.nodes.length}|c=${item.snapshot.connectors.length}|${nodes}`;
}

/** Tiny geometric placeholder — never the template display name. */
function mountTemplatePlaceholder(el: HTMLSpanElement): void {
  const svg = el.ownerDocument.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("width", "48");
  svg.setAttribute("height", "48");
  svg.setAttribute("aria-hidden", "true");
  svg.style.pointerEvents = "none";
  const rect = el.ownerDocument.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", "8");
  rect.setAttribute("y", "8");
  rect.setAttribute("width", "20");
  rect.setAttribute("height", "20");
  rect.setAttribute("fill", "var(--palette-shape-fill, #e4e4e7)");
  rect.setAttribute("stroke", "var(--palette-shape-stroke, #52525b)");
  rect.setAttribute("stroke-width", "1.5");
  const rect2 = el.ownerDocument.createElementNS(SVG_NS, "rect");
  rect2.setAttribute("x", "20");
  rect2.setAttribute("y", "20");
  rect2.setAttribute("width", "20");
  rect2.setAttribute("height", "20");
  rect2.setAttribute("fill", "var(--palette-shape-fill, #e4e4e7)");
  rect2.setAttribute("stroke", "var(--palette-shape-stroke, #52525b)");
  rect2.setAttribute("stroke-width", "1.5");
  rect2.setAttribute("fill-opacity", "0.7");
  svg.appendChild(rect);
  svg.appendChild(rect2);
  el.appendChild(svg);
}

function mountLinePlaceholder(el: HTMLSpanElement): void {
  const svg = el.ownerDocument.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("width", "48");
  svg.setAttribute("height", "48");
  svg.setAttribute("aria-hidden", "true");
  svg.style.pointerEvents = "none";
  const line = el.ownerDocument.createElementNS(SVG_NS, "line");
  line.setAttribute("x1", "10");
  line.setAttribute("y1", "38");
  line.setAttribute("x2", "38");
  line.setAttribute("y2", "10");
  line.setAttribute("stroke", "var(--palette-shape-stroke, #52525b)");
  line.setAttribute("stroke-width", "2");
  line.setAttribute("stroke-linecap", "round");
  svg.appendChild(line);
  el.appendChild(svg);
}

/**
 * Imperatively mounts a non-interactive shape preview SVG for a palette tile.
 * Template icons are always regenerated from the item's snapshot (no reuse).
 */
export function ShapePreviewMount({
  engine,
  typeId,
  className,
  templateItem,
}: ShapePreviewMountProps): React.JSX.Element {
  const containerRef = useRef<HTMLSpanElement>(null);
  const templateKey =
    templateItem === undefined ? null : templatePreviewFingerprint(templateItem);

  useEffect(() => {
    const el = containerRef.current;
    if (el === null) return;
    while (el.firstChild !== null) {
      el.removeChild(el.firstChild);
    }

    if (templateItem !== undefined) {
      try {
        const svg = renderTemplatePreviewSvg(
          engine.pluginHost.nodeRegistry,
          el.ownerDocument,
          templateItem.snapshot,
          { connectorRegistry: engine.pluginHost.connectorRegistry },
        );
        if (svg !== null) {
          el.appendChild(svg);
        } else {
          mountTemplatePlaceholder(el);
        }
      } catch {
        mountTemplatePlaceholder(el);
      }
      return;
    }

    if (typeId === "line") {
      mountLinePlaceholder(el);
      return;
    }

    try {
      const svg = renderNodePreviewSvg(
        engine.pluginHost.nodeRegistry,
        el.ownerDocument,
        typeId,
      );
      el.appendChild(svg);
    } catch {
      mountTemplatePlaceholder(el);
    }
  }, [engine, typeId, templateItem, templateKey]);

  return <span ref={containerRef} className={className} aria-hidden="true" />;
}
