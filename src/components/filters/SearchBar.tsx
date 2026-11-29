import React from 'react';
import { UpdateKind, Audience } from '../../types/release';
import { useLanguage } from '../../context/LanguageContext';
import { Search, X, FlaskConical, Mail } from 'lucide-react';
import { FilterSelect } from './FilterSelect';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  resultsCount: number;
  selectedKinds: UpdateKind[];
  onToggleKind: (kind: UpdateKind) => void;
  onClearKinds: () => void;
  showPreviews: boolean;
  onTogglePreviews: () => void;
  previewCount?: number;
  audience: 'all' | Audience;
  onAudienceChange: (audience: 'all' | Audience) => void;
  hideFiltersOnMobile?: boolean;
  unreadOnly?: boolean;
  onToggleUnread?: () => void;
}

type NewsFilterControlsProps = Pick<SearchBarProps, 'selectedKinds' | 'onToggleKind' | 'onClearKinds' | 'showPreviews' | 'onTogglePreviews' | 'previewCount' | 'audience' | 'onAudienceChange' | 'unreadOnly' | 'onToggleUnread'>;

export const NewsFilterControls = ({ selectedKinds, onToggleKind, onClearKinds, showPreviews, onTogglePreviews, previewCount, audience, onAudienceChange, unreadOnly = false, onToggleUnread }: NewsFilterControlsProps) => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  const options: { kind: UpdateKind; label: string }[] = [
    { kind: 'model', label: isTr ? 'Yeni modeller' : 'New models' },
    { kind: 'feature', label: isTr ? 'Yeni özellikler' : 'New features' },
    { kind: 'improvement', label: isTr ? 'İyileştirmeler' : 'Improvements' },
    { kind: 'api_update', label: isTr ? 'API güncellemeleri' : 'API updates' },
    { kind: 'pricing', label: isTr ? 'Fiyat değişiklikleri' : 'Pricing changes' }
  ];
  const pill = (active: boolean) => 'px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors ' + (active
    ? 'bg-accent text-accent-foreground border-accent hover:bg-accent-strong'
    : 'bg-surface-raised text-muted border-edge hover:bg-surface-hover');

  return (
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={isTr ? 'Güncelleme türü' : 'Update type'}>
        <button className={pill(selectedKinds.length === 0)} aria-pressed={selectedKinds.length === 0} onClick={onClearKinds}>{isTr ? 'Tümü' : 'All updates'}</button>
        {options.map(option => <button key={option.kind} className={pill(selectedKinds.includes(option.kind))} aria-pressed={selectedKinds.includes(option.kind)} onClick={() => onToggleKind(option.kind)}>{option.label}</button>)}
        <FilterSelect value={audience} onChange={value => onAudienceChange(value as 'all' | Audience)}
          label={isTr ? 'Hedef kitle' : 'Audience'} menuLabel={isTr ? 'Hedef kitle seç' : 'Select an audience'}
          options={[
            { value: 'all', label: isTr ? 'Herkes' : 'All audiences' },
            { value: 'general', label: isTr ? 'Genel kullanıcı' : 'General users' },
            { value: 'developer', label: isTr ? 'Geliştirici' : 'Developers' }
          ]} />
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        {onToggleUnread && <button type="button" className={pill(unreadOnly) + ' inline-flex items-center gap-1.5'}
          aria-pressed={unreadOnly} onClick={onToggleUnread}>
          <Mail className="w-3.5 h-3.5" aria-hidden="true" />{isTr ? 'Yalnızca okunmayanlar' : 'Unread only'}
        </button>}
        {(previewCount ?? 0) > 0 && <button
          className={pill(showPreviews) + ' inline-flex items-center gap-1.5'}
          title={isTr
            ? 'Açıkken normal duyurulara ek olarak preview, nightly ve diğer ön sürüm haberleri de gösterilir. Kapatınca bu deneme sürümleri gizlenir.'
            : 'When enabled, preview, nightly, and other prerelease announcements appear alongside regular updates. Turn it off to hide these experimental releases.'}
          aria-pressed={showPreviews}
          onClick={onTogglePreviews}
        ><FlaskConical className="w-3.5 h-3.5" />{isTr ? 'Önizlemeleri dahil et' : 'Include previews'} ({previewCount})</button>}
        </div>
      </div>
  );
};

export const SearchBar: React.FC<SearchBarProps> = props => {
  const { language } = useLanguage(); const isTr = language === 'tr';
  const { value, onChange, resultsCount, hideFiltersOnMobile } = props;
  return <div className="flex flex-col gap-3">
    <div className="relative">
      <Search className="absolute left-3.5 top-3 w-4 h-4 text-subtle" />
      <input value={value} onChange={event => onChange(event.target.value)} aria-label={isTr ? 'Duyurularda ara' : 'Search announcements'}
        placeholder={isTr ? 'Model, özellik veya şirket ara...' : 'Search models, features, or companies...'}
        className="w-full pl-10 pr-28 py-2.5 rounded-xl bg-surface-raised border border-edge text-sm focus:outline-none focus:ring-2 focus:ring-accent-ink" />
      {value && <button onClick={() => onChange('')} aria-label={isTr ? 'Aramayı temizle' : 'Clear search'} className="absolute right-20 top-3 text-subtle hover:text-accent-ink rounded"><X className="w-4 h-4" /></button>}
      <span className="absolute right-3 top-3 text-xs text-subtle">{resultsCount} {isTr ? 'sonuç' : 'results'}</span>
    </div>
    <div className={hideFiltersOnMobile ? 'hidden sm:block' : undefined}><NewsFilterControls {...props} /></div>
  </div>;
};
