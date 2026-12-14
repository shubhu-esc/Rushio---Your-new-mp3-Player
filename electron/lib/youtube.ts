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

/** YouTube Mixes (list=RD<video id>) are endless; Valor takes this many songs from one. */
export const MIX_LIMIT = 50;

/**
 * Returns the canonical playlist URL for a youtube.com/playlist?list=… link, or null.
 * A Mix cannot be opened as /playlist ("unviewable"), so it is rebuilt as its seed video's watch URL.
 */
export function canonicalYouTubePlaylistUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!HOSTS.has(url.hostname.toLowerCase()) || url.pathname !== '/playlist') return null;
  const list = url.searchParams.get('list');
  if (!list || !/^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/.test(list)) return null;
  const mixSeed = list.startsWith('RD') ? list.slice(2) : '';
  if (ID.test(mixSeed)) return `https://www.youtube.com/watch?v=${mixSeed}&list=${list}`;
  return `https://www.youtube.com/playlist?list=${list}`;
}

export interface YouTubePlaylist {
  name: string;
  videos: { url: string; title: string }[];
}

/** Reads a playlist's name and video list (no downloads) with yt-dlp. */
export function listYouTubePlaylist(ytDlp: string, url: string, signal: AbortSignal): Promise<YouTubePlaylist> {
  return new Promise((resolve, reject) => {
    const mix = isMixUrl(url) ? ['--playlist-end', String(MIX_LIMIT)] : [];
    const args = ['--ignore-config', '--flat-playlist', '-J', '--force-ipv4', '--socket-timeout', '30', ...mix, '--', url];
    const child = spawn(ytDlp, args, { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    const onAbort = () => {
      if (child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    };
    signal.addEventListener('abort', onAbort, { once: true });
    let out = '';
    let err = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => (out += chunk));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => (err += chunk));
    child.on('error', (e) => reject(e));
    child.on('close', (code) => {
      signal.removeEventListener('abort', onAbort);
      if (signal.aborted) return reject(new Error('cancelled'));
      if (code !== 0) return reject(new Error(err.split(/\r?\n/).filter((l) => /ERROR/i.test(l)).pop()?.trim() || `yt-dlp exited with code ${code}`));
      try {
        resolve(parsePlaylistJson(out));
      } catch {
        reject(new Error('yt-dlp returned an unreadable playlist.'));
      }
    });
  });
}

export const isMixUrl = (url: string) => url.includes('&list=RD');

/** Keeps only entries with a valid video ID; private and deleted videos have none. */
export function parsePlaylistJson(json: string): YouTubePlaylist {
  const data = JSON.parse(json) as { title?: unknown; entries?: { id?: unknown; title?: unknown }[] };
  const videos = (Array.isArray(data.entries) ? data.entries : [])
    .filter((e) => typeof e?.id === 'string' && ID.test(e.id) && e.title !== '[Private video]' && e.title !== '[Deleted video]')
    .map((e) => ({ url: `https://www.youtube.com/watch?v=${e.id as string}`, title: typeof e.title === 'string' ? e.title : (e.id as string) }));
  return { name: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'YouTube playlist', videos };
}

/** The copies shipped with Valor: resources\bin when packaged, vendor\bin in development. */
const BUNDLED_DIRS = [
  ...(process.resourcesPath ? [path.join(process.resourcesPath, 'bin')] : []),
  path.join(__dirname, '..', '..', '..', 'vendor', 'bin'),
];

/** Finds an executable: Valor's bundled copy first, then PATH or winget's folders (a running app's PATH may predate the install). */
export function findTool(name: string): string | null {
  for (const dir of BUNDLED_DIRS) {
    const file = path.join(dir, `${name}.exe`);
    if (fs.existsSync(file)) return file;
  }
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
  /** Node.js for YouTube's JS challenges (Valor passes its own Electron executable); without it some formats may be missing. */
  jsRuntime?: string | null;
  signal: AbortSignal;
  onProgress: (percent: number, title: string) => void;
}

function findMp3(dir: string): string | null {
  try {
    const name = fs.readdirSync(dir).find((f) => f.toLowerCase().endsWith('.mp3'));
    return name ? path.join(dir, name) : null;
  } catch {
    return null;
  }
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
    // UTF-8 output: otherwise Windows' console code page mangles titles and file paths (e.g. "｜", Hindi).
    // ELECTRON_RUN_AS_NODE lets yt-dlp use Valor's own executable as its Node.js runtime (see jsRuntime).
    const child = spawn(opts.ytDlp, args, { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', ELECTRON_RUN_AS_NODE: '1' } });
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
      // outDir is private to this download, so the MP3 in it is ours even if the printed path was mangled.
      if (!file || !fs.existsSync(file)) file = findMp3(opts.outDir);
      if (opts.signal.aborted) reject(new Error('cancelled'));
      // 101 = stopped after --max-downloads, i.e. success.
      else if ((code === 0 || code === 101) && file && fs.existsSync(file)) resolve(file);
      else if ((code === 0 || code === 101) && !errors.length) reject(new Error('No matching audio was found on YouTube.'));
      else reject(new Error(errors.slice(-2).join(' ') || `yt-dlp exited with code ${code}`));
    });
  });
}
