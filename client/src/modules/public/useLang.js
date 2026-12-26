import { toggleLang, useAppLang } from '../../lib/lang.js';
import { TEXT } from './text.js';

export function useLang() {
  const lang = useAppLang();
  return { lang, t: TEXT[lang], toggleLang };
}
