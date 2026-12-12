// What a binary file holds inside its compression, for the privacy scan (scan-staged.mjs): the parts a plain look
// at its bytes cannot read. A .blend (zstd: every frame, by the seek table Blender writes at the end), a ZIP (each
// file of it, deflated or stored), a PDF (its deflated streams) and a PNG (its compressed text chunks). Returns
// [label, Buffer] pairs, none for a file of none of these kinds; a part that does not unpack comes with null in
// place of its Buffer, so that the scan can say it could not look (an empty Buffer is a part that is empty).
import { inflateRawSync, inflateSync, zstdDecompressSync } from 'node:zlib';

const ZSTD = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const SEEKABLE = 0x8f92eab1;

function zstdParts(raw) {
  const end = raw.length;
  if (end >= 9 && raw.readUInt32LE(end - 4) === SEEKABLE) {
    const frames = raw.readUInt32LE(end - 9);
    const entry = raw[end - 5] & 0x80 ? 12 : 8;
    const table = end - 9 - frames * entry;
    const parts = [];
    let at = 0;
    for (let i = 0; i < frames; i++) {
      const size = raw.readUInt32LE(table + i * entry);
      parts.push(zstdDecompressSync(raw.subarray(at, at + size)));
      at += size;
    }
    return [['zstd, all frames', Buffer.concat(parts)]];
  }
  return [['zstd, first frame only (no seek table)', zstdDecompressSync(raw)]];
}

function zipParts(raw) {
  // the central directory at the end names every file, its method, its size and where its local header is
  let eocd = -1;
  for (let at = raw.length - 22; at >= Math.max(0, raw.length - 65557); at--) {
    if (raw.readUInt32LE(at) === 0x06054b50) { eocd = at; break; }
  }
  if (eocd < 0) return [['zip without a directory', null]];
  const count = raw.readUInt16LE(eocd + 10);
  let at = raw.readUInt32LE(eocd + 16);
  const parts = [];
  for (let i = 0; i < count && raw.readUInt32LE(at) === 0x02014b50; i++) {
    const method = raw.readUInt16LE(at + 10);
    const size = raw.readUInt32LE(at + 20);
    const nameLength = raw.readUInt16LE(at + 28);
    const extraLength = raw.readUInt16LE(at + 30);
    const commentLength = raw.readUInt16LE(at + 32);
    const local = raw.readUInt32LE(at + 42);
    const name = raw.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + raw.readUInt16LE(local + 26) + raw.readUInt16LE(local + 28);
    const data = raw.subarray(start, start + size);
    try {
      parts.push([`zip: ${name}`, method === 8 ? inflateRawSync(data) : method === 0 ? data : null]);
    } catch {
      parts.push([`zip: ${name} (did not unpack)`, null]);
    }
    at += 46 + nameLength + extraLength + commentLength;
  }
  return parts;
}

function pdfParts(raw) {
  const text = raw.toString('latin1');
  const parts = [];
  const stream = /(?<!end)stream\r?\n/g;   // not the "stream" in "endstream"
  let match;
  while ((match = stream.exec(text))) {
    const start = match.index + match[0].length;
    const end = text.indexOf('endstream', start);
    if (end < 0) break;
    const header = text.slice(Math.max(0, match.index - 300), match.index);
    if (/\/FlateDecode/.test(header.slice(header.lastIndexOf('<<')))) {
      try {
        parts.push([`pdf stream at ${start}`, inflateSync(raw.subarray(start, end))]);
      } catch { /* a stream that does not inflate whole: the scan reads its raw bytes anyway */ }
    }
    stream.lastIndex = end;
  }
  return parts;
}

function pngParts(raw) {
  const parts = [];
  let at = 8;
  while (at + 12 <= raw.length) {
    const length = raw.readUInt32BE(at);
    const type = raw.toString('latin1', at + 4, at + 8);
    const data = raw.subarray(at + 8, at + 8 + length);
    const zero = data.indexOf(0);
    try {
      if (type === 'zTXt' && zero >= 0) parts.push([`png zTXt ${data.toString('latin1', 0, zero)}`, inflateSync(data.subarray(zero + 2))]);
      if (type === 'iTXt' && zero >= 0 && data[zero + 1] === 1) {
        // keyword, 0, compressed flag, method, language, 0, translated keyword, 0, text
        let text = zero + 3;
        text = data.indexOf(0, text) + 1;
        text = data.indexOf(0, text) + 1;
        parts.push([`png iTXt ${data.toString('latin1', 0, zero)}`, inflateSync(data.subarray(text))]);
      }
    } catch {
      parts.push([`png ${type} (did not unpack)`, null]);
    }
    at += 12 + length;
  }
  return parts;
}

export function unpackBinary(raw) {
  try {
    if (raw.subarray(0, 4).equals(ZSTD)) return zstdParts(raw);
    if (raw.readUInt32LE(0) === 0x04034b50) return zipParts(raw);
    if (raw.toString('latin1', 0, 5) === '%PDF-') return pdfParts(raw);
    if (raw.toString('latin1', 1, 4) === 'PNG') return pngParts(raw);
  } catch (error) {
    return [[`could not unpack: ${error.message}`, null]];
  }
  return [];
}
