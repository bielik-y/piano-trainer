/**
 * Шрифт Onest внутри бандла нот. У iframe (и WebView) свой документ: шрифты страницы приложения сюда не
 * наследуются, и без этого подписи «Такт N» в колонке и номера тактов на ленте рисовались системным шрифтом.
 * Нужны только 600 (номера на ленте) и 700 (подписи строк), кириллица и латиница. Сборка (vite-plugin-singlefile)
 * встраивает файлы в index.html — бандл по-прежнему работает офлайн.
 */
import cyrillic600 from '@fontsource/onest/files/onest-cyrillic-600-normal.woff2?url';
import cyrillic700 from '@fontsource/onest/files/onest-cyrillic-700-normal.woff2?url';
import latin600 from '@fontsource/onest/files/onest-latin-600-normal.woff2?url';
import latin700 from '@fontsource/onest/files/onest-latin-700-normal.woff2?url';

/** Диапазоны символов наборов — как в @fontsource/onest (600.css, 700.css). */
const CYRILLIC = 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116';
const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';

const FACES: [url: string, weight: string, unicodeRange: string][] = [
  [cyrillic600, '600', CYRILLIC],
  [cyrillic700, '700', CYRILLIC],
  [latin600, '600', LATIN],
  [latin700, '700', LATIN],
];

/** Регистрирует начертания в документе; текст, нарисованный раньше, перерисуется сам, когда шрифт загрузится. */
export function installFonts(): void {
  if (typeof FontFace !== 'function') return;
  for (const [url, weight, unicodeRange] of FACES) {
    document.fonts.add(new FontFace('Onest', `url(${url}) format('woff2')`, { weight, unicodeRange, display: 'swap' }));
  }
}
