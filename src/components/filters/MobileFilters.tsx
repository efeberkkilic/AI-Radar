import { ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const MobileFilters = ({ children, activeCount, resultsCount, onClear }: { children: ReactNode; activeCount: number; resultsCount: number; onClear: () => void }) => {
  const { language } = useLanguage(); const isTr = language === 'tr';
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null), panelRef = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; closeRef.current?.focus();
    const keys = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
      if (event.key === 'Tab') {
        const controls = panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href], [tabindex="0"]');
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    const media = window.matchMedia('(min-width: 640px)');
    const desktop = () => { if (media.matches) setOpen(false); };
    document.addEventListener('keydown', keys); media.addEventListener?.('change', desktop); desktop();
    return () => {
      document.removeEventListener('keydown', keys); media.removeEventListener?.('change', desktop);
      document.body.style.overflow = previousOverflow; previousFocus?.focus();
    };
  }, [open]);
  return <div className="sm:hidden">
    <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={isTr ? 'Haber filtrelerini aç' : 'Open news filters'} onClick={() => setOpen(true)}
      className="flex w-full items-center gap-2 rounded-xl border border-edge bg-surface/90 px-3 py-3 text-xs font-semibold text-muted hover:bg-surface-hover hover:text-accent-ink">
      <SlidersHorizontal className="h-4 w-4 text-accent-ink" />{isTr ? 'Filtrele' : 'Filter'}
      {activeCount > 0 && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] text-accent-ink">{activeCount}</span>}
      <span className="ml-auto text-[11px] font-normal text-subtle">{resultsCount} {isTr ? 'sonuç' : 'results'}</span><ChevronRight className="h-3.5 w-3.5" />
    </button>
    {open && <div className="fixed inset-0 z-[60] flex items-end">
      <div className="absolute inset-0 bg-canvas/75 backdrop-blur-sm" aria-hidden="true" onClick={() => setOpen(false)} />
      <div ref={panelRef} id={id} role="dialog" aria-modal="true" aria-labelledby={id + '-title'} className="relative flex max-h-[85dvh] w-full flex-col rounded-t-3xl border border-edge bg-surface-raised shadow-2xl">
        <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-edge" />
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-edge/60 px-5 py-4">
          <h2 id={id + '-title'} className="font-heading text-lg font-semibold">{isTr ? 'Haber filtreleri' : 'News filters'}</h2>
          <button ref={closeRef} type="button" aria-label={isTr ? 'Filtre panelini kapat' : 'Close filter panel'} onClick={() => setOpen(false)} className="rounded-lg p-2 text-muted hover:bg-surface-hover"><X className="h-5 w-5" /></button>
        </header>
        <div className="min-h-0 space-y-6 overflow-y-auto overscroll-contain p-5">{children}</div>
        <footer className="flex shrink-0 items-center gap-3 border-t border-edge/60 px-5 pt-4 [padding-bottom:max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClear} className="rounded-xl border border-edge px-3 py-2.5 text-xs font-semibold text-muted hover:bg-surface-hover">{isTr ? 'Temizle' : 'Clear'}</button>
          <button type="button" onClick={() => setOpen(false)} className="min-w-0 flex-1 rounded-xl bg-accent px-3 py-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent-strong">{isTr ? `${resultsCount} sonucu göster` : `Show ${resultsCount} results`}</button>
        </footer>
      </div>
    </div>}
  </div>;
};
