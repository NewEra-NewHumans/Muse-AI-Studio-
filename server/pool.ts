import fs from 'node:fs';
import path from 'node:path';
import { registerAssetFile } from './assets.ts';
import { decryptSecret, encryptSecret, logTask, maskSecret, MEDIA_DIR, sqlite } from './db.ts';

export interface MuseAccountRow {
  id: string;
  name: string;
  provider: string;
  auth_mode: string;
  status: string;
  health: string;
  quota_remaining: number | null;
  quota_total: number | null;
  encrypted_secret: string;
  base_url: string;
  proxy_url: string;
  last_used_at: string | null;
  last_checked_at: string | null;
  note: string;
  created_at: string;
}

export function listMuseAccountsSafe() {
  const rows = sqlite.prepare('SELECT * FROM muse_accounts ORDER BY created_at ASC').all() as unknown as MuseAccountRow[];
  return rows.map((r) => ({
    ...r,
    encrypted_secret: undefined,
    secret_masked: r.encrypted_secret ? maskSecret(decryptSecret(r.encrypted_secret)) : '',
  }));
}

export function addMuseAccount(input: {
  name: string;
  provider?: string;
  authMode?: string;
  secret?: string;
  baseUrl?: string;
  proxyUrl?: string;
  note?: string;
}) {
  const count = (sqlite.prepare('SELECT COUNT(*) as c FROM muse_accounts').get() as { c: number }).c;
  const id = `muse-acc-${Date.now()}`;
  const now = new Date().toISOString();
  const hasSecret = Boolean(input.secret && input.secret.trim());
  sqlite
    .prepare(
      `INSERT INTO muse_accounts (id, name, provider, auth_mode, status, health, quota_remaining, quota_total, encrypted_secret, base_url, proxy_url, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      input.name.trim() || `Muse 账号 ${count + 1}`,
      input.provider || 'muse',
      input.authMode || 'session-token',
      hasSecret ? 'active' : 'needs-login',
      hasSecret ? 'healthy' : 'unknown',
      hasSecret ? encryptSecret(input.secret!.trim()) : '',
      input.baseUrl || '',
      input.proxyUrl || '',
      input.note || '',
      now
    );
  return listMuseAccountsSafe().find((a) => a.id === id);
}

let rrCursor = 0;
export function pickAvailableAccount(preferredAccountId?: string): MuseAccountRow | null {
  const all = sqlite.prepare('SELECT * FROM muse_accounts WHERE status = ? ORDER BY created_at ASC').all('active') as unknown as MuseAccountRow[];
  if (all.length === 0) return null;
  if (preferredAccountId) {
    const found = all.find((a) => a.id === preferredAccountId);
    if (found) return found;
  }
  const chosen = all[rrCursor % all.length];
  rrCursor = (rrCursor + 1) % all.length;
  return chosen;
}

function assertSafeRemoteMediaUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('无效的远程媒体 URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`不允许的 URL 协议: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal' || host.endsWith('.internal')) {
    throw new Error('禁止访问云元数据或内部保留地址');
  }
  return parsed.toString();
}

