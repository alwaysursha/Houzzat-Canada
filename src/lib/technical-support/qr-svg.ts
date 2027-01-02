/**
 * Local QR encoder for authenticator otpauth URIs.
 * Byte mode, ECC M, versions 1-10. No network or third-party QR services.
 */

const ECC_M_CODEWORDS = [0, 10, 16, 26, 36, 48, 64, 72, 88, 110, 130];
const ECC_M_BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const TOTAL_CODEWORDS = [
  0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346,
];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255]!;
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a]! + LOG[b]!]!;
}

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j]!;
      next[j + 1] ^= gfMul(poly[j]!, EXP[i]!);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: number[], degree: number): number[] {
  const gen = rsGenerator(degree);
  const ecc = new Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ ecc[0]!;
    ecc.shift();
    ecc.push(0);
    if (factor === 0) continue;
    for (let i = 0; i < degree; i += 1) {
      ecc[i] ^= gfMul(gen[i + 1]!, factor);
    }
  }
  return ecc;
}

function chooseVersion(byteLength: number): number {
  for (let version = 1; version <= 10; version += 1) {
    const dataCodewords = TOTAL_CODEWORDS[version]! - ECC_M_CODEWORDS[version]!;
    const headerBits = 4 + (version < 10 ? 8 : 16);
    if (headerBits + byteLength * 8 + 4 <= dataCodewords * 8) return version;
  }
  throw new Error("QR payload is too large");
}

function encodeData(text: string, version: number): number[] {
  const bytes = Array.from(new TextEncoder().encode(text));
  const dataCodewords = TOTAL_CODEWORDS[version]! - ECC_M_CODEWORDS[version]!;
  const bits: number[] = [];
  const pushBits = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) pushBits(byte, 8);
  const capacity = dataCodewords * 8;
  pushBits(0, Math.min(4, capacity - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j += 1) value = (value << 1) | bits[i + j]!;
    data.push(value);
  }
  const pads = [0xec, 0x11];
  let padIndex = 0;
  while (data.length < dataCodewords) {
    data.push(pads[padIndex % 2]!);
    padIndex += 1;
  }
  return data;
}

function interleave(data: number[], version: number): number[] {
  const blockCount = ECC_M_BLOCKS[version]!;
  const eccLen = ECC_M_CODEWORDS[version]! / blockCount;
  const shortLen = Math.floor(data.length / blockCount);
  const longBlocks = data.length % blockCount;
  const blocks: number[][] = [];
  const eccs: number[][] = [];
  let offset = 0;
  for (let i = 0; i < blockCount; i += 1) {
    const len = shortLen + (i >= blockCount - longBlocks ? 1 : 0);
    const block = data.slice(offset, offset + len);
    offset += len;
    blocks.push(block);
    eccs.push(rsEncode(block, eccLen));
  }
  const out: number[] = [];
  const maxData = Math.max(...blocks.map((block) => block.length));
  for (let i = 0; i < maxData; i += 1) {
    for (const block of blocks) {
      if (i < block.length) out.push(block[i]!);
    }
  }
  for (let i = 0; i < eccLen; i += 1) {
    for (const ecc of eccs) out.push(ecc[i]!);
  }
  return out;
}

function sizeForVersion(version: number): number {
  return 21 + (version - 1) * 4;
}

const ALIGNMENT_POSITIONS: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

function alignmentPositions(version: number): number[] {
  return ALIGNMENT_POSITIONS[version] ?? [];
}

type Matrix = { size: number; modules: Int8Array; reserved: Uint8Array };

function createMatrix(version: number): Matrix {
  const size = sizeForVersion(version);
  return {
    size,
    modules: new Int8Array(size * size),
    reserved: new Uint8Array(size * size),
  };
}

function setModule(matrix: Matrix, x: number, y: number, dark: boolean, reserve = true) {
  const idx = y * matrix.size + x;
  matrix.modules[idx] = dark ? 1 : 0;
  if (reserve) matrix.reserved[idx] = 1;
}

function drawFinder(matrix: Matrix, x: number, y: number) {
  for (let dy = -1; dy <= 7; dy += 1) {
    for (let dx = -1; dx <= 7; dx += 1) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= matrix.size || yy >= matrix.size) continue;
      const dark =
        dx >= 0 &&
        dx <= 6 &&
        dy >= 0 &&
        dy <= 6 &&
        (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
      setModule(matrix, xx, yy, dark);
    }
  }
}

function drawAlignments(matrix: Matrix, version: number) {
  const positions = alignmentPositions(version);
  for (const y of positions) {
    for (const x of positions) {
      if (
        (x === 6 && y === 6) ||
        (x === 6 && y === matrix.size - 7) ||
        (x === matrix.size - 7 && y === 6)
      ) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const dark = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
          setModule(matrix, x + dx, y + dy, dark);
        }
      }
    }
  }
}

function drawTiming(matrix: Matrix) {
  for (let i = 8; i < matrix.size - 8; i += 1) {
    if (!matrix.reserved[6 * matrix.size + i]) setModule(matrix, i, 6, i % 2 === 0);
    if (!matrix.reserved[i * matrix.size + 6]) setModule(matrix, 6, i, i % 2 === 0);
  }
}

