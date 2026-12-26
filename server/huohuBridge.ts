import { sqlite } from './db.ts';
import { listMuseAccountsSafe } from './pool.ts';

const HUOHU_BASE = 'http://127.0.0.1:19774';

async function fetchHuohuJson(endpoint: string, init?: RequestInit) {
  const resp = await fetch(`${HUOHU_BASE}${endpoint}`, {
    ...init,
    signal: AbortSignal.timeout(3000),
  });
  if (!resp.ok) {
    throw new Error(`火狐多账户管理返回 HTTP ${resp.status}`);
  }
  return await resp.json();
}

export async function getHuohuBridgeStatus(): Promise<{
  connected: boolean;
  url: string;
  message: string;
  raw?: unknown;
}> {
  for (const ep of ['/api/status', '/status', '/health']) {
    try {
      const data = await fetchHuohuJson(ep);
      return { connected: true, url: HUOHU_BASE, message: '已连接本机「火狐多账户管理」', raw: data };
    } catch {
      // try next endpoint
    }
  }
  return {
    connected: false,
    url: HUOHU_BASE,
    message: '未检测到「火狐多账户管理」(127.0.0.1:19774)，请先启动该软件后再试',
  };
}

export async function listHuohuAccounts(): Promise<Array<{ id: string; name: string; platform?: string; status?: string }>> {
  for (const ep of ['/api/accounts', '/accounts']) {
    try {
      const data = await fetchHuohuJson(ep);
      const list = Array.isArray(data) ? data : (data as { accounts?: unknown[] })?.accounts;
      if (Array.isArray(list)) {
        return list.map((a: Record<string, unknown>, idx) => ({
          id: String(a.id ?? a.accountId ?? `hh-${idx}`),
          name: String(a.name ?? a.label ?? a.email ?? `火狐账号 ${idx + 1}`),
          platform: a.platform ? String(a.platform) : 'flow',
          status: a.status ? String(a.status) : 'active',
        }));
      }
    } catch {
      // try next
    }
  }
  throw new Error('未能从「火狐多账户管理」(127.0.0.1:19774) 读取账号列表，请确认软件已启动且已登录账号');
}

export async function syncHuohuAccountsToPool() {
  const remote = await listHuohuAccounts();
  if (remote.length === 0) {
    throw new Error('「火狐多账户管理」当前没有可用账号');
  }
  const existingCount = (sqlite.prepare('SELECT COUNT(*) as c FROM muse_accounts').get() as { c: number }).c;
  const slots = Math.max(0, 5 - existingCount);
  if (slots === 0) {
    throw new Error('Muse 账号池已满（最多 5 个账号），请先删除不需要的账号');
  }
  const now = new Date().toISOString();
  let added = 0;
  for (const acc of remote.slice(0, slots)) {
    const id = `muse-hh-${acc.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now()}`;
    sqlite
      .prepare(
        `INSERT INTO muse_accounts (id, name, provider, auth_mode, status, health, quota_remaining, quota_total, encrypted_secret, base_url, note, created_at)
         VALUES (?, ?, 'huohu-bridge', 'huohu-local', 'active', 'healthy', NULL, NULL, '', ?, ?, ?)`
      )
      .run(id, acc.name, HUOHU_BASE, `火狐多账户桥接 (${acc.platform || 'flow'})`, now);
    added++;
  }
  return { added, accounts: listMuseAccountsSafe() };
}
