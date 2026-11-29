export function startNewsRefresh(options: {
  run: (signal: AbortSignal) => Promise<boolean>;
  doc?: Document; win?: Window; online?: () => boolean; now?: () => number;
  schedule?: typeof setTimeout; cancel?: typeof clearTimeout; interval?: number; maxDelay?: number;
}): { refresh: () => void; stop: () => void };
