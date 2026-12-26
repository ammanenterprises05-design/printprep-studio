import * as XLSX from 'xlsx';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type {
  CropRect,
  FilterPreset,
  ImageTransform,
} from '../types/print';

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image'));
    img.src = src;
  });
}


/**
 * Safe border trimmer for normal photos: trims only solid/uniform outer borders
 * (e.g. black letterbox bars or white scanner margins) without touching the photo itself.
 */
export async function detectUniformMargins(dataUrl: string): Promise<CropRect> {
  const img = await loadImageElement(dataUrl);
  const maxSample = 240;
  const scale = Math.min(1, maxSample / Math.max(img.width, img.height));
  const w = Math.max(32, Math.round(img.width * scale));
  const h = Math.max(32, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { x: 0, y: 0, width: 1, height: 1 };

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const rowUniform = (y: number) => {
    let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
    for (let x = 0; x < w; x += 2) {
      const i = (y * w + x) * 4;
      if (data[i] < minR) minR = data[i];
      if (data[i] > maxR) maxR = data[i];
      if (data[i + 1] < minG) minG = data[i + 1];
      if (data[i + 1] > maxG) maxG = data[i + 1];
      if (data[i + 2] < minB) minB = data[i + 2];
      if (data[i + 2] > maxB) maxB = data[i + 2];
    }
    return maxR - minR < 26 && maxG - minG < 26 && maxB - minB < 26;
  };

  const colUniform = (x: number) => {
    let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
    for (let y = 0; y < h; y += 2) {
      const i = (y * w + x) * 4;
      if (data[i] < minR) minR = data[i];
      if (data[i] > maxR) maxR = data[i];
      if (data[i + 1] < minG) minG = data[i + 1];
      if (data[i + 1] > maxG) maxG = data[i + 1];
      if (data[i + 2] < minB) minB = data[i + 2];
      if (data[i + 2] > maxB) maxB = data[i + 2];
    }
    return maxR - minR < 26 && maxG - minG < 26 && maxB - minB < 26;
  };

  let top = 0;
  let bottom = h - 1;
  let left = 0;
  let right = w - 1;

  while (top < h * 0.35 && rowUniform(top)) top++;
  while (bottom > h * 0.65 && rowUniform(bottom)) bottom--;
  while (left < w * 0.35 && colUniform(left)) left++;
  while (right > w * 0.65 && colUniform(right)) right--;

  const normW = (right - left + 1) / w;
  const normH = (bottom - top + 1) / h;
  if (normW < 0.3 || normH < 0.3 || (normW > 0.96 && normH > 0.96)) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  return { x: left / w, y: top / h, width: normW, height: normH };
}

/**
 * Edge-Stopped Perimeter Flood-Fill + Largest Center-Overlapping Component Detector.
 * Walks inward from image borders through smooth background pixels (even across shadows),
 * stops at the outer boundary of an ID card/document (protecting white interiors!),
 * and isolates the main centered card/document bounding box.
 */
export async function detectDocumentBounds(dataUrl: string): Promise<CropRect> {
  const img = await loadImageElement(dataUrl);
  const maxSample = 240;
  const scale = Math.min(1, maxSample / Math.max(img.width, img.height));
  const w = Math.max(48, Math.round(img.width * scale));
  const h = Math.max(48, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { x: 0, y: 0, width: 1, height: 1 };

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Smoothed 3x3 luminance to suppress sensor grain while preserving card edges
  const rawLum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    rawLum[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
  }
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = y + dy;
          const nx = x + dx;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            sum += rawLum[ny * w + nx];
            cnt++;
          }
        }
      }
      lum[y * w + x] = sum / cnt;
    }
  }

  const edge = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx =
        -lum[i - w - 1] +
        lum[i - w + 1] -
        2 * lum[i - 1] +
        2 * lum[i + 1] -
        lum[i + w - 1] +
        lum[i + w + 1];
      const gy =
        -lum[i - w - 1] -
        2 * lum[i - w] -
        lum[i - w + 1] +
        lum[i + w - 1] +
        2 * lum[i + w] +
        lum[i + w + 1];
      edge[i] = Math.abs(gx) + Math.abs(gy);
    }
  }

  // Edge-stopped BFS flood-fill from low-edge outer corners & perimeter
  const visited = new Uint8Array(w * h); // 1 = flooded background
  const seedR = new Uint8Array(w * h);
  const seedG = new Uint8Array(w * h);
  const seedB = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0;
  let qTail = 0;

  const trySeed = (x: number, y: number) => {
    const i = y * w + x;
    if (visited[i] || edge[i] > 55) return;
    visited[i] = 1;
    const idx = i * 4;
    seedR[i] = data[idx];
    seedG[i] = data[idx + 1];
    seedB[i] = data[idx + 2];
    queue[qTail++] = i;
  };

  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
    trySeed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  const dirs = [-1, 1, -w, w];
  while (qHead < qTail) {
    const cur = queue[qHead++];
    const cx = cur % w;
    const cy = Math.floor(cur / w);
    const cIdx = cur * 4;
    const cr = data[cIdx];
    const cg = data[cIdx + 1];
    const cb = data[cIdx + 2];
    const sr = seedR[cur];
    const sg = seedG[cur];
    const sb = seedB[cur];

    for (let d = 0; d < 4; d++) {
      const next = cur + dirs[d];
      const nx = d === 0 ? cx - 1 : d === 1 ? cx + 1 : cx;
      const ny = d === 2 ? cy - 1 : d === 3 ? cy + 1 : cy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h || visited[next]) continue;
      if (edge[next] > 60) continue;

      const nIdx = next * 4;
      const nr = data[nIdx];
      const ng = data[nIdx + 1];
      const nb = data[nIdx + 2];

      const stepDiff = Math.abs(nr - cr) + Math.abs(ng - cg) + Math.abs(nb - cb);
      const seedDiff = Math.abs(nr - sr) + Math.abs(ng - sg) + Math.abs(nb - sb);

      if (stepDiff < 28 && seedDiff < 84) {
        visited[next] = 1;
        seedR[next] = sr;
        seedG[next] = sg;
        seedB[next] = sb;
        queue[qTail++] = next;
      }
    }
  }

  // Find connected components of unvisited (foreground object) pixels
  const compVisited = new Uint8Array(w * h);
  const compQueue = new Int32Array(w * h);

  let bestScore = -1;
  let bestBox: { minX: number; minY: number; maxX: number; maxY: number } | null =
    null;

  const centerMinX = w * 0.25;
  const centerMaxX = w * 0.75;
  const centerMinY = h * 0.25;
  const centerMaxY = h * 0.75;

  for (let i = 0; i < w * h; i++) {
    if (visited[i] || compVisited[i]) continue;

    let head = 0;
    let tail = 0;
    compVisited[i] = 1;
    compQueue[tail++] = i;

    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;
    let area = 0;
    let centerHits = 0;

    while (head < tail) {
      const cur = compQueue[head++];
      const x = cur % w;
      const y = Math.floor(cur / w);
      area++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (
        x >= centerMinX &&
        x <= centerMaxX &&
        y >= centerMinY &&
        y <= centerMaxY
      ) {
        centerHits++;
      }

      if (x > 0 && !visited[cur - 1] && !compVisited[cur - 1]) {
        compVisited[cur - 1] = 1;
        compQueue[tail++] = cur - 1;
      }
      if (x < w - 1 && !visited[cur + 1] && !compVisited[cur + 1]) {
        compVisited[cur + 1] = 1;
        compQueue[tail++] = cur + 1;
      }
      if (y > 0 && !visited[cur - w] && !compVisited[cur - w]) {
        compVisited[cur - w] = 1;
        compQueue[tail++] = cur - w;
      }
      if (y < h - 1 && !visited[cur + w] && !compVisited[cur + w]) {
        compVisited[cur + w] = 1;
        compQueue[tail++] = cur + w;
      }
    }

    // Ignore tiny background specks
    if (area < w * h * 0.06) continue;
    // Prefer large centered object
    const score = area + centerHits * 1.5;
    if (score > bestScore && centerHits > 0) {
      bestScore = score;
      bestBox = { minX, minY, maxX, maxY };
    }
  }

  if (!bestBox) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }

  const padX = Math.round(w * 0.01);
  const padY = Math.round(h * 0.01);
  const left = Math.max(0, bestBox.minX - padX);
  const top = Math.max(0, bestBox.minY - padY);
  const right = Math.min(w - 1, bestBox.maxX + padX);
  const bottom = Math.min(h - 1, bestBox.maxY + padY);

  const normW = (right - left + 1) / w;
  const normH = (bottom - top + 1) / h;

  // Sanity guard: never auto-crop to a tiny fragment or when image is already full-frame
  if (normW < 0.25 || normH < 0.25 || normW * normH < 0.16) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  if (normW > 0.94 && normH > 0.94) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }

  return {
    x: left / w,
    y: top / h,
    width: normW,
    height: normH,
  };
}