function reserveFormat(matrix: Matrix, version: number) {
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      matrix.reserved[8 * matrix.size + i] = 1;
      matrix.reserved[i * matrix.size + 8] = 1;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    matrix.reserved[8 * matrix.size + (matrix.size - 1 - i)] = 1;
    matrix.reserved[(matrix.size - 1 - i) * matrix.size + 8] = 1;
  }
  setModule(matrix, 8, matrix.size - 8, true);
  if (version >= 7) {
    for (let i = 0; i < 6; i += 1) {
      for (let j = 0; j < 3; j += 1) {
        matrix.reserved[i * matrix.size + (matrix.size - 11 + j)] = 1;
        matrix.reserved[(matrix.size - 11 + j) * matrix.size + i] = 1;
      }
    }
  }
}

function versionBits(version: number): number {
  let bits = version << 12;
  for (let i = 17; i >= 12; i -= 1) {
    if ((bits >>> i) & 1) bits ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | (bits & 0xfff);
}

function drawVersion(matrix: Matrix, version: number) {
  if (version < 7) return;
  const bits = versionBits(version);
  for (let i = 0; i < 18; i += 1) {
    const dark = ((bits >>> i) & 1) === 1;
    const a = Math.floor(i / 3);
    const b = (i % 3) + matrix.size - 11;
    setModule(matrix, b, a, dark);
    setModule(matrix, a, b, dark);
  }
}

function maskBit(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    case 7:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function placeData(matrix: Matrix, data: number[], mask: number) {
  const bits: number[] = [];
  for (const byte of data) {
    for (let i = 7; i >= 0; i -= 1) bits.push((byte >>> i) & 1);
  }
  let bitIndex = 0;
  let upward = true;
  for (let x = matrix.size - 1; x > 0; x -= 2) {
    if (x === 6) x -= 1;
    for (let i = 0; i < matrix.size; i += 1) {
      const y = upward ? matrix.size - 1 - i : i;
      for (const dx of [0, -1]) {
        const xx = x + dx;
        const idx = y * matrix.size + xx;
        if (matrix.reserved[idx]) continue;
        const bit = bitIndex < bits.length ? bits[bitIndex]! : 0;
        bitIndex += 1;
        const dark = Boolean(bit) !== maskBit(mask, xx, y);
        matrix.modules[idx] = dark ? 1 : 0;
      }
    }
    upward = !upward;
  }
}

function formatBits(mask: number): number {
  const data = (0b00 << 3) | mask; // ECC M
  let bits = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((bits >>> i) & 1) bits ^= 0b10100110111 << (i - 10);
  }
  return ((data << 10) | bits) ^ 0b101010000010010;
}

function drawFormat(matrix: Matrix, mask: number) {
  const bits = formatBits(mask);
  const coordsA = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const coordsB = [
    [matrix.size - 1, 8], [matrix.size - 2, 8], [matrix.size - 3, 8], [matrix.size - 4, 8],
    [matrix.size - 5, 8], [matrix.size - 6, 8], [matrix.size - 7, 8], [matrix.size - 8, 8],
    [8, matrix.size - 7], [8, matrix.size - 6], [8, matrix.size - 5], [8, matrix.size - 4],
    [8, matrix.size - 3], [8, matrix.size - 2], [8, matrix.size - 1],
  ];
  for (let i = 0; i < 15; i += 1) {
    const dark = ((bits >>> i) & 1) === 1;
    setModule(matrix, coordsA[i]![0]!, coordsA[i]![1]!, dark);
    setModule(matrix, coordsB[i]![0]!, coordsB[i]![1]!, dark);
  }
}

function penalty(matrix: Matrix): number {
  let score = 0;
  const darkAt = (x: number, y: number) => matrix.modules[y * matrix.size + x] === 1;
  for (let y = 0; y < matrix.size; y += 1) {
    let run = 1;
    for (let x = 1; x < matrix.size; x += 1) {
      if (darkAt(x, y) === darkAt(x - 1, y)) run += 1;
      else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let x = 0; x < matrix.size; x += 1) {
    let run = 1;
    for (let y = 1; y < matrix.size; y += 1) {
      if (darkAt(x, y) === darkAt(x, y - 1)) run += 1;
      else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let y = 0; y < matrix.size - 1; y += 1) {
    for (let x = 0; x < matrix.size - 1; x += 1) {
      const dark = darkAt(x, y);
      if (dark === darkAt(x + 1, y) && dark === darkAt(x, y + 1) && dark === darkAt(x + 1, y + 1)) {
        score += 3;
      }
    }
  }
  return score;
}

function buildMatrix(text: string): Matrix {
  const version = chooseVersion(new TextEncoder().encode(text).length);
  const data = interleave(encodeData(text, version), version);
  let best: Matrix | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    const matrix = createMatrix(version);
    drawFinder(matrix, 0, 0);
    drawFinder(matrix, matrix.size - 7, 0);
    drawFinder(matrix, 0, matrix.size - 7);
    drawAlignments(matrix, version);
    drawTiming(matrix);
    reserveFormat(matrix, version);
    placeData(matrix, data, mask);
    drawFormat(matrix, mask);
    drawVersion(matrix, version);
    const score = penalty(matrix);
    if (score < bestScore) {
      best = matrix;
      bestScore = score;
    }
  }
  return best!;
}

export function technicalMfaQrSvg(text: string, size = 196): string {
  const matrix = buildMatrix(text);
  const quiet = 4;
  const dim = matrix.size + quiet * 2;
  const cells: string[] = [];
  for (let y = 0; y < matrix.size; y += 1) {
    for (let x = 0; x < matrix.size; x += 1) {
      if (matrix.modules[y * matrix.size + x] === 1) {
        cells.push(`<rect x="${x + quiet}" y="${y + quiet}" width="1" height="1"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="Authenticator QR code"><rect width="${dim}" height="${dim}" fill="#fff"/><g fill="#111">${cells.join("")}</g></svg>`;
}
