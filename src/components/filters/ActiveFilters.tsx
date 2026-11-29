import { X } from 'lucide-react';
import { API_CONFIG } from '../../config/api.config';
import { CategoryId, UpdateKind, Audience } from '../../types/release';
import { useLanguage } from '../../context/LanguageContext';
import { CompanyLogo } from '../common/CompanyLogo';

interface Props {
  companies: CategoryId[]; kinds: UpdateKind[]; audience: 'all' | Audience; query: string; previews: boolean;
  onCompany: (company: CategoryId) => void; onKind: (kind: UpdateKind) => void;
  onAudience: () => void; onQuery: () => void; onPreviews: () => void; onClear: () => void;
  unreadOnly?: boolean; onUnread?: () => void;
}
const kindNames = {
  model: ['Yeni modeller', 'New models'], feature: ['Yeni özellikler', 'New features'],
  improvement: ['İyileştirmeler', 'Improvements'], api_update: ['API güncellemeleri', 'API updates'], pricing: ['Fiyat değişiklikleri', 'Pricing changes']
};
export const ActiveFilters = ({ companies, kinds, audience, query, previews, unreadOnly, onUnread, onCompany, onKind, onAudience, onQuery, onPreviews, onClear }: Props) => {
  const { language } = useLanguage(); const isTr = language === 'tr';
  const hasFilters = companies.length || kinds.length || audience !== 'all' || query.trim() || previews || unreadOnly;
  if (!hasFilters) return null;
  const chip = (key: string, label: string, onRemove: () => void, company?: CategoryId) => <button key={key} type="button" onClick={onRemove}
    aria-label={(isTr ? 'Filtreyi kaldır: ' : 'Remove filter: ') + label} title={label}
    className="inline-flex max-w-full items-center gap-2 rounded-lg border border-accent-ink/25 bg-accent-soft/70 px-2.5 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:border-accent-ink/60 hover:bg-accent-soft">
    {company && <CompanyLogo company={company} size={16} />}<span className="truncate">{label}</span><X className="h-3 w-3 shrink-0" aria-hidden="true" />
  </button>;
  return <div className="flex flex-wrap items-center gap-2 border-t border-edge/50 pt-3" role="group" aria-label={isTr ? 'Aktif filtreler' : 'Active filters'}>
    <span className="mr-1 text-xs text-subtle">{isTr ? 'Seçiminiz' : 'Your selection'}</span>
    {companies.map(id => { const company = API_CONFIG.CATEGORIES.find(item => item.id === id)!;
      return chip(id, isTr ? company.nameTr : company.nameEn, () => onCompany(id), id); })}
    {kinds.map(kind => chip(kind, kindNames[kind][isTr ? 0 : 1], () => onKind(kind)))}
    {audience !== 'all' && chip('audience', audience === 'general' ? (isTr ? 'Genel kullanıcı' : 'General users') : (isTr ? 'Geliştirici' : 'Developers'), onAudience)}
    {query.trim() && chip('query', (isTr ? 'Arama: ' : 'Search: ') + query.trim(), onQuery)}
    {previews && chip('previews', isTr ? 'Önizlemeler' : 'Previews', onPreviews)}
    {unreadOnly && onUnread && chip('unread', isTr ? 'Yalnızca okunmayanlar' : 'Unread only', onUnread)}
    <button type="button" onClick={onClear} className="rounded-lg px-2 py-1.5 text-xs font-medium text-muted underline decoration-edge underline-offset-4 transition-colors hover:text-accent-ink">
      {isTr ? 'Filtreleri temizle' : 'Clear filters'}
    </button>
  </div>;
};
