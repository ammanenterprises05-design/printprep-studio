import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCw,
  Sparkles,
  RotateCcw,
  Check,
  X,
  Square,
  Maximize2,
  Wand2,
} from 'lucide-react';
import type {
  CropRect,
  FilterPreset,
  ImageTransform,
  QuadCorners,
} from '../types/print';
import type { Translations } from '../utils/i18n';
import {
  detectDocumentBounds,
  loadImageElement,
  renderTransformedImage,
} from '../utils/imageProcessing';

interface CropPreviewModalProps {
  title: string;
  sourceDataUrl: string;
  initialTransform: ImageTransform;
  t: Translations;
  onApply: (transform: ImageTransform, croppedPreviewUrl: string) => void;
  onClose: () => void;
}

type DragMode =
  | 'move'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se'
  | 'n'
  | 's'
  | 'e'
  | 'w'
  | 'c0'
  | 'c1'
  | 'c2'
  | 'c3'
  | null;

type RatioPreset = 'free' | 'idcard' | 'passport' | 'a4';

const RATIO_VALUES: Record<RatioPreset, number | null> = {
  free: null,
  idcard: 85.6 / 54.0,
  passport: 35 / 45,
  a4: 210 / 297,
};

function rectToQuad(c: CropRect): QuadCorners {
  return [
    { x: c.x, y: c.y },
    { x: c.x + c.width, y: c.y },
    { x: c.x + c.width, y: c.y + c.height },
    { x: c.x, y: c.y + c.height },
  ];
}

