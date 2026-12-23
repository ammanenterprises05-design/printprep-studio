import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  Eye,
  Move,
  Paintbrush,
  Palette,
  RotateCcw,
  Shirt,
  Sparkles,
  X,
} from 'lucide-react';
import type { Lang, PassportEnhanceOptions, PassportSuitId } from '../types/print';
import { loadImageElement } from '../utils/imageProcessing';
import {
  applyMaskToImageCanvas,
  computeBackgroundMask,
  DEFAULT_PASSPORT_ENHANCE,
  drawSuitOverlayOnCanvas,
  getTransparentSuitCanvas,
  PASSPORT_BG_PRESETS,
  PASSPORT_SUIT_TEMPLATES,
  scaleMask,
} from '../utils/passportEnhancer';

interface PassportEnhanceModalProps {
  sourceDataUrl: string;
  fileName: string;
  initialEnhance?: PassportEnhanceOptions;
  lang: Lang;
  onApply: (dataUrl: string, options: PassportEnhanceOptions) => Promise<void> | void;
  onClose: () => void;
}

type ToolMode = 'suit' | 'erase' | 'restore';

const PREVIEW_MAX_DIM = 580;
const EXPORT_MAX_DIM = 2200;

export const PassportEnhanceModal: React.FC<PassportEnhanceModalProps> = ({
  sourceDataUrl,
  fileName,
  initialEnhance,
  lang,
  onApply,
  onClose,
}) => {
  const isTa = lang === 'ta';
  const [opts, setOpts] = useState<PassportEnhanceOptions>(
    initialEnhance ? { ...initialEnhance } : { ...DEFAULT_PASSPORT_ENHANCE }
  );
  const [toolMode, setToolMode] = useState<ToolMode>(
    initialEnhance?.suitId && initialEnhance.suitId !== 'none' ? 'suit' : 'erase'
  );
  const [brushSize, setBrushSize] = useState(26);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [applying, setApplying] = useState(false);
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [suitThumbMap, setSuitThumbMap] = useState<Record<string, string>>({});
  const [maskVersion, setMaskVersion] = useState(0);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const maskRef = useRef<{
    w: number;
    h: number;
    tol: number;
    data: Uint8Array;
  } | null>(null);

  const dragSuitRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
  } | null>(null);

  const paintingRef = useRef<{
    pointerId: number;
    mode: 'erase' | 'restore';
  } | null>(null);

  // Load untouched original image once
  useEffect(() => {
    let active = true;
    maskRef.current = null;
    void loadImageElement(sourceDataUrl).then((img) => {
      if (active) setSourceImg(img);
    });
    return () => {
      active = false;
    };
  }, [sourceDataUrl]);

  // Build crisp transparent thumbnails for suit template picker (without white back-collar!)
  useEffect(() => {
    let active = true;
    const suitIds = PASSPORT_SUIT_TEMPLATES.filter((t) => t.id !== 'none').map(
      (t) => t.id
    );
    void Promise.all(
      suitIds.map(async (id) => {
        const c = await getTransparentSuitCanvas(id);
        return c ? ([id, c.toDataURL('image/png')] as const) : null;
      })
    ).then((pairs) => {
      if (!active) return;
      const next: Record<string, string> = {};
      for (const pair of pairs) {
        if (pair) next[pair[0]] = pair[1];
      }
      setSuitThumbMap(next);
    });
    return () => {
      active = false;
    };
  }, []);

  // Recompute auto background mask only when tolerance or source changes (preserves manual brush strokes while changing BG color/suit!)
  const ensureMask = (img: HTMLImageElement, tol: number) => {
    const ratio = Math.min(1, PREVIEW_MAX_DIM / Math.max(1, img.width, img.height));
    const w = Math.max(1, Math.round(img.width * ratio));
    const h = Math.max(1, Math.round(img.height * ratio));
    if (
      maskRef.current &&
      maskRef.current.w === w &&
      maskRef.current.h === h &&
      maskRef.current.tol === tol
    ) {
      return maskRef.current;
    }
    const nextData = computeBackgroundMask(img, w, h, tol);
    const nextMask = { w, h, tol, data: nextData };
    maskRef.current = nextMask;
    return nextMask;
  };

  // Render live high-clarity preview
  useEffect(() => {
    if (!sourceImg) return;
    let cancelled = false;

    const draw = async () => {
      const target = previewCanvasRef.current;
      if (!target) return;

      const ratio = Math.min(1, PREVIEW_MAX_DIM / Math.max(1, sourceImg.width, sourceImg.height));
      const w = Math.max(1, Math.round(sourceImg.width * ratio));
      const h = Math.max(1, Math.round(sourceImg.height * ratio));
      if (target.width !== w || target.height !== h) {
        target.width = w;
        target.height = h;
      }

      const ctx = target.getContext('2d');
      if (!ctx) return;

      if (compareOriginal) {
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(sourceImg, 0, 0, w, h);
        return;
      }

      let baseCanvas: HTMLCanvasElement;
      if (opts.bgColor !== 'original') {
        const m = ensureMask(sourceImg, opts.bgTolerance);
        baseCanvas = applyMaskToImageCanvas(
          sourceImg,
          m.data,
          m.w,
          m.h,
          opts.bgColor,
          opts.bgFeather,
          PREVIEW_MAX_DIM
        );
      } else {
        baseCanvas = document.createElement('canvas');
        baseCanvas.width = w;
        baseCanvas.height = h;
        const bCtx = baseCanvas.getContext('2d');
        bCtx?.drawImage(sourceImg, 0, 0, w, h);
      }

      if (opts.suitId !== 'none') {
        const bCtx = baseCanvas.getContext('2d');
        if (bCtx) {
          await drawSuitOverlayOnCanvas(bCtx, w, h, opts);
        }
      }

      if (cancelled) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(baseCanvas, 0, 0, w, h);
    };

    void draw();
    return () => {
      cancelled = true;
    };
  }, [sourceImg, opts, compareOriginal, maskVersion]);

  const paintMaskAtClientPoint = (clientX: number, clientY: number, mode: 'erase' | 'restore') => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !sourceImg || opts.bgColor === 'original') return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const m = ensureMask(sourceImg, opts.bgTolerance);
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const cx = Math.round(nx * m.w);
    const cy = Math.round(ny * m.h);
    const rPx = Math.max(4, Math.round((brushSize / rect.width) * m.w));
    const rSq = rPx * rPx;
    const val = mode === 'erase' ? 1 : 0;

    const x0 = Math.max(0, cx - rPx);
    const x1 = Math.min(m.w - 1, cx + rPx);
    const y0 = Math.max(0, cy - rPx);
    const y1 = Math.min(m.h - 1, cy + rPx);
    for (let y = y0; y <= y1; y += 1) {
      const dy = y - cy;
      const row = y * m.w;
      for (let x = x0; x <= x1; x += 1) {
        const dx = x - cx;
        if (dx * dx + dy * dy <= rSq) {
          m.data[row + x] = val;
        }
      }
    }
    setMaskVersion((v) => v + 1);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (compareOriginal) return;

    if (toolMode === 'suit' && opts.suitId !== 'none') {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragSuitRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originOffsetX: opts.suitOffsetX,
        originOffsetY: opts.suitOffsetY,
      };
      return;
    }

    if ((toolMode === 'erase' || toolMode === 'restore') && opts.bgColor !== 'original') {
      e.currentTarget.setPointerCapture(e.pointerId);
      paintingRef.current = { pointerId: e.pointerId, mode: toolMode };
      paintMaskAtClientPoint(e.clientX, e.clientY, toolMode);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragSuitRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dx = (e.clientX - drag.startX) / rect.width;
      const dy = (e.clientY - drag.startY) / rect.height;
      setOpts((prev) => ({
        ...prev,
        suitOffsetX: Math.max(-0.4, Math.min(0.4, Number((drag.originOffsetX + dx).toFixed(3)))),
        suitOffsetY: Math.max(0.1, Math.min(0.9, Number((drag.originOffsetY + dy).toFixed(3)))),
      }));
      return;
    }

    const paint = paintingRef.current;
    if (paint && paint.pointerId === e.pointerId) {
      paintMaskAtClientPoint(e.clientX, e.clientY, paint.mode);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragSuitRef.current?.pointerId === e.pointerId) {
      dragSuitRef.current = null;
    }
    if (paintingRef.current?.pointerId === e.pointerId) {
      paintingRef.current = null;
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
  };

  const handleSelectBg = (bgColor: string) => {
    setOpts((prev) => ({ ...prev, bgColor }));
    if (bgColor !== 'original' && opts.suitId === 'none') {
      setToolMode('erase');
    }
  };

  const handleSelectSuit = (suitId: PassportSuitId) => {
    setOpts((prev) => ({
      ...prev,
      suitId,
      ...(prev.suitId === 'none' && suitId !== 'none'
        ? { suitScale: 1.05, suitOffsetX: 0, suitOffsetY: 0.62, suitBrightness: 1.0 }
        : {}),
    }));
    if (suitId !== 'none') {
      setToolMode('suit');
    }
  };

  const handleApply = async () => {
    if (!sourceImg) return;
    setApplying(true);
    try {
      const hasChanges = opts.bgColor !== 'original' || opts.suitId !== 'none';
      if (!hasChanges) {
        await onApply(sourceDataUrl, { ...DEFAULT_PASSPORT_ENHANCE });
        return;
      }

      const maxDim = Math.min(EXPORT_MAX_DIM, Math.max(sourceImg.width, sourceImg.height));
      const ratio = Math.min(1, maxDim / Math.max(1, sourceImg.width, sourceImg.height));
      const outW = Math.max(1, Math.round(sourceImg.width * ratio));
      const outH = Math.max(1, Math.round(sourceImg.height * ratio));

      let outCanvas: HTMLCanvasElement;
      if (opts.bgColor !== 'original') {
        const previewMask = ensureMask(sourceImg, opts.bgTolerance);
        const hiMask = scaleMask(previewMask.data, previewMask.w, previewMask.h, outW, outH);
        outCanvas = applyMaskToImageCanvas(
          sourceImg,
          hiMask,
          outW,
          outH,
          opts.bgColor,
          opts.bgFeather,
          maxDim
        );
      } else {
        outCanvas = document.createElement('canvas');
        outCanvas.width = outW;
        outCanvas.height = outH;
        outCanvas.getContext('2d')?.drawImage(sourceImg, 0, 0, outW, outH);
      }

      if (opts.suitId !== 'none') {
        const ctx = outCanvas.getContext('2d');
        if (ctx) {
          await drawSuitOverlayOnCanvas(ctx, outW, outH, opts);
        }
      }

      // Preserve crisp original photo sharpness with high-quality JPEG
      const dataUrl = outCanvas.toDataURL('image/jpeg', 0.97);
      await onApply(dataUrl, opts);
    } finally {
      setApplying(false);
    }
  };

  const cursorClass =
    compareOriginal
      ? ''
      : toolMode === 'suit' && opts.suitId !== 'none'
      ? 'cursor-move touch-none'
      : (toolMode === 'erase' || toolMode === 'restore') && opts.bgColor !== 'original'
      ? 'cursor-crosshair touch-none'
      : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display truncate text-base font-bold text-slate-900">
                {isTa
                  ? 'பாஸ்போர்ட் BG & கோட் / டை'
                  : 'Passport Background & Coat / Tie'}
              </h2>
              <p className="truncate text-[11px] text-slate-500">{fileName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-4 sm:p-5 md:grid-cols-[1.12fr_1fr]">
          {/* Left: Interactive Canvas Preview + Tool Switcher */}
          <div className="flex flex-col items-center gap-3">
            {/* Compact Interactive Tool Mode Bar */}
            <div className="flex w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1.5">
              <button
                type="button"
                disabled={opts.suitId === 'none'}
                onClick={() => setToolMode('suit')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-40 ${
                  toolMode === 'suit' && opts.suitId !== 'none'
                    ? 'bg-indigo-700 text-white shadow-xs'
                    : 'bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Move className="h-3.5 w-3.5" />
                <span>{isTa ? 'கோட் நகர்த்து' : 'Move Coat'}</span>
              </button>
              <button
                type="button"
                disabled={opts.bgColor === 'original'}
                onClick={() => setToolMode('erase')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-40 ${
                  toolMode === 'erase' && opts.bgColor !== 'original'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>{isTa ? 'BG நீக்கு' : 'Erase BG'}</span>
              </button>
              <button
                type="button"
                disabled={opts.bgColor === 'original'}
                onClick={() => setToolMode('restore')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-40 ${
                  toolMode === 'restore' && opts.bgColor !== 'original'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Paintbrush className="h-3.5 w-3.5" />
                <span>{isTa ? 'அசல் மீட்டமை' : 'Keep Person'}</span>
              </button>
            </div>

            {(toolMode === 'erase' || toolMode === 'restore') && opts.bgColor !== 'original' && (
              <div className="flex w-full items-center gap-3 rounded-lg bg-slate-100/80 px-3 py-1.5 text-[11px] font-semibold text-slate-700">
                <span className="shrink-0">{isTa ? 'பிரஷ் அளவு' : 'Brush'}:</span>
                <input
                  type="range"
                  min={8}
                  max={72}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="flex-1 accent-slate-800"
                />
                <span className="w-8 text-right font-mono-tabular">{brushSize}</span>
              </div>
            )}

            <div className="relative flex w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 p-3 min-h-[300px] sm:min-h-[380px]">
              {!sourceImg ? (
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              ) : (
                <canvas
                  ref={previewCanvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className={`max-h-[420px] w-auto max-w-full rounded-lg bg-white shadow-md ${cursorClass}`}
                />
              )}
            </div>

            <div className="flex w-full items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setCompareOriginal((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  compareOriginal
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>
                  {compareOriginal
                    ? isTa
                      ? 'அசல் போட்டோ (Original)'
                      : 'Showing Original'
                    : isTa
                    ? 'அசலுடன் ஒப்பிடு'
                    : 'Compare Original'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  maskRef.current = null;
                  setCompareOriginal(false);
                  setOpts({ ...DEFAULT_PASSPORT_ENHANCE });
                  setMaskVersion((v) => v + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isTa ? 'ரீசெட்' : 'Reset'}</span>
              </button>
            </div>
          </div>

          {/* Right: Controls */}
          <div className="space-y-4">
            {/* 1. Background Color Changer */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Palette className="h-4 w-4 text-blue-600" />
                <span>{isTa ? '1. பேக்ரவுண்ட் நிறம்' : '1. Background Color'}</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {PASSPORT_BG_PRESETS.map((preset) => {
                  const active = opts.bgColor.toLowerCase() === preset.color.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectBg(preset.color)}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[11px] font-semibold transition-all ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-blue-900 ring-2 ring-blue-500/25'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-slate-300 shadow-2xs"
                        style={
                          preset.color === 'original'
                            ? {
                                background:
                                  'linear-gradient(135deg, #cbd5e1 0%, #f8fafc 50%, #94a3b8 100%)',
                              }
                            : { backgroundColor: preset.color }
                        }
                      />
                      <span className="truncate">
                        {isTa ? preset.labelTa : preset.labelEn}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="text-[11px] font-semibold text-slate-600">
                  {isTa ? 'வேறு நிறம் (Custom)' : 'Custom Color'}
                </label>
                <input
                  type="color"
                  value={opts.bgColor === 'original' ? '#D6ECFA' : opts.bgColor}
                  onChange={(e) => handleSelectBg(e.target.value)}
                  className="h-7 w-12 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                />
              </div>

              {opts.bgColor !== 'original' && (
                <div className="space-y-2.5 border-t border-slate-200/80 pt-2.5">
                  <div>
                    <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                      <span>{isTa ? 'சுவர் நீக்கும் அளவு (Safe Auto)' : 'Wall Tolerance'}</span>
                      <span className="font-mono-tabular text-blue-700">{opts.bgTolerance}</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={55}
                      value={opts.bgTolerance}
                      onChange={(e) => {
                        maskRef.current = null;
                        setOpts((p) => ({ ...p, bgTolerance: Number(e.target.value) }));
                      }}
                      className="mt-1 w-full accent-blue-600"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                      <span>{isTa ? 'ஓர மென்மை (Edge Softness)' : 'Edge Softness'}</span>
                      <span className="font-mono-tabular text-blue-700">{opts.bgFeather}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      value={Math.min(2, opts.bgFeather)}
                      onChange={(e) =>
                        setOpts((p) => ({ ...p, bgFeather: Number(e.target.value) }))
                      }
                      className="mt-1 w-full accent-blue-600"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 2. Coat & Tie Free Templates (White back-collar removed!) */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Shirt className="h-4 w-4 text-indigo-600" />
                <span>{isTa ? '2. கோட் / டை / சட்டை' : '2. Coat / Tie / Formal Shirt'}</span>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {PASSPORT_SUIT_TEMPLATES.map((tpl) => {
                  const active = opts.suitId === tpl.id;
                  const thumb = suitThumbMap[tpl.id];
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleSelectSuit(tpl.id)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 text-center transition-all ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500/25'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex h-11 w-full items-center justify-center overflow-hidden rounded-lg bg-slate-100">
                        {tpl.id === 'none' ? (
                          <span className="text-[10px] font-bold text-slate-400">—</span>
                        ) : thumb ? (
                          <img
                            src={thumb}
                            alt={tpl.labelEn}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
                        )}
                      </div>
                      <span className="line-clamp-1 text-[10px] font-semibold text-slate-700">
                        {isTa ? tpl.labelTa : tpl.labelEn}
                      </span>
                    </button>
                  );
                })}
              </div>

              {opts.suitId !== 'none' && (
                <div className="space-y-2.5 border-t border-slate-200/80 pt-2.5">
                  <div>
                    <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                      <span>{isTa ? 'கோட் அளவு (Size)' : 'Suit Size'}</span>
                      <span className="font-mono-tabular text-indigo-700">
                        {Math.round(opts.suitScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.55}
                      max={1.75}
                      step={0.01}
                      value={opts.suitScale}
                      onChange={(e) =>
                        setOpts((p) => ({ ...p, suitScale: Number(e.target.value) }))
                      }
                      className="mt-1 w-full accent-indigo-600"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                        <span>{isTa ? 'மேல் / கீழ்' : 'Up / Down'}</span>
                        <span className="font-mono-tabular text-indigo-700">
                          {Math.round(opts.suitOffsetY * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={0.85}
                        step={0.005}
                        value={opts.suitOffsetY}
                        onChange={(e) =>
                          setOpts((p) => ({ ...p, suitOffsetY: Number(e.target.value) }))
                        }
                        className="mt-1 w-full accent-indigo-600"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                        <span>{isTa ? 'இடது / வலது' : 'Left / Right'}</span>
                        <span className="font-mono-tabular text-indigo-700">
                          {Math.round(opts.suitOffsetX * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-0.35}
                        max={0.35}
                        step={0.005}
                        value={opts.suitOffsetX}
                        onChange={(e) =>
                          setOpts((p) => ({ ...p, suitOffsetX: Number(e.target.value) }))
                        }
                        className="mt-1 w-full accent-indigo-600"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                      <span>{isTa ? 'கோட் வெளிச்சம் (Brightness)' : 'Suit Brightness'}</span>
                      <span className="font-mono-tabular text-indigo-700">
                        {Math.round(opts.suitBrightness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.3}
                      step={0.02}
                      value={opts.suitBrightness}
                      onChange={(e) =>
                        setOpts((p) => ({ ...p, suitBrightness: Number(e.target.value) }))
                      }
                      className="mt-1 w-full accent-indigo-600"
                    />
                  </div>
                </div>
              )}
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500">
              {isTa
                ? 'முகம் / ஆடையை முழு HD தரத்தில் பாதுகாக்கவே மேலே "BG நீக்கு" / "அசல் மீட்டமை" பிரஷ் உள்ளது.'
                : 'Use Erase BG / Keep Person brushes above for exact touch-ups while keeping original HD face pixels intact.'}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {isTa ? 'ரத்து' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={applying || !sourceImg}
            onClick={() => void handleApply()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-800 disabled:opacity-60"
          >
            <Check className="h-4 w-4" />
            <span>
              {applying
                ? isTa
                  ? 'தயாராகிறது...'
                  : 'Applying...'
                : isTa
                ? 'பாஸ்போர்ட் போட்டோவில் சேமி'
                : 'Apply to Passport Photo'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
