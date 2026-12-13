import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Optional YouTube → MP3 download. Valor ships no downloader: it runs the
 * yt-dlp and ffmpeg the user installed (e.g. with winget). The URL is rebuilt
 * from a validated video ID and passed as an argument (never through a shell).
 */

const ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);

/** Returns the canonical single-video URL, or null for anything that is not a YouTube video link. */
export function canonicalYouTubeUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  let id: string | null = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (HOSTS.has(host)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const m = url.pathname.match(/^\/(shorts|live|embed)\/([^/]+)/);
      id = m ? m[2] : null;
    }
  }
  return id && ID.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
}

/** Finds an executable on PATH or in winget's folders (a running app's PATH may predate the install). */
export function findTool(name: string): string | null {
  const winget = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet');
  const packages = path.join(winget, 'Packages');
  const packageDirs: string[] = [];
  try {
    // winget unpacks portable tools here, e.g. Packages\Gyan.FFmpeg_…\ffmpeg-9.1-full_build\bin
    for (const pkg of fs.readdirSync(packages)) {
      const dir = path.join(packages, pkg);
      packageDirs.push(dir);
      for (const sub of fs.readdirSync(dir)) packageDirs.push(path.join(dir, sub, 'bin'));
    }
  } catch {
    // no winget packages
  }
  const dirs = [...(process.env.PATH ?? '').split(path.delimiter), path.join(winget, 'Links'), ...packageDirs].filter(Boolean);
  for (const dir of dirs) {
    const file = path.join(dir, `${name}.exe`);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

export const INSTALL_HINT =
  'Install them once from a terminal:  winget install yt-dlp.yt-dlp  and  winget install Gyan.FFmpeg  — then restart Valor.';

export interface DownloadOptions {
  /** A validated video URL, or a ytsearchN: query built by Valor. */
  url: string;
  /** With a search: only accept results matching this yt-dlp filter, and take the first. */
  matchFilter?: string | null;
  outDir: string;
  ytDlp: string;
  ffmpeg: string;
  /** Optional Node.js for YouTube's JS challenges; without it some formats may be missing. */
  jsRuntime?: string | null;
  signal: AbortSignal;
  onProgress: (percent: number, title: string) => void;
}

/** Downloads one video's audio as MP3 into outDir and resolves with the file path. */
export function downloadAudio(opts: DownloadOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const args = [
      '--ignore-config',
      '--no-playlist',
      '--newline',
      // Some networks have a broken IPv6 route to YouTube, which makes yt-dlp hang.
      '--force-ipv4',
      '--socket-timeout', '30',
      ...(opts.jsRuntime ? ['--js-runtimes', `node:${opts.jsRuntime}`] : []),
      ...(opts.matchFilter ? ['--match-filter', opts.matchFilter] : []),
      '--max-downloads', '1',
      '--progress',
      '--extract-audio',
      '--audio-format', 'mp3',
      '--audio-quality', '0',
      '--embed-metadata',
      '--embed-thumbnail',
      '--convert-thumbnails', 'jpg',
      '--ffmpeg-location', path.dirname(opts.ffmpeg),
      '--output', path.join(opts.outDir, '%(title).120B [%(id)s].%(ext)s'),
      '--print', 'before_dl:VALOR-TITLE %(title)s',
      '--print', 'after_move:VALOR-FILE %(filepath)s',
      '--progress-template', 'download:VALOR-PCT %(progress._percent_str)s',
      '--',
      opts.url,
    ];
    const child = spawn(opts.ytDlp, args, { windowsHide: true });
    let title = 'YouTube audio';
    let file: string | null = null;
    const errors: string[] = [];

    const onAbort = () => {
      // Kill yt-dlp and the ffmpeg it started.
      if (child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    };
    opts.signal.addEventListener('abort', onAbort, { once: true });

    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith('VALOR-TITLE ')) title = line.slice(12).trim() || title;
        else if (line.startsWith('VALOR-FILE ')) file = line.slice(11).trim();
        else if (line.startsWith('VALOR-PCT ')) {
          const pct = Number.parseFloat(line.slice(10));
          if (Number.isFinite(pct)) opts.onProgress(Math.min(100, pct), title);
        }
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      for (const line of chunk.split(/\r?\n/)) if (/ERROR|error:/i.test(line)) errors.push(line.trim());
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      opts.signal.removeEventListener('abort', onAbort);
      if (opts.signal.aborted) reject(new Error('cancelled'));
      // 101 = stopped after --max-downloads, i.e. success.
      else if ((code === 0 || code === 101) && file && fs.existsSync(file)) resolve(file);
      else if ((code === 0 || code === 101) && !errors.length) reject(new Error('No matching audio was found on YouTube.'));
      else reject(new Error(errors.slice(-2).join(' ') || `yt-dlp exited with code ${code}`));
    });
  });
}
