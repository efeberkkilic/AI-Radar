type Snapshot = { updatedAt: string | null };
export function createSnapshotService<T extends Snapshot>({ file, cacheKey, validate }: { file: string; cacheKey: string; validate: (value: unknown) => T }) {
  type Result = { feed: T; cached: boolean };
  const timestamp = (feed: T) => feed.updatedAt ? Date.parse(feed.updatedAt) : 0;
  return {
    async fetchFeed(onUpdate?: (result: Result) => void): Promise<Result> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        let best: Result | undefined;
        try {
          const value = localStorage.getItem(cacheKey);
          if (value) best = { feed: validate(JSON.parse(value)), cached: true };
        } catch { /* Storage is optional. */ }
        if (best) onUpdate?.(best);
        const urls = [import.meta.env.BASE_URL + 'data/' + file];
        if (!import.meta.env.DEV) urls.push('https://raw.githubusercontent.com/efeberkkilic/AI-Radar/main/public/data/' + file);
        await Promise.allSettled(urls.map(async url => {
          const response = await fetch(url, { signal: controller.signal, cache: 'no-cache' });
          if (!response.ok) throw new Error('Snapshot unavailable');
          const text = await response.text();
          if (text.length > 5_000_000) throw new Error('Snapshot exceeds size limit');
          const feed = validate(JSON.parse(text));
          if (best && timestamp(feed) < timestamp(best.feed)) return;
          best = { feed, cached: false };
          try { localStorage.setItem(cacheKey, JSON.stringify(feed)); } catch { /* Session-only data. */ }
          onUpdate?.(best);
        }));
        if (!best) throw new Error('Snapshot unavailable');
        return best;
      } finally { clearTimeout(timer); }
    }
  };
}
