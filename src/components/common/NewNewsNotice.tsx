import { ArrowUp, ArrowUpRight, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';

export const NewNewsNotice = ({ count, loading = false, onShow }: { count: number; loading?: boolean; onShow: () => void }) => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  const slotRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(false);
  const [height, setHeight] = useState<number>();
  const visible = count > 0;
  useEffect(() => {
    if (!visible) { setAtBottom(false); return; }
    const slot = slotRef.current, notice = noticeRef.current;
    if (!slot || !notice || typeof IntersectionObserver === 'undefined') return;
    const measure = () => setHeight(notice.getBoundingClientRect().height);
    measure();
    // Watch the original slot, so returning to the controls restores inline placement.
    const observer = new IntersectionObserver(([entry]) => {
      setAtBottom(entry.boundingClientRect.top < 96);
    }, { rootMargin: '-96px 0px 0px 0px', threshold: [0, 1] });
    observer.observe(slot);
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    resize?.observe(notice);
    return () => { observer.disconnect(); resize?.disconnect(); };
  }, [visible]);
  if (!visible) return null;
  return <div ref={slotRef} style={{ minHeight: height }} className="pointer-events-none relative z-20 mb-3 flex justify-center" data-news-notice>
    <div ref={noticeRef} data-news-notice-content className={'pointer-events-auto inline-flex items-center gap-3 rounded-2xl border border-accent-ink/40 bg-surface-raised/95 py-2 pl-2 pr-2 shadow-lg shadow-canvas/30 backdrop-blur-sm ' +
      (atBottom ? 'fixed bottom-6 left-1/2 z-30 max-w-[calc(100vw-2rem)] -translate-x-1/2' : 'relative max-w-full')}>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">{loading
        ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        : <ArrowUp className="h-4 w-4" aria-hidden="true" />}</span>
      <span role="status" aria-live="polite" className="text-sm font-semibold text-foreground">{loading
        ? (isTr ? 'Şu anda yeni haberler çekiliyor…' : 'Fetching new announcements…')
        : isTr ? `${count} yeni haber var` : `${count} new ${count === 1 ? 'announcement' : 'announcements'}`}</span>
      {!loading && <button type="button" onClick={onShow} aria-label={isTr ? `${count} yeni haberi göster` : `Show ${count} new announcements`}
        className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-strong">
        {isTr ? 'Göster' : 'Show'}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>}
    </div>
  </div>;
};
