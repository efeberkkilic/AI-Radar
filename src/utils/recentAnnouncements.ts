import { ReleaseItem } from '../types/release';
import { getMonthWindow } from '../../shared/news-retention.mjs';
export { getMonthWindow };

// Today plus the preceding 13 UTC dates: exactly 14 calendar days, inclusive.
export function getFortnightWindow(now = new Date()): { from: string; to: string } {
  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 13));
  return { from: cutoff.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
}

export function filterToLastFortnight(items: ReleaseItem[], now = new Date()): ReleaseItem[] {
  const { from, to } = getFortnightWindow(now);
  return items.filter(item => {
    const date = item.publishedAt.slice(0, 10);
    return date >= from && date <= to && Number.isFinite(Date.parse(item.publishedAt));
  });
}

export function filterToLastMonth(items: ReleaseItem[], now = new Date()): ReleaseItem[] {
  const { from, to } = getMonthWindow(now);
  return items.filter(item => {
    const date = item.publishedAt.slice(0, 10);
    return date >= from && date <= to && Number.isFinite(Date.parse(item.publishedAt));
  });
}
