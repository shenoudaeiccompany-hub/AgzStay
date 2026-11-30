import { createContext, useContext } from 'react';

export type AppLanguage = 'ar' | 'en';

export interface LanguageContextValue {
  lang: AppLanguage;
  isRtl: boolean;
  setLang: (lang: AppLanguage) => void;
  toggleLang: () => void;
}

export const LanguageContext = createContext<LanguageContextValue>({
  lang: 'ar',
  isRtl: true,
  setLang: () => {},
  toggleLang: () => {},
});

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
