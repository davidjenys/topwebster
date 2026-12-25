// „e-shop“ nebo „e-mail“ se nesmí zalomit za spojovníkem. Po sestavení vloží do viditelného textu neviditelný spojovač slov
// (U+2060). Titulků, popisů, strukturovaných dat, kódu a adres se nedotýká.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WJ = '\u2060';
export const joinShort = (text) => text.replace(/[^\s]+/g, (word) => (/[@/]|\.\p{L}/u.test(word) ? word
  : word.replace(/(?<![\p{L}\p{N}-])(\p{L})-(?=\p{L})/gu, `$1${WJ}-${WJ}`).replace(/(?<=\p{L})-(\p{L})(?![\p{L}-])/gu, `${WJ}-${WJ}$1`)));

export const joinHtml = (html) => {
  const at = html.indexOf('<body');
  if (at < 0) return html;
  return html.slice(0, at) + html.slice(at).replace(/<(script|style|pre|code|textarea)\b[\s\S]*?<\/\1>|<[^>]*>|[^<]+/g, (m) => (m[0] === '<' ? m : joinShort(m)));
};

export const keepShortHyphens = () => ({
  name: 'keep-short-hyphens',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const root = fileURLToPath(dir);
      for (const f of await readdir(root, { recursive: true })) {
        if (!f.endsWith('.html')) continue;
        const file = join(root, f);
        const html = await readFile(file, 'utf8');
        const out = joinHtml(html);
        if (out !== html) await writeFile(file, out);
      }
    }
  }
});
