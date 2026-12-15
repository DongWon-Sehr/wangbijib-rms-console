import type { OperatingHour } from './operatingHours';

export const LANGS = ['ko', 'en', 'ja', 'zh'] as const;
export type Lang = (typeof LANGS)[number];
export type I18nText = Partial<Record<Lang, string>>;
export const LANG_LABEL: Record<Lang, string> = { ko: '한국어', en: '영어', ja: '일본어', zh: '중국어' };

/** Same rule as the API's `POST /admin/branches` slug (lowercase words joined by single hyphens, max 50). */
export const SLUG_PATTERN = '[a-z0-9]+(?:-[a-z0-9]+)*';

export type AdminBranch = {
  id: string;
  slug: string;
  nameI18n: { ko: string; en: string; ja?: string; zh?: string };
  descriptionI18n?: I18nText;
  promoTextI18n?: I18nText | null;
  address?: string;
  isNew?: boolean;
  displayOrder?: number;
  bookingMode: string;
  maxPax: number;
  bookingCutoffHours: number;
  modifyCutoffMinutes?: number;
  cancelCutoffMinutes?: number;
  maxAdvanceDays: number;
  holidayUsesSundayHours: boolean;
  googleMapLink: string | null;
  googleMapEmbedUrl: string | null;
  telegramChatId?: string | null;
  operatingHours?: OperatingHour[];
};

/** Trimmed, non-empty `${prefix}.${lang}` form values; a cleared language is left out (the API replaces the whole object). */
export function i18nFromForm(fd: FormData, prefix: string): I18nText {
  const out: I18nText = {};
  for (const lang of LANGS) {
    const v = String(fd.get(`${prefix}.${lang}`) ?? '').trim();
    if (v) out[lang] = v;
  }
  return out;
}
