/* ==========================================================================
   Pure-JS ISO/IEC 18004 QR Code SVG Generator (Zero external dependencies)
   Works 100% client-side on GitHub Pages and offline! Supports Versions 1-12.
   ========================================================================== */

(function (global) {
  "use strict";

  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const root = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenPoly(ecLen);
    const res = new Array(ecLen).fill(0);
    for (let k = 0; k < data.length; k++) {
      const factor = data[k] ^ res[0];
      res.shift();
      res.push(0);
      if (factor !== 0) {
        for (let i = 0; i < ecLen; i++) {
          res[i] ^= gfMul(gen[i + 1], factor);
        }
      }
    }
    return res;
  }

  // EC Level L specs (ecIndicator = 0b01) for Versions 1..12 (handles up to ~360 bytes!)
  const SPECS_L = {
    1: { totalData: 19, ecPerBlock: 7, groups: [[1, 19]], align: [], rem: 0 },
    2: { totalData: 34, ecPerBlock: 10, groups: [[1, 34]], align: [6, 18], rem: 7 },
    3: { totalData: 55, ecPerBlock: 15, groups: [[1, 55]], align: [6, 22], rem: 7 },
    4: { totalData: 80, ecPerBlock: 20, groups: [[1, 80]], align: [6, 26], rem: 7 },
    5: { totalData: 108, ecPerBlock: 26, groups: [[1, 108]], align: [6, 30], rem: 7 },
    6: { totalData: 136, ecPerBlock: 18, groups: [[2, 68]], align: [6, 34], rem: 7 },
    7: { totalData: 156, ecPerBlock: 20, groups: [[2, 78]], align: [6, 22, 38], rem: 0 },
    8: { totalData: 194, ecPerBlock: 24, groups: [[2, 97]], align: [6, 24, 42], rem: 0 },
    9: { totalData: 232, ecPerBlock: 30, groups: [[2, 116]], align: [6, 26, 46], rem: 0 },
    10: { totalData: 274, ecPerBlock: 18, groups: [[2, 68], [2, 69]], align: [6, 28, 50], rem: 0 },
    11: { totalData: 324, ecPerBlock: 20, groups: [[4, 81]], align: [6, 30, 54], rem: 0 },
    12: { totalData: 370, ecPerBlock: 24, groups: [[2, 92], [2, 93]], align: [6, 32, 58], rem: 0 },
  };

  function formatBits(ecIndicator, mask) {
    const data = (ecIndicator << 3) | mask;
    let rem = data << 10;
    for (let i = 4; i >= 0; i--) {
      if (rem & (1 << (i + 10))) rem ^= 0x537 << i;
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(version) {
    let rem = version << 12;
    for (let i = 5; i >= 0; i--) {
      if (rem & (1 << (i + 12))) rem ^= 0x1f25 << i;
    }
    return (version << 12) | rem;
  }

  function maskFn(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  }

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(str);
    }
    const encoded = unescape(encodeURIComponent(str));
    const out = new Uint8Array(encoded.length);
    for (let i = 0; i < encoded.length; i++) out[i] = encoded.charCodeAt(i);
    return out;
  }

  function makeQrMatrix(text) {
    const payload = toUtf8Bytes(text);
    let version = null;
    for (let v = 1; v <= 12; v++) {
      const lenBits = v <= 9 ? 8 : 16;
      const headerBytes = Math.ceil((4 + lenBits) / 8);
      if (payload.length + headerBytes <= SPECS_L[v].totalData) {
        version = v;
        break;
      }
    }
    if (!version) throw new Error("QRコードのデータ量が上限を超えています");

    const spec = SPECS_L[version];
    const bits = [0, 1, 0, 0]; // Byte mode
    const countBits = version <= 9 ? 8 : 16;
    for (let i = countBits - 1; i >= 0; i--) {
      bits.push((payload.length >> i) & 1);
    }
    for (let b = 0; b < payload.length; b++) {
      for (let i = 7; i >= 0; i--) bits.push((payload[b] >> i) & 1);
    }

    const maxBits = spec.totalData * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let val = 0;
      for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
      dataBytes.push(val);
    }
    const pads = [0xec, 0x11];
    let pIdx = 0;
    while (dataBytes.length < spec.totalData) {
      dataBytes.push(pads[pIdx++ % 2]);
    }

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [cnt, dLen] of spec.groups) {
      for (let c = 0; c < cnt; c++) {
        const blk = dataBytes.slice(offset, offset + dLen);
        offset += dLen;
        dataBlocks.push(blk);
        ecBlocks.push(rsEncode(blk, spec.ecPerBlock));
      }
    }

    const interleaved = [];
    const maxDLen = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDLen; i++) {
      for (const b of dataBlocks) if (i < b.length) interleaved.push(b[i]);
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (const eb of ecBlocks) interleaved.push(eb[i]);
    }

    const finalBits = [];
    for (const byte of interleaved) {
      for (let i = 7; i >= 0; i--) finalBits.push((byte >> i) & 1);
    }
    for (let i = 0; i < spec.rem; i++) finalBits.push(0);

    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

    function setFunc(r, c, dark) {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        modules[r][c] = dark;
        isFunc[r][c] = true;
      }
    }

    function placeFinder(top, left) {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = top + dr;
          const c = left + dc;
          if (r >= 0 && r < size && c >= 0 && c < size) {
            const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
            const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
            const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
            setFunc(r, c, inOuter && (onBorder || inCenter));
          }
        }
      }
    }

    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    for (const ar of spec.align) {
      for (const ac of spec.align) {
        if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const m = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(ar + dr, ac + dc, m === 0 || m === 2);
          }
        }
      }
    }

    setFunc(4 * version + 9, 8, true);
    for (let i = 0; i < 9; i++) {
      if (!isFunc[8][i]) setFunc(8, i, false);
      if (!isFunc[i][8]) setFunc(i, 8, false);
    }
    for (let i = 0; i < 8; i++) {
      setFunc(8, size - 1 - i, false);
      setFunc(size - 1 - i, 8, false);
    }

    if (version >= 7) {
      const vbits = versionBits(version);
      for (let i = 0; i < 18; i++) {
        const bit = ((vbits >> i) & 1) === 1;
        const r = Math.floor(i / 3);
        const c = size - 11 + (i % 3);
        setFunc(r, c, bit);
        setFunc(c, r, bit);
      }
    }

    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const r = upward ? size - 1 - step : step;
        for (const dc of [0, -1]) {
          const c = col + dc;
          if (!isFunc[r][c]) {
            modules[r][c] = bitIdx < finalBits.length ? finalBits[bitIdx] === 1 : false;
            bitIdx++;
          }
        }
      }
      upward = !upward;
    }

    function writeFormat(grid, maskId) {
      const fbits = formatBits(0b01, maskId);
      const coords1 = [
        [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
        [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
      ];
      for (let i = 0; i < 15; i++) {
        const [r, c] = coords1[i];
        grid[r][c] = ((fbits >> (14 - i)) & 1) === 1;
      }
      for (let i = 0; i < 7; i++) {
        grid[size - 1 - i][8] = ((fbits >> (14 - i)) & 1) === 1;
      }
      for (let i = 7; i < 15; i++) {
        grid[8][size - 15 + i] = ((fbits >> (14 - i)) & 1) === 1;
      }
    }

    // Use mask 2 or evaluate simplest low-penalty mask across 0..7
    let bestGrid = null;
    let bestPenalty = 1e9;
    for (let m = 0; m < 8; m++) {
      const cand = modules.map((row) => row.slice());
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && maskFn(m, r, c)) cand[r][c] = !cand[r][c];
        }
      }
      writeFormat(cand, m);
      // Quick penalty evaluation
      let pen = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (cand[r][c] === cand[r][c - 1]) run++;
          else {
            if (run >= 5) pen += 3 + (run - 5);
            run = 1;
          }
        }
        if (run >= 5) pen += 3 + (run - 5);
      }
      if (pen < bestPenalty) {
        bestPenalty = pen;
        bestGrid = cand;
      }
    }
    return bestGrid;
  }

  function renderQrSvgDataUrl(text, border = 4) {
    const matrix = makeQrMatrix(text);
    const size = matrix.length;
    const total = size + border * 2;
    const cmds = [];
    for (let r = 0; r < size; r++) {
      const y = r + border;
      let c = 0;
      while (c < size) {
        if (matrix[r][c]) {
          const start = c;
          while (c < size && matrix[r][c]) c++;
          const w = c - start;
          cmds.push(`M${start + border},${y}h${w}v1h-${w}z`);
        } else {
          c++;
        }
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff" rx="1.5"/><path d="${cmds.join("")}" fill="#111827"/></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  global.QRGenerator = {
    makeQrMatrix,
    renderQrSvgDataUrl,
  };
})(window);
