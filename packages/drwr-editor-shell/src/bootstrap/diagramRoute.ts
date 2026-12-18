/**
 * Deep-link the active diagram via `/d/{diagramId}` (or `?diagram=`).
 * Org embeds prefer this over guest `/join/{session}` share links.
 */

export function parseDiagramPathId(pathname: string): string | null {
  const parts = pathname.split("/").filter((p) => p.length > 0);
  const dIdx = parts.lastIndexOf("d");
  if (dIdx < 0 || dIdx !== parts.length - 2) return null;
  const raw = parts[dIdx + 1]!;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw).trim();
  } catch {
    return null;
  }
  return decoded.length > 0 ? decoded : null;
}

export function readDiagramIdFromSearch(search: string): string | null {
  const raw = new URLSearchParams(search).get("diagram");
  if (raw === null) return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function readDiagramIdFromLocation(
  location: Pick<Location, "pathname" | "search"> = window.location,
): string | null {
  return parseDiagramPathId(location.pathname) ?? readDiagramIdFromSearch(location.search);
}

/** App home path with trailing slash, stripping a trailing `/d/{id}` if present. */
export function appHomePathFromLocation(pathname: string): string {
  const parts = pathname.split("/").filter((p) => p.length > 0);
  const homeParts =
    parts.length >= 2 && parts[parts.length - 2] === "d" ? parts.slice(0, -2) : parts;
  if (homeParts.length === 0) return "/";
  return `/${homeParts.join("/")}/`;
}

export function buildDiagramPath(
  diagramId: string,
  options?: {
    readonly pathname?: string;
  },
): string {
  const pathname = options?.pathname ?? window.location.pathname;
  const home = appHomePathFromLocation(pathname);
  return `${home}d/${encodeURIComponent(diagramId)}`;
}

/** Keep the address bar on `/d/{diagramId}` without adding history entries. */
export function syncDiagramUrl(
  diagramId: string,
  options?: {
    readonly history?: Pick<History, "state" | "replaceState">;
    readonly location?: Pick<Location, "pathname" | "search" | "origin">;
  },
): void {
  const history = options?.history ?? window.history;
  const location = options?.location ?? window.location;
  const nextPath = buildDiagramPath(diagramId, { pathname: location.pathname });
  const currentPath = location.pathname.endsWith("/")
    ? location.pathname.slice(0, -1)
    : location.pathname;
  const normalizedNext = nextPath.endsWith("/") ? nextPath.slice(0, -1) : nextPath;
  if (currentPath === normalizedNext && !location.search.includes("diagram=")) {
    return;
  }
  history.replaceState(history.state, "", nextPath);
}
