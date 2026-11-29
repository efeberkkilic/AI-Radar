import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import { BenchmarkFeed } from '../../types/benchmark';
import { useLanguage } from '../../context/LanguageContext';
import { CompanyLogo } from '../common/CompanyLogo';
import { matchesBenchmarkSearch } from '../../../shared/benchmark-schema.mjs';
import { BenchmarkModelName } from './BenchmarkModelName';

interface ModelPickerProps {
  models: BenchmarkFeed['models'];
  selected: ReadonlySet<string>;
  onChange: (selected: Set<string>, changedModel?: string) => void;
}

export const ModelPicker = ({ models, selected, onChange }: ModelPickerProps) => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const options = useMemo(() => models.filter(model => matchesBenchmarkSearch(model, query)), [models, query]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); buttonRef.current?.focus(); }
    };
    const focusOutside = (event: FocusEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    document.addEventListener('focusin', focusOutside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      document.removeEventListener('focusin', focusOutside);
    };
  }, [open]);

  // Handle the whole row directly, including name/variant/icon clicks. Native label
  // forwarding can lose the selection when focus changes before the checkbox click.
  return <div ref={rootRef} className="relative min-w-0 flex-1">
    <button ref={buttonRef} type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      aria-label={isTr ? 'Model seç' : 'Select models'}
      onClick={() => { if (!open) setQuery(''); setOpen(previous => !previous); }}
      className={'flex h-10 w-full items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink ' +
        (open || selected.size ? 'border-accent-ink/70 bg-accent-soft text-accent-ink' : 'border-edge/80 bg-surface/90 text-muted hover:border-accent-ink/70 hover:bg-surface-hover')}>
      <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-accent-ink" />
      <span className="min-w-0 flex-1 truncate text-left">{isTr ? 'Model seç' : 'Select models'}{selected.size ? ` (${selected.size})` : ''}</span>
      <ChevronDown className={'h-3.5 w-3.5 shrink-0 transition-transform motion-reduce:transition-none ' + (open ? 'rotate-180' : '')} />
    </button>
    {open && <div id={id} role="dialog" aria-label={isTr ? 'Karşılaştırılacak modeller' : 'Models to compare'}
      className="absolute left-0 top-full z-30 mt-2 w-full overflow-hidden rounded-2xl border border-edge bg-surface-raised shadow-xl shadow-black/20">
      <div className="border-b border-edge/70 p-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">{isTr ? 'Karşılaştırılacak modeller' : 'Models to compare'}</span>
          <button type="button" disabled={!selected.size} onClick={() => onChange(new Set())}
            className="rounded text-[11px] font-semibold text-accent-ink disabled:opacity-40">{isTr ? 'Seçimi temizle' : 'Clear selection'}</button>
        </div>
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-subtle" />
          <input ref={searchRef} value={query} onChange={event => setQuery(event.target.value)}
            aria-label={isTr ? 'Model seçiminde ara' : 'Search model selection'} placeholder={isTr ? 'Model veya şirket ara…' : 'Search models or companies…'}
            className="w-full rounded-xl border border-edge bg-surface py-2 pl-9 pr-3 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent-ink" />
        </label>
        <p className="mt-2 text-[11px] leading-relaxed text-subtle">{isTr
          ? 'Genel Zekâ puanlarını karşılaştırmak için birden fazla model seçin.'
          : 'Choose multiple models to compare their Intelligence Index scores.'}</p>
      </div>
      <div className="max-h-64 overflow-y-auto overscroll-contain p-1.5">
        {options.map(model => <button key={model.id} type="button" role="checkbox" aria-label={model.name} aria-checked={selected.has(model.id)}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs text-muted hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-ink"
          onClick={() => {
            const next = new Set(selected);
            if (next.has(model.id)) next.delete(model.id); else next.add(model.id);
            onChange(next, model.id);
          }}>
          <span aria-hidden="true" className={'flex h-4 w-4 shrink-0 items-center justify-center rounded border ' +
            (selected.has(model.id) ? 'border-accent bg-accent text-accent-foreground' : 'border-edge bg-surface')}>
            {selected.has(model.id) && <Check className="h-3 w-3" />}
          </span>
          <CompanyLogo company={model.company} size={18} />
          <BenchmarkModelName name={model.name} />
        </button>)}
        {!options.length && <p role="status" className="px-3 py-6 text-center text-xs text-subtle">{isTr ? 'Eşleşen ölçülmüş model bulunamadı.' : 'No matching measured models.'}</p>}
      </div>
    </div>}
  </div>;
};
