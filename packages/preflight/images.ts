import { closeSync, fstatSync, openSync, readSync } from 'node:fs';

const maxKB = 5000;
const maxSide = 4096;
type Dimensions = [width: number, height: number];

export function isImage(path: string): boolean {
  return /\.(png|jpe?g|gif|webp)$/i.test(path);
}

// Skip JPEG metadata by segment length until a start-of-frame marker.
function jpegDimensions(fd: number): Dimensions | undefined {
  const segment = Buffer.alloc(9);
  let offset = 2;
  for (let i = 0; i < 1024; i++) {
    if (readSync(fd, segment, 0, 9, offset) < 9 || segment[0] !== 0xff) return;
    const marker = segment.readUInt8(1);
    if (marker === 0xff) { // Fill byte.
      offset++;
      continue;
    }
    const length = segment.readUInt16BE(2);
    if (length < 2 || marker === 0xda || marker === 0xd9) return;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8) return;
      return [segment.readUInt16BE(7), segment.readUInt16BE(5)];
    }
    offset += 2 + length;
  }
}

function dimensions(fd: number): Dimensions | undefined {
  const header = Buffer.alloc(30);
  const n = readSync(fd, header, 0, header.length, 0);
  if (n >= 24 && header.toString('hex', 0, 8) === '89504e470d0a1a0a' &&
      header.toString('ascii', 12, 16) === 'IHDR') {
    return [header.readUInt32BE(16), header.readUInt32BE(20)];
  }
  if (n >= 10 && /^GIF8[79]a$/.test(header.toString('ascii', 0, 6))) {
    return [header.readUInt16LE(6), header.readUInt16LE(8)];
  }
  if (header[0] === 0xff && header[1] === 0xd8) return jpegDimensions(fd);
  if (header.toString('ascii', 0, 4) !== 'RIFF' || header.toString('ascii', 8, 12) !== 'WEBP') return;
  const chunk = header.toString('ascii', 12, 16);
  if (chunk === 'VP8X' && n >= 30) {
    return [1 + header.readUIntLE(24, 3), 1 + header.readUIntLE(27, 3)];
  }
  if (chunk === 'VP8L' && n >= 25 && header[20] === 0x2f) {
    const packed = header.readUInt32LE(21);
    return [1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff)];
  }
  if (chunk === 'VP8 ' && n >= 30 && header.readUIntBE(23, 3) === 0x9d012a) {
    return [header.readUInt16LE(26) & 0x3fff, header.readUInt16LE(28) & 0x3fff];
  }
}

export function checkImage(path: string): { rule: string; message: string }[] {
  const fd = openSync(path, 'r');
  try {
    const findings = [];
    const bytes = fstatSync(fd).size;
    if (bytes > maxKB * 1000) {
      findings.push({ rule: 'image-size', message: `${bytes} bytes exceeds ${maxKB} KB` });
    }
    const size = dimensions(fd);
    if (!size || !size[0] || !size[1]) {
      findings.push({ rule: 'image-header', message: 'Cannot read image dimensions' });
    } else if (size[0] > maxSide || size[1] > maxSide) {
      findings.push({ rule: 'image-dimensions', message: `${size.join('x')} exceeds ${maxSide} px per side` });
    }
    return findings;
  } finally {
    closeSync(fd);
  }
}
