import type { PassportEnhanceOptions, PassportSuitId } from '../types/print';
import { loadImageElement } from './imageProcessing';
import suitBlackTieImg from '../assets/images/suit_black_tie_1797960791730.jpg';
import suitNavyTieImg from '../assets/images/suit_navy_tie_1797960793597.jpg';
import shirtWhiteFormalImg from '../assets/images/shirt_white_formal_1797960795331.jpg';
import blazerWomenBlackImg from '../assets/images/blazer_women_black_1797960794804.jpg';

export interface PassportBgPreset {
  id: string;
  labelEn: string;
  labelTa: string;
  color: string; // 'original' or hex
}

export const PASSPORT_BG_PRESETS: PassportBgPreset[] = [
  { id: 'original', labelEn: 'Original', labelTa: 'அசல்', color: 'original' },
  { id: 'white', labelEn: 'White', labelTa: 'வெள்ளை', color: '#FFFFFF' },
  { id: 'light-blue', labelEn: 'Light Blue', labelTa: 'லைட் ப்ளூ', color: '#D6ECFA' },
  { id: 'sky-blue', labelEn: 'Sky Blue', labelTa: 'ஸ்கை ப்ளூ', color: '#7EC8E3' },
  { id: 'studio-blue', labelEn: 'Studio Blue', labelTa: 'நீலம்', color: '#1E5F9E' },
  { id: 'soft-grey', labelEn: 'Soft Grey', labelTa: 'சாம்பல்', color: '#E5E7EB' },
];

export interface PassportSuitTemplate {
  id: PassportSuitId;
  labelEn: string;
  labelTa: string;
  imageUrl?: string;
  whiteKeyThreshold?: number;
}

export const PASSPORT_SUIT_TEMPLATES: PassportSuitTemplate[] = [
  { id: 'none', labelEn: 'None', labelTa: 'வேண்டாம்' },
  {
    id: 'suit-black-tie',
    labelEn: 'Black Suit',
    labelTa: 'கருப்பு கோட்',
    imageUrl: suitBlackTieImg,
    whiteKeyThreshold: 32,
  },
  {
    id: 'suit-navy-tie',
    labelEn: 'Navy Suit',
    labelTa: 'நேவி கோட்',
    imageUrl: suitNavyTieImg,
    whiteKeyThreshold: 32,
  },
  {
    id: 'shirt-white',
    labelEn: 'White Shirt',
    labelTa: 'வெள்ளை சட்டை',
    imageUrl: shirtWhiteFormalImg,
    whiteKeyThreshold: 14,
  },
  {
    id: 'blazer-women-black',
    labelEn: 'Women Blazer',
    labelTa: 'மகளிர் கோட்',
    imageUrl: blazerWomenBlackImg,
    whiteKeyThreshold: 32,
  },
];

export const DEFAULT_PASSPORT_ENHANCE: PassportEnhanceOptions = {
  bgColor: 'original',
  bgTolerance: 24,
  bgFeather: 1,
  suitId: 'none',
  suitScale: 1.05,
  suitOffsetX: 0,
  suitOffsetY: 0.62,
  suitBrightness: 1.0,
};

function colorDistSq(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
}

/** Light heuristic to protect warm human skin pixels inside the center portrait region */
function isLikelySkinTone(r: number, g: number, b: number): boolean {
  if (r < 60 || g < 35 || b < 20) return false;
  if (!(r > g && r > b)) return false;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const spread = max - min;
  // Warm skin tone typically has noticeable red > green > blue separation
  return spread >= 18 && r - g >= 8 && r - b >= 18;
}

/**
 * Sample dominant background colors strictly from outer top-left, top-right, and upper side walls.
 */
function sampleWallSeeds(
  data: Uint8ClampedArray,
  w: number,
  h: number
): Array<[number, number, number]> {
  const samples: Array<[number, number, number]> = [];
  const push = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    samples.push([data[idx], data[idx + 1], data[idx + 2]]);
  };

  // Top edge (skip tiny extreme top-center hair overlap if subject touches top)
  const stepX = Math.max(1, Math.floor(w / 24));
  for (let x = 0; x < w; x += stepX) {
    if (x < w * 0.3 || x > w * 0.7) {
      push(x, 0);
      if (h > 4) push(x, 2);
    }
  }
  // Upper-left & upper-right vertical borders (above shoulders)
  const sideEndY = Math.floor(h * 0.52);
  const stepY = Math.max(1, Math.floor(Math.max(1, sideEndY) / 14));
  for (let y = 0; y < sideEndY; y += stepY) {
    push(0, y);
    push(w - 1, y);
  }

  const clusters: Array<{ r: number; g: number; b: number; count: number }> = [];
  for (const [r, g, b] of samples) {
    let matched = false;
    for (const c of clusters) {
      if (colorDistSq(r, g, b, c.r, c.g, c.b) < 22 * 22) {
        const n = c.count + 1;
        c.r = (c.r * c.count + r) / n;
        c.g = (c.g * c.count + g) / n;
        c.b = (c.b * c.count + b) / n;
        c.count = n;
        matched = true;
        break;
      }
    }
    if (!matched && clusters.length < 3) {
      clusters.push({ r, g, b, count: 1 });
    }
  }

  clusters.sort((a, b) => b.count - a.count);
  return clusters.map((c) => [Math.round(c.r), Math.round(c.g), Math.round(c.b)]);
}

