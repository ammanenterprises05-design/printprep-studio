import type { PdfPageCleanOptions } from '../types/print';

export const DEFAULT_SCAN_CLEAN: PdfPageCleanOptions = {
  whitenBg: 72,
  darkness: 38,
  contrast: 18,
  brightness: 6,
};

export const SCAN_CLEAN_PRESETS: Array<{
  id: string;
  labelEn: string;
  labelTa: string;
  values: PdfPageCleanOptions;
}> = [
  {
    id: 'light',
    labelEn: 'Light Clean',
    labelTa: 'லேசான சுத்தம்',
    values: { whitenBg: 42, darkness: 20, contrast: 10, brightness: 4 },
  },
  {
    id: 'magic',
    labelEn: 'Magic White',
    labelTa: 'வெள்ளைப் பேப்பர்',
    values: { whitenBg: 78, darkness: 42, contrast: 20, brightness: 6 },
  },
  {
    id: 'faded',
    labelEn: 'Faded Text',
    labelTa: 'மங்கிய எழுத்து',
    values: { whitenBg: 85, darkness: 68, contrast: 32, brightness: 4 },
  },
];

function boxBlurChannel(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  radius: number
) {
  const tmp = new Float32Array(w * h);
  const win = radius * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    let sum = 0;
    for (let dx = -radius; dx <= radius; dx += 1) {
      const cx = dx < 0 ? 0 : dx >= w ? w - 1 : dx;
      sum += src[row + cx];
    }
    tmp[row] = sum / win;
    for (let x = 1; x < w; x += 1) {
      const outX = x - radius - 1;
      const inX = x + radius;
      sum -= src[row + (outX < 0 ? 0 : outX)];
      sum += src[row + (inX >= w ? w - 1 : inX)];
      tmp[row + x] = sum / win;
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x += 1) {
    let sum = 0;
    for (let dy = -radius; dy <= radius; dy += 1) {
      const cy = dy < 0 ? 0 : dy >= h ? h - 1 : dy;
      sum += tmp[cy * w + x];
    }
    dst[x] = sum / win;
    for (let y = 1; y < h; y += 1) {
      const outY = y - radius - 1;
      const inY = y + radius;
      sum -= tmp[(outY < 0 ? 0 : outY) * w + x];
      sum += tmp[(inY >= h ? h - 1 : inY) * w + x];
      dst[y * w + x] = sum / win;
    }
  }
}

/**
 * Computes a smooth per-channel local paper illumination map so shadows and grey/yellow
 * scanner tint disappear while colored ink, stamps, and text remain crisp and vivid.
 */
function buildPaperIlluminationMap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): { iw: number; ih: number; rMap: Float32Array; gMap: Float32Array; bMap: Float32Array } | null {
  const maxGrid = 140;
  const scale = Math.min(1, maxGrid / Math.max(1, w, h));
  const iw = Math.max(16, Math.round(w * scale));
  const ih = Math.max(16, Math.round(h * scale));

  const small = document.createElement('canvas');
  small.width = iw;
  small.height = ih;
  const sCtx = small.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return null;
  sCtx.drawImage(ctx.canvas, 0, 0, iw, ih);

  const sd = sCtx.getImageData(0, 0, iw, ih).data;
  const n = iw * ih;
  const rRaw = new Float32Array(n);
  const gRaw = new Float32Array(n);
  const bRaw = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const i4 = i * 4;
    rRaw[i] = sd[i4];
    gRaw[i] = sd[i4 + 1];
    bRaw[i] = sd[i4 + 2];
  }

  // Light 5x5 bright dilation so dense dark text lines don't drag down the paper estimate
  const rDil = new Float32Array(n);
  const gDil = new Float32Array(n);
  const bDil = new Float32Array(n);
  const dilR = 2;
  for (let y = 0; y < ih; y += 1) {
    const y0 = Math.max(0, y - dilR);
    const y1 = Math.min(ih - 1, y + dilR);
    for (let x = 0; x < iw; x += 1) {
      const x0 = Math.max(0, x - dilR);
      const x1 = Math.min(iw - 1, x + dilR);
      let maxLum = -1;
      let mr = 255;
      let mg = 255;
      let mb = 255;
      for (let yy = y0; yy <= y1; yy += 1) {
        const row = yy * iw;
        for (let xx = x0; xx <= x1; xx += 1) {
          const idx = row + xx;
          const lum = rRaw[idx] * 0.299 + gRaw[idx] * 0.587 + bRaw[idx] * 0.114;
          if (lum > maxLum) {
            maxLum = lum;
            mr = rRaw[idx];
            mg = gRaw[idx];
            mb = bRaw[idx];
          }
        }
      }
      const p = y * iw + x;
      rDil[p] = mr;
      gDil[p] = mg;
      bDil[p] = mb;
    }
  }

  const rMap = new Float32Array(n);
  const gMap = new Float32Array(n);
  const bMap = new Float32Array(n);
  const blurRadius = Math.max(5, Math.round(Math.min(iw, ih) * 0.08));
  boxBlurChannel(rDil, rMap, iw, ih, blurRadius);
  boxBlurChannel(gDil, gMap, iw, ih, blurRadius);
  boxBlurChannel(bDil, bMap, iw, ih, blurRadius);

  return { iw, ih, rMap, gMap, bMap };
}

