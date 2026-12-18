/**
 * Renders UiContributionRegistry entries for a single slot.
 */

import { useEffect, useState, type ComponentType, type ReactElement } from "react";

import type { UiSlotId } from "@drwr/core";
import { useDiagramEngine } from "@drwr/react";

import type { UiHostProps } from "./UiHostProps";

export interface UiSlotHostProps {
  readonly slot: UiSlotId;
  readonly className?: string;
  readonly showToast?: (message: string) => void;
  readonly openDocument?: UiHostProps["openDocument"];
}

export function UiSlotHost({
  slot,
  className,
  showToast,
  openDocument,
}: UiSlotHostProps): ReactElement | null {
  const engine = useDiagramEngine();
  const registry = engine.pluginHost.uiRegistry;
  const [contributions, setContributions] = useState(() => registry.list(slot));

  useEffect(() => {
    setContributions(registry.list(slot));
    return registry.subscribe(() => {
      setContributions(registry.list(slot));
    });
  }, [registry, slot]);

  if (contributions.length === 0) return null;

  const hostProps: UiHostProps = {
    engine,
    ...(showToast !== undefined ? { showToast } : {}),
    ...(openDocument !== undefined ? { openDocument } : {}),
  };

  return (
    <>
      {contributions.map((contribution) => {
        const Component = contribution.component as ComponentType<UiHostProps>;
        return (
          <div
            key={contribution.id}
            className={className}
            data-ui-slot={slot}
            data-ui-contribution={contribution.id}
          >
            <Component {...hostProps} />
          </div>
        );
      })}
    </>
  );
}
