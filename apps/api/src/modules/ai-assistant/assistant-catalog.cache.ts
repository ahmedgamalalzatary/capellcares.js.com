/**
 * Keeps one loaded catalog for a short time, so each question doesn't read the whole catalog from the database.
 * Questions arriving together share one load, and a failed load is not kept.
 * `clear()` drops it when the ERP changes the catalog; a load already running at that moment is not kept either.
 */
export function createCatalogCache<T>(options: { load: () => Promise<T>; ttlMs: number; now?: () => number }) {
  const now = options.now ?? Date.now;
  let entry: { value: Promise<T>; loadedAt: number } | null = null;

  function get(): Promise<T> {
    if (entry && now() - entry.loadedAt <= options.ttlMs) return entry.value;

    const current = { value: options.load(), loadedAt: now() };
    entry = current;
    current.value.catch(() => {
      if (entry === current) entry = null;
    });
    return current.value;
  }

  function clear() {
    entry = null;
  }

  return { get, clear };
}
