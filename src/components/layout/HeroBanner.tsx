import { useLanguage } from '../../context/LanguageContext';
import { Sparkles } from 'lucide-react';
export const HeroBanner = () => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  return <section className="pt-9 pb-5 border-b border-edge/60">
    <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-ink mb-4"><Sparkles className="w-3.5 h-3.5" />{isTr ? 'Son bir ayda yapay zekâda neler değişti?' : 'What changed in AI over the past month?'}</div>
    <h1 className="max-w-3xl font-heading text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight"><span className="text-accent-ink">AI-Radar</span><br />{isTr ? 'Yeni modeller. Sana yansıyan yenilikler.' : 'New models. Updates that matter to you.'}</h1>
    <p className="max-w-2xl text-sm text-muted mt-4 leading-relaxed">{isTr ? 'Kullanabileceğin özellikler, yeni model çıkışları ve günlük deneyimini etkileyen iyileştirmeler. AI şirketlerinin resmî duyurularını takip edin.' : 'Features you can use, new model launches, and improvements to your everyday experience. Follow official announcements from AI companies.'}</p>
  </section>;
};
