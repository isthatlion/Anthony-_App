/**
 * Polite HTTP fetching for directory indexing: identifies itself, waits between requests to the
 * same site, and honours robots.txt (a missing or non-text robots.txt allows crawling, per RFC 9309).
 */
export const USER_AGENT = 'AnthonyIndexer/0.1 (+Anthony, a Mass and confession times app; contact leo.a.bakhshi01@gmail.com)';

export class PoliteFetcher {
  private lastRequest = new Map<string, number>();
  private robots = new Map<string, string[]>();

  constructor(private delayMs = Number(process.env.INDEX_DELAY_MS ?? 5000)) {}

  private async wait(host: string) {
    const last = this.lastRequest.get(host) ?? 0;
    const due = last + this.delayMs - Date.now();
    if (due > 0) await new Promise((r) => setTimeout(r, due));
    this.lastRequest.set(host, Date.now());
  }

  /** Disallowed path prefixes for us (user-agent * or ours). */
  private async disallowed(origin: string, host: string): Promise<string[]> {
    if (this.robots.has(host)) return this.robots.get(host)!;
    let rules: string[] = [];
    try {
      await this.wait(host);
      const res = await fetch(`${origin}/robots.txt`, { headers: { 'User-Agent': USER_AGENT } });
      if (res.ok && (res.headers.get('content-type') ?? '').includes('text/plain')) {
        rules = parseRobots(await res.text(), 'AnthonyIndexer');
      }
    } catch {
      rules = [];
    }
    this.robots.set(host, rules);
    return rules;
  }

  async text(url: string): Promise<string> {
    const u = new URL(url);
    const rules = await this.disallowed(u.origin, u.host);
    const path = u.pathname + u.search;
    if (rules.some((r) => r && path.startsWith(r))) {
      throw new Error(`robots.txt asks crawlers not to read ${u.pathname} on ${u.host}`);
    }
    await this.wait(u.host);
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' } });
    if (!res.ok) throw new Error(`${u.host} answered ${res.status} for ${u.pathname}`);
    return res.text();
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
