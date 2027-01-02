// Kiểu dữ liệu dùng chung cho hạ tầng i18n.
export type Locale = 'vi' | 'en';

export type TranslationDict = Record<string, string>;

/** Gói từ điển cho một nhóm màn hình: giá trị tiếng Việt (mặc định) + tiếng Anh. */
export interface LocaleBundle {
  vi: TranslationDict;
  en: TranslationDict;
}

export type TranslateVars = Record<string, string | number>;

export interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  /** Dịch theo khóa; hỗ trợ nội suy {ten_bien}. */
  t: (key: string, vars?: TranslateVars) => string;
}