const ID_NAME_HINT_RE =
  /aadhaar|aadhar|pan\b|voter|license|licence|epic|passport.?id|ration|smart.?card|\bid\b|front|back|card/i;

/**
 * Visual heuristic to detect if an uploaded image is likely an ID card (Aadhaar, PAN, Voter, DL).
 * Evaluates filename keywords, cropped/natural card aspect ratio (~85.6 x 54 mm = 1.585),
 * bright document card surface, and crisp printed text contrast.
 */
export async function isLikelyIdCardImage(
  dataUrl: string,
  fileName = ''
): Promise<boolean> {
  if (fileName && ID_NAME_HINT_RE.test(fileName)) {
    return true;
  }

  try {
    const img = await loadImageElement(dataUrl);
    const bounds = await detectDocumentBounds(dataUrl);

    const cardPxW = bounds.width * img.width;
    const cardPxH = bounds.height * img.height;
    const cardAspect = cardPxW / Math.max(1, cardPxH);
    const rawAspect = img.width / Math.max(1, img.height);

    // ID-1 standard card ratio is ~1.585 (landscape) or ~0.63 (vertical)
    const isCardShapeLandscape = cardAspect >= 1.28 && cardAspect <= 1.92;
    const isRawLandscapeCard = rawAspect >= 1.32 && rawAspect <= 1.88;
    const hasIsolatedDeskCard =
      (bounds.width < 0.92 || bounds.height < 0.92) &&
      (isCardShapeLandscape || (cardAspect >= 0.54 && cardAspect <= 0.76));

    if (!isCardShapeLandscape && !isRawLandscapeCard && !hasIsolatedDeskCard) {
      return false;
    }

    // Sample interior of detected card to verify document characteristics (bright surface + sharp printed text)
    const sw = 120;
    const sh = 76;
    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return hasIsolatedDeskCard;

    ctx.drawImage(
      img,
      bounds.x * img.width,
      bounds.y * img.height,
      cardPxW,
      cardPxH,
      0,
      0,
      sw,
      sh
    );
    const { data } = ctx.getImageData(0, 0, sw, sh);

    let lightPixels = 0;
    let sharpTransitions = 0;
    const total = sw * sh;

    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const idx = (y * sw + x) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (lum >= 165) lightPixels++;
        if (x > 0) {
          const pIdx = idx - 4;
          const pLum =
            0.299 * data[pIdx] + 0.587 * data[pIdx + 1] + 0.114 * data[pIdx + 2];
          if (Math.abs(lum - pLum) >= 48) {
            sharpTransitions++;
          }
        }
      }
    }

    const lightRatio = lightPixels / total;
    const edgeRatio = sharpTransitions / total;

    // Document cards (white/pastel PVC or paper) have bright base + sharp text/QR transitions
    if (lightRatio >= 0.28 && edgeRatio >= 0.035) {
      return true;
    }
    // Isolated rectangular card cropped closely against desk/table at ISO ID-1 ratio (~1.58)
    if (hasIsolatedDeskCard && cardAspect >= 1.38 && cardAspect <= 1.78) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Histogram-based Auto Color, White-Balance, Brightness & Contrast Correction.
 * Remaps per-channel [1.5%, 98.5%] percentiles cleanly to remove indoor color casts
 * and lifts dark underexposed shadows naturally without blowing out highlights.
 */
