/**
 * Polite HTTP fetching for directory indexing and the weekly source pipeline: identifies itself,
 * waits between requests to the same site, and honours robots.txt (a missing or non-text robots.txt allows crawling, per RFC 9309).
 */
export const USER_AGENT = 'AnthonyIndexer/0.1 (+Anthony, a Mass and confession times app; contact leo.a.bakhshi01@gmail.com)';

export interface Hop {
  url: string;
  status: number;
}

export interface FetchResult {
  /** 0 when there was no HTTP answer at all (see `error`). */
  status: number;
  /** Where the request ended up after redirects. */
  url: string;
  /** Every redirect on the way, in order. */
  hops: Hop[];
  headers: Headers | null;
  body: Uint8Array | null;
  /** Plain-language problem: robots.txt, TLS, DNS, timeout… */
  error: string | null;
}

/** Sites that share one server share one rate limit: all *.archtoronto.org parish sites count as one. */
export function siteKey(host: string): string {
  return host.split('.').slice(-2).join('.');
}

function describeError(e: unknown): string {
  const err = e as { name?: string; message?: string; cause?: { code?: string; message?: string } };
  const code = err.cause?.code ?? '';
  if (err.name === 'TimeoutError' || err.name === 'AbortError') return 'The site took too long to answer.';
  if (/CERT|SSL|TLS/i.test(code) || /certificate/i.test(err.cause?.message ?? '')) return `Security certificate problem (${code || 'TLS'}).`;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'The web address no longer exists (domain not found).';
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET') return 'The site refused the connection.';
  return err.cause?.message ?? err.message ?? String(e);
}

export class PoliteFetcher {
  private lastRequest = new Map<string, number>();
  private robots = new Map<string, string[]>();

  constructor(
    private delayMs = Number(process.env.INDEX_DELAY_MS ?? 5000),
    private retries = 2,
    private timeoutMs = 30_000,
  ) {}

  private async wait(host: string) {
    const key = siteKey(host);
    const last = this.lastRequest.get(key) ?? 0;
    const due = last + this.delayMs - Date.now();
    if (due > 0) await new Promise((r) => setTimeout(r, due));
    this.lastRequest.set(key, Date.now());
  }

  /** Disallowed path prefixes for us (user-agent * or ours). */
  private async disallowed(origin: string, host: string): Promise<string[]> {
    if (this.robots.has(host)) return this.robots.get(host)!;
    let rules: string[] = [];
    try {
      await this.wait(host);
      const res = await fetch(`${origin}/robots.txt`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (res.ok && (res.headers.get('content-type') ?? '').includes('text/plain')) {
        rules = parseRobots(await res.text(), 'AnthonyIndexer');
      }
    } catch {
      rules = [];
    }
    this.robots.set(host, rules);
    return rules;
  }

  /**
   * One polite request: honours robots.txt, waits its turn per site, follows up to 5 redirects
   * itself (so each hop is recorded), and retries network errors, 429 and 5xx with backoff.
   * Never throws: problems come back in `error` / `status`.
   */
  async request(
    url: string,
    opts: { method?: 'GET' | 'HEAD'; headers?: Record<string, string>; body?: boolean; accept?: string } = {},
  ): Promise<FetchResult> {
    const hops: Hop[] = [];
    let current = url;
    for (let redirects = 0; redirects <= 5; redirects++) {
      const u = new URL(current);
      const rules = await this.disallowed(u.origin, u.host);
      const path = u.pathname + u.search;
      if (rules.some((r) => r && path.startsWith(r))) {
        return { status: 0, url: current, hops, headers: null, body: null, error: `robots.txt asks crawlers not to read ${u.pathname} on ${u.host}.` };
      }
      let res: Response | null = null;
      let error: string | null = null;
      for (let attempt = 0; attempt <= this.retries; attempt++) {
        if (attempt) await new Promise((r) => setTimeout(r, 2000 * 3 ** (attempt - 1)));
        await this.wait(u.host);
        try {
          res = await fetch(current, {
            method: opts.method ?? 'GET',
            redirect: 'manual',
            headers: { 'User-Agent': USER_AGENT, Accept: opts.accept ?? '*/*', ...opts.headers },
            signal: AbortSignal.timeout(this.timeoutMs),
          });
          error = null;
          if (res.status === 429 || res.status >= 500) continue;
          break;
        } catch (e) {
          res = null;
          error = describeError(e);
          if (/certificate|no longer exists/.test(error)) break; // won't fix itself on retry
        }
      }
      if (!res) return { status: 0, url: current, hops, headers: null, body: null, error };
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        hops.push({ url: current, status: res.status });
        current = new URL(res.headers.get('location')!, current).toString();
        await res.body?.cancel();
        continue;
      }
      const body = opts.body === false || opts.method === 'HEAD' ? null : new Uint8Array(await res.arrayBuffer());
      if (opts.body === false) await res.body?.cancel();
      return { status: res.status, url: current, hops, headers: res.headers, body, error: null };
    }
    return { status: 0, url: current, hops, headers: null, body: null, error: 'Too many redirects.' };
  }

  /** A page's text; throws if it can't be read (used by the directory indexer). */
  async text(url: string): Promise<string> {
    const r = await this.request(url, { accept: 'text/html' });
    const host = new URL(url).host;
    if (r.error) throw new Error(r.error);
    if (r.status < 200 || r.status >= 300) throw new Error(`${host} answered ${r.status} for ${new URL(url).pathname}`);
    return new TextDecoder().decode(r.body!);
  }
}

/** Minimal robots.txt reading: Disallow lines in groups for "*" or our agent. */
export function parseRobots(txt: string, agent: string): string[] {
  const out: string[] = [];
  let applies = false;
  let inAgents = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const [k, ...rest] = line.split(':');
    const key = k!.trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent') {
      const matches = value === '*' || agent.toLowerCase().includes(value.toLowerCase());
      applies = inAgents ? applies || matches : matches;
      inAgents = true;
    } else {
      inAgents = false;
      if (applies && key === 'disallow') out.push(value);
    }
  }
  return out;
}
