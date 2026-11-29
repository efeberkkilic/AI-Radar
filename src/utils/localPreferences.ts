import type { CategoryId, UpdateKind, Audience } from '../types/release';
import { COMPANIES, UPDATE_KINDS } from '../../shared/news-schema.mjs';

export const SELECTION_KEY = 'ai-radar_model_selection_v1';
export const COMPARISONS_KEY = 'ai-radar_comparisons_v1';
export const READ_NEWS_KEY = 'ai-radar_read_news_v1';
export const NEWS_FILTERS_KEY = 'ai-radar_news_filters_v1';

export interface NewsFilters {
  companies: CategoryId[];
  kinds: UpdateKind[];
  audience: 'all' | Audience;
  unreadOnly: boolean;
}

export const DEFAULT_NEWS_FILTERS: NewsFilters = { companies: [], kinds: [], audience: 'all', unreadOnly: false };

export function parseNewsFilters(value: unknown): NewsFilters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return DEFAULT_NEWS_FILTERS;
  const saved = value as Record<string, unknown>;
  const allowedIds = <T extends string>(items: unknown, allowed: string[]): T[] => Array.isArray(items)
    ? [...new Set(items.filter((id): id is T => typeof id === 'string' && allowed.includes(id)))] : [];
  return {
    companies: allowedIds<CategoryId>(saved.companies, COMPANIES),
    kinds: allowedIds<UpdateKind>(saved.kinds, UPDATE_KINDS),
    audience: saved.audience === 'general' || saved.audience === 'developer' ? saved.audience : 'all',
    unreadOnly: saved.unreadOnly === true
  };
}

export interface SavedComparison {
  id: string;
  name: string;
  modelIds: string[];
}

export function parseIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 5000 || value.some(id => typeof id !== 'string' || !id || id.length > 300)) throw new Error('Invalid saved IDs');
  return [...new Set(value)];
}

export function parseComparisons(value: unknown): SavedComparison[] {
  if (!Array.isArray(value) || value.length > 20) throw new Error('Invalid comparisons');
  const ids = new Set<string>();
  return value.map(item => {
    if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 100 || ids.has(item.id) ||
      typeof item.name !== 'string' || !item.name.trim() || item.name.length > 60) throw new Error('Invalid comparison');
    ids.add(item.id);
    const modelIds = parseIds(item.modelIds);
    if (!modelIds.length || modelIds.length > 1000) throw new Error('Invalid comparison models');
    return { id: item.id, name: item.name.trim(), modelIds };
  });
}
