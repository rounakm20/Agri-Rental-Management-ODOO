import { toggleLang, useAppLang } from '../../lib/lang.js';
import { OP_TEXT } from './text.js';

export function useOpLang() {
  const lang = useAppLang();
  return { lang, t: OP_TEXT[lang], toggleLang };
}