/**
 * Computes a binary background mask (1 = background, 0 = person kept 100% untouched).
 * Uses STRICT wall-seed color matching + hard Sobel-like edge barrier + center skin protection.
 * NO leaky pixel-to-pixel gradient chaining — never destroys the person's face, hair, or clothes!
 */
export function computeBackgroundMask(
  sourceImg: HTMLImageElement,
  w: number,
  h: number,
  tolerance: number
): Uint8Array {
  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Uint8Array(w * h);
  ctx.drawImage(sourceImg, 0, 0, w, h);

  const data = ctx.getImageData(0, 0, w, h).data;
  const seeds = sampleWallSeeds(data, w, h);
  const total = w * h;
  const mask = new Uint8Array(total);
  if (seeds.length === 0) return mask;

  // Compute fast grayscale luminance + local edge magnitude so hair/face/shoulder outlines stop flood-fill
  const lum = new Float32Array(total);
  for (let p = 0; p < total; p += 1) {
    const i4 = p * 4;
    lum[p] = data[i4] * 0.299 + data[i4 + 1] * 0.587 + data[i4 + 2] * 0.114;
  }

  const edgeThreshold = Math.max(14, 34 - tolerance * 0.2);
  const tolSq = Math.max(6, Math.min(60, tolerance)) ** 2;

  const matchesWall = (p: number): boolean => {
    const i4 = p * 4;
    const r = data[i4];
    const g = data[i4 + 1];
    const b = data[i4 + 2];
    const x = p % w;
    const y = (p - x) / w;

    // Protect likely warm skin inside the central head/face zone unless very close to wall seed
    const inFaceZone = x > w * 0.24 && x < w * 0.76 && y > h * 0.14 && y < h * 0.85;
    const effectiveTolSq = inFaceZone && isLikelySkinTone(r, g, b) ? tolSq * 0.28 : tolSq;

    for (let s = 0; s < seeds.length; s += 1) {
      const seed = seeds[s];
      if (colorDistSq(r, g, b, seed[0], seed[1], seed[2]) <= effectiveTolSq) {
        return true;
      }
    }
    return false;
  };

  const isHardEdge = (p: number, np: number): boolean => {
    return Math.abs(lum[p] - lum[np]) > edgeThreshold;
  };

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (p: number) => {
    if (visited[p] || !matchesWall(p)) return;
    visited[p] = 1;
    mask[p] = 1;
    queue[tail++] = p;
  };

  // Seed strictly from outer top, upper-left, and upper-right borders
  for (let x = 0; x < w; x += 1) {
    trySeed(x);
  }
  const sideEndY = Math.floor(h * 0.82);
  for (let y = 1; y < sideEndY; y += 1) {
    trySeed(y * w);
    trySeed(y * w + (w - 1));
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;

    const step = (np: number) => {
      if (visited[np]) return;
      visited[np] = 1;
      if (!isHardEdge(p, np) && matchesWall(np)) {
        mask[np] = 1;
        queue[tail++] = np;
      }
    };

    if (x > 0) step(p - 1);
    if (x < w - 1) step(p + 1);
    if (y > 0) step(p - w);
    if (y < h - 1) step(p + w);
  }

  return mask;
}

/**
 * Applies a binary background mask (with optional manual erase/restore brush edits)
 * onto the full-resolution source image WITHOUT degrading a single pixel of the person!
 */