export async function executeGenerationTask(params: {
  taskId: string;
  kind: 'image' | 'video';
  prompt: string;
  aspectRatio?: string;
  resolution?: string;
  duration?: number;
  accountId?: string;
  referenceImageUrl?: string;
}): Promise<{ resultUrl: string; assetId: string; accountId?: string }> {
  const account = pickAvailableAccount(params.accountId);
  const providerCap = params.kind === 'image' ? 'image' : 'video';
  const defaultProvider = sqlite
    .prepare('SELECT * FROM model_providers WHERE capability = ? AND is_default = 1 LIMIT 1')
    .get(providerCap) as { id: string; provider_type: string; base_url: string; model_name: string; encrypted_api_key: string } | undefined;

  const apiKey = (account ? decryptSecret(account.encrypted_secret) : '') || (defaultProvider ? decryptSecret(defaultProvider.encrypted_api_key) : '');
  const baseUrl = (account?.base_url || defaultProvider?.base_url || '').replace(/\/$/, '');

  if (account?.provider === 'huohu-bridge') {
    throw new Error('该账号通过本机「火狐多账户管理」(127.0.0.1:19774) 桥接，请确保火狐多账户管理已开启并通过其任务通道提交');
  }

  if (!apiKey || !baseUrl) {
    if (account?.auth_mode === 'browser-session') {
      throw new Error(
        `账号「${account.name}」当前为网页会话登录（browser-session），尚无开放 API Key。请在「设置 -> 模型接口」填写生图/生视频的 API Key 与接口地址后再点击生成，或前往「Muse 账号池 -> 登录/重登」在网页窗口中直接创作。`
      );
    }
    throw new Error(
      `未配置有效的${params.kind === 'image' ? '生图' : '生视频'}接口密钥或 Muse 账号凭证。请先在「Muse 账号池」或「设置 -> 模型接口」中配置真实凭证。`
    );
  }

  logTask(params.taskId, 'info', `使用账号 ${account?.name || '默认接口'} 调用 ${baseUrl}`);

  if (params.kind === 'image') {
    const size = params.aspectRatio === '9:16' ? '1024x1792' : params.aspectRatio === '16:9' ? '1792x1024' : '1024x1024';
    const resp = await fetch(`${baseUrl}/images/generations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: defaultProvider?.model_name || 'gpt-image-1',
        prompt: params.prompt,
        size,
        response_format: 'b64_json',
      }),
      signal: AbortSignal.timeout(90000),
    });
    if (!resp.ok) {
      throw new Error(`生图接口返回 HTTP ${resp.status}: ${await resp.text()}`);
    }
    const data = (await resp.json()) as { data?: Array<{ b64_json?: string; url?: string }> };
    const first = data.data?.[0];
    const filename = `gen-img-${params.taskId}.png`;
    const outPath = path.join(MEDIA_DIR, filename);

    if (first?.b64_json) {
      fs.writeFileSync(outPath, Buffer.from(first.b64_json, 'base64'));
    } else if (first?.url) {
      const safeImgUrl = assertSafeRemoteMediaUrl(first.url);
      const imgResp = await fetch(safeImgUrl, { redirect: 'error', signal: AbortSignal.timeout(30000) });
      if (!imgResp.ok) throw new Error(`下载生成图片失败 HTTP ${imgResp.status}`);
      const buf = Buffer.from(await imgResp.arrayBuffer());
      if (buf.byteLength > 50 * 1024 * 1024) throw new Error('生成图片超过 50MB 限制');
      fs.writeFileSync(outPath, buf);
    } else {
      throw new Error('生图接口未返回有效图片数据');
    }

    const reg = await registerAssetFile({
      filePath: outPath,
      name: `AI生图-${params.prompt.slice(0, 16)}.png`,
      url: `/media/${filename}`,
      kind: 'image',
      folder: 'ai-generated',
      sourceModule: 'ai-gen',
      sourceRef: params.taskId,
      tags: ['AI生图'],
    });
    if (account) {
      sqlite.prepare('UPDATE muse_accounts SET last_used_at = ? WHERE id = ?').run(new Date().toISOString(), account.id);
    }
    return { resultUrl: reg.asset.url, assetId: reg.asset.id, accountId: account?.id };
  }

  // Video generation via configured HTTP video endpoint (supports /videos/generations and standard async /videos + polling)
  const videoPayload = {
    model: defaultProvider?.model_name || 'muse-video-2.0',
    prompt: params.prompt,
    aspect_ratio: params.aspectRatio || '9:16',
    resolution: params.resolution || '720p',
    duration: params.duration || 5,
    seconds: String(params.duration || 5),
    reference_image: params.referenceImageUrl,
    image_url: params.referenceImageUrl,
  };
  let resp = await fetch(`${baseUrl}/videos/generations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(videoPayload),
    signal: AbortSignal.timeout(180000),
  });
  if (resp.status === 404 || resp.status === 405) {
    resp = await fetch(`${baseUrl}/videos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(videoPayload),
      signal: AbortSignal.timeout(180000),
    });
  }
  if (!resp.ok) {
    throw new Error(`生视频接口返回 HTTP ${resp.status}: ${await resp.text()}`);
  }
  let data = (await resp.json()) as {
    id?: string;
    status?: string;
    url?: string;
    video_url?: string;
    error?: string | { message?: string };
    data?: Array<{ url?: string }>;
  };

  // Poll async video task if an id is returned without a final url
  let remoteUrl = data.url || data.video_url || data.data?.[0]?.url;
  if (!remoteUrl && data.id) {
    const taskId = data.id;
    const deadline = Date.now() + 300000;
    while (Date.now() < deadline) {
      const st = String(data.status || '').toLowerCase();
      if (st === 'failed' || st === 'error' || st === 'cancelled') {
        const msg = typeof data.error === 'string' ? data.error : data.error?.message || '远端视频生成失败';
        throw new Error(msg);
      }
      if (st === 'completed' || st === 'succeeded' || st === 'done') {
        remoteUrl = data.url || data.video_url || data.data?.[0]?.url || `${baseUrl}/videos/${taskId}/content`;
        break;
      }
      await new Promise((r) => setTimeout(r, 3000));
      const pollResp = await fetch(`${baseUrl}/videos/${taskId}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(30000),
      });
      if (!pollResp.ok) throw new Error(`轮询视频任务失败 HTTP ${pollResp.status}`);
      data = (await pollResp.json()) as typeof data;
      remoteUrl = data.url || data.video_url || data.data?.[0]?.url;
      if (remoteUrl) break;
    }
  }
  if (!remoteUrl) {
    throw new Error('生视频接口未返回视频 URL');
  }
  const safeVidUrl = assertSafeRemoteMediaUrl(remoteUrl);
  const vidResp = await fetch(safeVidUrl, {
    headers: safeVidUrl.startsWith(baseUrl) ? { Authorization: `Bearer ${apiKey}` } : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
  });
  if (!vidResp.ok) throw new Error(`下载生成视频失败 HTTP ${vidResp.status}`);
  const vidBuf = Buffer.from(await vidResp.arrayBuffer());
  if (vidBuf.byteLength > 250 * 1024 * 1024) throw new Error('生成视频超过 250MB 限制');
  const filename = `gen-vid-${params.taskId}.mp4`;
  const outPath = path.join(MEDIA_DIR, filename);
  fs.writeFileSync(outPath, vidBuf);

  const reg = await registerAssetFile({
    filePath: outPath,
    name: `AI生视频-${params.prompt.slice(0, 16)}.mp4`,
    url: `/media/${filename}`,
    kind: 'video',
    folder: 'ai-generated',
    sourceModule: 'ai-gen',
    sourceRef: params.taskId,
    tags: ['AI生视频'],
  });
  if (account) {
    sqlite.prepare('UPDATE muse_accounts SET last_used_at = ? WHERE id = ?').run(new Date().toISOString(), account.id);
  }
  return { resultUrl: reg.asset.url, assetId: reg.asset.id, accountId: account?.id };
}
