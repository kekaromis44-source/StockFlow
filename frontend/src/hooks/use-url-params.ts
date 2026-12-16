import { useCallback, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";

export function parsePage(value: string): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export function pickOption<T extends string>(value: string, options: readonly T[], fallback: T): T {
  return (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

/**
 * Keeps filter state in the URL query string so refresh, Back/Forward, and shared
 * links restore the same view. Values equal to their default are removed for clean URLs.
 */
export function useUrlParams<T extends Record<string, string>>(defaults: T) {
  const [searchParams, setSearchParams] = useSearchParams();
  const latestParams = useRef(searchParams);

  useEffect(() => {
    latestParams.current = searchParams;
  }, [searchParams]);

  const values = useMemo(() => {
    const result = {} as Record<keyof T, string>;
    for (const key of Object.keys(defaults) as (keyof T & string)[]) {
      result[key] = searchParams.get(key) ?? defaults[key];
    }
    return result as T;
  }, [defaults, searchParams]);

  const update = useCallback(
    (patch: Partial<T>) => {
      const next = new URLSearchParams(latestParams.current);
      for (const key of Object.keys(patch) as (keyof T & string)[]) {
        const raw = patch[key];
        const value = raw == null ? "" : String(raw);
        if (value === "" || value === defaults[key]) next.delete(key);
        else next.set(key, value);
      }
      // Keep synchronous back-to-back updates from overwriting each other.
      latestParams.current = next;
      setSearchParams(next, { replace: true });
    },
    [defaults, setSearchParams],
  );

  return [values, update] as const;
}
