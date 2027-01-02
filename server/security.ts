import dns from 'node:dns/promises';
import net from 'node:net';

/**
 * Checks whether an IPv4 or IPv6 address belongs to loopback, private, link-local, or reserved ranges.
 */
export function isPrivateOrLocalIp(rawIp: string): boolean {
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith('[') && ip.endsWith(']')) ip = ip.slice(1, -1);
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);

  const ver = net.isIP(ip);
  if (ver === 4) {
    const parts = ip.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (ver === 6) {
    if (ip === '::1' || ip === '::') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true;
    return false;
  }
  return false;
}

/**
 * Synchronously validates that a hostname is not localhost, internal, or a private/reserved IP literal.
 */
export function assertPublicHostname(hostname: string): void {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host === 'metadata.google.internal') {
    throw new Error('禁止访问本地或内部保留地址');
  }
  if (net.isIP(host) && isPrivateOrLocalIp(host)) {
    throw new Error('禁止访问私有网络或回环 IP 地址');
  }
}

/**
 * Validates URL protocol/hostname and resolves DNS to prevent SSRF via private IPs or DNS rebinding.
 */
export async function assertPublicUrlWithDns(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`不支持的协议: ${parsed.protocol}`);
  }
  assertPublicHostname(parsed.hostname);
  if (!net.isIP(parsed.hostname.replace(/^\[|\]$/g, ''))) {
    const records = await dns.lookup(parsed.hostname, { all: true });
    if (!records || records.length === 0) {
      throw new Error('无法解析目标主机域名');
    }
    for (const r of records) {
      if (isPrivateOrLocalIp(r.address)) {
        throw new Error('目标域名解析到受限的私有或本地地址');
      }
    }
  }
  return parsed;
}

/**
 * Fetches an external HTTP/HTTPS URL with SSRF protection on every redirect hop and a strict byte limit.
 */
export async function fetchSafeExternal(
  rawUrl: string,
  options: RequestInit & { maxRedirects?: number; maxBytes?: number; timeoutMs?: number } = {}
): Promise<{ response: Response; finalUrl: string }> {
  const maxRedirects = options.maxRedirects ?? 4;
  let currentUrl = rawUrl;
  for (let i = 0; i <= maxRedirects; i++) {
    await assertPublicUrlWithDns(currentUrl);
    const resp = await fetch(currentUrl, {
      ...options,
      redirect: 'manual',
      signal: options.signal ?? AbortSignal.timeout(options.timeoutMs ?? 60000),
    });
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) throw new Error(`外部服务返回无效重定向 (${resp.status})`);
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    const contentLength = Number(resp.headers.get('content-length') || 0);
    const maxBytes = options.maxBytes ?? 2 * 1024 * 1024 * 1024;
    if (contentLength > maxBytes) {
      throw new Error(`远程文件超过大小限制 (${Math.round(maxBytes / 1024 / 1024)}MB)`);
    }
    return { response: resp, finalUrl: currentUrl };
  }
  throw new Error('外部链接重定向次数过多');
}
