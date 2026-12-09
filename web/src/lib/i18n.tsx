import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { EN } from './en';

export type Locale = 'nl' | 'en';
let current: Locale = (localStorage.getItem('rp-locale') as Locale) || (navigator.language?.startsWith('nl') ? 'nl' : 'nl');
export const getLocale = () => current;

/** Dutch is the source language: t('Dutch text', {vars}) -> English via dictionary when locale = en. */
export function translate(s: string, vars?: Record<string, string | number>) {
  let out = current === 'en' ? EN[s] ?? s : s;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
  return out;
}

const Ctx = createContext<{ locale: Locale; setLocale: (l: Locale) => void; t: typeof translate }>({ locale: current, setLocale: () => {}, t: translate });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, set] = useState<Locale>(current);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  const setLocale = (l: Locale) => { current = l; localStorage.setItem('rp-locale', l); set(l); };
  return <Ctx.Provider value={{ locale, setLocale, t: translate }}>{children}</Ctx.Provider>;
}
export const useI18n = () => useContext(Ctx);
export const useT = () => { useContext(Ctx); return translate; };
