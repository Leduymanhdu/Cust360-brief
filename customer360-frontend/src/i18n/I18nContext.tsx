import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { DEFAULT_LOCALE, translate } from './dictionaries';
import type { I18nContextValue, Locale, TranslateVars } from './types';

export const LOCALE_STORAGE_KEY = 'customer360.locale';

/**
 * Giá trị mặc định dùng tiếng Việt để các component render ngoài Provider
 * (ví dụ trong unit test) vẫn hiển thị đúng nhãn mặc định.
 */
const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: (key: string, vars?: TranslateVars) => translate(DEFAULT_LOCALE, key, vars),
});

function readStoredLocale(): Locale {
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored === 'vi' || stored === 'en') return stored;
  } catch {
    /* localStorage có thể không khả dụng (SSR/test). */
  }
  return DEFAULT_LOCALE;
}

export interface I18nProviderProps {
  children: ReactNode;
  initialLocale?: Locale;
}

export function I18nProvider({ children, initialLocale }: I18nProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(() => initialLocale ?? readStoredLocale());

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      /* Bỏ qua nếu không lưu được. */
    }
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key: string, vars?: TranslateVars) => translate(locale, key, vars),
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Truy cập ngôn ngữ hiện tại và hàm dịch. Mặc định tiếng Việt khi không có Provider. */
export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
