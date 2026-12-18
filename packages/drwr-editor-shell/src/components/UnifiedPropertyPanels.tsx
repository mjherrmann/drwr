/**
 * Always-mounted Style / Label / Connector movable panels. Same components for
 * empty selection (document defaults) and non-empty (selection apply).
 */

import { useEffect, useState } from "react";

import {
  ConnectorCategoryFields,
  LabelCategoryFields,
  StyleCategoryFields,
} from "../selectionTools/unifiedCategoryFields";
import { FloatingPanelGroup } from "./FloatingPanelGroup";
import { MovableFloatingPanel } from "./MovableFloatingPanel";

const CATEGORIES = [
  { id: "style", title: "Style", Fields: StyleCategoryFields, stackIndex: 0 },
  {
    id: "label",
    title: "Label",
    Fields: LabelCategoryFields,
    stackIndex: 1,
    defaultBelowPeerId: "style",
  },
  {
    id: "connector",
    title: "Connector",
    Fields: ConnectorCategoryFields,
    stackIndex: 2,
    defaultBelowPeerId: "label",
  },
] as const;

export type UnifiedPropertyPanelsProps = {
  readonly host: HTMLElement;
};

export function UnifiedPropertyPanels({
  host,
}: UnifiedPropertyPanelsProps): React.ReactElement {
  const [hostSize, setHostSize] = useState(() => ({
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight),
  }));

  useEffect(() => {
    const update = (): void => {
      setHostSize({
        width: Math.max(1, host.clientWidth),
        height: Math.max(1, host.clientHeight),
      });
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, [host]);

  return (
    <FloatingPanelGroup hostSize={hostSize}>
      <div
        className="defaults-floating-panels"
        role="group"
        aria-label="Document defaults"
      >
        {CATEGORIES.map((category) => (
          <MovableFloatingPanel
            key={category.id}
            panelId={category.id}
            stackIndex={category.stackIndex}
            {...("defaultBelowPeerId" in category
              ? { defaultBelowPeerId: category.defaultBelowPeerId }
              : {})}
            title={category.title}
            host={host}
            className="defaults-floating-card"
            data-category={category.id}
          >
            <category.Fields />
          </MovableFloatingPanel>
        ))}
      </div>
    </FloatingPanelGroup>
  );
}
