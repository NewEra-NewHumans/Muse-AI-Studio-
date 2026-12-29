import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { registerAssetFile } from './assets.ts';
import { decryptSecret, encryptSecret, getSetting, MEDIA_DIR, setSetting, sqlite } from './db.ts';
import { extractAudioWaveform, FFMPEG_BIN, probeMedia } from './ffmpeg.ts';

const execFileAsync = promisify(execFile);

export interface SystemVoiceInfo {
  name: string;
  culture: string;
  gender: string;
}

export async function listWindowsSapiVoices(): Promise<SystemVoiceInfo[]> {
  if (process.platform !== 'win32') return [];
  try {
    const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.GetInstalledVoices() | ForEach-Object { [PSCustomObject]@{ name=$_.VoiceInfo.Name; culture=$_.VoiceInfo.Culture.Name; gender=$_.VoiceInfo.Gender.ToString() } } | ConvertTo-Json -Compress`;
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps], { timeout: 10000 });
    const parsed = JSON.parse(stdout.trim() || '[]');
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

export async function synthesizeWithLocalSapi(text: string, voiceName?: string, rate = 0): Promise<{
  assetId: string;
  url: string;
  filePath: string;
}> {
  if (process.platform !== 'win32') {
    throw new Error('本地 SAPI TTS 仅支持 Windows 系统，请配置外部 TTS 接口');
  }
  const cleanText = text.trim();
  if (!cleanText) throw new Error('配音文本不能为空');

  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const wavPath = path.join(MEDIA_DIR, `.tmp-tts-${stamp}.wav`);
  const mp3Filename = `tts-${stamp}.mp3`;
  const mp3Path = path.join(MEDIA_DIR, mp3Filename);

  const safeTextB64 = Buffer.from(cleanText, 'utf8').toString('base64');
  const selectVoice = voiceName ? `$synth.SelectVoice('${voiceName.replace(/'/g, "''")}');` : '';
  const psScript = `
    Add-Type -AssemblyName System.Speech
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    ${selectVoice}
    $synth.Rate = ${Math.max(-10, Math.min(10, Math.round(rate)))}
    $synth.SetOutputToWaveFile('${wavPath.replace(/'/g, "''")}')
    $text = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${safeTextB64}'))
    $synth.Speak($text)
    $synth.SetOutputToNull()
    $synth.Dispose()
  `;
  const encodedCmd = Buffer.from(psScript, 'utf16le').toString('base64');

  try {
    await execFileAsync('powershell.exe', ['-NoProfile', '-EncodedCommand', encodedCmd], { timeout: 45000 });
    if (!fs.existsSync(wavPath) || fs.statSync(wavPath).size <= 100) {
      throw new Error('本地 Windows SAPI 未生成有效音频（可能缺少对应语言的系统语音包，请配置外部 TTS 或直接上传配音）');
    }
    await execFileAsync(FFMPEG_BIN, ['-y', '-i', wavPath, '-c:a', 'libmp3lame', '-b:a', '192k', mp3Path], { timeout: 30000 });
    const reg = await registerAssetFile({
      filePath: mp3Path,
      name: `TTS-${cleanText.slice(0, 18)}.mp3`,
      url: `/media/${mp3Filename}`,
      kind: 'audio',
      folder: 'tts-generated',
      sourceModule: 'factory',
      tags: ['TTS', '配音'],
    });
    return { assetId: reg.asset.id, url: reg.asset.url, filePath: reg.asset.file_path };
  } finally {
    if (fs.existsSync(wavPath)) {
      try { fs.unlinkSync(wavPath); } catch { /* ignore */ }
    }
  }
}