export function applyMaskToImageCanvas(
  sourceImg: HTMLImageElement,
  mask: Uint8Array,
  maskW: number,
  maskH: number,
  bgColor: string,
  feather: number,
  maxDim: number
): HTMLCanvasElement {
  const ratio = Math.min(1, maxDim / Math.max(1, sourceImg.width, sourceImg.height));
  const w = Math.max(1, Math.round(sourceImg.width * ratio));
  const h = Math.max(1, Math.round(sourceImg.height * ratio));

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  // Draw crisp untouched original photo first
  ctx.drawImage(sourceImg, 0, 0, w, h);
  if (bgColor === 'original') return out;

  // Build soft-edged alpha overlay of the background color at mask resolution
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = maskW;
  bgCanvas.height = maskH;
  const bgCtx = bgCanvas.getContext('2d');
  if (!bgCtx) return out;

  const rHex = parseInt(bgColor.slice(1, 3), 16) || 255;
  const gHex = parseInt(bgColor.slice(3, 5), 16) || 255;
  const bHex = parseInt(bgColor.slice(5, 7), 16) || 255;

  const bgImgData = bgCtx.createImageData(maskW, maskH);
  const bgData = bgImgData.data;
  const total = maskW * maskH;

  // Soft 1-2px feather strictly on background pixels right next to the person (person pixels stay 100% alpha=255!)
  const fRad = Math.max(0, Math.min(2, Math.round(feather)));
  for (let y = 0; y < maskH; y += 1) {
    const row = y * maskW;
    for (let x = 0; x < maskW; x += 1) {
      const p = row + x;
      const i4 = p * 4;
      bgData[i4] = rHex;
      bgData[i4 + 1] = gHex;
      bgData[i4 + 2] = bHex;

      if (!mask[p]) {
        bgData[i4 + 3] = 0; // Keep 100% original person pixel untouched!
        continue;
      }

      if (fRad === 0 || x < fRad || x >= maskW - fRad || y < fRad || y >= maskH - fRad) {
        bgData[i4 + 3] = 255;
        continue;
      }

      let personNeighbors = 0;
      let checked = 0;
      for (let dy = -fRad; dy <= fRad; dy += 1) {
        const nRow = (y + dy) * maskW;
        for (let dx = -fRad; dx <= fRad; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          checked += 1;
          if (!mask[nRow + x + dx]) personNeighbors += 1;
        }
      }
      if (personNeighbors > 0) {
        // Gentle blend right at the hair/shoulder edge
        bgData[i4 + 3] = Math.round(255 * Math.max(0.25, 1 - (personNeighbors / checked) * 0.72));
      } else {
        bgData[i4 + 3] = 255;
      }
    }
  }

  // Paint the background overlay strictly over background pixels (0% touch to interior person!)
  bgCtx.putImageData(bgImgData, 0, 0);
  ctx.drawImage(bgCanvas, 0, 0, w, h);

  // Clear unused reference hint
  void total;
  return out;
}

/**
 * Resizes a binary mask cleanly with nearest-neighbor when exporting full-res.
 */
export function scaleMask(
  src: Uint8Array,
  sw: number,
  sh: number,
  dw: number,
  dh: number
): Uint8Array {
  if (sw === dw && sh === dh) return src;
  const out = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y += 1) {
    const sy = Math.min(sh - 1, Math.floor((y / dh) * sh));
    const dRow = y * dw;
    const sRow = sy * sw;
    for (let x = 0; x < dw; x += 1) {
      const sx = Math.min(sw - 1, Math.floor((x / dw) * sw));
      out[dRow + x] = src[sRow + sx];
    }
  }
  return out;
}

/**
 * Cuts away the raised white/grey "ghost mannequin" inner back-collar wall above the tie knot
 * or blouse neckline so ONLY the crisp coat, front collar tips, shirt, and tie remain!
 * No white beard / cup above the person's chin!
 */
