/**
 * Cylinder outer silhouette as an equal-chord closed ring for port sampling.
 * Walks the visible outline: top of top ellipse → right side → bottom of bottom
 * ellipse → left side.
 */

import { ellipseEqualChordRing, type Point } from "@drwr/core";

export function cylinderRadii(width: number, height: number): { rx: number; ry: number } {
  const rx = width / 2;
  const ry = Math.min(height * 0.12, rx);
  return { rx, ry };
}

function appendUnique(pts: Point[], p: Point, eps = 1e-6): void {
  const last = pts[pts.length - 1];
  if (last !== undefined && Math.hypot(last.x - p.x, last.y - p.y) < eps) return;
  pts.push(p);
}

/**
 * Closed silhouette ring with chord spacing ≈ `chordTarget`.
 * Point count grows with silhouette length (larger cylinder → more ports).
 */
export function cylinderSilhouetteRing(
  width: number,
  height: number,
  chordTarget: number,
): Point[] {
  const { ry } = cylinderRadii(width, height);
  const target = Math.max(chordTarget, 1e-6);
  const pts: Point[] = [];

  // Top ellipse inscribed in [0,width]×[0,2ry], center (w/2, ry).
  const topEllipse = ellipseEqualChordRing(width, ry * 2, target);
  // Outer top = upper half (smaller y). Walk left → right.
  const topOuter = topEllipse.filter((p) => p.y <= ry + 1e-6);
  topOuter.sort((a, b) => a.x - b.x);
  for (const p of topOuter) {
    appendUnique(pts, p);
  }
  appendUnique(pts, { x: width, y: ry });

  // Right vertical.
  const sideLen = Math.max(0, height - 2 * ry);
  const sideSteps = Math.max(1, Math.round(sideLen / target));
  for (let i = 1; i <= sideSteps; i++) {
    appendUnique(pts, { x: width, y: ry + (sideLen * i) / sideSteps });
  }

  // Bottom ellipse translated so center is at (w/2, height - ry).
  const bottomEllipse = ellipseEqualChordRing(width, ry * 2, target).map((p) => ({
    x: p.x,
    y: p.y + (height - 2 * ry),
  }));
  const bottomCenterY = height - ry;
  // Outer bottom = lower half (larger y). Walk right → left.
  const bottomOuter = bottomEllipse.filter((p) => p.y >= bottomCenterY - 1e-6);
  bottomOuter.sort((a, b) => b.x - a.x);
  for (const p of bottomOuter) {
    appendUnique(pts, p);
  }
  appendUnique(pts, { x: 0, y: height - ry });

  // Left vertical (bottom → top).
  for (let i = 1; i <= sideSteps; i++) {
    appendUnique(pts, { x: 0, y: height - ry - (sideLen * i) / sideSteps });
  }

  return pts.length >= 4
    ? pts
    : [
        { x: 0, y: ry },
        { x: width, y: ry },
        { x: width, y: height - ry },
        { x: 0, y: height - ry },
      ];
}