export async function synthesizeSpeech(options: {
  text: string;
  providerId?: string;
  voiceName?: string;
  rate?: number;
}): Promise<{ assetId: string; url: string; filePath: string; providerUsed: string }> {
  const provider = options.providerId
    ? (sqlite.prepare('SELECT * FROM model_providers WHERE id = ?').get(options.providerId) as Record<string, unknown> | undefined)
    : (sqlite.prepare("SELECT * FROM model_providers WHERE capability = 'tts' AND is_default = 1 LIMIT 1").get() as Record<string, unknown> | undefined);

  const pType = (provider?.provider_type as string) || 'local-sapi';
  if (pType === 'local-sapi') {
    const res = await synthesizeWithLocalSapi(options.text, options.voiceName, options.rate ?? 0);
    return { ...res, providerUsed: 'Windows 本地 SAPI TTS' };
  }

  if (pType === 'openai-tts') {
    const apiKey = decryptSecret((provider?.encrypted_api_key as string) || '');
    if (!apiKey) throw new Error('OpenAI TTS 接口未配置 API Key，请先在设置中配置或切换为本地 SAPI TTS');
    const baseUrl = String(provider?.base_url || 'https://api.openai.com/v1').replace(/\/$/, '');
    const resp = await fetch(`${baseUrl}/audio/speech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: provider?.model_name || 'tts-1',
        voice: options.voiceName || 'alloy',
        input: options.text,
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!resp.ok) throw new Error(`TTS 接口返回错误 HTTP ${resp.status}: ${await resp.text()}`);
    const mp3Filename = `tts-api-${Date.now()}.mp3`;
    const mp3Path = path.join(MEDIA_DIR, mp3Filename);
    fs.writeFileSync(mp3Path, Buffer.from(await resp.arrayBuffer()));
    const reg = await registerAssetFile({
      filePath: mp3Path,
      name: `TTS-${options.text.slice(0, 18)}.mp3`,
      url: `/media/${mp3Filename}`,
      kind: 'audio',
      folder: 'tts-generated',
      sourceModule: 'factory',
      tags: ['TTS', 'OpenAI'],
    });
    return { assetId: reg.asset.id, url: reg.asset.url, filePath: reg.asset.file_path, providerUsed: String(provider?.name || 'openai-tts') };
  }

  throw new Error(`暂不支持的 TTS 提供商类型: ${pType}`);
}

/* ==================== ElevenLabs TTS 集成 ==================== */

export function getElevenLabsConfig(): { connected: boolean; maskedKey: string } {
  const enc = getSetting<string>('elevenlabs_api_key_enc', '');
  const raw = enc ? decryptSecret(enc) : '';
  if (!raw) return { connected: false, maskedKey: '' };
  const masked = raw.length > 8 ? `${raw.slice(0, 4)}****${raw.slice(-4)}` : '****';
  return { connected: true, maskedKey: masked };
}

export function saveElevenLabsKey(apiKey: string): { connected: boolean; maskedKey: string } {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    setSetting('elevenlabs_api_key_enc', '');
    return { connected: false, maskedKey: '' };
  }
  setSetting('elevenlabs_api_key_enc', encryptSecret(trimmed));
  return getElevenLabsConfig();
}

function requireElevenLabsKey(): string {
  const enc = getSetting<string>('elevenlabs_api_key_enc', '');
  const raw = enc ? decryptSecret(enc) : '';
  if (!raw) throw new Error('尚未配置 ElevenLabs API Key，请先粘贴 Key 并保存连接');
  return raw;
}

export interface ElevenLabsVoice {
  voice_id: string;
  public_owner_id?: string;
  name: string;
  category?: string;
  labels?: Record<string, string>;
  preview_url?: string;
}

export async function listElevenLabsVoices(): Promise<ElevenLabsVoice[]> {
  const apiKey = requireElevenLabsKey();
  const resp = await fetch('https://api.elevenlabs.io/v1/voices', {
    headers: { 'xi-api-key': apiKey },
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`ElevenLabs 获取音色失败 (HTTP ${resp.status}): ${errText.slice(0, 200)}`);
  }
  const data = (await resp.json()) as { voices?: ElevenLabsVoice[] };
  return Array.isArray(data.voices) ? data.voices : [];
}

export async function searchElevenLabsSharedVoices(query: string, pageSize = 30): Promise<ElevenLabsVoice[]> {
  const apiKey = requireElevenLabsKey();
  const sp = new URLSearchParams({ page_size: String(pageSize) });
  if (query.trim()) sp.set('search', query.trim());
  const resp = await fetch(`https://api.elevenlabs.io/v1/shared-voices?${sp.toString()}`, {
    headers: { 'xi-api-key': apiKey },
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`搜索 ElevenLabs 共享音色库失败 (HTTP ${resp.status}): ${errText.slice(0, 200)}`);
  }
  const data = (await resp.json()) as {
    voices?: Array<{
      voice_id: string;
      public_owner_id?: string;
      name: string;
      category?: string;
      accent?: string;
      language?: string;
      gender?: string;
      preview_url?: string;
    }>;
  };
  return (data.voices || []).map((v) => ({
    voice_id: v.voice_id,
    public_owner_id: v.public_owner_id,
    name: v.name,
    category: 'shared',
    labels: {
      ...(v.accent ? { accent: v.accent } : {}),
      ...(v.language ? { language: v.language } : {}),
      ...(v.gender ? { gender: v.gender } : {}),
    },
    preview_url: v.preview_url,
  }));
}

