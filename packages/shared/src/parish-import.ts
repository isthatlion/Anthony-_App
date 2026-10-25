/**
 * Reading a list of parishes for the admin "Import parishes" page: text pasted from a diocese's
 * "Find a parish" page, or a spreadsheet saved as CSV. Picks out each parish's name, address,
 * city, province, postal code, phone, email and website. Mass times are not read here.
 */

export interface ParishCandidate {
  name: string;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  phone: string;
  email: string;
  website: string;
  lat: number | null;
  lng: number | null;
  /** The text it was read from, to check against. */
  source: string;
}

const PROVINCES: Record<string, string> = {
  'british columbia': 'BC', alberta: 'AB', saskatchewan: 'SK', manitoba: 'MB', ontario: 'ON', quebec: 'QC', québec: 'QC',
  'new brunswick': 'NB', 'nouveau-brunswick': 'NB', 'nova scotia': 'NS', 'prince edward island': 'PE', newfoundland: 'NL',
  'newfoundland and labrador': 'NL', yukon: 'YT', 'northwest territories': 'NT', nunavut: 'NU',
};
const PROVINCE_CODES = ['BC', 'AB', 'SK', 'MB', 'ON', 'QC', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU'];

/** Time zone for a parish in a province (the main one: a few border areas differ). */
export const PROVINCE_TIMEZONES: Record<string, string> = {
  BC: 'America/Vancouver', AB: 'America/Edmonton', NT: 'America/Edmonton', YT: 'America/Whitehorse', NU: 'America/Iqaluit',
  SK: 'America/Regina', MB: 'America/Winnipeg', ON: 'America/Toronto', QC: 'America/Toronto', NB: 'America/Moncton',
  NS: 'America/Halifax', PE: 'America/Halifax', NL: 'America/St_Johns',
};

const POSTAL = /\b([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z])\s?(\d[ABCEGHJ-NPRSTV-Z]\d)\b/i;
const PHONE = /(?:\+?1[\s.-]?)?\(?(\d{3})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})(?:\s*(?:ext\.?|x)\s*\d+)?/i;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s,;<>"')]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:ca|com|org|net|church|catholic)(?:\/[^\s,;<>"')]*)?\b/i;
const STREET = /^\s*\d+[a-z]?(?:-\d+)?\s+\S+|\b(street|st\.?|avenue|ave\.?|road|rd\.?|drive|dr\.?|boulevard|blvd\.?|crescent|cres\.?|lane|way|court|highway|hwy|rue|chemin|rang|route|line|concession|sideroad|parkway|place|square|terrace)\b/i;
const CHURCHY = /\b(parish|church|mission|chapel|cathedral|basilica|shrine|paroisse|[ée]glise|chapelle|community|chaplaincy|parafia|igreja|parroquia|chiesa)\b/i;
const SAINTLY = /^(st|ste|sts|saint|sainte|san|santa|s[aã]o|our lady|notre[- ]dame|holy|blessed|sacred|immaculate|precious|christ|corpus christi|good shepherd|prince of peace|queen of|mary|annunciation|assumption|nativity|resurrection|transfiguration|epiphany|ascension|visitation|presentation)\b/i;
const LABEL = /^(address|adresse|tel(ephone)?|t[ée]l[ée]phone|phone|fax|email|e-mail|courriel|web(site)?|site web|url|pastor|cur[ée]|priest|office|bureau|mass(es)?|messes?|hours?)\s*[:.-]?\s*/i;

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

