import { Brain, Code2, Globe } from 'lucide-react';
import { CategoryId } from '../../types/release';
import { API_CONFIG } from '../../config/api.config';
import { useLanguage } from '../../context/LanguageContext';
import { CompanyLogo } from '../common/CompanyLogo';
import { ContentView } from '../../types/benchmark';

interface CategoryTabsProps {
  activeCategory: CategoryId;
  onSelectCategory: (id: CategoryId) => void;
  categoryCounts: Record<CategoryId, number>;
  view?: ContentView;
  onViewChange?: (view: ContentView) => void;
  selectedCompanies?: CategoryId[];
  hideCompaniesOnMobile?: boolean;
  showViews?: boolean;
  showCompanies?: boolean;
}

export const CategoryTabs = ({ activeCategory, onSelectCategory, categoryCounts, view = 'news', onViewChange, selectedCompanies, hideCompaniesOnMobile = false, showViews = true, showCompanies = true }: CategoryTabsProps) => {
  const { language } = useLanguage();
  const isTr = language === 'tr';

  return <div className="flex flex-wrap items-center gap-3">
    {showCompanies && <div className={(hideCompaniesOnMobile ? 'hidden sm:flex' : 'flex') + ' flex-wrap items-center gap-2'} role="group" aria-label={isTr ? 'Şirket filtreleri' : 'Company filters'}>
      {API_CONFIG.CATEGORIES.map(company => {
        const active = view === 'news' && selectedCompanies ? company.id === 'all' ? selectedCompanies.length === 0 : selectedCompanies.includes(company.id) : activeCategory === company.id;
        const name = isTr ? company.nameTr : company.nameEn;
        const count = categoryCounts[company.id] || 0;
        const label = name + ' · ' + count + (view === 'news' ? (isTr ? ' duyuru' : ' announcements') : (isTr ? ' model' : ' models'));
        return <button key={company.id} onClick={() => onSelectCategory(company.id)}
          title={label} aria-label={label} aria-pressed={active}
          className={'relative h-12 min-w-14 px-3 inline-flex items-center justify-center gap-2 rounded-2xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink ' + (active ? 'bg-accent-soft border-accent-ink/70 text-accent-ink shadow-sm' : 'bg-surface/90 border-edge/80 hover:border-accent-ink/70 hover:bg-surface-hover')}>
          {company.id === 'all' ? <><Globe className="w-4 h-4" /><span className="text-xs font-semibold">{isTr ? 'Tümü' : 'All'}</span></> : <CompanyLogo company={company.id} size={25} />}
          <span className="text-[10px] font-mono text-subtle">{count}</span>
        </button>;
      })}
    </div>}
    {showViews && <div className={showCompanies ? 'flex flex-wrap items-center gap-2 sm:ml-auto' : 'inline-flex max-w-full items-center gap-1 rounded-2xl border border-edge/70 bg-surface/80 p-1'} role="group" aria-label={isTr ? 'İçerik görünümü' : 'Content view'}>
      {onViewChange && ([
        { value: 'intelligence', label: isTr ? 'Genel Zekâ' : 'Intelligence Index', icon: Brain },
        { value: 'coding', label: isTr ? 'Kodlama Endeksi' : 'Coding Agent Index', icon: Code2 }
      ] as const).map(option => {
        const Icon = option.icon;
        return <button key={option.value} type="button" aria-pressed={view === option.value}
          aria-controls="radar-content" onClick={() => onViewChange(view === option.value ? 'news' : option.value)}
          className={'inline-flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink ' +
            (showCompanies
              ? (view === option.value ? 'border-accent-ink/70 bg-accent-soft text-accent-ink' : 'border-edge/80 bg-surface/90 text-muted hover:border-accent-ink/70 hover:bg-surface-hover')
              : (view === option.value ? 'border-edge/70 bg-surface-raised text-accent-ink shadow-sm' : 'border-transparent text-muted hover:bg-surface-hover hover:text-foreground'))}>
          <Icon className="h-3.5 w-3.5 shrink-0 text-accent-ink" />{option.label}
        </button>;
      })}
    </div>}
  </div>;
};
