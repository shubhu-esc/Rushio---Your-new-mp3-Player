import fs from 'node:fs';

/**
 * Node-compatible port of src/audio/metadataParser.ts for the Electron main
 * process. Reads file bytes directly with fs (no DOM, no File API) and returns
 * metadata plus extracted cover-art bytes for the desktop importer.
 *
 * Duration is taken from container tags where cheaply available (ID3v2 TLEN,
 * MP4 mvhd). When unavailable it is 0 and is probed on first play in the
 * renderer (via the app-controlled valor:// protocol) and persisted back.
 */

export interface ParsedAudioMetadata {
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  mimeType: string;
  coverBlob?: Buffer;
  coverMimeType?: string;
  /** ReplayGain track gain (dB) and peak (linear, 1.0 = full scale), when tagged. */
  replayGainDb?: number;
  replayGainPeak?: number;
  /** Only filled when the file's tags contain them (used by the metadata editor's "revert"). */
  year?: string;
  genre?: string;
  trackNo?: number;
  /** Lyrics saved in the file (ID3 USLT, Vorbis LYRICS, MP4 \xa9lyr); may be LRC with [mm:ss] times. */
  lyrics?: string;
}

interface TagAccumulator {
  lyrics?: string;
  replayGainDb?: number;
  replayGainPeak?: number;
  title?: string;
  artist?: string;
  album?: string;
  year?: string;
  genre?: string;
  trackNo?: number;
  durationMs?: number;
  coverBlob?: Buffer;
  coverMimeType?: string;
}

/** Year, genre and track number from a tag value, normalised ("2004-05-01" → "2004", "(17)Rock" → "Rock", "3/12" → 3). */
function addExtra(acc: TagAccumulator, field: 'year' | 'genre' | 'trackNo', raw: string): void {
  const v = cleanText(raw);
  if (!v || acc[field] !== undefined) return;
  if (field === 'year') {
    const y = v.match(/\d{4}/)?.[0];
    if (y) acc.year = y;
  } else if (field === 'genre') {
    const g = v.replace(/^\(\d+\)/, '').trim();
    if (g) acc.genre = g;
  } else {
    const n = Number.parseInt(v, 10);
    if (n > 0 && n < 1000) acc.trackNo = n;
  }
}

const readUint16BE = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];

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

function decodeId3Raw(bytes: Uint8Array, encodingByte: number): string {
  if (bytes.length === 0) return '';
  try {
    if (encodingByte === 0) {
      return (new TextDecoder('iso-8859-1').decode(bytes));
    }
    if (encodingByte === 1) {
      if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return (new TextDecoder('utf-16be').decode(bytes.subarray(2)));
      }
      if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        return (new TextDecoder('utf-16le').decode(bytes.subarray(2)));
      }
      return (new TextDecoder('utf-16le').decode(bytes));
    }
    if (encodingByte === 2) {
      return (new TextDecoder('utf-16be').decode(bytes));
    }
    return (new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  } catch {
    return (new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  }
}

function decodeId3Text(bytes: Uint8Array, encodingByte: number): string {
  return cleanText(decodeId3Raw(bytes, encodingByte));
}

