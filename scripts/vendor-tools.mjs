// Puts yt-dlp.exe and ffmpeg.exe into vendor/bin so the packaged app ships them (resources/bin).
// Uses files already in vendor/bin (CI downloads them there), else copies the ones on this PC's PATH.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const bin = path.join(root, 'vendor', 'bin');
const licenses = path.join(root, 'vendor', 'licenses');
fs.mkdirSync(bin, { recursive: true });
fs.mkdirSync(licenses, { recursive: true });

function onPath(name) {
  try {
    return execFileSync('where.exe', [name], { encoding: 'utf8' }).split(/\r?\n/).find((p) => p.toLowerCase().endsWith('.exe')) ?? null;
  } catch {
    return null;
  }
}

for (const tool of ['yt-dlp', 'ffmpeg']) {
  const dest = path.join(bin, `${tool}.exe`);
  if (fs.existsSync(dest)) continue;
  const found = onPath(tool);
  const src = found && fs.realpathSync(found); // winget's Links entries are symlinks
  // A package-manager shim (e.g. Chocolatey's) is a tiny launcher, not the tool: refuse it.
  if (!src || fs.statSync(src).size < 5_000_000) {
    console.error(`vendor-tools: ${tool}.exe not found. Install it (winget install yt-dlp.yt-dlp / Gyan.FFmpeg) or put it in vendor/bin.`);
    process.exit(1);
  }
  fs.copyFileSync(src, dest);
  // Gyan's FFmpeg builds keep their GPL licence one folder above bin.
  const lic = path.join(path.dirname(src), '..', 'LICENSE');
  if (tool === 'ffmpeg' && fs.existsSync(lic)) fs.copyFileSync(lic, path.join(licenses, 'ffmpeg-LICENSE.txt'));
  console.log(`vendor-tools: ${tool}.exe <- ${src}`);
}

fs.writeFileSync(
  path.join(licenses, 'THIRD-PARTY.txt'),
  [
    'Valor ships these programs unmodified, as separate executables in resources\\bin:',
    '',
    `yt-dlp ${execFileSync(path.join(bin, 'yt-dlp.exe'), ['--version'], { encoding: 'utf8' }).trim()}`,
    '  The Unlicense (public domain). Source: https://github.com/yt-dlp/yt-dlp',
    '',
    `${execFileSync(path.join(bin, 'ffmpeg.exe'), ['-version'], { encoding: 'utf8' }).split(/\r?\n/)[0]}`,
    '  GNU GPL v3 (see ffmpeg-LICENSE.txt when present). Source: https://ffmpeg.org/download.html',
    '  Windows builds: https://www.gyan.dev/ffmpeg/builds/ and https://github.com/BtbN/FFmpeg-Builds',
    '',
  ].join('\r\n'),
);
