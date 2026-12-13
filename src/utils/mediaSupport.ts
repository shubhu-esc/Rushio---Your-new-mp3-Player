const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.svg', '.bmp']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.ogv', '.ogg', '.mov', '.m4v']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg', '.oga', '.flac', '.m4a', '.aac', '.opus', '.weba', '.webm']);

export const AUDIO_ACCEPT_ATTR =
  'audio/*,.mp3,.wav,.ogg,.oga,.flac,.m4a,.aac,.opus,.weba';

export const WALLPAPER_ACCEPT_ATTR =
  'image/*,video/mp4,video/webm,video/ogg,.mp4,.webm,.ogv,.mov,.m4v,.jpg,.jpeg,.png,.webp,.gif,.avif,.svg';

export function getFileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
}

export function stripFileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

export function detectWallpaperKind(file: File): 'image' | 'video' | null {
  const mime = file.type.toLowerCase();
  const ext = getFileExtension(file.name);

  if (mime.startsWith('image/') || IMAGE_EXTS.has(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || VIDEO_EXTS.has(ext)) {
    return 'video';
  }
  return null;
}

export function inferAudioMime(file: File): string {
  if (file.type && file.type.startsWith('audio/')) {
    return file.type;
  }
  const ext = getFileExtension(file.name);
  switch (ext) {
    case '.mp3':
      return 'audio/mpeg';
    case '.wav':
      return 'audio/wav';
    case '.ogg':
    case '.oga':
      return 'audio/ogg';
    case '.flac':
      return 'audio/flac';
    case '.m4a':
    case '.aac':
      return 'audio/mp4';
    case '.opus':
      return 'audio/opus';
    case '.weba':
    case '.webm':
      return 'audio/webm';
    default:
      return file.type || '';
  }
}

export function isSupportedAudioFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  const ext = getFileExtension(file.name);

  if (mime.startsWith('audio/')) {
    return true;
  }
  if (AUDIO_EXTS.has(ext)) {
    return true;
  }
  return false;
}

export function probeWallpaperFile(
  file: File,
  kind: 'image' | 'video',
): Promise<void> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    let settled = false;

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
    };

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };

    const succeed = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const timeout = window.setTimeout(() => {
      fail(`Timed out while reading "${file.name}".`);
    }, 6000);

    if (kind === 'image') {
      const img = new Image();
      img.onload = () => {
        window.clearTimeout(timeout);
        if (img.naturalWidth === 0) {
          fail(`"${file.name}" is empty or unreadable.`);
        } else {
          succeed();
        }
      };
      img.onerror = () => {
        window.clearTimeout(timeout);
        fail(`"${file.name}" could not be decoded as an image.`);
      };
      img.src = objectUrl;
    } else {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        succeed();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        fail(`"${file.name}" uses an unsupported video codec or is unreadable.`);
      };
      video.src = objectUrl;
    }
  });
}
