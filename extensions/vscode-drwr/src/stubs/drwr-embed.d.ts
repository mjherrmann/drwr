export type TryRenderDrwrResult =
  | { readonly ok: true; readonly svg: string }
  | { readonly ok: false; readonly error: string };

export function tryRenderDrwrToSvg(
  source: string,
  options?: {
    readonly backgroundColor?: string | null;
    readonly paddingPx?: number;
  },
): TryRenderDrwrResult;