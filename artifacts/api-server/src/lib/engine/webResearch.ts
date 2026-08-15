import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

/**
 * Host-side built-in "web_research" tool: web search (DuckDuckGo HTML) and
 * page fetching with readable-text extraction. Runs on the host (the QuickJS
 * tool sandbox has no network on purpose), so it is hardened against SSRF:
 * only http(s), public IPs only (checked per redirect hop), bounded size,
 * bounded time.
 */

const FETCH_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 512 * 1024;
const MAX_TEXT_CHARS = 6000;
const MAX_REDIRECTS = 3;

export const WEB_RESEARCH_TOOL_NAME = "web_research";

export const WEB_RESEARCH_DESCRIPTION =
  "Research the web. Pass `query` to run a web search (returns titles, URLs, snippets), or `url` to fetch a page and get its readable text. Built-in host tool with network access; results are truncated.";

export const WEB_RESEARCH_INPUT_SCHEMA = {
  type: "object",
  properties: {
    query: { type: "string", description: "Web search query" },
    url: { type: "string", description: "http(s) URL of a page to fetch and read" },
  },
} as const;

function isPrivateIp(ip: string): boolean {
  if (ip.includes(":")) {
    const lower = ip.toLowerCase();
    // v4-mapped / v4-compatible forms: classify by the embedded IPv4 part.
    const v4 = /(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(lower);
    if (v4) return isPrivateIp(v4[1]);
    // Only plain global unicast (2000::/3) is allowed; everything else
    // (loopback, unspecified, link-local, ULA, multicast, reserved,
    // documentation, 6to4/teredo transition space) is rejected.
    const firstGroup = parseInt(lower.split(":")[0] || "0", 16);
    if (firstGroup < 0x2000 || firstGroup >= 0x4000) return true;
    return lower.startsWith("2001:db8") || lower.startsWith("2002:");
  }
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

/**
 * Validates the URL's host and resolves it to a single vetted public IP.
 * The returned address is what the socket actually connects to (DNS is
 * pinned at the connection level), closing the resolve/connect TOCTOU
 * window that DNS rebinding exploits.
 */
async function resolvePublicAddress(
  url: URL,
): Promise<{ address: string; family: 4 | 6 }> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http(s) URLs are allowed.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const literal = isIP(host);
  if (literal) {
    if (isPrivateIp(host)) throw new Error("URL resolves to a private address.");
    return { address: host, family: literal as 4 | 6 };
  }
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("URL resolves to a private address.");
  }
  const addrs = await lookup(host, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error("URL resolves to a private address.");
  }
  const preferred = addrs.find((a) => a.family === 4) ?? addrs[0];
  return { address: preferred.address, family: preferred.family as 4 | 6 };
}

/** Single HTTP request with the connection pinned to a pre-vetted IP. */
function requestPinned(
  url: URL,
  pinned: { address: string; family: 4 | 6 },
): Promise<{ status: number; location: string | null; contentType: string; body: string }> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "GET",
        timeout: FETCH_TIMEOUT_MS,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; AgentOS-Research/1.0)",
          Accept:
            "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5",
        },
        // Pin the socket to the address we validated; TLS SNI and cert
        // verification still use the original hostname.
        lookup: ((
          _hostname: string,
          opts: { all?: boolean },
          cb: (err: null, address: unknown, family?: number) => void,
        ) => {
          // Node may request the single-address or all-addresses callback form.
          if (opts && opts.all) {
            cb(null, [{ address: pinned.address, family: pinned.family }]);
          } else {
            cb(null, pinned.address, pinned.family);
          }
        }) as unknown as http.RequestOptions["lookup"],
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer) => {
          total += chunk.length;
          chunks.push(chunk);
          if (total > MAX_RESPONSE_BYTES) res.destroy();
        });
        const finish = () =>
          resolve({
            status: res.statusCode ?? 0,
            location: res.headers.location ?? null,
            contentType: String(res.headers["content-type"] ?? ""),
            body: Buffer.concat(chunks).toString("utf8"),
          });
        res.on("end", finish);
        res.on("close", finish);
      },
    );
    req.on("timeout", () => req.destroy(new Error("Request timed out.")));
    req.on("error", reject);
    req.end();
  });
}

async function fetchBounded(
  urlStr: string,
): Promise<{ finalUrl: string; body: string; contentType: string }> {
  let current = urlStr;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let url: URL;
    try {
      url = new URL(current);
    } catch {
      throw new Error(`Invalid URL: ${current}`);
    }
    const pinned = await resolvePublicAddress(url);
    const res = await requestPinned(url, pinned);
    if (res.status >= 300 && res.status < 400) {
      if (!res.location) {
        throw new Error(`Redirect (${res.status}) without Location header.`);
      }
      current = new URL(res.location, url).toString();
      continue;
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status} from ${url.hostname}`);
    }
    return { finalUrl: url.toString(), body: res.body, contentType: res.contentType };
  }
  throw new Error("Too many redirects.");
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n: string) => String.fromCodePoint(parseInt(n, 16)));
}

function htmlToText(html: string): string {
  const withoutBlocks = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const withBreaks = withoutBlocks.replace(
    /<\/(p|div|li|h[1-6]|tr|br|section|article)>|<br\s*\/?>/gi,
    "\n",
  );
  const text = withBreaks.replace(/<[^>]+>/g, " ");
  return decodeEntities(text)
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function searchWeb(query: string): Promise<string> {
  const { body } = await fetchBounded(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
  );
  const results: string[] = [];
  const re =
    /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null && results.length < 6) {
    let href = m[1];
    // DuckDuckGo wraps result links as /l/?uddg=<encoded>
    const uddg = /[?&]uddg=([^&]+)/.exec(href);
    if (uddg) href = decodeURIComponent(uddg[1]);
    const title = htmlToText(m[2]).slice(0, 200);
    const snippet = m[3] ? htmlToText(m[3]).slice(0, 300) : "";
    if (title && href.startsWith("http")) {
      results.push(`${results.length + 1}. ${title}\n   ${href}${snippet ? `\n   ${snippet}` : ""}`);
    }
  }
  if (results.length === 0) {
    return `No search results found for "${query}".`;
  }
  return `Search results for "${query}":\n\n${results.join("\n\n")}\n\nUse web_research with a \`url\` to read any of these pages.`;
}

async function fetchPage(urlStr: string): Promise<string> {
  const { finalUrl, body, contentType } = await fetchBounded(urlStr);
  const text = contentType.includes("html") ? htmlToText(body) : body.trim();
  const truncated = text.length > MAX_TEXT_CHARS;
  return `Content of ${finalUrl}:\n\n${text.slice(0, MAX_TEXT_CHARS)}${truncated ? "\n\n[truncated]" : ""}`;
}

/** Entry point for the built-in web_research tool. */
export async function runWebResearch(args: unknown): Promise<string> {
  const { query, url } =
    args && typeof args === "object" ? (args as { query?: unknown; url?: unknown }) : {};
  if (typeof url === "string" && url.trim()) return fetchPage(url.trim());
  if (typeof query === "string" && query.trim()) return searchWeb(query.trim());
  throw new Error('web_research requires either a "query" or a "url" argument.');
}
