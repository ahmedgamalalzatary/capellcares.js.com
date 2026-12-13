"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Paged } from "@capella/shared";
import { api } from "@/infrastructure/api/client";

/**
 * One page of a server-paged list. `path` is the endpoint plus its query (`null` waits, e.g. until the list has
 * restored its state). The previous rows and total stay while the next page loads, so the table and the
 * pagination bar don't jump; a slower, older answer never overwrites a newer one.
 */
export function useServerPage<T>(path: string | null, options: { onError?: (error: unknown) => void } = {}) {
  const [data, setData] = useState<{ items: T[]; total: number }>({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const latest = useRef(0);
  const onError = useRef(options.onError);
  useEffect(() => {
    onError.current = options.onError;
  });

  /** Loads the page; resolves `true` once it arrived, `false` if it failed (or a newer request replaced it). */
  const load = useCallback(async () => {
    if (path == null) return false;
    const request = ++latest.current;
    setLoading(true);
    setError(false);
    try {
      const page = await api.get<Paged<T>>(path);
      if (request !== latest.current) return false;
      setData({ items: page.items, total: page.pagination.total });
      return true;
    } catch (failure) {
      if (request === latest.current) {
        setError(true);
        onError.current?.(failure);
      }
      return false;
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void load();
  }, [load]);

  return { ...data, loading, error, reload: load };
}
