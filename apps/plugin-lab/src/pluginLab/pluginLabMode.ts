export type PluginLabMode = "render" | "editor";

const PARAM = "pluginLab";

const PAGE_BY_MODE: Readonly<Record<PluginLabMode, string>> = {
  render: "/plugin-lab-render.html",
  editor: "/plugin-lab-editor.html",
};

/** Resolve lab mode from dedicated HTML entry or legacy `?pluginLab=` query. */
export function readPluginLabMode(
  location: Pick<Location, "pathname" | "search"> = window.location,
): PluginLabMode | null {
  const { pathname } = location;
  if (pathname.endsWith("plugin-lab-render.html")) return "render";
  if (pathname.endsWith("plugin-lab-editor.html")) return "editor";
  const value = new URLSearchParams(location.search).get(PARAM);
  if (value === "render" || value === "editor") {
    return value;
  }
  return null;
}

export function pluginLabPagePath(mode: PluginLabMode): string {
  const base = import.meta.env.BASE_URL ?? "/";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  const page = PAGE_BY_MODE[mode].replace(/^\//, "");
  return `${normalizedBase}${page}`;
}

export function pluginLabHref(mode: PluginLabMode): string {
  return pluginLabPagePath(mode);
}