import { useId, useMemo, useState } from 'react';
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import { BenchmarkModel } from '../../types/benchmark';
import { useLanguage } from '../../context/LanguageContext';
import { API_CONFIG } from '../../config/api.config';
import { CompanyLogo } from '../common/CompanyLogo';
import { FilterSelect } from '../filters/FilterSelect';
import { matchesBenchmarkSearch } from '../../../shared/benchmark-schema.mjs';
import { BenchmarkModelName } from './BenchmarkModelName';

interface ComparisonModelFilterProps {
  models: BenchmarkModel[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onClear: () => void;
}

export const ComparisonModelFilter = ({ models, selected, onToggle, onClear }: ComparisonModelFilterProps) => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  const [open, setOpen] = useState(false);
  const id = useId();
  const [query, setQuery] = useState('');
  const [company, setCompany] = useState('all');
  const companies = useMemo(() => new Set(models.map(model => model.company)), [models]);
  const filtered = useMemo(() => {
    return models.filter(model => (company === 'all' || model.company === company)
      && matchesBenchmarkSearch(model, query));
  }, [models, company, query]);
  const selectedNames = models.filter(model => selected.has(model.id)).map(model => model.name);

  return <div className={'mt-3 rounded-xl border bg-surface transition-colors motion-reduce:transition-none ' + (open ? 'border-accent-ink/50' : 'border-edge/80')}>
    <button type="button" aria-label={isTr ? 'Liste modellerini seç' : 'Choose list models'} aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(previous => !previous)}
      className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors hover:bg-accent-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink motion-reduce:transition-none sm:p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent-ink/20 bg-accent-soft text-accent-ink"><SlidersHorizontal className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-foreground">{isTr ? 'Modelleri seç' : 'Choose models'}</span>
        <span className="mt-1 block truncate text-[11px] text-subtle" title={selectedNames.join(', ')}>{selectedNames.length ? selectedNames.join(', ')
          : isTr ? 'Ara, filtrele ve karşılaştırmana ekle' : 'Search, filter, and add to your comparison'}</span>
      </span>
      <span className={'shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold tabular-nums ' + (selected.size ? 'bg-accent-soft text-accent-ink' : 'bg-surface-hover text-subtle')}>
        {isTr ? `${selected.size} seçili` : `${selected.size} selected`}
      </span>
      <ChevronDown aria-hidden="true" className={'h-4 w-4 shrink-0 text-accent-ink transition-transform motion-reduce:transition-none ' + (open ? 'rotate-180' : '')} />
    </button>
    {open && <div id={id}>
    <div className="flex flex-wrap items-center gap-2 border-y border-edge/70 p-3">
      <label className="relative min-w-0 flex-1 basis-48">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-subtle" />
        <input value={query} onChange={event => setQuery(event.target.value)} aria-label={isTr ? 'Liste için model ara' : 'Search models for list'}
          placeholder={isTr ? 'Model veya şirket ara…' : 'Search models or companies…'}
          className="w-full rounded-xl border border-edge bg-surface-raised py-2 pl-9 pr-3 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent-ink" />
      </label>
      <FilterSelect value={company} onChange={setCompany} label={isTr ? 'Listedeki şirket filtresi' : 'List company filter'}
        menuLabel={isTr ? 'Şirket seç' : 'Choose company'} options={API_CONFIG.CATEGORIES.filter(item => item.id === 'all' || companies.has(item.id as BenchmarkModel['company']))
          .map(item => ({ value: item.id, label: isTr ? item.nameTr : item.nameEn }))} />
      <button type="button" disabled={!selected.size} onClick={onClear} className="rounded-lg px-2 py-2 text-xs font-semibold text-accent-ink disabled:opacity-40">
        {isTr ? 'Modelleri temizle' : 'Clear models'}
      </button>
    </div>
    <div role="group" aria-label={isTr ? 'Listeye eklenecek modeller' : 'Models to add to list'} className="grid max-h-64 grid-cols-1 gap-1 overflow-y-auto overscroll-contain p-2 md:grid-cols-2">
      {filtered.map(model => <label key={model.id} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs text-muted hover:bg-surface-hover">
        <input type="checkbox" aria-label={model.name} checked={selected.has(model.id)} onChange={() => onToggle(model.id)} className="h-4 w-4 shrink-0 accent-[rgb(var(--accent))]" />
        <CompanyLogo company={model.company} size={18} />
        <BenchmarkModelName name={model.name} />
      </label>)}
      {!filtered.length && <p role="status" className="col-span-full py-6 text-center text-xs text-subtle">{isTr ? 'Bu filtrelere uyan ölçülmüş model yok.' : 'No measured models match these filters.'}</p>}
    </div>
    </div>}
  </div>;
};
