import { useEffect, useRef } from "react";

import { DiagramSurfaceController } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

export interface DiagramHostProps {
  readonly className?: string;
}

export function DiagramHost({ className }: DiagramHostProps) {
  const engine = useDiagramEngine();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<DiagramSurfaceController | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;

    const controller = new DiagramSurfaceController(engine);
    controllerRef.current = controller;
    controller.mount(container);

    return () => {
      controller.unmount();
      controllerRef.current = null;
    };
  }, [engine]);

  return (
    <div
      ref={containerRef}
      className={className}
      tabIndex={0}
      data-testid="diagram-host"
    />
  );
}
