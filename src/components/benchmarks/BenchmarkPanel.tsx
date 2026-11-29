import { useMemo, useState } from 'react';
import { ArrowLeft, BarChart3, Bookmark, Brain, Code2, ExternalLink, Loader2, RefreshCw, X } from 'lucide-react';
import { BenchmarkFeed, BenchmarkMetric } from '../../types/benchmark';
import { CategoryId } from '../../types/release';
import { useLanguage } from '../../context/LanguageContext';
import { rankBenchmarks, benchmarkScale, BENCHMARK_SOURCE } from '../../../shared/benchmark-schema.mjs';
import { CompanyLogo } from '../common/CompanyLogo';
import { formatDate } from '../../utils/dateUtils';
import { FilterSelect } from '../filters/FilterSelect';
import { ModelPicker } from './ModelPicker';
import { ComparisonLists } from './ComparisonLists';
import { useLocalState } from '../../hooks/useLocalState';
import { COMPARISONS_KEY, SELECTION_KEY, SavedComparison, parseComparisons, parseIds } from '../../utils/localPreferences';
import { BenchmarkModelName } from './BenchmarkModelName';
import { ComparisonSummary } from './ComparisonSummary';
import { IndexInfo } from './IndexInfo';
import { API_CONFIG } from '../../config/api.config';

interface BenchmarkPanelProps {
  metric: BenchmarkMetric;
  category: CategoryId;
  onCategoryChange?: (category: CategoryId) => void;
  feed: BenchmarkFeed | null;
  loading: boolean;
  error: boolean;
  cached: boolean;
  onBack: () => void;
  onRetry: () => void;
  onComparisonLoad?: () => void;
  modelSelection?: { ids: string[]; onChange: (ids: string[]) => void };
}

