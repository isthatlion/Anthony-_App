/**
 * Turns a web page into lines of text for the schedule reader, the way it reads a bulletin page:
 * one line per paragraph, list item, heading or table row (table cells kept on one line, two
 * spaces apart). Menus, headers, footers, scripts and styles are left out: a site menu lists
 * "Reconciliation", "Mass" and "Adoration" on every page, which isn't a schedule.
 */

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘',
  ldquo: '“', rdquo: '”', hellip: '…', middot: '·', bull: '•', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç',
};

function decode(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m);
}

const BLOCK = 'p|div|li|tr|h[1-6]|section|article|table|thead|tbody|ul|ol|dl|dt|dd|blockquote|pre|address|figure|figcaption|main|aside|form|fieldset|legend|label|option';

export function htmlLines(html: string): string[] {
  const text = html
    // Things that are never content.
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|head|nav|header|footer|select|button)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    // Line breaks between blocks; cells side by side.
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(new RegExp(`<\\/?(?:${BLOCK})\\b[^>]*>`, 'gi'), '\n')
    .replace(/<\/t[dh]\s*>/gi, '  ')
    .replace(/<[^>]+>/g, ' ');
  return decode(text)
    .split('\n')
    .map((l) => l.replace(/[ \t  ​]+/g, (m) => (m.length > 1 && /\s{2}/.test(m) ? '  ' : ' ')).trim())
    .filter(Boolean);
}