/** ReplayGain values: "-6.48 dB" → -6.48; peak "0.988" → 0.988. */
function addReplayGain(acc: TagAccumulator, key: string, value: string): void {
  const k = key.trim().toUpperCase();
  const n = Number.parseFloat(value.replace(',', '.'));
  if (!Number.isFinite(n)) return;
  if (k === 'REPLAYGAIN_TRACK_GAIN' && acc.replayGainDb === undefined && Math.abs(n) <= 60) acc.replayGainDb = n;
  else if (k === 'REPLAYGAIN_TRACK_PEAK' && acc.replayGainPeak === undefined && n > 0 && n <= 10) acc.replayGainPeak = n;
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

/** USLT/ULT: encoding, 3-byte language, terminated description, then the lyrics. */
function parseUsltFrame(payload: Uint8Array, acc: TagAccumulator): void {
  if (acc.lyrics || payload.length < 5) return;
  const start = findTerminatedLength(payload, 4, payload[0]);
  const text = decodeId3Raw(payload.subarray(start), payload[0]).replace(/\0/g, '').trim();
  if (text) acc.lyrics = text;
}

function parseApicFrame(
  payload: Uint8Array,
  isV22: boolean,
): { blob: Buffer; mime: string } | null {
  if (payload.length < 6) return null;
  const encoding = payload[0];
  let cursor = 1;
  let declaredMime = '';

  if (isV22) {
    const fmt = Buffer.from(payload.subarray(cursor, cursor + 3)).toString('ascii').toUpperCase();
    cursor += 3;
    declaredMime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
  } else {
    const mimeEnd = payload.indexOf(0, cursor);
    if (mimeEnd === -1) return null;
    declaredMime = Buffer.from(payload.subarray(cursor, mimeEnd)).toString('ascii').trim();
    cursor = mimeEnd + 1;
  }

  if (cursor >= payload.length) return null;
  cursor += 1; // picture type byte
  cursor = findTerminatedLength(payload, cursor, encoding);
  if (cursor >= payload.length) return null;

  const imageBytes = payload.subarray(cursor);
  if (imageBytes.length < 16) return null;

  const mime = sniffImageMime(imageBytes, declaredMime);
  return { blob: Buffer.from(imageBytes), mime };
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
  if ((flags & 0x40) !== 0 && offset + 4 <= tagEnd) {
    const extSize =
      versionMajor === 4 ? readSynchsafe32(buffer, offset) : readUint32BE(buffer, offset);
    offset += versionMajor === 4 ? extSize : extSize + 4;
  }

  while (offset < tagEnd) {
    if (buffer[offset] === 0) break;

    if (versionMajor === 2) {
      if (offset + 6 > tagEnd) break;
      const frameId = Buffer.from(buffer.subarray(offset, offset + 3)).toString('ascii');
      const frameSize = readUint24BE(buffer, offset + 3);
      offset += 6;
      if (frameSize <= 0 || offset + frameSize > tagEnd) break;
      const payload = buffer.subarray(offset, offset + frameSize);
      offset += frameSize;

      if (frameId === 'TT2' && !acc.title) acc.title = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TP1' && !acc.artist) acc.artist = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TAL' && !acc.album) acc.album = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TYE') addExtra(acc, 'year', decodeId3Text(payload.subarray(1), payload[0]));
      else if (frameId === 'TCO') addExtra(acc, 'genre', decodeId3Text(payload.subarray(1), payload[0]));
      else if (frameId === 'TRK') addExtra(acc, 'trackNo', decodeId3Text(payload.subarray(1), payload[0]));
      else if (frameId === 'TLEN' && acc.durationMs === undefined) {
        acc.durationMs = Number.parseInt(decodeId3Text(payload.subarray(1), payload[0]), 10) || undefined;
      }
      else if (frameId === 'ULT') parseUsltFrame(payload, acc);
      else if (frameId === 'PIC' && !acc.coverBlob) {
        const pic = parseApicFrame(payload, true);
        if (pic) {
          acc.coverBlob = Buffer.from(pic.blob);
          acc.coverMimeType = pic.mime;
        }
      }
    } else {
      if (offset + 10 > tagEnd) break;
      const frameId = Buffer.from(buffer.subarray(offset, offset + 4)).toString('ascii');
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
      } else if (frameId === 'TYER' || frameId === 'TDRC') {
        addExtra(acc, 'year', decodeId3Text(payload.subarray(1), payload[0]));
      } else if (frameId === 'TCON') {
        addExtra(acc, 'genre', decodeId3Text(payload.subarray(1), payload[0]));
      } else if (frameId === 'TRCK') {
        addExtra(acc, 'trackNo', decodeId3Text(payload.subarray(1), payload[0]));
      } else if (frameId === 'TXXX') {
        const [desc = '', value = ''] = decodeId3Raw(payload.subarray(1), payload[0]).split('\0').filter((x) => x !== '');
        addReplayGain(acc, desc, value);
      } else if (frameId === 'TLEN' && acc.durationMs === undefined) {
        acc.durationMs = Number.parseInt(decodeId3Text(payload.subarray(1), payload[0]), 10) || undefined;
      } else if (frameId === 'USLT') {
        parseUsltFrame(payload, acc);
      }
      else if (frameId === 'APIC' && !acc.coverBlob) {
        const pic = parseApicFrame(payload, false);
        if (pic) {
          acc.coverBlob = Buffer.from(pic.blob);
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

  const title = Buffer.from(tail.subarray(start + 3, start + 33)).toString('latin1');
  const artist = Buffer.from(tail.subarray(start + 33, start + 63)).toString('latin1');
  const album = Buffer.from(tail.subarray(start + 63, start + 93)).toString('latin1');

  if (!acc.title && cleanText(title)) acc.title = cleanText(title);
  if (!acc.artist && cleanText(artist)) acc.artist = cleanText(artist);
  if (!acc.album && cleanText(album)) acc.album = cleanText(album);
}

/** A Vorbis comment list (vendor string, then KEY=value entries), as used by FLAC, Ogg Vorbis and Opus. */
function parseVorbisComments(block: Uint8Array, acc: TagAccumulator): void {
  if (block.length < 8) return;
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  let pos = 4 + view.getUint32(0, true);
  if (pos + 4 > block.length) return;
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
    if (eq <= 0) continue;
    const key = entry.slice(0, eq).toUpperCase();
    const val = cleanText(entry.slice(eq + 1));
    if ((key === 'LYRICS' || key === 'UNSYNCEDLYRICS') && !acc.lyrics && val) acc.lyrics = val;
    if (key === 'TITLE' && !acc.title) acc.title = val;
    else if (key === 'ARTIST' && !acc.artist) acc.artist = val;
    else if (key === 'ALBUM' && !acc.album) acc.album = val;
    else if (key === 'DATE' || key === 'YEAR') addExtra(acc, 'year', val);
    else if (key === 'GENRE') addExtra(acc, 'genre', val);
    else if (key === 'TRACKNUMBER') addExtra(acc, 'trackNo', val);
    else if (key.startsWith('REPLAYGAIN_')) addReplayGain(acc, key, val);
  }
}

/** Ogg Vorbis / Opus: joins the first pages' data and reads the comment packet ("\x03vorbis" or "OpusTags"). */
function parseOgg(buffer: Uint8Array, acc: TagAccumulator): void {
  const parts: Uint8Array[] = [];
  let pos = 0;
  while (pos + 27 <= buffer.length && parts.length < 64) {
    if (buffer[pos] !== 0x4f || buffer[pos + 1] !== 0x67 || buffer[pos + 2] !== 0x67 || buffer[pos + 3] !== 0x53) break; // "OggS"
    const segments = buffer[pos + 26];
    const dataStart = pos + 27 + segments;
    if (dataStart > buffer.length) break;
    let len = 0;
    for (let i = 0; i < segments; i += 1) len += buffer[pos + 27 + i];
    parts.push(buffer.subarray(dataStart, Math.min(dataStart + len, buffer.length)));
    pos = dataStart + len;
  }
  const data = Buffer.concat(parts);
  for (const [magic, skip] of [['\x03vorbis', 7], ['OpusTags', 8]] as const) {
    const at = data.indexOf(magic, 0, 'latin1');
    if (at >= 0) return parseVorbisComments(data.subarray(at + skip), acc);
  }
}

/** The top-level moov atom (tags, cover, duration), wherever it sits; many encoders write it after the audio. */
function readMp4Moov(filePath: string, fileSize: number): Buffer | null {
  let pos = 0;
  while (pos + 8 <= fileSize) {
    const h = readFilePart(filePath, pos, Math.min(pos + 16, fileSize));
    let size = readUint32BE(h, 0);
    if (size === 1 && h.length >= 16) size = Number(h.readBigUInt64BE(8)); // 64-bit size
    else if (size === 0) size = fileSize - pos; // runs to the end of the file
    if (size < 8 || pos + size > fileSize) return null;
    if (h.toString('latin1', 4, 8) === 'moov') return size <= 32 * 1024 * 1024 ? readFilePart(filePath, pos, pos + size) : null;
    pos += size;
  }
  return null;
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

    if (blockType === 4) {
      parseVorbisComments(block, acc);
    } else if (blockType === 6 && block.length >= 32 && !acc.coverBlob) {
      // PICTURE
      let pos = 4;
      const mimeLen = readUint32BE(block, pos);
      pos += 4;
      if (pos + mimeLen + 4 <= block.length) {
        const declaredMime = Buffer.from(block.subarray(pos, pos + mimeLen)).toString('ascii');
        pos += mimeLen;
        const descLen = readUint32BE(block, pos);
        pos += 4 + descLen + 16;
        if (pos + 4 <= block.length) {
          const dataLen = readUint32BE(block, pos);
          pos += 4;
          if (pos + dataLen <= block.length && dataLen > 16) {
            const imgBytes = block.subarray(pos, pos + dataLen);
            const mime = sniffImageMime(imgBytes, declaredMime);
            acc.coverBlob = Buffer.from(imgBytes);
            acc.coverMimeType = mime;
          }
        }
      }
    }

    if (isLast) break;
  }
}

function parseMp4Duration(buffer: Uint8Array): number | undefined {
  // MP4 duration lives in mvhd: version/flags (4 bytes), creation/modification,
  // timescale (4), duration (4) for version 0.
  let cursor = 0;
  const end = buffer.length;
  while (cursor + 8 <= end) {
    const size = readUint32BE(buffer, cursor);
    const type = Buffer.from(buffer.subarray(cursor + 4, cursor + 8)).toString('ascii');
    if (size < 8 || cursor + size > end) break;
    if (type === 'mvhd' && cursor + 20 <= cursor + size) {
      const header = cursor + 8;
      const version = buffer[header];
      const timescaleOffset = version === 1 ? 20 : 12;
      const durationOffset = version === 1 ? 28 : 16;
      if (cursor + size > header + durationOffset + 4) {
        const timescale = readUint32BE(buffer, header + timescaleOffset);
        const duration = readUint32BE(buffer, header + durationOffset);
        if (timescale > 0) {
          return Math.round((duration / timescale) * 1000) / 1000;
        }
      }
    }
    if (type === 'moov') {
      // also look inside moov children for mvhd if top-level mvhd missing
      const inner = parseMp4Duration(buffer.subarray(cursor + 8, cursor + size));
      if (inner !== undefined) return inner;
    }
    cursor += size;
  }
  return undefined;
}

function parseMp4Ilst(buffer: Uint8Array, start: number, end: number, acc: TagAccumulator): void {
  const ascii = new TextDecoder('ascii');
  const utf8 = new TextDecoder('utf-8');

  const walk = (from: number, to: number, depth: number): void => {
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
      } else if (type === '----') {
        let inner = cursor + 8;
        let name = '';
        while (inner + 8 <= cursor + size) {
          const innerSize = readUint32BE(buffer, inner);
          if (innerSize < 8 || inner + innerSize > cursor + size) break;
          const innerType = ascii.decode(buffer.subarray(inner + 4, inner + 8));
          if (innerType === 'name') name = utf8.decode(buffer.subarray(inner + 12, inner + innerSize));
          else if (innerType === 'data' && name) addReplayGain(acc, name, utf8.decode(buffer.subarray(inner + 16, inner + innerSize)));
          inner += innerSize;
        }
      }
      if (
        type === '\xa9nam' ||
        type === '\xa9ART' ||
        type === '\xa9alb' ||
        type === '\xa9day' ||
        type === '\xa9gen' ||
        type === 'trkn' ||
        type === '\xa9lyr' ||
        type === 'covr'
      ) {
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
            else if (type === '\xa9day') addExtra(acc, 'year', utf8.decode(payload));
            else if (type === '\xa9gen') addExtra(acc, 'genre', utf8.decode(payload));
            else if (type === '\xa9lyr' && !acc.lyrics) acc.lyrics = cleanText(utf8.decode(payload)) || undefined;
            else if (type === 'trkn' && payload.length >= 4) addExtra(acc, 'trackNo', String(readUint16BE(payload, 2)));
            else if (type === 'covr' && !acc.coverBlob && payload.length > 16) {
              const mime = sniffImageMime(payload);
              acc.coverBlob = Buffer.from(payload);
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

function getFileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
}

export function inferAudioMime(fileName: string, fileType: string): string {
  if (fileType && fileType.startsWith('audio/')) {
    return fileType;
  }
  const ext = getFileExtension(fileName);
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
      return fileType || '';
  }
}

export function readFilePart(filePath: string, start: number, end: number): Buffer {
  const fd = fs.openSync(filePath, 'r');
  try {
    const length = end - start;
    const buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, start);
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

export async function parseAudioFile(
  filePath: string,
  fileName: string,
  fileSize: number,
): Promise<ParsedAudioMetadata> {
  const mimeType = inferAudioMime(fileName, '');
  const acc: TagAccumulator = {};

  const headLimit = Math.min(fileSize, 4 * 1024 * 1024);
  const headBytes = readFilePart(filePath, 0, headLimit);
  let mp4: Buffer | null = null;

  if (
    headBytes.length >= 10 &&
    headBytes[0] === 0x49 &&
    headBytes[1] === 0x44 &&
    headBytes[2] === 0x33
  ) {
    const declared = 10 + readSynchsafe32(headBytes, 6);
    if (declared > headBytes.length && declared <= 12 * 1024 * 1024 && declared <= fileSize) {
      const fullHead = readFilePart(filePath, 0, declared);
      parseId3v2(fullHead, acc);
    } else {
      parseId3v2(headBytes, acc);
    }
  } else if (headBytes.length >= 8 && headBytes.toString('latin1', 4, 8) === 'ftyp') {
    mp4 = readMp4Moov(filePath, fileSize) ?? headBytes;
    parseMp4Ilst(mp4, 0, mp4.length, acc);
  } else if (headBytes.toString('latin1', 0, 4) === 'OggS') {
    parseOgg(headBytes, acc);
  } else {
    parseFlac(headBytes, acc);
  }

  if ((!acc.title || !acc.artist || !acc.album) && fileSize >= 128) {
    const tailBytes = readFilePart(filePath, fileSize - 128, fileSize);
    parseId3v1(tailBytes, acc);
  }

  let durationSec = 0;
  if (acc.durationMs !== undefined) {
    durationSec = acc.durationMs / 1000;
  } else if (mp4) {
    const mp4Duration = parseMp4Duration(mp4);
    if (mp4Duration !== undefined) durationSec = mp4Duration;
  }

  return {
    title: acc.title || fileName.replace(/\.[^/.]+$/, '') || fileName,
    artist: acc.artist || 'Unknown Artist',
    album: acc.album || 'Unknown Album',
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0,
    mimeType,
    coverBlob: acc.coverBlob,
    coverMimeType: acc.coverMimeType,
    year: acc.year,
    genre: acc.genre,
    trackNo: acc.trackNo,
    replayGainDb: acc.replayGainDb,
    replayGainPeak: acc.replayGainPeak,
    lyrics: acc.lyrics,
  };
}
