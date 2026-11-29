import { Dispatch, SetStateAction, useEffect, useState } from 'react';

export function useLocalState<T>(key: string, fallback: T, parse: (value: unknown) => T, enabled = true): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    if (!enabled) return fallback;
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? fallback : parse(JSON.parse(saved));
    } catch { return fallback; }
  });
  useEffect(() => {
    if (!enabled) return;
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Keep preferences for this session when storage is unavailable. */ }
  }, [key, value, enabled]);
  return [value, setValue];
}
