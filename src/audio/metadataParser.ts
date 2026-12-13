import { inferAudioMime, stripFileExtension } from '../utils/mediaSupport';

export interface ParsedAudioMetadata {
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  mimeType: string;
  coverBlob?: Blob;
  coverMimeType?: string;
}

interface TagAccumulator {
  title?: string;
  artist?: string;
  album?: string;
  coverBlob?: Blob;
  coverMimeType?: string;
}

function cleanText(raw: string): string {
  return raw.replace(/\0/g, '').trim();
}

function sniffImageMime(bytes: Uint8Array, declaredMime?: string): string {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (declaredMime && declaredMime.startsWith('image/')) {
    return declaredMime;
  }
  return 'image/jpeg';
}

function decodeId3Text(bytes: Uint8Array, encodingByte: number): string {
  if (bytes.length === 0) return '';
  try {
    if (encodingByte === 0) {
      return cleanText(new TextDecoder('iso-8859-1').decode(bytes));
    }
    if (encodingByte === 1) {
      if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return cleanText(new TextDecoder('utf-16be').decode(bytes.subarray(2)));
      }
      if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        return cleanText(new TextDecoder('utf-16le').decode(bytes.subarray(2)));
      }
      return cleanText(new TextDecoder('utf-16le').decode(bytes));
    }
    if (encodingByte === 2) {
      return cleanText(new TextDecoder('utf-16be').decode(bytes));
    }
    return cleanText(new TextDecoder('utf-8').decode(bytes));
  } catch {
    return cleanText(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  }
}

function readSynchsafe32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readUint24BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
}

function findTerminatedLength(bytes: Uint8Array, start: number, encodingByte: number): number {
  if (encodingByte === 1 || encodingByte === 2) {
    for (let i = start; i + 1 < bytes.length; i += 2) {
      if (bytes[i] === 0 && bytes[i + 1] === 0) {
        return i + 2;
      }
    }
    return bytes.length;
  }
  for (let i = start; i < bytes.length; i += 1) {
    if (bytes[i] === 0) {
      return i + 1;
    }
  }
  return bytes.length;
}

function parseApicFrame(payload: Uint8Array, isV22: boolean): { blob: Blob; mime: string } | null {
  if (payload.length < 6) return null;
  const encoding = payload[0];
  let cursor = 1;
  let declaredMime = '';

  if (isV22) {
    const fmt = new TextDecoder('ascii').decode(payload.subarray(cursor, cursor + 3)).toUpperCase();
    cursor += 3;
    declaredMime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
  } else {
    const mimeEnd = payload.indexOf(0, cursor);
    if (mimeEnd === -1) return null;
    declaredMime = new TextDecoder('ascii').decode(payload.subarray(cursor, mimeEnd)).trim();
    cursor = mimeEnd + 1;
  }

  if (cursor >= payload.length) return null;
  // Skip picture type byte
  cursor += 1;
  // Skip description string
  cursor = findTerminatedLength(payload, cursor, encoding);
  if (cursor >= payload.length) return null;

  const imageBytes = payload.subarray(cursor);
  if (imageBytes.length < 16) return null;

  const mime = sniffImageMime(imageBytes, declaredMime);
  const copy = new Uint8Array(imageBytes.byteLength);
  copy.set(imageBytes);
  return { blob: new Blob([copy], { type: mime }), mime };
}

function parseId3v2(buffer: Uint8Array, acc: TagAccumulator): void {
  if (buffer.length < 10) return;
  if (buffer[0] !== 0x49 || buffer[1] !== 0x44 || buffer[2] !== 0x33) return; // "ID3"

  const versionMajor = buffer[3];
  if (versionMajor < 2 || versionMajor > 4) return;

  const flags = buffer[5];
  const tagSize = readSynchsafe32(buffer, 6);
  const tagEnd = Math.min(buffer.length, 10 + tagSize);

  let offset = 10;
  // Extended header in v2.3 / v2.4
  if ((flags & 0x40) !== 0 && offset + 4 <= tagEnd) {
    const extSize =
      versionMajor === 4 ? readSynchsafe32(buffer, offset) : readUint32BE(buffer, offset);
    offset += versionMajor === 4 ? extSize : extSize + 4;
  }

  while (offset < tagEnd) {
    if (buffer[offset] === 0) break;

    if (versionMajor === 2) {
      if (offset + 6 > tagEnd) break;
      const frameId = new TextDecoder('ascii').decode(buffer.subarray(offset, offset + 3));
      const frameSize = readUint24BE(buffer, offset + 3);
      offset += 6;
      if (frameSize <= 0 || offset + frameSize > tagEnd) break;
      const payload = buffer.subarray(offset, offset + frameSize);
      offset += frameSize;

      if (frameId === 'TT2' && !acc.title) acc.title = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TP1' && !acc.artist) acc.artist = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TAL' && !acc.album) acc.album = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'PIC' && !acc.coverBlob) {
        const pic = parseApicFrame(payload, true);
        if (pic) {
          acc.coverBlob = pic.blob;
          acc.coverMimeType = pic.mime;
        }
      }
    } else {
      if (offset + 10 > tagEnd) break;
      const frameId = new TextDecoder('ascii').decode(buffer.subarray(offset, offset + 4));
      const frameSize =
        versionMajor === 4 ? readSynchsafe32(buffer, offset + 4) : readUint32BE(buffer, offset + 4);
      offset += 10;
      if (frameSize <= 0 || offset + frameSize > tagEnd) break;
      const payload = buffer.subarray(offset, offset + frameSize);
      offset += frameSize;

      if (frameId === 'TIT2' && !acc.title) {
        acc.title = decodeId3Text(payload.subarray(1), payload[0]);
      } else if (frameId === 'TPE1' && !acc.artist) {
        acc.artist = decodeId3Text(payload.subarray(1), payload[0]);
      } else if (frameId === 'TALB' && !acc.album) {
        acc.album = decodeId3Text(payload.subarray(1), payload[0]);
      } else if (frameId === 'APIC' && !acc.coverBlob) {
        const pic = parseApicFrame(payload, false);
        if (pic) {
          acc.coverBlob = pic.blob;
          acc.coverMimeType = pic.mime;
        }
      }
    }
  }
}

