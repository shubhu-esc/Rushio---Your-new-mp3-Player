import fs from 'node:fs';

/** Technical facts read from the file's headers. A field is left out when the file does not say. */
export interface AudioInfo {
  format: string;
  codec?: string;
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
  bitrateKbps?: number;
  /** 'constant' = stated by the stream; 'average' = audio bytes / duration. */
  bitrateKind?: 'constant' | 'average';
}

function readPart(fd: number, start: number, length: number): Buffer {
  const buf = Buffer.alloc(Math.max(0, length));
  const n = fs.readSync(fd, buf, 0, buf.length, start);
  return buf.subarray(0, n);
}

const avgKbps = (bytes: number, durationSec: number) =>
  durationSec > 0 && bytes > 0 ? Math.round((bytes * 8) / durationSec / 1000) : undefined;

const MP3_BITRATES: Record<string, number[]> = {
  // [version-layer]: index 1..14
  'V1L1': [32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  'V1L2': [32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  'V1L3': [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  'V2L1': [32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  'V2L2': [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
MP3_BITRATES.V2L3 = MP3_BITRATES.V2L2;
const MP3_RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

function mp3Info(fd: number, size: number, durationSec: number): AudioInfo | null {
  const head = readPart(fd, 0, 10);
  let start = 0;
  if (head.length === 10 && head.toString('latin1', 0, 3) === 'ID3') {
    start = 10 + (((head[6] & 0x7f) << 21) | ((head[7] & 0x7f) << 14) | ((head[8] & 0x7f) << 7) | (head[9] & 0x7f));
    if (head[5] & 0x10) start += 10; // footer
  }
  const buf = readPart(fd, start, 64 * 1024);
  for (let i = 0; i + 4 <= buf.length; i += 1) {
    if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) continue;
    const ver = (buf[i + 1] >> 3) & 3; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
    const layer = 4 - ((buf[i + 1] >> 1) & 3); // 1..3
    const brIdx = buf[i + 2] >> 4;
    const srIdx = (buf[i + 2] >> 2) & 3;
    if (ver === 1 || layer === 4 || brIdx === 0 || brIdx === 15 || srIdx === 3) continue;
    const key = `${ver === 3 ? 'V1' : 'V2'}L${layer}`;
    const sampleRate = MP3_RATES[ver][srIdx];
    const channels = buf[i + 3] >> 6 === 3 ? 1 : 2;
    // Xing/Info/VBRI header inside the first frame tells VBR vs CBR.
    const firstFrame = buf.toString('latin1', i, Math.min(buf.length, i + 200));
    const isVbr = firstFrame.includes('Xing') || firstFrame.includes('VBRI');
    const tail = size >= 128 ? readPart(fd, size - 128, 3).toString('latin1') : '';
    const audioBytes = size - start - (tail === 'TAG' ? 128 : 0);
    const info: AudioInfo = { format: 'MP3', codec: `MPEG-${ver === 3 ? '1' : ver === 2 ? '2' : '2.5'} Layer ${'I'.repeat(layer)}`, sampleRate, channels };
    if (isVbr) {
      const kbps = avgKbps(audioBytes, durationSec);
      if (kbps) Object.assign(info, { bitrateKbps: kbps, bitrateKind: 'average' });
    } else {
      Object.assign(info, { bitrateKbps: MP3_BITRATES[key][brIdx - 1], bitrateKind: 'constant' });
    }
    return info;
  }
  return null;
}

function wavInfo(buf: Buffer): AudioInfo | null {
  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.toString('latin1', off, off + 4);
    const len = buf.readUInt32LE(off + 4);
    if (id === 'fmt ' && off + 24 <= buf.length) {
      const fmt = buf.readUInt16LE(off + 8);
      const channels = buf.readUInt16LE(off + 10);
      const sampleRate = buf.readUInt32LE(off + 12);
      const bits = buf.readUInt16LE(off + 22);
      const codec = fmt === 1 ? 'PCM' : fmt === 3 ? 'PCM (float)' : fmt === 0xfffe ? 'PCM (extensible)' : undefined;
      return { format: 'WAV', codec, sampleRate, channels, bitsPerSample: bits, bitrateKbps: Math.round((sampleRate * channels * bits) / 1000), bitrateKind: 'constant' };
    }
    off += 8 + len + (len % 2);
  }
  return { format: 'WAV' };
}

function flacInfo(fd: number, size: number, durationSec: number): AudioInfo {
  const buf = readPart(fd, 0, 42);
  const info: AudioInfo = { format: 'FLAC', codec: 'FLAC (lossless)' };
  if (buf.length >= 42 && (buf[4] & 0x7f) === 0) {
    const s = 8; // STREAMINFO body
    info.sampleRate = (buf[s + 10] << 12) | (buf[s + 11] << 4) | (buf[s + 12] >> 4);
    info.channels = ((buf[s + 12] >> 1) & 7) + 1;
    info.bitsPerSample = (((buf[s + 12] & 1) << 4) | (buf[s + 13] >> 4)) + 1;
  }
  // Audio starts after the last metadata block (cover art is not audio).
  let off = 4;
  for (let i = 0; i < 128; i += 1) {
    const h = readPart(fd, off, 4);
    if (h.length < 4) break;
    off += 4 + ((h[1] << 16) | (h[2] << 8) | h[3]);
    if (h[0] & 0x80) break;
  }
  const kbps = avgKbps(size - off, durationSec);
  if (kbps) Object.assign(info, { bitrateKbps: kbps, bitrateKind: 'average' });
  return info;
}

function oggInfo(buf: Buffer, size: number, durationSec: number): AudioInfo {
  const info: AudioInfo = { format: 'Ogg' };
  if (buf.length < 28) return info;
  const p = 27 + buf[26]; // first packet after the segment table
  if (buf.toString('latin1', p + 1, p + 7) === 'vorbis') {
    Object.assign(info, { codec: 'Vorbis', channels: buf[p + 11], sampleRate: buf.readUInt32LE(p + 12) });
  } else if (buf.toString('latin1', p, p + 8) === 'OpusHead') {
    Object.assign(info, { codec: 'Opus', channels: buf[p + 9], sampleRate: 48000 }); // Opus always decodes at 48 kHz
  }
  const kbps = avgKbps(size, durationSec);
  if (kbps) Object.assign(info, { bitrateKbps: kbps, bitrateKind: 'average' });
  return info;
}

/** Walks top-level MP4 atoms with small reads (moov may be at the end of the file). */
function mp4Info(fd: number, size: number, durationSec: number): AudioInfo {
  const info: AudioInfo = { format: 'MPEG-4 audio' };
  let off = 0;
  let mdatBytes = 0;
  let moov: Buffer | null = null;
  while (off + 8 <= size) {
    const h = readPart(fd, off, 16);
    if (h.length < 8) break;
    let len = h.readUInt32BE(0);
    const type = h.toString('latin1', 4, 8);
    let headerLen = 8;
    if (len === 1 && h.length >= 16) {
      len = Number(h.readBigUInt64BE(8));
      headerLen = 16;
    } else if (len === 0) len = size - off;
    if (len < headerLen) break;
    if (type === 'mdat') mdatBytes += len - headerLen;
    if (type === 'moov' && len <= 32 * 1024 * 1024) moov = readPart(fd, off + 8, len - 8);
    off += len;
  }
  if (moov) {
    // Find the first audio sample entry inside stsd (mp4a, alac, ...).
    const find = (b: Buffer, from: number, to: number, depth: number): void => {
      let c = from;
      while (c + 8 <= to && depth < 8) {
        const len = b.readUInt32BE(c);
        const type = b.toString('latin1', c + 4, c + 8);
        if (len < 8 || c + len > to) return;
        if (['trak', 'mdia', 'minf', 'stbl'].includes(type)) find(b, c + 8, c + len, depth + 1);
        else if (type === 'stsd' && !info.codec && c + 16 + 36 <= c + len) {
          const e = c + 16; // full box header (8) + version/flags (4) + entry count (4)
          const fmt = b.toString('latin1', e + 4, e + 8);
          const codec = { mp4a: 'AAC', alac: 'ALAC (lossless)', 'ac-3': 'AC-3', 'ec-3': 'E-AC-3', Opus: 'Opus', fLaC: 'FLAC (lossless)' }[fmt];
          if (codec) {
            info.codec = codec;
            info.channels = b.readUInt16BE(e + 24);
            info.sampleRate = b.readUInt16BE(e + 32); // 16.16 fixed point, integer part
          }
        }
        c += len;
      }
    };
    find(moov, 0, moov.length, 0);
  }
  const kbps = avgKbps(mdatBytes || size, durationSec);
  if (kbps) Object.assign(info, { bitrateKbps: kbps, bitrateKind: 'average' });
  return info;
}

export function readAudioInfo(filePath: string, durationSec: number): AudioInfo {
  const size = fs.statSync(filePath).size;
  const fd = fs.openSync(filePath, 'r');
  try {
    const head = readPart(fd, 0, 4096);
    const tag = head.toString('latin1', 0, 4);
    if (tag === 'RIFF' && head.toString('latin1', 8, 12) === 'WAVE') return wavInfo(head) ?? { format: 'WAV' };
    if (tag === 'fLaC') return flacInfo(fd, size, durationSec);
    if (tag === 'OggS') return oggInfo(head, size, durationSec);
    if (head.toString('latin1', 4, 8) === 'ftyp') return mp4Info(fd, size, durationSec);
    if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return { format: 'WebM' };
    return mp3Info(fd, size, durationSec) ?? { format: 'Unknown' };
  } finally {
    fs.closeSync(fd);
  }
}
