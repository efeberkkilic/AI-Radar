import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, Info } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { BenchmarkMetric } from '../../types/benchmark';

export const IndexInfo = ({ metric = 'intelligence' }: { metric?: BenchmarkMetric }) => {
  const { language } = useLanguage(); const isTr = language === 'tr';
  const isCoding = metric === 'coding';
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    let pointerStartedInside = false;
    const outsidePointer = (event: PointerEvent) => {
      pointerStartedInside = Boolean(root.current?.contains(event.target as Node));
      if (!pointerStartedInside) setOpen(false);
    };
    const endPointer = () => { pointerStartedInside = false; };
    const outsideFocus = (event: FocusEvent) => {
      // Selecting non-interactive text may focus the document body. Keep the
      // note mounted throughout that gesture without cancelling native selection.
      if (!pointerStartedInside && !root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outsidePointer, true);
    document.addEventListener('pointerup', endPointer, true);
    document.addEventListener('pointercancel', endPointer, true);
    document.addEventListener('focusin', outsideFocus);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outsidePointer, true);
      document.removeEventListener('pointerup', endPointer, true);
      document.removeEventListener('pointercancel', endPointer, true);
      document.removeEventListener('focusin', outsideFocus);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return <div ref={root} className="static">
    <button type="button" ref={trigger} aria-expanded={open} aria-controls={open ? id : undefined} aria-label={isTr ? 'Bu endeks neyi ölçüyor?' : 'What does this index measure?'}
      onClick={() => setOpen(previous => !previous)} className="flex h-7 w-7 items-center justify-center rounded-lg text-subtle hover:bg-accent-soft hover:text-accent-ink"><Info className="h-4 w-4" /></button>
    {open && <div id={id} role="note" tabIndex={-1} className="absolute left-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-3rem)] select-text rounded-2xl border border-edge bg-surface-raised p-4 text-xs leading-relaxed text-muted shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink">
      <p className="mb-2 font-semibold text-foreground">{isCoding ? 'Coding Agent Index' : 'Intelligence Index'}</p>
      <p>{isCoding
        ? (isTr ? 'Yazılım geliştirme, hata düzeltme, terminal kullanımı ve kod tabanını anlama gibi alanlardaki değerlendirmeleri bir araya getirir. Modelin bir kodlama ajanıyla görevleri ne kadar başarıyla tamamladığını ölçer.'
          : 'Combines evaluations of software development, debugging, terminal use and understanding codebases. Measures how successfully a model completes tasks with a coding agent.')
        : isTr ? 'Akıl yürütme, bilgi, matematik ve programlama gibi alanlardaki değerlendirmeleri bir araya getirir. Ağırlıklı olarak İngilizce ve metin tabanlıdır; her kullanım senaryosundaki başarıyı garanti etmez.'
          : 'Combines evaluations of reasoning, knowledge, mathematics and programming. It is primarily English and text based; it does not guarantee performance in every use case.'}</p>
      <p className="mt-2">{isTr ? 'Yüksek puan daha iyi benchmark performansını gösterir. Model varyantları farklı ayarlarla ölçülebilir.'
        : 'Higher scores indicate stronger benchmark performance. Model variants may use different settings.'}</p>
      <a href={isCoding ? 'https://artificialanalysis.ai/methodology/coding-agents-benchmarking' : 'https://artificialanalysis.ai/methodology/intelligence-benchmarking'} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 font-semibold text-accent-ink hover:underline">
        {isTr ? 'Ölçüm yöntemini incele' : 'Read the methodology'}<ExternalLink className="h-3 w-3" />
      </a>
    </div>}
  </div>;
};
