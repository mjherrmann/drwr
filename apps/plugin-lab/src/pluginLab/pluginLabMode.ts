export type PluginLabMode = "render" | "editor";

const PARAM = "pluginLab";

const PAGE_BY_MODE: Readonly<Record<PluginLabMode, string>> = {
  render: "/plugin-lab-render.html",
  editor: "/plugin-lab-editor.html",
};

function isRootPathname(pathname: string): boolean {
  if (pathname === "/" || pathname === "/index.html") {
    return true;
  }
  const base = import.meta.env.BASE_URL ?? "/";
  const normalized = base.endsWith("/") ? base.slice(0, -1) : base;
  if (normalized === "" || normalized === "/") {
    return false;
  }
  return (
    pathname === normalized ||
    pathname === `${normalized}/` ||
    pathname === `${normalized}/index.html`
  );
}

/** Resolve lab mode from dedicated HTML entry or legacy `?pluginLab=` query. */
export function readPluginLabMode(
  location: Pick<Location, "pathname" | "search"> = window.location,
): PluginLabMode | null {
  const { pathname, search } = location;
  const fromQuery = new URLSearchParams(search).get(PARAM);
  if (fromQuery === "render" || fromQuery === "editor") {
    return fromQuery;
  }
  if (pathname.endsWith("plugin-lab-render.html")) return "render";
  if (pathname.endsWith("plugin-lab-editor.html")) return "editor";
  if (isRootPathname(pathname) && __PLUGIN_LAB_BOOT_MODE__ !== null) {
    return __PLUGIN_LAB_BOOT_MODE__;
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