function parseId3v1(tail: Uint8Array, acc: TagAccumulator): void {
  if (tail.length < 128) return;
  const start = tail.length - 128;
  if (tail[start] !== 0x54 || tail[start + 1] !== 0x41 || tail[start + 2] !== 0x47) return; // "TAG"

  const decoder = new TextDecoder('iso-8859-1');
  const title = cleanText(decoder.decode(tail.subarray(start + 3, start + 33)));
  const artist = cleanText(decoder.decode(tail.subarray(start + 33, start + 63)));
  const album = cleanText(decoder.decode(tail.subarray(start + 63, start + 93)));

  if (!acc.title && title) acc.title = title;
  if (!acc.artist && artist) acc.artist = artist;
  if (!acc.album && album) acc.album = album;
}

function parseFlac(buffer: Uint8Array, acc: TagAccumulator): void {
  if (
    buffer.length < 8 ||
    buffer[0] !== 0x66 ||
    buffer[1] !== 0x4c ||
    buffer[2] !== 0x61 ||
    buffer[3] !== 0x43
  ) {
    return; // Not "fLaC"
  }

  let offset = 4;
  while (offset + 4 <= buffer.length) {
    const header = buffer[offset];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const length = readUint24BE(buffer, offset + 1);
    offset += 4;
    if (offset + length > buffer.length) break;

    const block = buffer.subarray(offset, offset + length);
    offset += length;

    if (blockType === 4 && block.length >= 8) {
      // VORBIS_COMMENT (little-endian lengths)
      const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
      const vendorLen = view.getUint32(0, true);
      let pos = 4 + vendorLen;
      if (pos + 4 <= block.length) {
        const count = view.getUint32(pos, true);
        pos += 4;
        const utf8 = new TextDecoder('utf-8');
        for (let i = 0; i < count && pos + 4 <= block.length; i += 1) {
          const itemLen = view.getUint32(pos, true);
          pos += 4;
          if (pos + itemLen > block.length) break;
          const entry = utf8.decode(block.subarray(pos, pos + itemLen));
          pos += itemLen;
          const eq = entry.indexOf('=');
          if (eq > 0) {
            const key = entry.slice(0, eq).toUpperCase();
            const val = cleanText(entry.slice(eq + 1));
            if (key === 'TITLE' && !acc.title) acc.title = val;
            else if (key === 'ARTIST' && !acc.artist) acc.artist = val;
            else if (key === 'ALBUM' && !acc.album) acc.album = val;
          }
        }
      }
    } else if (blockType === 6 && block.length >= 32 && !acc.coverBlob) {
      // PICTURE
      let pos = 4; // skip picture type
      const mimeLen = readUint32BE(block, pos);
      pos += 4;
      if (pos + mimeLen + 4 <= block.length) {
        const declaredMime = new TextDecoder('ascii').decode(block.subarray(pos, pos + mimeLen));
        pos += mimeLen;
        const descLen = readUint32BE(block, pos);
        pos += 4 + descLen + 16; // skip description + width/height/depth/colors
        if (pos + 4 <= block.length) {
          const dataLen = readUint32BE(block, pos);
          pos += 4;
          if (pos + dataLen <= block.length && dataLen > 16) {
            const imgBytes = block.subarray(pos, pos + dataLen);
            const mime = sniffImageMime(imgBytes, declaredMime);
            const copy = new Uint8Array(imgBytes.byteLength);
            copy.set(imgBytes);
            acc.coverBlob = new Blob([copy], { type: mime });
            acc.coverMimeType = mime;
          }
        }
      }
    }

    if (isLast) break;
  }
}

