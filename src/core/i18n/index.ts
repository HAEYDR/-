import type { Direction, Locale } from '../../types/app';
import { ar } from './locales/ar';
import { en } from './locales/en';
import type { TranslationDictionary } from './types';

export const DICTIONARIES: Record<Locale, TranslationDictionary> = {
  ar,
  en,
};

export function getDirection(locale: Locale): Direction {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

export function getDictionary(locale: Locale): TranslationDictionary {
  return DICTIONARIES[locale] ?? DICTIONARIES.ar;
}

export function flattenKeys(obj: object, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...flattenKeys(value, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

export type { TranslationDictionary };