export function phoneOf(s: string): string {
  if (/\bfax\b/i.test(s) && !/\b(tel|phone|t[ée]l)/i.test(s)) return '';
  const m = PHONE.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

export function websiteOf(s: string): string {
  const withoutEmails = s.replace(new RegExp(EMAIL.source, 'g'), ' ');
  const m = URL_RE.exec(withoutEmails);
  if (!m) return '';
  const u = m[0].replace(/[.)]+$/, '');
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

/** "Toronto, ON M5B 1X5", "Mississauga, Ontario L4X 2G6", "Montréal (Québec) H2X 1Z3". */
export function cityLine(s: string): { city: string; province: string; postalCode: string } | null {
  const postal = POSTAL.exec(s);
  let province = '';
  let rest = s;
  for (const [name, code] of Object.entries(PROVINCES)) {
    const re = new RegExp(`[,(\\s]+\\(?${name}\\)?(?=[\\s,)]|$)`, 'i');
    if (re.test(rest)) {
      province = code;
      rest = rest.replace(re, ' ');
      break;
    }
  }
  if (!province) {
    const m = new RegExp(`[,\\s]+(${PROVINCE_CODES.join('|')})\\b`).exec(rest);
    if (m) {
      province = m[1]!;
      rest = rest.slice(0, m.index) + rest.slice(m.index + m[0].length);
    }
  }
  if (!postal && !province) return null;
  if (postal) rest = rest.replace(postal[0], ' ');
  const city = clean(rest.replace(/[,()]/g, ' '));
  return { city, province, postalCode: postal ? `${postal[1]!.toUpperCase()} ${postal[2]!.toUpperCase()}` : '' };
}

function looksLikeName(line: string): boolean {
  const l = line.trim();
  if (!l || l.length > 90 || /\d{3}/.test(l) || EMAIL.test(l) || /https?:|www\./i.test(l)) return false;
  return CHURCHY.test(l) || SAINTLY.test(l);
}

/** One parish from its lines: the first name-like line is its name, the rest are sorted out by what they look like. */
function fromLines(lines: string[]): ParishCandidate | null {
  const c: ParishCandidate = { name: '', address: '', city: '', province: '', postalCode: '', phone: '', email: '', website: '', lat: null, lng: null, source: lines.join('\n') };
  for (const raw of lines) {
    const line = clean(raw);
    if (!line) continue;
    const bare = line.replace(LABEL, '');
    if (!c.name && looksLikeName(line)) {
      c.name = line.replace(/\s*[-–—|]\s*$/, '');
      continue;
    }
    if (!c.email) c.email = EMAIL.exec(line)?.[0] ?? '';
    if (!c.website) c.website = websiteOf(line);
    if (!c.phone) c.phone = phoneOf(line);
    const place = cityLine(bare);
    if (place && !c.city) {
      // "65 Bond Street, Toronto, ON M5B 1X5" on one line: the street part is the address.
      const parts = bare.split(',');
      if (!c.address && parts.length > 2 && STREET.test(parts[0]!)) {
        c.address = clean(parts[0]!);
        Object.assign(c, cityLine(parts.slice(1).join(',')) ?? place);
      } else Object.assign(c, place);
      continue;
    }
    if (!c.address && STREET.test(bare) && !PHONE.test(bare) && !EMAIL.test(bare) && !/^https?:|www\./i.test(bare)) {
      c.address = bare.replace(/,\s*$/, '');
    }
  }
  if (!c.name) c.name = clean(lines.find((l) => clean(l) && !PHONE.test(l) && !EMAIL.test(l)) ?? '');
  return c.name && (c.address || c.city || c.phone || c.website) ? c : null;
}

/**
 * Text pasted from a directory page. Parishes are usually separated by blank lines; when they
 * aren't, a new parish starts at each line that looks like a parish name.
 */
export function parsePastedList(text: string): ParishCandidate[] {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: string[][] = [];
  let block: string[] = [];
  const hasBlankLines = lines.filter((l) => !l.trim()).length >= 2;
  for (const line of lines) {
    if (!line.trim()) {
      if (block.length) blocks.push(block);
      block = [];
      continue;
    }
    // Without blank lines between parishes, a name line starts the next one (once this one has an address).
    if (!hasBlankLines && block.length && looksLikeName(line) && block.some((l) => STREET.test(l) || POSTAL.test(l) || PHONE.test(l))) {
      blocks.push(block);
      block = [];
    }
    block.push(line);
  }
  if (block.length) blocks.push(block);
  return blocks.map(fromLines).filter((c): c is ParishCandidate => !!c);
}

// --- Spreadsheets (CSV) -----------------------------------------------------------------------

/** Rows of a CSV file (quotes, commas and line breaks inside quotes handled). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const sep = (text.split('\n')[0]!.match(/;/g)?.length ?? 0) > (text.split('\n')[0]!.match(/,/g)?.length ?? 0) ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export type Field = keyof Omit<ParishCandidate, 'source'> | 'fullAddress' | 'skip';

export const FIELD_LABELS: Record<Field, string> = {
  name: 'Parish name', address: 'Street address', city: 'City', province: 'Province', postalCode: 'Postal code',
  phone: 'Phone', email: 'Email', website: 'Website', lat: 'Latitude', lng: 'Longitude',
  fullAddress: 'Full address (street, city, province, postal code)', skip: 'Leave out',
};

/** Which field each column probably is, from its heading. */
export function guessColumns(headers: string[]): Field[] {
  const used = new Set<Field>();
  return headers.map((h) => {
    const x = h.toLowerCase().trim();
    const pick = (f: Field): Field => (used.has(f) ? 'skip' : (used.add(f), f));
    if (/^(lat|latitude)$/.test(x)) return pick('lat');
    if (/^(lng|lon|long|longitude)$/.test(x)) return pick('lng');
    if (/postal|zip|code postal/.test(x)) return pick('postalCode');
    if (/prov|state|r[ée]gion/.test(x)) return pick('province');
    if (/e-?mail|courriel/.test(x)) return pick('email');
    if (/web|url|site/.test(x)) return pick('website');
    if (/phone|t[ée]l/.test(x)) return pick('phone');
    if (/city|town|municipal|ville|localit/.test(x)) return pick('city');
    if (/full address|complete address|adresse compl/.test(x)) return pick('fullAddress');
    if (/address|street|adresse|rue/.test(x)) return pick('address');
    if (/name|parish|church|nom|paroisse/.test(x)) return pick('name');
    return 'skip';
  });
}

/** Parishes from spreadsheet rows (the first row is the headings), with the chosen meaning of each column. */
export function candidatesFromRows(rows: string[][], columns: Field[]): ParishCandidate[] {
  const out: ParishCandidate[] = [];
  for (const r of rows.slice(1)) {
    const c: ParishCandidate = { name: '', address: '', city: '', province: '', postalCode: '', phone: '', email: '', website: '', lat: null, lng: null, source: r.join(' | ') };
    columns.forEach((f, i) => {
      const v = clean(r[i] ?? '');
      if (!v || f === 'skip') return;
      if (f === 'lat' || f === 'lng') {
        const n = Number(v);
        if (Number.isFinite(n)) c[f] = n;
      } else if (f === 'fullAddress') {
        const parts = v.split(',');
        c.address = c.address || clean(parts[0]!);
        Object.assign(c, cityLine(parts.slice(1).join(',')) ?? {});
      } else if (f === 'phone') c.phone = phoneOf(v) || v;
      else if (f === 'website') c.website = websiteOf(v) || v;
      else if (f === 'province') c.province = PROVINCES[v.toLowerCase()] ?? v.toUpperCase().slice(0, 2);
      else if (f === 'postalCode') c.postalCode = v.toUpperCase();
      else c[f] = v;
    });
    if (c.name) out.push(c);
  }
  return out;
}

// --- Already in Anthony? -------------------------------------------------------------------------

const NOISE = new Set(['st', 'ste', 'sts', 'saint', 'sainte', 'parish', 'paroisse', 'church', 'eglise', 'the', 'of', 'catholic', 'roman', 'and', 'de', 'la', 'le', 'du', 'des', 'mission', 'chapel']);

export function nameWords(s: string): string[] {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/'s\b/g, '')
    .split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !NOISE.has(w));
}

/** Same parish? Same identifying words, and the same town or within a kilometre. */
export function sameParish(
  a: { name: string; city: string; lat: number | null; lng: number | null },
  b: { name: string; city: string; lat: number | null; lng: number | null },
): boolean {
  const wa = nameWords(a.name);
  const wb = nameWords(b.name);
  if (!wa.length || !wb.length) return false;
  const shared = wa.filter((w) => wb.includes(w)).length;
  if (shared / Math.max(wa.length, wb.length) < 0.6) return false;
  if (a.lat != null && a.lng != null && b.lat != null && b.lng != null) {
    const km = Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 111 * Math.cos((a.lat * Math.PI) / 180));
    if (km < 1) return true;
  }
  return !!a.city && a.city.toLowerCase() === b.city.toLowerCase();
}
