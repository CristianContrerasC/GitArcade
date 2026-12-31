import fs from "node:fs";
import path from "node:path";

interface CacheEntry {
  etag: string;
  body: unknown;
  cachedAt: string;
}

export class GitHubApiClient {
  private cachePath?: string;
  private cache: Record<string, CacheEntry> = {};
  private token?: string;
  private fetchImpl: typeof fetch;

  constructor(options: {
    token?: string;
    cachePath?: string;
    fetchImpl?: typeof fetch;
  }) {
    this.token = options.token || undefined;
    this.cachePath = options.cachePath;
    this.fetchImpl = options.fetchImpl ?? fetch;
    if (this.cachePath && fs.existsSync(this.cachePath)) {
      try {
        this.cache = JSON.parse(fs.readFileSync(this.cachePath, "utf8")) as Record<string, CacheEntry>;
      } catch {
        this.cache = {};
      }
    }
  }

  private headers(etag?: string): Record<string, string> {
    const h: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "GitArcade-Ingestion/0.1.0",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    if (etag) h["If-None-Match"] = etag;
    return h;
  }

  async getJson<T>(url: string, timeoutMs = 15000): Promise<T> {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      throw new Error(`Refusing non-HTTPS API request: ${url}`);
    }

    const cached = this.cache[url];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await this.fetchImpl(url, {
        headers: this.headers(cached?.etag),
        signal: controller.signal,
      });

      if (res.status === 304 && cached) {
        return cached.body as T;
      }

      if (res.status === 403 || res.status === 429) {
        throw new Error(`GitHub API rate limit or forbidden (${res.status}) for ${url} — aborting cleanly.`);
      }

      if (!res.ok) {
        throw new Error(`GitHub API HTTP ${res.status} for ${url}`);
      }

      const body = (await res.json()) as T;
      const etag = res.headers.get("etag");
      if (etag) {
        this.cache[url] = { etag, body, cachedAt: new Date().toISOString() };
      }
      return body;
    } finally {
      clearTimeout(timer);
    }
  }

  async headOk(url: string, timeoutMs = 8000): Promise<boolean> {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") return false;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await this.fetchImpl(url, {
          method: "HEAD",
          headers: { "User-Agent": "GitArcade-Ingestion/0.1.0" },
          signal: controller.signal,
        });
        return res.ok;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return false;
    }
  }

  saveCache(): void {
    if (!this.cachePath) return;
    fs.mkdirSync(path.dirname(this.cachePath), { recursive: true });
    fs.writeFileSync(this.cachePath, JSON.stringify(this.cache, null, 2), "utf8");
  }
}
