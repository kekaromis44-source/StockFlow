import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useDebounce } from "@/hooks/use-debounce";

export function useSearchQuery(key = "q", onCommit?: () => void) {
  const [searchParams, setSearchParams] = useSearchParams();
  const value = searchParams.get(key) ?? "";
  const [input, setInput] = useState(value);
  const debounced = useDebounce(input, 300);

  useEffect(() => {
    setInput(value);
  }, [value]);

  useEffect(() => {
    const trimmed = debounced.trim();
    if (trimmed === value) return;
    const next = new URLSearchParams(searchParams);
    if (trimmed) next.set(key, trimmed);
    else next.delete(key);
    next.set("page", "1");
    setSearchParams(next, { replace: true });
    onCommit?.();
  }, [debounced, key, onCommit, searchParams, setSearchParams, value]);

  return { value, input, setInput };
}
