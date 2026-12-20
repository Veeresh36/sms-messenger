import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const REPO = 'Veeresh36/sms-messenger';

function parseVer(v) {
  return String(v || '0.0.0')
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
}

function isNewer(latest, current) {
  const a = parseVer(latest);
  const b = parseVer(current);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}

export async function checkForUpdate(currentVersion) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { 'User-Agent': 'Message-Sender-Desktop', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 404) {
    return { available: false, currentVersion, latestVersion: currentVersion };
  }
  if (!res.ok) throw new Error(`Update check failed (HTTP ${res.status})`);

  const data = await res.json();
  const latestVersion = String(data.tag_name || '').replace(/^v/i, '');
  const asset = (data.assets || []).find((a) => a.name.toLowerCase().endsWith('.zip'));

  return {
    available: Boolean(latestVersion && asset && isNewer(latestVersion, currentVersion)),
    currentVersion,
    latestVersion: latestVersion || currentVersion,
    downloadUrl: asset?.browser_download_url || '',
    releaseNotes: data.body || '',
    releaseUrl: data.html_url || '',
  };
}

export async function downloadAndInstallUpdate(downloadUrl, onProgress, app) {
  if (!downloadUrl) throw new Error('No Windows update package found in this release.');
  if (!app.isPackaged) {
    throw new Error('Auto-update only runs in the packaged Message Sender.exe app.');
  }

  const tmpDir = path.join(os.tmpdir(), 'msg-sender-update');
  const zipPath = path.join(tmpDir, 'update.zip');
  const extractDir = path.join(tmpDir, 'extracted');

  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });

  onProgress({ stage: 'downloading', percent: 0 });
  const res = await fetch(downloadUrl, {
    headers: { 'User-Agent': 'Message-Sender-Desktop' },
  });
  if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status})`);

  const total = Number(res.headers.get('content-length')) || 0;
  let received = 0;
  const out = fs.createWriteStream(zipPath);

  for await (const chunk of res.body) {
    out.write(chunk);
    received += chunk.length;
    const percent = total ? Math.min(99, Math.round((received / total) * 100)) : 0;
    onProgress({ stage: 'downloading', percent });
  }
  await new Promise((resolve, reject) => {
    out.on('finish', resolve);
    out.on('error', reject);
    out.end();
  });

  onProgress({ stage: 'extracting', percent: 100 });
  await execFileAsync('tar.exe', ['-xf', zipPath, '-C', extractDir]);

  if (!fs.existsSync(path.join(extractDir, 'Message Sender.exe'))) {
    throw new Error('Update package is missing Message Sender.exe');
  }

  const installDir = path.dirname(process.execPath);
  const exePath = path.join(installDir, 'Message Sender.exe');
  const batPath = path.join(tmpDir, 'apply-update.bat');

  const bat = [
    '@echo off',
    'timeout /t 2 /nobreak >nul',
    `xcopy /E /Y /I /Q "${extractDir}\\*" "${installDir}\\"`,
    `start "" "${exePath}"`,
    `rmdir /S /Q "${tmpDir}"`,
  ].join('\r\n');

  fs.writeFileSync(batPath, bat, 'utf8');

  onProgress({ stage: 'restarting', percent: 100 });
  const child = spawn('cmd.exe', ['/c', batPath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();

  setTimeout(() => app.quit(), 300);
  return { ok: true };
}
