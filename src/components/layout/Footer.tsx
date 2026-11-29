import { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, ExternalLink, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { API_CONFIG } from '../../config/api.config';
import { NEWS_SOURCES } from '../../config/sources';
import { CompanyLogo } from '../common/CompanyLogo';

export const Footer = () => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  const [open, setOpen] = useState(false);
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
      if (event.key !== 'Tab') return;
      const controls = dialogRef.current?.querySelectorAll<HTMLElement>('button, a[href]');
      if (!controls?.length) return;
      const first = controls[0]; const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      triggerRef.current?.focus();
    };
  }, [open]);

  const linkClass = 'inline-flex items-center gap-1 rounded text-xs text-muted hover:text-accent-ink hover:underline';

  return <><footer className="border-t border-edge/60 mt-12 bg-surface/50">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
        <a href="#top" className="flex items-center gap-2 font-heading font-bold text-sm"><img src={import.meta.env.BASE_URL + 'brand/radar.svg'} alt="" width="26" height="26" />AI-Radar</a>
        <p className="text-xs text-subtle">© {new Date().getFullYear()} · <a href="https://efeberk.dev/" target="_blank" rel="noopener noreferrer" className="hover:text-accent-ink">efeberk.dev</a></p>
        </div>
        <button ref={triggerRef} type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
          onClick={() => setOpen(true)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-accent-soft hover:text-accent-ink">
          <BookOpen className="h-3.5 w-3.5" />{isTr ? 'Kaynaklar' : 'Sources'}
        </button>
      </div>
    </div>
  </footer>
    {open && <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div aria-hidden="true" onClick={() => setOpen(false)} className="absolute inset-0 bg-canvas/80 backdrop-blur-sm" />
      <div ref={dialogRef} id={id} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}
        className="relative flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-edge bg-surface-raised shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-edge px-5 py-4 sm:px-6">
          <h2 id={`${id}-title`} className="inline-flex items-center gap-2 font-heading text-lg font-bold"><BookOpen className="h-4 w-4 text-accent-ink" />{isTr ? 'Kaynaklarımız' : 'Our sources'}</h2>
          <button ref={closeRef} type="button" onClick={() => setOpen(false)} aria-label={isTr ? 'Kaynaklar penceresini kapat' : 'Close sources'} className="rounded-lg p-2 text-muted hover:bg-surface-hover hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          <section>
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-accent-ink">{isTr ? 'Haber ve duyuru kaynakları' : 'News and announcements'}</h3>
            <ul className="space-y-3">
              {NEWS_SOURCES.map(source => {
                const company = API_CONFIG.CATEGORIES.find(company => company.id === source.company)!;
                return <li key={source.company} className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
                  <span className="inline-flex shrink-0 items-center gap-2 text-xs font-semibold sm:w-36"><CompanyLogo company={source.company} size={16} />{isTr ? company.nameTr : company.nameEn}</span>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">{source.links.map(link => <a key={link.href} className={linkClass} href={link.href} target="_blank" rel="noopener noreferrer">{isTr ? link.tr : link.en}<ExternalLink className="h-3 w-3 shrink-0" /></a>)}</div>
                </li>;
              })}
            </ul>
          </section>
          <section className="mt-5 border-t border-edge/70 pt-5">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent-ink">{isTr ? 'Çeviri ve metin düzenleme' : 'Translation and text editing'}</h3>
            <a className={linkClass} href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noopener noreferrer">Google Gemini API<ExternalLink className="h-3 w-3" /></a>
          </section>
          <section className="mt-5 border-t border-edge/70 pt-5">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent-ink">{isTr ? 'Grafik ve endeks verileri' : 'Charts and index data'}</h3>
            <a className={linkClass} href="https://artificialanalysis.ai/" target="_blank" rel="noopener noreferrer">Artificial Analysis<ExternalLink className="h-3 w-3" /></a>
            <p className="mt-1.5 text-xs text-subtle">{isTr ? 'Genel Zekâ endeksi API’den alınır.' : 'Intelligence Index scores are retrieved through the API.'}</p>
            <a className={linkClass + ' mt-3'} href="https://artificialanalysis.ai/agents/coding-agents" target="_blank" rel="noopener noreferrer">Coding Agent Index<ExternalLink className="h-3 w-3" /></a>
            <p className="mt-1.5 text-xs text-subtle">{isTr ? 'Kodlama Ajanı Endeksi, resmî karşılaştırma tablolarından elle doğrulanır.' : 'Coding Agent Index scores are manually verified against the official comparison tables.'}</p>
          </section>
        </div>
      </div>
    </div>}
  </>;
};