export function applyAutoColorToImageData(d: Uint8ClampedArray) {
  const histR = new Uint32Array(256);
  const histG = new Uint32Array(256);
  const histB = new Uint32Array(256);
  let sampleCount = 0;
  let sumLum = 0;

  // Sample every 2nd pixel for instant execution
  for (let i = 0; i < d.length; i += 8) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    histR[r]++;
    histG[g]++;
    histB[b]++;
    sumLum += 0.299 * r + 0.587 * g + 0.114 * b;
    sampleCount++;
  }
  if (sampleCount === 0) return;

  const findPercentile = (hist: Uint32Array, pct: number) => {
    const target = Math.floor(sampleCount * pct);
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= target) return v;
    }
    return 255;
  };

  const rLow = findPercentile(histR, 0.015);
  const rHigh = Math.max(rLow + 20, findPercentile(histR, 0.985));
  const gLow = findPercentile(histG, 0.015);
  const gHigh = Math.max(gLow + 20, findPercentile(histG, 0.985));
  const bLow = findPercentile(histB, 0.015);
  const bHigh = Math.max(bLow + 20, findPercentile(histB, 0.985));

  const meanLum = sumLum / sampleCount;
  // Gentle gamma lift if photo/scan is underexposed; gentle deepening if washed out
  const targetMean = 148;
  let gamma = 1;
  if (meanLum > 20 && meanLum < 136) {
    gamma = Math.max(0.68, Math.log(targetMean / 255) / Math.log(meanLum / 255));
  } else if (meanLum > 195) {
    gamma = Math.min(1.22, Math.log(175 / 255) / Math.log(meanLum / 255));
  }

  // Build 256-entry LUT per channel for O(N) fast pass
  const buildLut = (low: number, high: number) => {
    const lut = new Uint8ClampedArray(256);
    const span = Math.max(1, high - low);
    for (let v = 0; v < 256; v++) {
      const stretched = Math.max(0, Math.min(1, (v - low) / span));
      const corrected = Math.pow(stretched, gamma) * 255;
      // Blend 80% corrected + 20% original for natural print fidelity
      lut[v] = Math.max(0, Math.min(255, Math.round(corrected * 0.8 + v * 0.2)));
    }
    return lut;
  };

  const lutR = buildLut(rLow, rHigh);
  const lutG = buildLut(gLow, gHigh);
  const lutB = buildLut(bLow, bHigh);

  for (let i = 0; i < d.length; i += 4) {
    d[i] = lutR[d[i]];
    d[i + 1] = lutG[d[i + 1]];
    d[i + 2] = lutB[d[i + 2]];
  }
}

