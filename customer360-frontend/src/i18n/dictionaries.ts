import { adminBundle } from './bundles/admin';
import { authBundle } from './bundles/auth';
import { briefingBundle } from './bundles/briefing';
import { commonBundle } from './bundles/common';
import type { Locale, LocaleBundle, TranslationDict } from './types';

const bundles: LocaleBundle[] = [commonBundle, authBundle, briefingBundle, adminBundle];

/** Từ điển hợp nhất theo ngôn ngữ. Tiếng Việt là mặc định. */
export const dictionaries: Record<Locale, TranslationDict> = {
  vi: Object.assign({}, ...bundles.map((bundle) => bundle.vi)),
  en: Object.assign({}, ...bundles.map((bundle) => bundle.en)),
};

/** Ngôn ngữ mặc định của ứng dụng. */
export const DEFAULT_LOCALE: Locale = 'vi';

/** Nội suy {ten_bien} trong chuỗi dịch. */
export function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match,
  );
}

/** Tra cứu chuỗi dịch với fallback: ngôn ngữ hiện tại -> tiếng Việt -> chính khóa. */
export function translate(
  locale: Locale,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const raw = dictionaries[locale][key] ?? dictionaries[DEFAULT_LOCALE][key] ?? key;
  return interpolate(raw, vars);
}