export const BenchmarkPanel = ({ metric, category, onCategoryChange, feed, loading, error, cached, onBack, onRetry, onComparisonLoad, modelSelection }: BenchmarkPanelProps) => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  const isCoding = metric === 'coding';
  const [limit, setLimit] = useState(20);
  const [localSelectedIds, setLocalSelectedIds] = useLocalState<string[]>(SELECTION_KEY, [], parseIds, !modelSelection);
  const selectedIds = modelSelection?.ids ?? localSelectedIds;
  const setSelectedIds = modelSelection?.onChange ?? setLocalSelectedIds;
  const [lists, setLists] = useLocalState<SavedComparison[]>(COMPARISONS_KEY, [], parseComparisons);
  const [listsOpen, setListsOpen] = useState(false);
  const [comparisonRevision, setComparisonRevision] = useState(0);
  const selectedModels = useMemo(() => {
    const available = new Set(feed?.models.map(model => model.id));
    return new Set(selectedIds.filter(id => available.has(id)));
  }, [selectedIds, feed]);
  const setSelectedModels = (ids: ReadonlySet<string>, changedModel?: string) => {
    if (changedModel) {
      const next = new Set(selectedIds);
      if (ids.has(changedModel)) next.add(changedModel);
      else next.delete(changedModel);
      setSelectedIds([...next]);
    } else setSelectedIds([...ids]);
    // A draft belongs to the selection made inside its editor, not a later toolbar selection.
    setComparisonRevision(previous => previous + 1);
  };
  const sourceFeed = feed?.source === 'artificial-analysis' && (isCoding ? feed.metric === 'coding-agent' : feed.metric !== 'coding-agent') ? feed : null;
  const availableModels = useMemo(() => rankBenchmarks(sourceFeed?.models || [], metric, category), [sourceFeed, metric, category]);
  const comparisonModels = useMemo(() => rankBenchmarks(sourceFeed?.models || [], metric), [sourceFeed, metric]);
  const ranked = useMemo(() => availableModels.filter(model => !selectedModels.size || selectedModels.has(model.id)), [availableModels, selectedModels]);
  const rows = selectedModels.size ? ranked : ranked.slice(0, limit);
  const unmeasuredCount = selectedModels.size - comparisonModels.filter(model => selectedModels.has(model.id)).length;
  const scale = benchmarkScale(rows, metric);
  const zero = (0 - scale.min) / (scale.max - scale.min) * 100;
  const format = (number: number) => number.toLocaleString(isTr ? 'tr-TR' : 'en-US', { maximumFractionDigits: 1 });
  const title = isCoding ? (isTr ? 'Kodlama Ajanı Endeksi' : 'Coding Agent Index') : (isTr ? 'Genel Zekâ' : 'Intelligence Index');
  const indexName = isCoding ? 'Coding Agent Index' : 'Intelligence Index';
  const Icon = isCoding ? Code2 : Brain;
  const resetFilters = () => { onCategoryChange?.('all'); setSelectedModels(new Set()); };

  return <div className="rounded-2xl border border-edge/80 bg-surface/95" aria-busy={loading}>
    <div className="border-b border-edge/70 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="relative mb-2 flex items-center gap-2"><Icon className="h-5 w-5 text-accent-ink" /><h2 className="font-heading text-xl font-bold text-foreground">{title}</h2><IndexInfo metric={metric} /></div>
          <p className="max-w-2xl text-xs leading-relaxed text-muted">{isCoding
            ? (isTr ? 'Modellerin kodlama ajanlarıyla yazılım görevlerini tamamlama başarısını karşılaştırın.' : 'Compare how models perform on software tasks with coding agents.')
            : isTr ? 'Akıl yürütme, bilgi ve problem çözme performansını karşılaştırın.' : 'Compare reasoning, knowledge and problem-solving performance.'}</p>
        </div>
        <div className="flex items-center gap-2"><button onClick={onRetry} disabled={loading} aria-label={isTr ? 'Endeks verilerini yenile' : 'Refresh index data'} title={isTr ? 'Verileri yenile' : 'Refresh data'}
          className="rounded-xl border border-edge p-2 text-muted hover:bg-surface-hover hover:text-accent-ink disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /></button>
        <button onClick={onBack} className="inline-flex items-center gap-1.5 rounded-xl border border-edge px-3 py-2 text-xs font-semibold text-muted hover:bg-surface-hover hover:text-accent-ink">
          <ArrowLeft className="h-3.5 w-3.5" />{isTr ? 'Haberlere dön' : 'Back to news'}
        </button></div>
      </div>
    </div>

    {cached && !loading && <p role="status" className="border-b border-edge/60 px-5 py-3 text-xs text-muted">{isTr ? 'Kaydedilmiş son geçerli veriler gösteriliyor.' : 'Showing the last valid saved data.'}</p>}
    {error && !loading && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-edge/60 px-5 py-3 text-xs text-muted">
      <span>{isTr ? 'Endeks verileri yenilenemedi.' : 'Index data could not be refreshed.'}</span>
      <button onClick={onRetry} className="inline-flex items-center gap-1 text-accent-ink"><RefreshCw className="h-3.5 w-3.5" />{isTr ? 'Tekrar dene' : 'Try again'}</button>
    </div>}
    {loading ? <div role="status" className="flex items-center justify-center gap-2 py-20 text-sm text-muted"><Loader2 className="h-5 w-5 animate-spin text-accent-ink" />{isTr ? 'Endeks verileri yükleniyor…' : 'Loading index data…'}</div>
      : !sourceFeed?.models.length ? <div className="px-5 py-16 text-center"><BarChart3 className="mx-auto mb-3 h-9 w-9 text-accent-ink" />
        <h3 className="text-sm font-semibold">{isTr ? 'Henüz endeks verisi bulunmuyor' : 'No index data available yet'}</h3>
        <p className="mt-2 text-xs text-subtle">{isTr ? 'Artificial Analysis verileri hazır olduğunda karşılaştırmalar burada gösterilecek.' : 'Comparisons will appear here once Artificial Analysis data is available.'}</p>
      </div> : <div className="p-4 sm:p-6">
        <div className="mb-5 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <ModelPicker models={availableModels} selected={selectedModels} onChange={setSelectedModels} />
            {selectedModels.size > 0 && <button type="button" onClick={() => setSelectedModels(new Set())}
              aria-label={isTr ? 'Seçilen modelleri temizle' : 'Clear selected models'}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-edge px-3 text-xs font-medium text-muted transition-colors hover:bg-surface-hover hover:text-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink">
              <X className="h-3.5 w-3.5" aria-hidden="true" />{isTr ? 'Seçimi temizle' : 'Clear selection'}
            </button>}
            {onCategoryChange && <FilterSelect value={category} onChange={value => onCategoryChange(value as CategoryId)}
              label={isTr ? 'Endeks şirket filtresi' : 'Index company filter'} menuLabel={isTr ? 'Şirket seç' : 'Choose company'}
              className="shrink-0 [&>button]:h-10 [&>button]:w-full sm:[&>button]:w-auto"
              options={API_CONFIG.CATEGORIES.map(company => ({ value: company.id, label: isTr ? company.nameTr : company.nameEn }))} />}
          </div>
          <div className="relative flex flex-wrap items-center gap-2">
            <div role="group" aria-label={isTr ? 'Gösterilen model sayısı' : 'Number of models shown'} className="inline-flex items-center gap-0.5 rounded-xl bg-surface-hover/60 p-1">
              {[20, 50, 100].map(value => <button key={value} type="button" aria-pressed={!selectedModels.size && limit === value}
                onClick={() => { setLimit(value); setSelectedModels(new Set()); }}
                className={'rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink ' +
                  (!selectedModels.size && limit === value ? 'bg-surface-raised text-foreground shadow-sm' : 'text-subtle hover:text-foreground')}>
                {isTr ? `İlk ${value}` : `Top ${value}`}
              </button>)}
            </div>
            <div className="ml-auto">
              <button type="button" aria-expanded={listsOpen} onClick={() => setListsOpen(previous => !previous)}
                className="inline-flex items-center gap-2 rounded-xl px-2.5 py-2.5 text-xs font-medium text-muted hover:bg-surface-hover hover:text-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink">
                <Bookmark className="h-3.5 w-3.5" />{isTr ? 'Listelerim' : 'My lists'}{lists.length ? ` (${lists.length})` : ''}
              </button>
            </div>
          </div>
        </div>
        {unmeasuredCount > 0 && <p className="mb-4 text-[11px] leading-relaxed text-subtle" role="status">
          {isTr ? `${unmeasuredCount} seçili modelin ${title} puanı bulunmuyor.`
            : `${unmeasuredCount} selected ${unmeasuredCount === 1 ? 'model has' : 'models have'} no ${indexName} score.`}
        </p>}
        {listsOpen && <ComparisonLists key={`${metric}:${comparisonRevision}`} models={sourceFeed.models} selectableModels={comparisonModels} lists={lists}
          onSave={list => setLists(previous => [...previous, list])} onDelete={id => setLists(previous => previous.filter(list => list.id !== id))}
          onLoad={ids => { setSelectedIds(ids); onCategoryChange?.('all'); onComparisonLoad?.(); }} />}
        {comparisonModels.length > 0 && <ComparisonSummary models={rows} selectedCount={selectedModels.size} metric={metric} />}
        {rows.length ? <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-t border-edge/60 pt-4 text-[11px] text-subtle">
            <p role="status" aria-live="polite" aria-atomic="true">{isTr ? `${ranked.length} modelden ${rows.length} tanesi gösteriliyor` : `Showing ${rows.length} of ${ranked.length} models`}</p>
            {(category !== 'all' || selectedModels.size > 0) && <button type="button" onClick={resetFilters} className="rounded px-1 py-1 text-accent-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink">{isTr ? 'Filtreleri sıfırla' : 'Reset filters'}</button>}
          </div>
          <div aria-hidden="true" className="mb-2 flex justify-between gap-3 px-2 text-[10px] text-subtle sm:grid sm:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)_3.5rem]">
            <span>Model</span>
            <div className="hidden justify-between sm:flex">{[0, 1, 2, 3, 4].map(tick => <span key={tick}>{format(scale.min + (scale.max - scale.min) * tick / 4)}</span>)}</div>
            <span className="text-right">{isTr ? 'Puan' : 'Score'}</span>
          </div>
          <ol className="space-y-1" aria-label={title}>
            {rows.map(model => {
              const score = model[metric]!;
              const end = (score - scale.min) / (scale.max - scale.min) * 100;
              return <li key={model.id} className="grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-x-4 gap-y-2 rounded-xl px-2 py-3 hover:bg-surface-raised/80 sm:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)_3.5rem]">
                <div className="flex min-w-0 items-center gap-2"><CompanyLogo company={model.company} size={18} />
                  {isCoding && model.sourceUrl ? <a href={model.sourceUrl} target="_blank" rel="noopener noreferrer" className="min-w-0 rounded hover:underline" title={model.agent}>
                    <BenchmarkModelName name={model.name} />
                  </a> : <BenchmarkModelName name={model.name} />}
                </div>
                <div aria-hidden="true" className="relative col-span-2 row-start-2 h-2.5 overflow-hidden rounded-full bg-surface-hover/70 sm:col-span-1 sm:row-start-auto">
                  <div className="absolute inset-y-0 w-px bg-edge" style={{ left: `${zero}%` }} />
                  <div className="absolute inset-y-0 rounded-full bg-accent" style={{ left: `${Math.min(zero, end)}%`, width: `${Math.abs(end - zero)}%`, backgroundImage: 'linear-gradient(90deg, rgb(var(--accent-strong)), rgb(var(--accent)))' }} />
                </div>
                <span className="col-start-2 row-start-1 text-right font-mono text-xs font-semibold tabular-nums text-accent-ink sm:col-start-auto sm:row-start-auto">{format(score)}</span>
              </li>;
            })}
          </ol>
        </> : comparisonModels.length === 0 ? <div className="py-12 text-center">
          <BarChart3 className="mx-auto mb-3 h-7 w-7 text-subtle" />
          <p role="status" aria-live="polite" className="text-sm font-medium text-muted">{isTr ? 'Kaynak bu endeks için puan yayımlamıyor.' : 'The source has no scores for this index.'}</p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-subtle">{isTr ? 'Kaynak veri setinde bu endeks için ölçülmüş puan bulunmuyor. Kaynak verileri yenilendiğinde puanlar burada gösterilecek.'
            : 'The source dataset contains no measured scores for this index. Scores will appear here when the source publishes them.'}</p>
          <a href="https://artificialanalysis.ai/data-api/docs#intelligence-index-versioning" target="_blank" rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2 rounded-xl border border-accent-ink/35 bg-accent-soft px-4 py-2.5 text-xs font-semibold text-accent-ink hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink">
            {isTr ? 'Kaynak kapsamını incele' : 'Check source coverage'}<ExternalLink className="h-3 w-3" />
          </a>
        </div> : <div className="py-12 text-center">
          <BarChart3 className="mx-auto mb-3 h-7 w-7 text-subtle" />
          <p role="status" aria-live="polite" className="text-sm font-medium text-muted">{isTr ? 'Eşleşen model bulunamadı.' : 'No matching models.'}</p>
          <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-subtle">{selectedModels.size
            ? (isTr ? 'Seçtiğiniz modellerin bu şirket filtresinde ölçülmüş puanı yok.' : 'Your selected models have no measured scores matching this company filter.')
            : (isTr ? 'Model seçimini veya şirket filtresini değiştirin. Yalnız bu endekste puanı olan modeller listelenir.' : 'Change your model selection or company filter. Only models scored in this index are listed.')}</p>
          <button type="button" onClick={resetFilters}
            className="mt-4 rounded-xl border border-edge px-4 py-2 text-xs font-semibold text-accent-ink hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink">
            {isTr ? 'Filtreleri sıfırla' : 'Reset filters'}
          </button>
        </div>}
      </div>}
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-edge/60 px-5 py-4 text-[11px] text-subtle sm:px-6">
      <a href={sourceFeed?.sourceUrl || BENCHMARK_SOURCE} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-muted hover:text-accent-ink hover:underline">Artificial Analysis<ExternalLink className="h-3 w-3" /></a>
      {sourceFeed?.indexVersion != null && <span>{indexName} v{sourceFeed.indexVersion}</span>}
      {sourceFeed?.updatedAt && <span className="sm:ml-auto">{isCoding ? (isTr ? 'Son kontrol: ' : 'Last verified: ') : (isTr ? 'Veri güncellemesi: ' : 'Data updated: ')}{formatDate(sourceFeed.updatedAt, language)}</span>}
    </div>
  </div>;
};