/**
 * Applies fast, offline CamScanner-style Magic White cleanup + selective dark text sharpening
 * + brightness/contrast adjustments directly onto a 2D canvas context.
 */
export function applyScanCleanToCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: PdfPageCleanOptions
): void {
  const whiten = Math.max(0, Math.min(100, opts.whitenBg)) / 100;
  const darkness = Math.max(0, Math.min(100, opts.darkness)) / 100;
  const contrast = Math.max(-40, Math.min(80, opts.contrast));
  const brightness = Math.max(-40, Math.min(50, opts.brightness));

  if (whiten === 0 && darkness === 0 && contrast === 0 && brightness === 0) {
    return;
  }

  const illum = whiten > 0 ? buildPaperIlluminationMap(ctx, w, h) : null;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const contrastFactor =
    contrast === 0 ? 1 : (259 * (contrast * 1.4 + 255)) / (255 * (259 - contrast * 1.4));
  const brightOffset = brightness * 1.8;

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    const iy = illum ? Math.min(illum.ih - 1, Math.floor((y / h) * illum.ih)) : 0;
    const iRow = illum ? iy * illum.iw : 0;

    for (let x = 0; x < w; x += 1) {
      const i4 = (row + x) * 4;
      let r = d[i4];
      let g = d[i4 + 1];
      let b = d[i4 + 2];

      // 1. Adaptive local paper background whitening (removes shadows & yellow/grey tint)
      if (illum && whiten > 0) {
        const ix = Math.min(illum.iw - 1, Math.floor((x / w) * illum.iw));
        const p = iRow + ix;
        const br = Math.max(80, illum.rMap[p]);
        const bg = Math.max(80, illum.gMap[p]);
        const bb = Math.max(80, illum.bMap[p]);

        let nr = Math.min(255, (r / br) * 255);
        let ng = Math.min(255, (g / bg) * 255);
        let nb = Math.min(255, (b / bb) * 255);

        // Snap near-white neutral paper dust cleanly to pure white (saves toner & looks crisp)
        const minC = Math.min(nr, ng, nb);
        const maxC = Math.max(nr, ng, nb);
        if (minC > 214 && maxC - minC < 26) {
          const snap = Math.min(1, ((minC - 214) / 30) * whiten * 1.25);
          nr = nr + (255 - nr) * snap;
          ng = ng + (255 - ng) * snap;
          nb = nb + (255 - nb) * snap;
        }

        r = r + (nr - r) * whiten;
        g = g + (ng - g) * whiten;
        b = b + (nb - b) * whiten;
      }

      // 2. Selective text/ink darkening (deepens faded strokes while keeping white paper untouched)
      if (darkness > 0) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum < 212) {
          const t = (212 - lum) / 212;
          const mult = 1 - darkness * 0.56 * Math.pow(t, 0.72);
          r *= mult;
          g *= mult;
          b *= mult;
        }
      }

      // 3. Contrast & Brightness
      if (contrast !== 0 || brightness !== 0) {
        r = contrastFactor * (r - 128) + 128 + brightOffset;
        g = contrastFactor * (g - 128) + 128 + brightOffset;
        b = contrastFactor * (b - 128) + 128 + brightOffset;
      }

      d[i4] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      d[i4 + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      d[i4 + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}