export async function synthesizeElevenLabsSpeech(options: {
  text: string;
  voiceId: string;
  publicOwnerId?: string;
  voiceName?: string;
  modelId?: string;
  projectId?: string;
  textDocId?: string;
}): Promise<{
  audioId: string;
  assetId: string;
  url: string;
  originalName: string;
  duration: number;
  waveform: number[];
}> {
  const apiKey = requireElevenLabsKey();
  const cleanText = options.text.trim();
  if (!cleanText) throw new Error('配音文案不能为空');
  if (!options.voiceId) throw new Error('请选择 ElevenLabs 音色');

  const callTts = () =>
    fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(options.voiceId)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': apiKey,
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: cleanText,
        model_id: options.modelId || 'eleven_multilingual_v2',
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
      signal: AbortSignal.timeout(60000),
    });

  let resp = await callTts();
  if (!resp.ok && options.publicOwnerId) {
    // Auto-add shared voice to user's library if required by plan
    await fetch(
      `https://api.elevenlabs.io/v1/voices/add/${encodeURIComponent(options.publicOwnerId)}/${encodeURIComponent(options.voiceId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'xi-api-key': apiKey },
        body: JSON.stringify({ new_name: options.voiceName || `Shared-${options.voiceId.slice(0, 6)}` }),
        signal: AbortSignal.timeout(15000),
      }
    ).catch(() => {});
    resp = await callTts();
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`ElevenLabs 配音失败 (HTTP ${resp.status}): ${errText.slice(0, 200)}`);
  }

  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const mp3Filename = `elevenlabs-${stamp}.mp3`;
  const mp3Path = path.join(MEDIA_DIR, mp3Filename);
  fs.writeFileSync(mp3Path, Buffer.from(await resp.arrayBuffer()));

  const label = options.voiceName ? `${options.voiceName}-` : '';
  const displayName = `11Labs-${label}${cleanText.slice(0, 16)}.mp3`;
  const reg = await registerAssetFile({
    filePath: mp3Path,
    name: displayName,
    url: `/media/${mp3Filename}`,
    kind: 'audio',
    folder: 'elevenlabs-tts',
    sourceModule: 'factory',
    tags: ['ElevenLabs', 'AI配音'],
  });

  const probe = await probeMedia(mp3Path);
  const waveform = await extractAudioWaveform(mp3Path, 40).catch(() => []);
  const audioId = `aud-el-${stamp}`;
  const now = new Date().toISOString();
  const projId = options.projectId || null;

  sqlite
    .prepare(
      `INSERT INTO audio_assets (id, project_id, asset_id, code, original_name, duration, transcript, waveform_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(audioId, projId, reg.asset.id, stamp.slice(-4), displayName, probe.duration || 0, cleanText, JSON.stringify(waveform), now);

  if (options.textDocId) {
    sqlite.prepare('UPDATE text_documents SET paired_audio_id = ?, updated_at = ? WHERE id = ?').run(audioId, now, options.textDocId);
  }

  return {
    audioId,
    assetId: reg.asset.id,
    url: reg.asset.url,
    originalName: displayName,
    duration: probe.duration || 0,
    waveform,
  };
}
