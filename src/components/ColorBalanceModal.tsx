import React, { useEffect, useState } from 'react';
import { Check, Eye, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { FilterPreset, ImageTransform, Lang, QuadCorners } from '../types/print';
import type { Translations } from '../utils/i18n';
import { renderTransformedImage } from '../utils/imageProcessing';

interface ColorBalanceModalProps {
  title: string;
  sourceDataUrl: string;
  initialTransform: ImageTransform;
  lang?: Lang;
  t: Translations;
  onApply: (transform: ImageTransform, croppedPreviewUrl: string) => void;
  onClose: () => void;
}

export function hasCustomColorBalance(transform: ImageTransform): boolean {
  return (
    transform.filter !== 'original' ||
    transform.brightness !== 0 ||
    transform.contrast !== 0 ||
    Boolean(transform.saturation) ||
    Boolean(transform.redBalance) ||
    Boolean(transform.greenBalance) ||
    Boolean(transform.blueBalance)
  );
}

export const ColorBalanceModal: React.FC<ColorBalanceModalProps> = ({
  title,
  sourceDataUrl,
  initialTransform,
  lang = 'en',
  t,
  onApply,
  onClose,
}) => {
  const isTa = lang === 'ta';
  const [transform, setTransform] = useState<ImageTransform>(() => ({
    ...initialTransform,
    crop: { ...initialTransform.crop },
    corners: initialTransform.corners
      ? ([...initialTransform.corners.map((p) => ({ ...p }))] as QuadCorners)
      : undefined,
    saturation: initialTransform.saturation ?? 0,
    redBalance: initialTransform.redBalance ?? 0,
    greenBalance: initialTransform.greenBalance ?? 0,
    blueBalance: initialTransform.blueBalance ?? 0,
  }));

  const [originalPreviewUrl, setOriginalPreviewUrl] = useState<string>(sourceDataUrl);
  const [livePreviewUrl, setLivePreviewUrl] = useState<string>(sourceDataUrl);
  const [showOriginal, setShowOriginal] = useState(false);
  const [applying, setApplying] = useState(false);

  // Render untouched cropped preview for instant Before/After comparison
  useEffect(() => {
    let active = true;
    renderTransformedImage(
      sourceDataUrl,
      {
        ...initialTransform,
        crop: { ...initialTransform.crop },
        corners: initialTransform.corners
          ? ([...initialTransform.corners.map((p) => ({ ...p }))] as QuadCorners)
          : undefined,
        filter: 'original',
        autoColor: false,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        redBalance: 0,
        greenBalance: 0,
        blueBalance: 0,
      },
      1100
    ).then((url) => {
      if (active) setOriginalPreviewUrl(url);
    });
    return () => {
      active = false;
    };
  }, [sourceDataUrl, initialTransform]);

  // Render large live adjusted preview
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      renderTransformedImage(sourceDataUrl, transform, 1100).then((url) => {
        if (active) setLivePreviewUrl(url);
      });
    }, 35);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [sourceDataUrl, transform]);

  const handleReset = () => {
    setTransform((prev) => ({
      ...prev,
      filter: 'original',
      autoColor: false,
      brightness: 0,
      contrast: 0,
      saturation: 0,
      redBalance: 0,
      greenBalance: 0,
      blueBalance: 0,
    }));
  };

  const handleConfirm = async () => {
    setApplying(true);
    try {
      const cleanTransform: ImageTransform = {
        ...transform,
        autoColor: false,
      };
      const fullRes = await renderTransformedImage(sourceDataUrl, cleanTransform, 1600);
      onApply(cleanTransform, fullRes);
    } finally {
      setApplying(false);
    }
  };

  const isBwTone = transform.filter === 'xerox-bw';

  const sliders: Array<{
    key:
      | 'brightness'
      | 'contrast'
      | 'saturation'
      | 'redBalance'
      | 'greenBalance'
      | 'blueBalance';
    label: string;
    min: number;
    max: number;
    step: number;
    leftHint?: string;
    rightHint?: string;
    accent: string;
    disabled?: boolean;
  }> = [
    {
      key: 'brightness',
      label: t.cropBrightnessLabel,
      min: -40,
      max: 40,
      step: 1,
      accent: 'accent-amber-500',
    },
    {
      key: 'contrast',
      label: t.cropContrastLabel,
      min: -40,
      max: 40,
      step: 1,
      accent: 'accent-amber-500',
    },
    {
      key: 'saturation',
      label: isTa ? 'சாச்சுரேஷன் (Saturation)' : 'Saturation',
      min: -50,
      max: 50,
      step: 2,
      accent: 'accent-amber-500',
      disabled: isBwTone,
    },
    {
      key: 'redBalance',
      label: isTa ? 'சியான் / சிகப்பு (Red)' : 'Cyan / Red',
      min: -40,
      max: 40,
      step: 1,
      leftHint: isTa ? 'சியான்' : 'Cyan',
      rightHint: isTa ? 'சிகப்பு' : 'Red',
      accent: 'accent-rose-500',
      disabled: isBwTone,
    },
    {
      key: 'greenBalance',
      label: isTa ? 'மெஜந்தா / பச்சை (Green)' : 'Magenta / Green',
      min: -40,
      max: 40,
      step: 1,
      leftHint: isTa ? 'மெஜந்தா' : 'Magenta',
      rightHint: isTa ? 'பச்சை' : 'Green',
      accent: 'accent-emerald-600',
      disabled: isBwTone,
    },
    {
      key: 'blueBalance',
      label: isTa ? 'மஞ்சள் / நீலம் (Blue)' : 'Yellow / Blue',
      min: -40,
      max: 40,
      step: 1,
      leftHint: isTa ? 'மஞ்சள்' : 'Yellow',
      rightHint: isTa ? 'நீலம்' : 'Blue',
      accent: 'accent-blue-600',
      disabled: isBwTone,
    },
  ];

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-5 backdrop-blur-[2px]">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-slate-950 shadow-2xs">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                {isTa ? 'கலர் பேலன்ஸ்' : 'Color Balance'} — {title}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isTa
                  ? 'மேலே உள்ள பெரிய பிரிவியூவை பார்த்து கலர், பிரைட்னஸ், கான்ட்ராஸ்ட் சரிசெய்து சரி அழுத்தவும்.'
                  : 'Adjust tone, brightness, contrast, and color balance using the large preview above.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onMouseDown={() => setShowOriginal(true)}
              onMouseUp={() => setShowOriginal(false)}
              onMouseLeave={() => setShowOriginal(false)}
              onTouchStart={() => setShowOriginal(true)}
              onTouchEnd={() => setShowOriginal(false)}
              onClick={() => setShowOriginal((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                showOriginal
                  ? 'border-amber-500 bg-amber-100 text-amber-950'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>
                {showOriginal
                  ? isTa
                    ? 'ஒரிஜினல்'
                    : 'Original'
                  : isTa
                  ? 'ஒப்பிடு'
                  : 'Compare'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.cropCancel}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Large Live Preview on Top */}
        <div className="relative flex min-h-[260px] flex-1 items-center justify-center overflow-hidden bg-slate-900 p-4 sm:min-h-[340px] lg:min-h-[400px]">
          <img
            src={showOriginal ? originalPreviewUrl : livePreviewUrl}
            alt={title}
            className="max-h-[52vh] max-w-full rounded-lg bg-white object-contain shadow-xl"
          />
          {showOriginal && (
            <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-slate-950/80 px-2.5 py-1 text-[11px] font-bold text-amber-300">
              {isTa ? 'ஒரிஜினல் (மாற்றாதது)' : 'Original (Unedited)'}
            </span>
          )}
        </div>

        {/* Bottom Color Balance Controls */}
        <div className="space-y-4 border-t border-slate-200 bg-slate-50 px-5 py-4">
          {/* Tone Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700">
              {t.printToneLabel}
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/80 p-1">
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
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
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

          {/* 2x3 Sliders Grid */}
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {sliders.map((s) => {
              const value = Number(transform[s.key] ?? 0);
              return (
                <div
                  key={s.key}
                  className={s.disabled ? 'opacity-45 pointer-events-none' : ''}
                >
                  <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>{s.label}</span>
                    <span
                      className={`font-mono-tabular text-[11px] font-bold ${
                        value === 0 ? 'text-slate-400' : 'text-amber-700'
                      }`}
                    >
                      {value > 0 ? `+${value}` : value}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={value}
                    disabled={s.disabled}
                    onChange={(e) =>
                      setTransform((p) => ({
                        ...p,
                        [s.key]: parseInt(e.target.value, 10),
                      }))
                    }
                    className={`w-full ${s.accent}`}
                  />
                  {s.leftHint && s.rightHint && (
                    <div className="mt-0.5 flex justify-between text-[10px] font-medium text-slate-400">
                      <span>{s.leftHint}</span>
                      <span>{s.rightHint}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={handleReset}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t.cropReset}</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                {t.cropCancel}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirm()}
                disabled={applying}
                className="flex items-center gap-1.5 rounded-lg bg-amber-400 px-5 py-2 text-xs font-bold text-slate-950 shadow-sm hover:bg-amber-500 disabled:opacity-60"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{isTa ? 'சரி (OK)' : t.cropApply}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
