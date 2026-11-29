import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { Language } from '../types/release';
import { API_CONFIG } from '../config/api.config';

interface LanguageContextType {
  language: Language;
  toggleLanguage: () => void;
  setLanguage: (language: Language) => void;
}
const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within a LanguageProvider');
  return context;
};

export const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('ai-radar_language');
      return saved === 'tr' || saved === 'en' ? saved : API_CONFIG.DEFAULT_LANGUAGE;
    } catch { return API_CONFIG.DEFAULT_LANGUAGE; }
  });
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = language === 'tr' ? 'AI-Radar | Model ve Ürün Haberleri' : 'AI-Radar | AI Models & Product Updates';
    document.querySelector('meta[name="description"]')?.setAttribute('content', language === 'tr'
      ? 'Son bir ayın yeni AI modellerini, ürün özelliklerini ve kullanıcıya yansıyan iyileştirmelerini resmî duyurulardan takip edin.'
      : 'Follow the past month of new AI models, product features, and user-facing improvements from official announcements.');
    try { localStorage.setItem('ai-radar_language', language); } catch { /* Session-only preference. */ }
  }, [language]);
  return <LanguageContext.Provider value={{ language, setLanguage, toggleLanguage: () => setLanguage(previous => previous === 'tr' ? 'en' : 'tr') }}>{children}</LanguageContext.Provider>;
};