function parseMp4Ilst(buffer: Uint8Array, start: number, end: number, acc: TagAccumulator): void {
  const ascii = new TextDecoder('ascii');
  const utf8 = new TextDecoder('utf-8');

  const walk = (from: number, to: number, depth: number) => {
    if (depth > 6) return;
    let cursor = from;
    while (cursor + 8 <= to) {
      const size = readUint32BE(buffer, cursor);
      if (size < 8 || cursor + size > to) break;
      const type = ascii.decode(buffer.subarray(cursor + 4, cursor + 8));

      if (type === 'moov' || type === 'udta' || type === 'ilst') {
        walk(cursor + 8, cursor + size, depth + 1);
      } else if (type === 'meta') {
        walk(cursor + 12, cursor + size, depth + 1);
      } else if (type === '\xa9nam' || type === '\xa9ART' || type === '\xa9alb' || type === 'covr') {
        // Look inside for 'data' atom
        let inner = cursor + 8;
        while (inner + 16 <= cursor + size) {
          const innerSize = readUint32BE(buffer, inner);
          if (innerSize < 16 || inner + innerSize > cursor + size) break;
          const innerType = ascii.decode(buffer.subarray(inner + 4, inner + 8));
          if (innerType === 'data') {
            const payload = buffer.subarray(inner + 16, inner + innerSize);
            if (type === '\xa9nam' && !acc.title) acc.title = cleanText(utf8.decode(payload));
            else if (type === '\xa9ART' && !acc.artist) acc.artist = cleanText(utf8.decode(payload));
            else if (type === '\xa9alb' && !acc.album) acc.album = cleanText(utf8.decode(payload));
            else if (type === 'covr' && !acc.coverBlob && payload.length > 16) {
              const mime = sniffImageMime(payload);
              const copy = new Uint8Array(payload.byteLength);
              copy.set(payload);
              acc.coverBlob = new Blob([copy], { type: mime });
              acc.coverMimeType = mime;
            }
          }
          inner += innerSize;
        }
      }
      cursor += size;
    }
  };

  walk(start, end, 0);
}

function probeAudioPlayabilityAndDuration(file: File, mimeType: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(
      mimeType && file.type !== mimeType ? new Blob([file], { type: mimeType }) : file,
    );
    let settled = false;

    const cleanup = () => {
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
    };

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };

    const succeed = (duration: number) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(Number.isFinite(duration) && duration > 0 ? duration : 0);
    };

    const timeout = window.setTimeout(() => {
      fail(`Timed out while probing audio "${file.name}".`);
    }, 6000);

    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timeout);
      succeed(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timeout);
      fail(`"${file.name}" could not be decoded as playable audio.`);
    };
    audio.src = url;
  });
}

export async function parseAudioFile(file: File): Promise<ParsedAudioMetadata> {
  const mimeType = inferAudioMime(file);
  const durationSec = await probeAudioPlayabilityAndDuration(file, mimeType);

  const acc: TagAccumulator = {};

  try {
    // Read up to 4 MB from the head (covers ID3v2 + FLAC + most MP4 headers/artwork)
    const headLimit = Math.min(file.size, 4 * 1024 * 1024);
    const headBytes = new Uint8Array(await file.slice(0, headLimit).arrayBuffer());

    // If ID3v2 tag is larger than 4 MB (rare huge embedded cover), read its declared span up to 12 MB
    if (
      headBytes.length >= 10 &&
      headBytes[0] === 0x49 &&
      headBytes[1] === 0x44 &&
      headBytes[2] === 0x33
    ) {
      const declared = 10 + readSynchsafe32(headBytes, 6);
      if (declared > headBytes.length && declared <= 12 * 1024 * 1024 && declared <= file.size) {
        const fullHead = new Uint8Array(await file.slice(0, declared).arrayBuffer());
        parseId3v2(fullHead, acc);
      } else {
        parseId3v2(headBytes, acc);
      }
    } else {
      parseFlac(headBytes, acc);
      if (
        headBytes.length >= 8 &&
        headBytes[4] === 0x66 &&
        headBytes[5] === 0x74 &&
        headBytes[6] === 0x79 &&
        headBytes[7] === 0x70
      ) {
        parseMp4Ilst(headBytes, 0, headBytes.length, acc);
      }
    }

    if ((!acc.title || !acc.artist || !acc.album) && file.size >= 128) {
      const tailBytes = new Uint8Array(await file.slice(file.size - 128).arrayBuffer());
      parseId3v1(tailBytes, acc);
    }
  } catch {
    // Incomplete or malformed tag data should never fail importing of playable audio.
  }

  return {
    title: acc.title || stripFileExtension(file.name) || file.name,
    artist: acc.artist || 'Unknown Artist',
    album: acc.album || 'Unknown Album',
    durationSec,
    mimeType,
    coverBlob: acc.coverBlob,
    coverMimeType: acc.coverMimeType,
  };
}