export const CropPreviewModal: React.FC<CropPreviewModalProps> = ({
  title,
  sourceDataUrl,
  initialTransform,
  t,
  onApply,
  onClose,
}) => {
  const [transform, setTransform] = useState<ImageTransform>(() => ({
    ...initialTransform,
    crop: { ...initialTransform.crop },
    corners: initialTransform.corners
      ? ([...initialTransform.corners.map((p) => ({ ...p }))] as QuadCorners)
      : undefined,
  }));
  const [cropMode, setCropMode] = useState<'quad' | 'rect'>(() =>
    initialTransform.corners ? 'quad' : 'rect'
  );
  const [ratioPreset, setRatioPreset] = useState<RatioPreset>('free');
  const [rotatedPreviewUrl, setRotatedPreviewUrl] = useState<string>(sourceDataUrl);
  const [stageAspect, setStageAspect] = useState<number>(1.5);
  const [liveResultUrl, setLiveResultUrl] = useState<string>(sourceDataUrl);
  const [detecting, setDetecting] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startCrop: CropRect;
    startCorners?: QuadCorners;
  } | null>(null);

  // Render full uncropped rotated+tilted image for the crop stage background
  useEffect(() => {
    let active = true;
    renderTransformedImage(
      sourceDataUrl,
      {
        crop: { x: 0, y: 0, width: 1, height: 1 },
        rotation: transform.rotation,
        tilt: transform.tilt,
        filter: 'original',
        brightness: 0,
        contrast: 0,
      },
      900
    ).then(async (url) => {
      if (!active) return;
      setRotatedPreviewUrl(url);
      const img = await loadImageElement(url);
      if (active && img.height > 0) {
        setStageAspect(img.width / img.height);
      }
    });
    return () => {
      active = false;
    };
  }, [sourceDataUrl, transform.rotation, transform.tilt]);

  // Render the live small cropped preview
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      renderTransformedImage(sourceDataUrl, transform, 650).then((url) => {
        if (active) setLiveResultUrl(url);
      });
    }, 65);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [sourceDataUrl, transform]);

  const applyRatioPreset = (preset: RatioPreset) => {
    setRatioPreset(preset);
    const targetRatio = RATIO_VALUES[preset];
    if (!targetRatio) return;

    // Fit a centered rectangle with exact targetRatio (accounting for image aspect)
    // Actual pixel ratio = (crop.width * imgW) / (crop.height * imgH) = targetRatio
    // => crop.width / crop.height = targetRatio / stageAspect
    const normRatio = targetRatio / Math.max(0.1, stageAspect);
    const cur = transform.crop;
    const cx = cur.x + cur.width / 2;
    const cy = cur.y + cur.height / 2;

    let w = cur.width;
    let h = w / normRatio;
    if (h > 0.92) {
      h = 0.92;
      w = h * normRatio;
    }
    if (w > 0.92) {
      w = 0.92;
      h = w / normRatio;
    }

    const x = Math.max(0, Math.min(1 - w, cx - w / 2));
    const y = Math.max(0, Math.min(1 - h, cy - h / 2));

    setTransform((prev) => ({
      ...prev,
      corners: undefined,
      crop: { x, y, width: w, height: h },
    }));
  };

  const switchCropMode = (nextMode: 'rect' | 'quad') => {
    setCropMode(nextMode);
    if (nextMode === 'quad') {
      setTransform((prev) => ({
        ...prev,
        corners: prev.corners ?? rectToQuad(prev.crop),
      }));
    } else {
      // Collapse quad back to its bounding rectangle
      setTransform((prev) => {
        if (!prev.corners) return prev;
        const xs = prev.corners.map((p) => p.x);
        const ys = prev.corners.map((p) => p.y);
        const minX = Math.max(0, Math.min(...xs));
        const maxX = Math.min(1, Math.max(...xs));
        const minY = Math.max(0, Math.min(...ys));
        const maxY = Math.min(1, Math.max(...ys));
        return {
          ...prev,
          corners: undefined,
          crop: {
            x: minX,
            y: minY,
            width: Math.max(0.1, maxX - minX),
            height: Math.max(0.1, maxY - minY),
          },
        };
      });
    }
  };

  const startDrag = (e: React.PointerEvent, mode: DragMode) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    dragStateRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...transform.crop },
      startCorners: transform.corners
        ? ([...transform.corners.map((p) => ({ ...p }))] as QuadCorners)
        : undefined,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    const box = stageRef.current?.getBoundingClientRect();
    if (!drag || !box || !drag.mode) return;

    const dx = (e.clientX - drag.startX) / box.width;
    const dy = (e.clientY - drag.startY) / box.height;

    if (drag.mode.startsWith('c') && drag.startCorners) {
      const idx = parseInt(drag.mode.slice(1), 10);
      const orig = drag.startCorners[idx];
      const nx = Math.max(0, Math.min(1, orig.x + dx));
      const ny = Math.max(0, Math.min(1, orig.y + dy));
      const nextCorners = drag.startCorners.map((p, i) =>
        i === idx ? { x: nx, y: ny } : { ...p }
      ) as QuadCorners;
      setTransform((prev) => ({ ...prev, corners: nextCorners }));
      return;
    }

    const s = drag.startCrop;
    const minSize = 0.08;
    let { x, y, width, height } = s;

    if (drag.mode === 'move') {
      x = Math.max(0, Math.min(1 - width, s.x + dx));
      y = Math.max(0, Math.min(1 - height, s.y + dy));
    } else {
      if (drag.mode.includes('w')) {
        const newX = Math.max(0, Math.min(s.x + s.width - minSize, s.x + dx));
        width = s.width + (s.x - newX);
        x = newX;
      }
      if (drag.mode.includes('e')) {
        width = Math.max(minSize, Math.min(1 - s.x, s.width + dx));
      }
      if (drag.mode.includes('n')) {
        const newY = Math.max(0, Math.min(s.y + s.height - minSize, s.y + dy));
        height = s.height + (s.y - newY);
        y = newY;
      }
      if (drag.mode.includes('s')) {
        height = Math.max(minSize, Math.min(1 - s.y, s.height + dy));
      }

      const targetRatio = RATIO_VALUES[ratioPreset];
      if (targetRatio && drag.mode.length === 2) {
        const normRatio = targetRatio / Math.max(0.1, stageAspect);
        const desiredH = width / normRatio;
        if (y + desiredH <= 1) {
          height = desiredH;
        } else {
          height = 1 - y;
          width = height * normRatio;
        }
      }
    }

    setTransform((prev) => ({
      ...prev,
      corners: undefined,
      crop: { x, y, width, height },
    }));
  };

  const endDrag = () => {
    dragStateRef.current = null;
  };

  const handleAutoDetect = async () => {
    setDetecting(true);
    try {
      const detected = await detectDocumentBounds(rotatedPreviewUrl);
      setTransform((prev) => ({
        ...prev,
        crop: detected,
        corners: cropMode === 'quad' ? rectToQuad(detected) : undefined,
      }));
    } finally {
      setDetecting(false);
    }
  };

  const handleRotate90 = () => {
    const fullRect: CropRect = { x: 0, y: 0, width: 1, height: 1 };
    setTransform((prev) => ({
      ...prev,
      rotation: (((prev.rotation + 90) % 360) as 0 | 90 | 180 | 270),
      crop: fullRect,
      corners: cropMode === 'quad' ? rectToQuad(fullRect) : undefined,
    }));
  };

  const handleReset = () => {
    const fullRect: CropRect = { x: 0, y: 0, width: 1, height: 1 };
    setCropMode('rect');
    setRatioPreset('free');
    setTransform({
      crop: fullRect,
      corners: undefined,
      rotation: 0,
      tilt: 0,
      filter: 'original',
      autoColor: false,
      brightness: 0,
      contrast: 0,
    });
  };

  const handleConfirm = async () => {
    const highResCropped = await renderTransformedImage(sourceDataUrl, transform, 1800);
    onApply(transform, highResCropped);
  };

  const { crop, corners } = transform;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[2px]"
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {t.cropModalTitle} — {title}
            </h3>
            <p className="text-xs text-slate-500">
              {cropMode === 'quad' ? t.crop4CornerHint : t.cropModalHint}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Mode Toggle: Box Crop (Default) then 4-Corner Straighten */}
            <div className="flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => switchCropMode('rect')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  cropMode === 'rect'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Square className="h-3.5 w-3.5" />
                <span>{t.cropModeRect}</span>
              </button>
              <button
                type="button"
                onClick={() => switchCropMode('quad')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  cropMode === 'quad'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>{t.cropMode4Corner}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              aria-label={t.cropCancel}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[1fr_320px]">
          {/* Interactive Crop Stage */}
          <div className="flex flex-col items-center justify-center bg-slate-900 p-6 select-none">
            <div
              ref={stageRef}
              className="relative inline-block max-h-[58vh] max-w-full overflow-hidden rounded border border-slate-700"
            >
              <img
                src={rotatedPreviewUrl}
                alt={title}
                draggable={false}
                className="block max-h-[58vh] max-w-full object-contain"
              />

              {cropMode === 'rect' ? (
                <>
                  {/* Outside dark overlay masks */}
                  <div
                    className="pointer-events-none absolute inset-0 bg-slate-950/60"
                    style={{
                      clipPath: `polygon(
                        0% 0%, 100% 0%, 100% 100%, 0% 100%,
                        0% ${crop.y * 100}%,
                        ${crop.x * 100}% ${crop.y * 100}%,
                        ${crop.x * 100}% ${(crop.y + crop.height) * 100}%,
                        ${(crop.x + crop.width) * 100}% ${(crop.y + crop.height) * 100}%,
                        ${(crop.x + crop.width) * 100}% ${crop.y * 100}%,
                        0% ${crop.y * 100}%
                      )`,
                    }}
                  />

                  {/* Draggable Crop Box */}
                  <div
                    onPointerDown={(e) => startDrag(e, 'move')}
                    style={{
                      left: `${crop.x * 100}%`,
                      top: `${crop.y * 100}%`,
                      width: `${crop.width * 100}%`,
                      height: `${crop.height * 100}%`,
                    }}
                    className="absolute cursor-move border-2 border-blue-400 shadow-[0_0_0_1px_rgba(255,255,255,0.6)]"
                  >
                    <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                      <div className="border-r border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-b border-white/25" />
                      <div className="border-r border-white/25" />
                      <div className="border-r border-white/25" />
                      <div />
                    </div>

                    <button
                      type="button"
                      onPointerDown={(e) => startDrag(e, 'nw')}
                      aria-label="Top left handle"
                      className="absolute -top-2 -left-2 h-4 w-4 cursor-nwse-resize rounded-sm border border-slate-900 bg-white shadow"
                    />
                    <button
                      type="button"
                      onPointerDown={(e) => startDrag(e, 'ne')}
                      aria-label="Top right handle"
                      className="absolute -top-2 -right-2 h-4 w-4 cursor-nesw-resize rounded-sm border border-slate-900 bg-white shadow"
                    />
                    <button
                      type="button"
                      onPointerDown={(e) => startDrag(e, 'sw')}
                      aria-label="Bottom left handle"
                      className="absolute -bottom-2 -left-2 h-4 w-4 cursor-nesw-resize rounded-sm border border-slate-900 bg-white shadow"
                    />
                    <button
                      type="button"
                      onPointerDown={(e) => startDrag(e, 'se')}
                      aria-label="Bottom right handle"
                      className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-sm border border-slate-900 bg-white shadow"
                    />

                    <button
                      type="button"
                      onPointerDown={(e) => startDrag(e, 'n')}
                      aria-label="Top edge handle"
                      className="absolute -top-1.5 left-1/2 h-3 w-7 -translate-x-1/2 cursor-ns-resize rounded-sm border border-slate-900 bg-white"
                    />
                    <button
                      type="button"
                      onPointerDown={(e) => startDrag(e, 's')}
                      aria-label="Bottom edge handle"
                      className="absolute -bottom-1.5 left-1/2 h-3 w-7 -translate-x-1/2 cursor-ns-resize rounded-sm border border-slate-900 bg-white"
                    />
                    <button
                      type="button"
                      onPointerDown={(e) => startDrag(e, 'w')}
                      aria-label="Left edge handle"
                      className="absolute top-1/2 -left-1.5 h-7 w-3 -translate-y-1/2 cursor-ew-resize rounded-sm border border-slate-900 bg-white"
                    />
                    <button
                      type="button"
                      onPointerDown={(e) => startDrag(e, 'e')}
                      aria-label="Right edge handle"
                      className="absolute top-1/2 -right-1.5 h-7 w-3 -translate-y-1/2 cursor-ew-resize rounded-sm border border-slate-900 bg-white"
                    />
                  </div>
                </>
              ) : (
                corners && (
                  <>
                    <svg
                      className="pointer-events-none absolute inset-0 h-full w-full"
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                    >
                      <polygon
                        points={corners
                          .map((p) => `${p.x * 100},${p.y * 100}`)
                          .join(' ')}
                        fill="rgba(59, 130, 246, 0.12)"
                        stroke="#60a5fa"
                        strokeWidth="0.7"
                      />
                    </svg>
                    {corners.map((pt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onPointerDown={(e) =>
                          startDrag(e, `c${idx}` as DragMode)
                        }
                        style={{
                          left: `${pt.x * 100}%`,
                          top: `${pt.y * 100}%`,
                        }}
                        aria-label={`Corner ${idx + 1}`}
                        className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-blue-600 bg-white shadow-md active:cursor-grabbing"
                      />
                    ))}
                  </>
                )
              )}
            </div>
          </div>

          {/* Right Controls & Small Live Result Preview */}
          <div className="flex flex-col justify-between gap-4 border-t border-slate-200 bg-slate-50 p-5 lg:border-t-0 lg:border-l">
            <div className="space-y-4">
              {/* Small Live Cropped Result Preview */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600">
                  <span>{t.liveCroppedResult}</span>
                  <span className="font-mono-tabular text-slate-500">
                    {Math.round(crop.width * 100)}% × {Math.round(crop.height * 100)}%
                  </span>
                </div>
                <div className="flex h-32 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-2">
                  <img
                    src={liveResultUrl}
                    alt={t.liveCroppedResult}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              </div>

              {/* Aspect Ratio Snap Presets (in Box Crop mode) */}
              {cropMode === 'rect' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {t.cropRatioLabel}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['free', t.ratioFree],
                        ['idcard', t.ratioIdCard],
                        ['passport', t.ratioPassport],
                        ['a4', t.ratioA4],
                      ] as [RatioPreset, string][]
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => applyRatioPreset(val)}
                        className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors truncate ${
                          ratioPreset === val
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Action Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleAutoDetect}
                  disabled={detecting}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t.cropAutoDetect}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRotate90}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
                >
                  <RotateCw className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t.rotateBtn}</span>
                </button>
              </div>

              {/* 1-Click Auto Color, Brightness & Contrast Correction */}
              <button
                type="button"
                onClick={() =>
                  setTransform((p) => ({ ...p, autoColor: !p.autoColor }))
                }
                className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  transform.autoColor
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : 'border-blue-200 bg-blue-50/70 text-blue-800 hover:bg-blue-100'
                }`}
              >
                <Wand2 className="h-3.5 w-3.5 shrink-0" />
                <span>{transform.autoColor ? t.autoColorOn : t.autoColorFixBtn}</span>
              </button>

              {/* Print Tone Filter */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {t.printToneLabel}
                </label>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-1">
                  {(
                    [
                      ['original', t.toneOriginal],
                      ['xerox-bw', t.toneBw],
                      ['enhanced', t.toneEnhanced],
                    ] as [FilterPreset, string][]
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTransform((p) => ({ ...p, filter: val }))}
                      className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors truncate ${
                        transform.filter === val
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sliders */}
              <div className="space-y-2.5">
                {cropMode === 'rect' && (
                  <div>
                    <div className="mb-0.5 flex justify-between text-xs text-slate-600">
                      <span>{t.cropTiltLabel}</span>
                      <span className="font-mono-tabular">
                        {transform.tilt.toFixed(1)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-8}
                      max={8}
                      step={0.5}
                      value={transform.tilt}
                      onChange={(e) =>
                        setTransform((p) => ({
                          ...p,
                          tilt: parseFloat(e.target.value),
                        }))
                      }
                      className="w-full accent-blue-700"
                    />
                  </div>
                )}

                <div>
                  <div className="mb-0.5 flex justify-between text-xs text-slate-600">
                    <span>{t.cropBrightnessLabel}</span>
                    <span className="font-mono-tabular">{transform.brightness}</span>
                  </div>
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    step={2}
                    value={transform.brightness}
                    onChange={(e) =>
                      setTransform((p) => ({
                        ...p,
                        brightness: parseInt(e.target.value, 10),
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>

                <div>
                  <div className="mb-0.5 flex justify-between text-xs text-slate-600">
                    <span>{t.cropContrastLabel}</span>
                    <span className="font-mono-tabular">{transform.contrast}</span>
                  </div>
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    step={2}
                    value={transform.contrast}
                    onChange={(e) =>
                      setTransform((p) => ({
                        ...p,
                        contrast: parseInt(e.target.value, 10),
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
              </div>
            </div>

            {/* Footer actions */}
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={handleReset}
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-200/70"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.cropReset}</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {t.cropCancel}
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{t.cropApply}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
