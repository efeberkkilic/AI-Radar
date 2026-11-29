import { ReleaseItem } from '../types/release';
import { filterToLastMonth } from './recentAnnouncements';

export type NewsUpdates = { visible: ReleaseItem[]; latest: ReleaseItem[] | null };
export type NewsUpdateAction = { type: 'receive'; items: ReleaseItem[]; initial?: boolean } | { type: 'accept' } | { type: 'expire'; now: Date };

export function newAnnouncements(visible: ReleaseItem[], incoming: ReleaseItem[], now = new Date()) {
  const known = new Set(visible.filter(item => !item.sourceOriginal).map(item => item.id));
  return filterToLastMonth(incoming.filter(item => !item.sourceOriginal && !known.has(item.id)), now);
}

export function newsUpdatesReducer(state: NewsUpdates, action: NewsUpdateAction): NewsUpdates {
  if (action.type === 'expire') {
    const retain = (items: ReleaseItem[]) => {
      const kept = filterToLastMonth(items, action.now);
      return kept.length === items.length ? items : kept;
    };
    const visible = retain(state.visible);
    const latest = state.latest && retain(state.latest);
    return visible === state.visible && latest === state.latest ? state : { visible, latest };
  }
  if (action.type === 'accept') return state.latest ? { visible: state.latest, latest: null } : state;
  if (action.items === (state.latest ?? state.visible)) return state;
  if (action.initial || !newAnnouncements(state.visible, action.items).length) return { visible: action.items, latest: null };
  // Keep the entire visible snapshot stable until the reader chooses to reveal it.
  return { visible: state.visible, latest: action.items };
}
