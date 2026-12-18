/**
 * Local IndexedDB document list merged with remote owner library index.
 * Call `refresh()` to re-fetch the server directory (e.g. when opening Browse).
 */

import { useCallback, useEffect, useState } from "react";

import type { DocumentMeta } from "@drwr/core";
import { useDocumentList } from "@drwr/react";

import { pluginHooks } from "../features/pluginHookRegistry";
import { mergeOwnerLibrary } from "./mergeOwnerLibrary";

export type MergedOwnerLibrary = {
  readonly documents: readonly DocumentMeta[];
  readonly refreshing: boolean;
  readonly refresh: () => Promise<void>;
};

export function useMergedOwnerLibrary(options?: {
  /** When true, fetch remote library once on mount (and when local list changes). */
  readonly autoLoad?: boolean;
}): MergedOwnerLibrary {
  const autoLoad = options?.autoLoad !== false;
  const local = useDocumentList();
  const [remote, setRemote] = useState<readonly DocumentMeta[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    setRefreshing(true);
    try {
      let attempts = 0;
      for (;;) {
        const items = await pluginHooks.listRemoteOwnerLibrary();
        setRemote(items);
        attempts += 1;
        const remoteSyncLive =
          pluginHooks.getEngine()?.persistence.isRemoteSyncLive() ?? false;
        const waitingForPlugin =
          items.length === 0 && !remoteSyncLive && attempts < 40;
        if (!waitingForPlugin) break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    } catch {
      // Keep the last successful remote snapshot; shell toast is optional.
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!autoLoad) return;
    void refresh();
  }, [autoLoad, local, refresh]);

  return {
    documents: mergeOwnerLibrary(local, remote),
    refreshing,
    refresh,
  };
}