function cutOutInnerBackCollar(ctx: CanvasRenderingContext2D, w: number, h: number, suitId: PassportSuitId) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000000';
  ctx.beginPath();

  if (suitId === 'suit-black-tie') {
    // Trace the crisp top edge of the white folded collar wings down to the navy tie knot
    ctx.moveTo(w * 0.396, 0);
    ctx.lineTo(w * 0.604, 0);
    ctx.lineTo(w * 0.598, h * 0.080);
    ctx.quadraticCurveTo(w * 0.576, h * 0.145, w * 0.530, h * 0.189);
    ctx.lineTo(w * 0.470, h * 0.189);
    ctx.quadraticCurveTo(w * 0.424, h * 0.145, w * 0.402, h * 0.080);
    ctx.closePath();
    ctx.fill();
  } else if (suitId === 'suit-navy-tie') {
    // Trace the white folded collar wings down to the burgundy tie knot, removing the white back wall & neck tag
    ctx.moveTo(w * 0.398, 0);
    ctx.lineTo(w * 0.602, 0);
    ctx.lineTo(w * 0.594, h * 0.104);
    ctx.quadraticCurveTo(w * 0.570, h * 0.165, w * 0.534, h * 0.198);
    ctx.lineTo(w * 0.466, h * 0.198);
    ctx.quadraticCurveTo(w * 0.430, h * 0.165, w * 0.406, h * 0.104);
    ctx.closePath();
    ctx.fill();
  } else if (suitId === 'shirt-white') {
    // Trace strictly inside the front collar folds down to the top button neckline
    ctx.moveTo(w * 0.404, 0);
    ctx.lineTo(w * 0.596, 0);
    ctx.lineTo(w * 0.592, h * 0.082);
    ctx.quadraticCurveTo(w * 0.562, h * 0.155, w * 0.50, h * 0.211);
    ctx.quadraticCurveTo(w * 0.438, h * 0.155, w * 0.408, h * 0.082);
    ctx.closePath();
    ctx.fill();
  } else if (suitId === 'blazer-women-black') {
    // Remove raised black back-collar bar AND flat white inner wall down to the curved blouse neckline
    ctx.moveTo(w * 0.382, 0);
    ctx.lineTo(w * 0.618, 0);
    ctx.lineTo(w * 0.614, h * 0.148);
    ctx.lineTo(w * 0.610, h * 0.232);
    ctx.quadraticCurveTo(w * 0.562, h * 0.304, w * 0.50, h * 0.306);
    ctx.quadraticCurveTo(w * 0.438, h * 0.304, w * 0.390, h * 0.232);
    ctx.lineTo(w * 0.386, h * 0.148);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

const suitCanvasCache = new Map<PassportSuitId, HTMLCanvasElement>();

/**
 * Strips pure white outer background via edge BFS flood-fill AND cuts away the raised
 * inner back-collar wall so ONLY the crisp coat/shirt/tie remains — ready to drag onto shoulders.
 */
export async function getTransparentSuitCanvas(
  suitId: PassportSuitId
): Promise<HTMLCanvasElement | null> {
  if (suitId === 'none') return null;
  const cached = suitCanvasCache.get(suitId);
  if (cached) return cached;

  const tpl = PASSPORT_SUIT_TEMPLATES.find((t) => t.id === suitId);
  if (!tpl?.imageUrl) return null;

  const img = await loadImageElement(tpl.imageUrl);
  const w = img.width;
  const h = img.height;
  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const threshold = tpl.whiteKeyThreshold ?? 32;
  const minVal = 255 - threshold;

  const isOuterWhite = (idx4: number): boolean => {
    const r = data[idx4];
    const g = data[idx4 + 1];
    const b = data[idx4 + 2];
    return r >= minVal && g >= minVal && b >= minVal;
  };

  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const enqueue = (p: number) => {
    if (visited[p]) return;
    visited[p] = 1;
    queue[tail++] = p;
  };

  for (let x = 0; x < w; x += 1) {
    enqueue(x);
    enqueue((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y += 1) {
    enqueue(y * w);
    enqueue(y * w + (w - 1));
  }

  while (head < tail) {
    const p = queue[head++];
    const idx4 = p * 4;
    if (!isOuterWhite(idx4)) continue;
    data[idx4 + 3] = 0;

    const x = p % w;
    const y = (p - x) / w;
    if (x > 0 && !visited[p - 1]) {
      visited[p - 1] = 1;
      queue[tail++] = p - 1;
    }
    if (x < w - 1 && !visited[p + 1]) {
      visited[p + 1] = 1;
      queue[tail++] = p + 1;
    }
    if (y > 0 && !visited[p - w]) {
      visited[p - w] = 1;
      queue[tail++] = p - w;
    }
    if (y < h - 1 && !visited[p + w]) {
      visited[p + w] = 1;
      queue[tail++] = p + w;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Remove the ghost-mannequin raised white back-collar / neck-wall cleanly!
  cutOutInnerBackCollar(ctx, w, h, suitId);

  // Trim empty transparent margins so dragging & scaling feels exact
  const afterData = ctx.getImageData(0, 0, w, h).data;
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      if (afterData[(row + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    suitCanvasCache.set(suitId, work);
    return work;
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const trimmed = document.createElement('canvas');
  trimmed.width = cropW;
  trimmed.height = cropH;
  const tCtx = trimmed.getContext('2d');
  if (tCtx) {
    tCtx.drawImage(work, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
  }
  suitCanvasCache.set(suitId, trimmed);
  return trimmed;
}

/**
 * Draws the optional Coat & Tie overlay directly on top of any base canvas (100% lossless to the photo!).
 */
export async function drawSuitOverlayOnCanvas(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  options: PassportEnhanceOptions
): Promise<void> {
  if (options.suitId === 'none') return;
  const suitCanvas = await getTransparentSuitCanvas(options.suitId);
  if (!suitCanvas) return;

  const drawW = canvasW * options.suitScale;
  const drawH = (suitCanvas.height / Math.max(1, suitCanvas.width)) * drawW;
  const drawX = (canvasW - drawW) / 2 + options.suitOffsetX * canvasW;
  const drawY = options.suitOffsetY * canvasH;

  ctx.save();
  if (Math.abs(options.suitBrightness - 1) > 0.01) {
    ctx.filter = `brightness(${options.suitBrightness.toFixed(2)})`;
  }
  ctx.drawImage(suitCanvas, drawX, drawY, drawW, drawH);
  ctx.restore();
}