interface ColorBalanceOptions {
  saturation?: number;
  redBalance?: number;
  greenBalance?: number;
  blueBalance?: number;
}

function applyPixelFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  filter: FilterPreset,
  brightness: number,
  contrast: number,
  autoColor = false,
  colorBalance?: ColorBalanceOptions
) {
  const sat = colorBalance?.saturation ?? 0;
  const rShift = colorBalance?.redBalance ?? 0;
  const gShift = colorBalance?.greenBalance ?? 0;
  const bShift = colorBalance?.blueBalance ?? 0;
  const hasBalance = sat !== 0 || rShift !== 0 || gShift !== 0 || bShift !== 0;

  const runAuto = autoColor || filter === 'auto-color';
  if (
    !runAuto &&
    filter === 'original' &&
    brightness === 0 &&
    contrast === 0 &&
    !hasBalance
  ) {
    return;
  }

  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  if (runAuto) {
    applyAutoColorToImageData(d);
  }

  const effectiveContrast =
    filter === 'xerox-bw'
      ? contrast + 38
      : filter === 'enhanced'
      ? contrast + 22
      : contrast;
  const effectiveBrightness =
    filter === 'xerox-bw'
      ? brightness + 10
      : filter === 'enhanced'
      ? brightness + 6
      : brightness;

  if (
    filter === 'xerox-bw' ||
    effectiveContrast !== 0 ||
    effectiveBrightness !== 0 ||
    hasBalance
  ) {
    const contrastFactor =
      (259 * (effectiveContrast + 255)) / (255 * (259 - effectiveContrast));
    const satFactor = 1 + sat / 50;

    for (let i = 0; i < d.length; i += 4) {
      let r = d[i];
      let g = d[i + 1];
      let b = d[i + 2];

      if (filter === 'xerox-bw') {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = lum;
      } else {
        if (rShift !== 0 || gShift !== 0 || bShift !== 0) {
          r += rShift * 1.5;
          g += gShift * 1.5;
          b += bShift * 1.5;
        }
        if (sat !== 0) {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          r = lum + (r - lum) * satFactor;
          g = lum + (g - lum) * satFactor;
          b = lum + (b - lum) * satFactor;
        }
      }

      if (effectiveContrast !== 0 || effectiveBrightness !== 0) {
        r = contrastFactor * (r - 128) + 128 + effectiveBrightness * 1.6;
        g = contrastFactor * (g - 128) + 128 + effectiveBrightness * 1.6;
        b = contrastFactor * (b - 128) + 128 + effectiveBrightness * 1.6;
      }

      d[i] = Math.max(0, Math.min(255, r));
      d[i + 1] = Math.max(0, Math.min(255, g));
      d[i + 2] = Math.max(0, Math.min(255, b));
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Renders an image with rotation, fine straightening tilt, normalized crop box, and print filter.
 */
export async function renderTransformedImage(
  sourceDataUrl: string,
  transform: ImageTransform,
  maxDimension = 1800
): Promise<string> {
  const img = await loadImageElement(sourceDataUrl);

  // Step 1: Rotate & tilt into intermediate canvas
  const rad = ((transform.rotation + transform.tilt) * Math.PI) / 180;
  const orthoSwapped = transform.rotation === 90 || transform.rotation === 270;
  const baseW = orthoSwapped ? img.height : img.width;
  const baseH = orthoSwapped ? img.width : img.height;

  const scale = Math.min(1, maxDimension / Math.max(baseW, baseH));
  const rotW = Math.max(1, Math.round(baseW * scale));
  const rotH = Math.max(1, Math.round(baseH * scale));

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = rotW;
  rotCanvas.height = rotH;
  const rotCtx = rotCanvas.getContext('2d');
  if (!rotCtx) return sourceDataUrl;

  rotCtx.fillStyle = '#ffffff';
  rotCtx.fillRect(0, 0, rotW, rotH);
  rotCtx.save();
  rotCtx.translate(rotW / 2, rotH / 2);
  rotCtx.rotate(rad);
  // Slight scale-up when tilted to avoid corner triangles showing
  const tiltZoom =
    transform.tilt !== 0 ? 1 + Math.abs(Math.sin((transform.tilt * Math.PI) / 180)) * 0.65 : 1;
  rotCtx.drawImage(
    img,
    (-img.width * scale * tiltZoom) / 2,
    (-img.height * scale * tiltZoom) / 2,
    img.width * scale * tiltZoom,
    img.height * scale * tiltZoom
  );
  rotCtx.restore();

  // Step 2: Either 4-corner perspective warp OR rectangular crop
  let outCanvas: HTMLCanvasElement;
  let outCtx: CanvasRenderingContext2D | null;

  if (transform.corners && transform.corners.length === 4) {
    const [tl, tr, br, bl] = transform.corners;
    const x0 = tl.x * rotW;
    const y0 = tl.y * rotH;
    const x1 = tr.x * rotW;
    const y1 = tr.y * rotH;
    const x2 = br.x * rotW;
    const y2 = br.y * rotH;
    const x3 = bl.x * rotW;
    const y3 = bl.y * rotH;

    const topW = Math.hypot(x1 - x0, y1 - y0);
    const botW = Math.hypot(x2 - x3, y2 - y3);
    const leftH = Math.hypot(x3 - x0, y3 - y0);
    const rightH = Math.hypot(x2 - x1, y2 - y1);

    const outW = Math.max(32, Math.round(Math.max(topW, botW)));
    const outH = Math.max(32, Math.round(Math.max(leftH, rightH)));

    outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    outCtx = outCanvas.getContext('2d');
    if (!outCtx) return sourceDataUrl;

    // Closed-form projective mapping from unit square (u,v) -> quad (x0..x3, y0..y3)
    const dx1 = x1 - x2;
    const dx2 = x3 - x2;
    const sx = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2;
    const dy2 = y3 - y2;
    const sy = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1;

    let g = 0;
    let h = 0;
    if (Math.abs(det) > 1e-6) {
      g = (sx * dy2 - dx2 * sy) / det;
      h = (dx1 * sy - sx * dy1) / det;
    }
    const a = x1 - x0 + g * x1;
    const b = x3 - x0 + h * x3;
    const c = x0;
    const d = y1 - y0 + g * y1;
    const e = y3 - y0 + h * y3;
    const f = y0;

    const srcImg = rotCtx.getImageData(0, 0, rotW, rotH);
    const src = srcImg.data;
    const dstImg = outCtx.createImageData(outW, outH);
    const dst = dstImg.data;

    for (let py = 0; py < outH; py++) {
      const v = py / Math.max(1, outH - 1);
      for (let px = 0; px < outW; px++) {
        const u = px / Math.max(1, outW - 1);
        const denom = g * u + h * v + 1;
        const sxPos = (a * u + b * v + c) / denom;
        const syPos = (d * u + e * v + f) / denom;

        const ix = Math.floor(sxPos);
        const iy = Math.floor(syPos);
        const fx = sxPos - ix;
        const fy = syPos - iy;

        const xA = Math.max(0, Math.min(rotW - 1, ix));
        const xB = Math.max(0, Math.min(rotW - 1, ix + 1));
        const yA = Math.max(0, Math.min(rotH - 1, iy));
        const yB = Math.max(0, Math.min(rotH - 1, iy + 1));

        const i00 = (yA * rotW + xA) * 4;
        const i10 = (yA * rotW + xB) * 4;
        const i01 = (yB * rotW + xA) * 4;
        const i11 = (yB * rotW + xB) * 4;

        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const dIdx = (py * outW + px) * 4;
        dst[dIdx] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
        dst[dIdx + 1] =
          src[i00 + 1] * w00 +
          src[i10 + 1] * w10 +
          src[i01 + 1] * w01 +
          src[i11 + 1] * w11;
        dst[dIdx + 2] =
          src[i00 + 2] * w00 +
          src[i10 + 2] * w10 +
          src[i01 + 2] * w01 +
          src[i11 + 2] * w11;
        dst[dIdx + 3] = 255;
      }
    }
    outCtx.putImageData(dstImg, 0, 0);
  } else {
    const cx = Math.max(0, Math.round(transform.crop.x * rotW));
    const cy = Math.max(0, Math.round(transform.crop.y * rotH));
    const cw = Math.max(
      8,
      Math.min(rotW - cx, Math.round(transform.crop.width * rotW))
    );
    const ch = Math.max(
      8,
      Math.min(rotH - cy, Math.round(transform.crop.height * rotH))
    );

    outCanvas = document.createElement('canvas');
    outCanvas.width = cw;
    outCanvas.height = ch;
    outCtx = outCanvas.getContext('2d');
    if (!outCtx) return sourceDataUrl;

    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, cw, ch);
    outCtx.drawImage(rotCanvas, cx, cy, cw, ch, 0, 0, cw, ch);
  }

  applyPixelFilter(
    outCtx,
    outCanvas.width,
    outCanvas.height,
    transform.filter,
    transform.brightness,
    transform.contrast,
    Boolean(transform.autoColor),
    {
      saturation: transform.saturation,
      redBalance: transform.redBalance,
      greenBalance: transform.greenBalance,
      blueBalance: transform.blueBalance,
    }
  );

  return outCanvas.toDataURL('image/jpeg', 0.94);
}

/**
 * Generates a realistic synthetic sample ID card image surrounded by a dark desk margin
 * so the user can test Auto-Trim and Front/Back A4 arrangement immediately.
 */
export function createSampleIdCardDataUrl(side: 'front' | 'back'): string {
  const w = 1100;
  const h = 740;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Simulated wooden desk background around the card (to demonstrate Auto-Crop!)
  ctx.fillStyle = '#3c332d';
  ctx.fillRect(0, 0, w, h);

  // Subtle desk grain lines
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < h; y += 12) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Card surface inside margins
  const mx = 110;
  const my = 95;
  const cw = w - mx * 2;
  const ch = h - my * 2;

  ctx.fillStyle = '#fdfdfd';
  ctx.fillRect(mx, my, cw, ch);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.strokeRect(mx, my, cw, ch);

  // Tricolor top ribbon
  ctx.fillStyle = '#f97316';
  ctx.fillRect(mx, my + 12, cw, 12);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mx, my + 24, cw, 10);
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(mx, my + 34, cw, 12);

  // Header text
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(
    side === 'front' ? 'SAMPLE CITIZEN ID — FRONT' : 'SAMPLE CITIZEN ID — BACK',
    mx + 32,
    my + 92
  );
  ctx.fillStyle = '#64748b';
  ctx.font = '18px sans-serif';
  ctx.fillText('மாதிரி அடையாள அட்டை (பயிற்சிக்காக மட்டும்)', mx + 32, my + 122);

  if (side === 'front') {
    // Photo box
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(mx + 34, my + 158, 175, 220);
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(mx + 121, my + 232, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(mx + 121, my + 340, 62, 45, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Details
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('கார்த்திக் சுந்தரம் / Karthik S.', mx + 240, my + 195);
    ctx.font = '22px sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText('DOB / பிறந்த தேதி: 14 / 08 / 1995', mx + 240, my + 245);
    ctx.fillText('Gender / பாலினம்: Male / ஆண்', mx + 240, my + 290);
    ctx.fillStyle = '#b91c1c';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('DEMO SAMPLE ONLY', mx + 240, my + 345);

    // Bottom ID number
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 40px monospace';
    ctx.fillText('0000  1234  5678', mx + 265, my + 485);
  } else {
    // Back address & QR mock
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('முகவரி / Address:', mx + 34, my + 185);
    ctx.font = '21px sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText('42, காந்தி சாலை, அண்ணா நகர்,', mx + 34, my + 225);
    ctx.fillText('மதுரை - 625020, தமிழ்நாடு.', mx + 34, my + 260);
    ctx.fillText('42, Gandhi Road, Anna Nagar,', mx + 34, my + 315);
    ctx.fillText('Madurai - 625020, Tamil Nadu.', mx + 34, my + 350);

    // Deterministic checker QR pattern on right
    const qx = mx + cw - 230;
    const qy = my + 165;
    const cell = 12;
    ctx.fillStyle = '#0f172a';
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        if ((r * 7 + c * 11 + r * c) % 3 === 0 || (r < 4 && c < 4) || (r > 10 && c < 4) || (r < 4 && c > 10)) {
          ctx.fillRect(qx + c * cell, qy + r * cell, cell - 1, cell - 1);
        }
      }
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 38px monospace';
    ctx.fillText('0000  1234  5678', mx + 265, my + 485);
  }

  // Bottom bar
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(mx, my + ch - 18, cw, 6);

  return canvas.toDataURL('image/jpeg', 0.92);
}

export function createSamplePhotos(): { name: string; dataUrl: string }[] {
  const themes = [
    { name: 'Passport_Portrait_1.jpg', bg: '#e0f2fe', accent: '#0369a1', label: 'Photo 1 (35x45)' },
    { name: 'Certificate_Scan_2.jpg', bg: '#f8fafc', accent: '#1e293b', label: 'Document Photo 2' },
    { name: 'Receipt_Copy_3.jpg', bg: '#fef3c7', accent: '#b45309', label: 'Receipt Copy 3' },
    { name: 'Application_Photo_4.jpg', bg: '#dcfce7', accent: '#15803d', label: 'Application Photo 4' },
  ];

  return themes.map((t, idx) => {
    const canvas = document.createElement('canvas');
    canvas.width = 700;
    canvas.height = 900;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 700, 900);
    ctx.fillStyle = t.bg;
    ctx.fillRect(40, 40, 620, 820);

    if (idx === 0 || idx === 3) {
      ctx.fillStyle = t.accent;
      ctx.beginPath();
      ctx.arc(350, 340, 115, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(350, 660, 185, 145, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = t.accent;
      ctx.fillRect(90, 120, 520, 36);
      ctx.fillStyle = '#94a3b8';
      for (let row = 0; row < 10; row++) {
        ctx.fillRect(90, 210 + row * 52, row % 3 === 0 ? 390 : 500, 18);
      }
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(t.label, 90, 810);
    return { name: t.name, dataUrl: canvas.toDataURL('image/jpeg', 0.9) };
  });
}

export async function createSamplePdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  const titles = [
    'Cover Sheet & Customer Summary',
    'Application Form — Page 2',
    'Terms & Declaration — Page 3',
    'Fee Schedule & Annexure — Page 4',
    'Acknowledgement Slip — Page 5',
  ];

  for (let i = 0; i < titles.length; i++) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawRectangle({
      x: 36,
      y: 36,
      width: 523.28,
      height: 769.89,
      borderColor: rgb(0.8, 0.84, 0.9),
      borderWidth: 1.5,
    });
    page.drawRectangle({
      x: 36,
      y: 740,
      width: 523.28,
      height: 66,
      color: rgb(0.95, 0.97, 0.99),
    });
    page.drawText(`SAMPLE PDF — PAGE ${i + 1} OF ${titles.length}`, {
      x: 56,
      y: 768,
      size: 16,
      font: fontBold,
      color: rgb(0.11, 0.3, 0.85),
    });
    page.drawText(titles[i], {
      x: 56,
      y: 690,
      size: 20,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    for (let line = 0; line < 14; line++) {
      page.drawText(
        `Section ${i + 1}.${line + 1}: Sample print-ready document line for testing PDF page selection.`,
        {
          x: 56,
          y: 635 - line * 36,
          size: 12,
          font: fontReg,
          color: rgb(0.28, 0.33, 0.41),
        }
      );
    }
  }

  return doc.save();
}

export function createSampleExcelArrayBuffer(): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const headers = [
    'S.No',
    'Bill No',
    'Customer Name',
    'Service Type',
    'Pages',
    'Paper Size',
    'Unit Rate',
    'Total (INR)',
    'Payment Status',
  ];
  const rows: (string | number)[][] = [headers];
  const services = ['Aadhaar Lamination', 'Color Xerox', 'Spiral Binding', 'Excel Print', 'Passport Photo'];
  const statuses = ['Paid (Cash)', 'Paid (UPI)', 'Paid (Cash)', 'Pending', 'Paid (UPI)'];

  for (let i = 1; i <= 26; i++) {
    const pages = (i % 7) + 1;
    const rate = i % 2 === 0 ? 10 : 5;
    rows.push([
      i,
      `INV-2026-${100 + i}`,
      `Customer ${i} / வாடிக்கையாளர் ${i}`,
      services[i % services.length],
      pages,
      'A4 (80 GSM)',
      rate,
      pages * rate,
      statuses[i % statuses.length],
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Daily_Print_Log');

  const summaryRows = [
    ['Monthly Summary', 'Count', 'Revenue (INR)'],
    ['B&W Xerox', 1420, 2840],
    ['Color Prints', 385, 3850],
    ['ID Card Prints', 194, 3880],
    ['Lamination & Binding', 88, 2640],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, ws2, 'Summary_Report');

  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}
