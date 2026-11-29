import React, { useEffect, useRef } from 'react';
import { ReleaseItem } from '../../types/release';
import { useLanguage } from '../../context/LanguageContext';
import { formatDate } from '../../utils/dateUtils';
import { UpdateKindBadge } from '../common/UpdateKindBadge';
import { CompanyLogo } from '../common/CompanyLogo';
import { AnnouncementSections } from '../common/AnnouncementSections';
import { X, ExternalLink, Calendar } from 'lucide-react';
import { announcementText } from '../../utils/announcementText';

interface ReleaseDetailModalProps {
  item: ReleaseItem | null;
  onClose: () => void;
}

export const ReleaseDetailModal: React.FC<ReleaseDetailModalProps> = ({ item, onClose }) => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!item) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
      if (event.key === 'Tab') {
        const controls = dialogRef.current?.querySelectorAll<HTMLElement>('button, a[href]');
        if (!controls?.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      if (!previousFocus || previousFocus === document.body || previousFocus.isConnected === false) document.getElementById?.('radar-content')?.focus({ preventScroll: true });
      else previousFocus?.focus();
    };
  }, [item?.id]);

  if (!item) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div onClick={onClose} aria-hidden="true" className="absolute inset-0 bg-canvas/80 backdrop-blur-sm" />
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="release-detail-title" className="relative w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-surface-raised border border-edge shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 p-6 border-b border-edge">
          <div>
            <div className="flex flex-wrap gap-2 items-center mb-3">
              <span className="inline-flex items-center gap-2 text-sm font-semibold"><CompanyLogo company={item.category} size={26} />{item.repoName}</span>
              {item.updateKind && <UpdateKindBadge kind={item.updateKind} />}
            </div>
            <h2 id="release-detail-title" lang={item.sourceOriginal ? item.originalLanguage || 'en' : language} className="font-heading text-xl font-bold leading-snug">{announcementText(item, language).title}</h2>
            <p className="inline-flex gap-1.5 items-center text-xs text-subtle mt-3"><Calendar className="w-3.5 h-3.5" />{formatDate(item.publishedAt, language)}</p>
          </div>
          <button ref={closeRef} onClick={onClose} aria-label={isTr ? 'Detay penceresini kapat' : 'Close announcement details'} className="p-2 rounded-lg hover:bg-surface-hover shrink-0"><X className="w-5 h-5" /></button>
        </div>
        <div className="overflow-y-auto p-6 space-y-5">
          <AnnouncementSections item={item} />
          <p className="text-xs text-subtle">{isTr ? 'Erişim bilgileri duyuru tarihine aittir. Güncel plan, bölge ve dağıtım ayrıntılarını resmî kaynaktan kontrol edebilirsiniz.' : 'Availability reflects the announcement date. Check the official source for current plan, region, and rollout details.'}</p>
        </div>
        <div className="flex flex-wrap justify-between items-center gap-3 p-4 sm:px-6 border-t border-edge">
          <a href={item.htmlUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-accent text-accent-foreground hover:bg-accent-strong">
            {isTr ? 'Resmî Duyuruyu Aç' : 'Read Official Announcement'}<ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button onClick={onClose} className="text-xs font-semibold px-3 py-2 rounded-xl text-muted hover:bg-surface-hover hover:text-accent-ink transition-colors">{isTr ? 'Kapat' : 'Close'}</button>
        </div>
      </div>
    </div>
  );
};
