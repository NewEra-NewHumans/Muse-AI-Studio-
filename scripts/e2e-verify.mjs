import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_DATA = path.resolve('data-e2e-test');
fs.rmSync(TEST_DATA, { recursive: true, force: true });
fs.mkdirSync(TEST_DATA, { recursive: true });

const server = spawn(process.execPath, ['--experimental-strip-types', 'server/index.ts'], {
  env: { ...process.env, PORT: String(PORT), MUSE_STUDIO_DATA_DIR: TEST_DATA },
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return await r.json();
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server failed to start');
}

async function api(p, opts) {
  const r = await fetch(`${BASE}${p}`, opts);
  const d = await r.json();
  if (!r.ok) throw new Error(`${p} failed (${r.status}): ${JSON.stringify(d)}`);
  return d;
}

try {
  const health = await waitForHealth();
  console.log('1. Health OK:', health.app, health.version, 'FFmpeg:', health.ffmpeg.available);
  if (!health.ffmpeg.available) throw new Error('FFmpeg not available');

  // 2. Canvas & Version History & Agent
  const canvas = await api('/api/canvases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'E2E测试画布' }),
  });
  await api(`/api/canvases/${canvas.id}/backup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label: 'v1' }),
  });
  const agentPlan = await api('/api/agent/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '生成10套不同穿搭视频' }),
  });
  console.log('2. Canvas & Agent OK: planned nodes =', agentPlan.nodes.length);

  // 3. Muse Account Pool (max 5)
  for (let i = 1; i <= 5; i++) {
    await api('/api/muse/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Muse-${i}`, secret: `tok-${i}` }),
    });
  }
  let rejected6th = false;
  try {
    await api('/api/muse/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Muse-6' }),
    });
  } catch {
    rejected6th = true;
  }
  console.log('3. Muse Account Pool max-5 enforced:', rejected6th);
  if (!rejected6th) throw new Error('6th account should be rejected');

  // 4. Video Factory: Project + 100 Texts + Real Video Upload + Smart Match + Lock
  const proj = await api('/api/factory/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'E2E百条批量项目' }),
  });
  const texts100 = Array.from({ length: 100 }, (_, i) => ({
    task_code: String(i + 1).padStart(3, '0'),
    title: `Script-${i + 1}`,
    body: `May peace and joy fill your home today, blessing ${i + 1}.`,
  }));
  const bulkRes = await api(`/api/factory/projects/${proj.id}/texts/bulk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: texts100 }),
  });
  console.log('4. Bulk 100 texts inserted:', bulkRes.insertedCount);

  // Create a real 2s test mp4 with FFmpeg and upload it as 001.mp4
  const sampleVidPath = path.join(TEST_DATA, '001.mp4');
  execFileSync(health.ffmpeg.ffmpegPath, [
    '-y', '-f', 'lavfi', '-i', 'color=c=0x1e293b:s=720x1280:d=2:r=24',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', sampleVidPath,
  ]);
  const fdVid = new FormData();
  fdVid.append('files', new Blob([fs.readFileSync(sampleVidPath)], { type: 'video/mp4' }), '001.mp4');
  await fetch(`${BASE}/api/factory/projects/${proj.id}/videos/upload`, { method: 'POST', body: fdVid });

  // Upload real 001.mp3 audio (tests audio upload + waveform + layer1 matching + uploaded dubbing)
  const sampleAudPath = path.join(TEST_DATA, '001.mp3');
  execFileSync(health.ffmpeg.ffmpegPath, [
    '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:a', 'libmp3lame', '-b:a', '128k', sampleAudPath,
  ]);
  const fdAud = new FormData();
  fdAud.append('files', new Blob([fs.readFileSync(sampleAudPath)], { type: 'audio/mpeg' }), '001.mp3');
  const audUp = await (await fetch(`${BASE}/api/factory/projects/${proj.id}/audios/upload`, { method: 'POST', body: fdAud })).json();
  console.log('5. Real audio uploaded & waveform extracted:', audUp.items?.[0]?.name, 'peaks:', audUp.items?.[0]?.waveform?.length);

  // Run Smart Matching & Lock 001
  const matchRes = await api(`/api/factory/projects/${proj.id}/match`, { method: 'POST' });
  const matches = await api(`/api/factory/projects/${proj.id}/matches`);
  const firstMatch = matches.find((m) => m.task_code === '001');
  if (!firstMatch?.video_asset_id) throw new Error('001.mp4 failed layer1 code match');
  await api(`/api/factory/matches/${firstMatch.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ locked: true }),
  });
  console.log('6. Smart Match & Lock OK: matched', matchRes.count, 'items; 001 reason =', firstMatch.match_reason);

  // 7. Create Batch Job (100 items), run & verify item 001 produces real MP4!
  const job = await api(`/api/factory/projects/${proj.id}/batch-jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'E2E-100条测试', concurrency: 1, autoStart: true }),
  });
  console.log('7. Batch Job created:', job.id, 'total =', job.total_items);

  // Wait up to 25s for item 001 to complete real FFmpeg compose
  let item001Done = false;
  for (let i = 0; i < 50; i++) {
    const detail = await api(`/api/factory/batch-jobs/${job.id}`);
    const it1 = detail.items.find((x) => x.task_code === '001');
    if (it1?.status === 'done' && it1.output_url) {
      const outDisk = path.join(TEST_DATA, 'media', path.basename(it1.output_url));
      const size = fs.statSync(outDisk).size;
      console.log('8. Real FFmpeg MP4 composed for 001:', it1.output_url, `(${size} bytes)`);
      item001Done = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  await api(`/api/factory/batch-jobs/${job.id}/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'pause' }),
  });
  if (!item001Done) throw new Error('Item 001 did not finish composing in time');

  const zipRes = await api(`/api/factory/batch-jobs/${job.id}/export-zip`, { method: 'POST' });
  console.log('9. Batch Export ZIP OK:', zipRes.url);

  // 10. Bidirectional Collaboration
  const f2c = await api('/api/collaboration/factory-to-canvas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ newCanvasName: '工厂转画布测试', items: [{ title: '001', scriptText: '测试' }] }),
  });
  console.log('10. Factory -> Canvas OK:', f2c.canvasId);

  console.log('ALL E2E CHECKS PASSED!');
} finally {
  server.kill();
  fs.rmSync(TEST_DATA, { recursive: true, force: true });
}
