import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { registerAssetFile } from './assets.ts';
import { decryptSecret, MEDIA_DIR, sqlite } from './db.ts';
import { FFMPEG_BIN } from './ffmpeg.ts';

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
