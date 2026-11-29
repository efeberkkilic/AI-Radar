import { BenchmarkMetric, BenchmarkModel } from '../../types/benchmark';
import { useLanguage } from '../../context/LanguageContext';
import { BenchmarkModelName } from './BenchmarkModelName';
import { CompanyLogo } from '../common/CompanyLogo';

export const ComparisonSummary = ({ models, selectedCount, metric }: { models: BenchmarkModel[]; selectedCount: number; metric: BenchmarkMetric }) => {
  const { language } = useLanguage(); const isTr = language === 'tr';
  if (selectedCount < 2) return null;
  const ranked = models.filter(model => typeof model[metric] === 'number' && Number.isFinite(model[metric])).sort((a, b) => b[metric]! - a[metric]!);
  const label = isTr ? 'Karşılaştırma özeti' : 'Comparison summary';
  const unit = isTr ? 'puan' : 'points';
  const number = (value: number) => value > 0 && value < 0.01 ? (isTr ? '<0,01' : '<0.01') : value.toLocaleString(isTr ? 'tr-TR' : 'en-US', { maximumFractionDigits: 2 });
  if (ranked.length < 2) return <section aria-label={label} className="mb-5 rounded-xl border border-edge bg-surface-raised p-4 text-xs text-muted">
    {isTr ? 'Karşılaştırma için bu filtrelerde puanı bulunan en az iki model seçin.' : 'Choose at least two models with scores matching these filters to compare.'}
  </section>;
  const leader = ranked[0], top = leader[metric]!, gap = top - ranked[1][metric]!, spread = top - ranked[ranked.length - 1][metric]!;
  const tied = ranked.filter(model => model[metric] === top).length;
  return <section aria-label={label} className="mb-5 rounded-2xl border border-accent-ink/25 bg-accent-soft/35 p-4">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-semibold text-foreground">{label}</h3>
      {ranked.length !== selectedCount && <span className="text-[11px] text-subtle">{isTr ? `${selectedCount} seçimden ${ranked.length} model gösteriliyor` : `Showing ${ranked.length} of ${selectedCount} selected models`}</span>}
    </div>
    <div className={'grid gap-3 ' + (ranked.length > 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
      <div className="rounded-xl bg-surface/70 p-3"><p className="mb-2 text-[11px] text-subtle">{isTr ? 'Bu seçimde en yüksek puan' : 'Highest score in this selection'}</p>
        <div className="flex items-start gap-2"><CompanyLogo company={leader.company} size={18} /><BenchmarkModelName name={leader.name} /><strong className="ml-auto pl-2 font-mono text-sm text-accent-ink">{number(top)}</strong></div>
        {tied > 1 && <p className="mt-2 text-[11px] text-muted">{isTr ? `${tied} model en yüksek puanı paylaşıyor.` : `${tied} models share the highest score.`}</p>}
      </div>
      <div className="rounded-xl bg-surface/70 p-3"><p className="text-[11px] text-subtle">{isTr ? 'İlk iki modelin farkı' : 'Gap between the top two'}</p>
        <p className="mt-2 font-mono text-xl font-semibold text-accent-ink">{number(gap)} <span className="font-sans text-xs font-normal text-muted">{unit}</span></p>
        {gap === 0 && <p className="mt-1 text-[11px] text-muted">{isTr ? 'İlk iki model aynı puanda.' : 'The top two models are tied.'}</p>}
      </div>
      {ranked.length > 2 && <div className="rounded-xl bg-surface/70 p-3"><p className="text-[11px] text-subtle">{isTr ? 'En yüksek–en düşük farkı' : 'Highest–lowest gap'}</p>
        <p className="mt-2 font-mono text-xl font-semibold text-accent-ink">{number(spread)} <span className="font-sans text-xs font-normal text-muted">{unit}</span></p>
      </div>}
    </div>
    <p className="mt-3 text-[11px] text-subtle">{isTr ? 'Farklar endeks puanlarıdır; yüzde değişimi değildir.' : 'Differences are index points, not percentage changes.'}</p>
  </section>;
};
