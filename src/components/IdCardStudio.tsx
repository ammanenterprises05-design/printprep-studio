import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Crop,
  Images,
  RotateCw,
  Sparkles,
  Trash2,
  Upload,
  CreditCard,
  RefreshCw,
  Wand2,
  X,
} from 'lucide-react';
import {
  DEFAULT_TRANSFORM,
  type IdCardSettings,
  type IdCardSide,
  type ImageTransform,
} from '../types/print';
import type { Translations } from '../utils/i18n';
import {
  createSampleIdCardDataUrl,
  detectDocumentBounds,
  loadImageElement,
  readFileAsDataUrl,
  renderTransformedImage,
} from '../utils/imageProcessing';
import { renderPdfPageAsImage } from '../utils/pdfTools';
import { CropPreviewModal } from './CropPreviewModal';

interface IdCardStudioProps {
  front: IdCardSide | null;
  back: IdCardSide | null;
  settings: IdCardSettings;
  t: Translations;
  onChangeFront: (side: IdCardSide | null) => void;
  onChangeBack: (side: IdCardSide | null) => void;
  onChangeSettings: (settings: IdCardSettings) => void;
  onMoveToPhotos?: () => void;
  onRequestPasswordUnlock?: (
    fileName: string,
    bytes: Uint8Array,
    side: 'front' | 'back'
  ) => void;
}

export const IdCardStudio: React.FC<IdCardStudioProps> = ({
  front,
  back,
  settings,
  t,
  onChangeFront,
  onChangeBack,
  onChangeSettings,
  onMoveToPhotos,
  onRequestPasswordUnlock,
}) => {
  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);
  const [editingSide, setEditingSide] = useState<'front' | 'back' | null>(null);
  const [loadingSide, setLoadingSide] = useState<'front' | 'back' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const processUploadedFile = async (
    file: File,
    side: 'front' | 'back'
  ) => {
    setLoadingSide(side);
    setErrorMsg(null);
    try {
      let sourceDataUrl: string;
      let width = 0;
      let height = 0;

      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const buffer = await file.arrayBuffer();
        const rendered = await renderPdfPageAsImage(new Uint8Array(buffer), 1, 1500);
        sourceDataUrl = rendered.dataUrl;
        width = rendered.width;
        height = rendered.height;
      } else {
        sourceDataUrl = await readFileAsDataUrl(file);
        const img = await loadImageElement(sourceDataUrl);
        width = img.width;
        height = img.height;
      }

      // Auto-detect card bounds right on upload so unwanted margins disappear automatically
      const autoCrop = await detectDocumentBounds(sourceDataUrl);
      const transform: ImageTransform = {
        ...DEFAULT_TRANSFORM,
        crop: autoCrop,
      };
      const croppedPreviewUrl = await renderTransformedImage(
        sourceDataUrl,
        transform,
        1600
      );

      const payload: IdCardSide = {
        id: side,
        fileName: file.name,
        sourceDataUrl,
        naturalWidth: width,
        naturalHeight: height,
        transform,
        croppedPreviewUrl,
      };

      if (side === 'front') onChangeFront(payload);
      else onChangeBack(payload);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (
        code === 'PDF_PASSWORD_PROTECTED' &&
        onRequestPasswordUnlock &&
        (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))
      ) {
        const buffer = await file.arrayBuffer();
        onRequestPasswordUnlock(file.name, new Uint8Array(buffer), side);
      } else {
        const msg =
          code === 'PDF_PASSWORD_PROTECTED' ? t.pdfPasswordError : t.pdfLoadError;
        setErrorMsg(`${file.name}: ${msg}`);
      }
    } finally {
      setLoadingSide(null);
    }
  };

  const handleLoadSample = async () => {
    setLoadingSide('front');
    try {
      const fUrl = createSampleIdCardDataUrl('front');
      const bUrl = createSampleIdCardDataUrl('back');
      const [fImg, bImg, fCrop, bCrop] = await Promise.all([
        loadImageElement(fUrl),
        loadImageElement(bUrl),
        detectDocumentBounds(fUrl),
        detectDocumentBounds(bUrl),
      ]);

      const fTransform: ImageTransform = { ...DEFAULT_TRANSFORM, crop: fCrop };
      const bTransform: ImageTransform = { ...DEFAULT_TRANSFORM, crop: bCrop };

      const [fPreview, bPreview] = await Promise.all([
        renderTransformedImage(fUrl, fTransform, 1400),
        renderTransformedImage(bUrl, bTransform, 1400),
      ]);

      onChangeFront({
        id: 'front',
        fileName: 'Sample_ID_Front.jpg',
        sourceDataUrl: fUrl,
        naturalWidth: fImg.width,
        naturalHeight: fImg.height,
        transform: fTransform,
        croppedPreviewUrl: fPreview,
      });

      onChangeBack({
        id: 'back',
        fileName: 'Sample_ID_Back.jpg',
        sourceDataUrl: bUrl,
        naturalWidth: bImg.width,
        naturalHeight: bImg.height,
        transform: bTransform,
        croppedPreviewUrl: bPreview,
      });
    } finally {
      setLoadingSide(null);
    }
  };

  const handleQuickRotate = async (sideObj: IdCardSide) => {
    const nextRot = (((sideObj.transform.rotation + 90) % 360) as 0 | 90 | 180 | 270);
    const nextTransform: ImageTransform = {
      ...sideObj.transform,
      rotation: nextRot,
      crop: { x: 0, y: 0, width: 1, height: 1 },
      corners: undefined,
    };
    const nextPreview = await renderTransformedImage(
      sideObj.sourceDataUrl,
      nextTransform,
      1600
    );
    const updated: IdCardSide = {
      ...sideObj,
      transform: nextTransform,
      croppedPreviewUrl: nextPreview,
    };
    if (sideObj.id === 'front') onChangeFront(updated);
    else onChangeBack(updated);
  };

  const handleAutoTrim = async (sideObj: IdCardSide) => {
    // Detect bounds on rotated full image
    const rotatedUrl = await renderTransformedImage(
      sideObj.sourceDataUrl,
      {
        ...sideObj.transform,
        crop: { x: 0, y: 0, width: 1, height: 1 },
        corners: undefined,
        filter: 'original',
        brightness: 0,
        contrast: 0,
      },
      900
    );
    const autoCrop = await detectDocumentBounds(rotatedUrl);
    const nextTransform: ImageTransform = {
      ...sideObj.transform,
      crop: autoCrop,
      corners: undefined,
    };
    const nextPreview = await renderTransformedImage(
      sideObj.sourceDataUrl,
      nextTransform,
      1600
    );
    const updated: IdCardSide = {
      ...sideObj,
      transform: nextTransform,
      croppedPreviewUrl: nextPreview,
    };
    if (sideObj.id === 'front') onChangeFront(updated);
    else onChangeBack(updated);
  };

  const applyAutoColorToSide = async (
    sideObj: IdCardSide,
    forceEnable?: boolean
  ): Promise<IdCardSide> => {
    const nextAuto = forceEnable !== undefined ? forceEnable : !sideObj.transform.autoColor;
    const nextTransform: ImageTransform = {
      ...sideObj.transform,
      autoColor: nextAuto,
    };
    const nextPreview = await renderTransformedImage(
      sideObj.sourceDataUrl,
      nextTransform,
      1600
    );
    return {
      ...sideObj,
      transform: nextTransform,
      croppedPreviewUrl: nextPreview,
    };
  };

  const handleToggleAutoColor = async (sideObj: IdCardSide) => {
    const updated = await applyAutoColorToSide(sideObj);
    if (sideObj.id === 'front') onChangeFront(updated);
    else onChangeBack(updated);
  };

  const handleAutoColorAll = async () => {
    const bothEnabled =
      (!front || Boolean(front.transform.autoColor)) &&
      (!back || Boolean(back.transform.autoColor));
    const targetVal = !bothEnabled;
    if (front) onChangeFront(await applyAutoColorToSide(front, targetVal));
    if (back) onChangeBack(await applyAutoColorToSide(back, targetVal));
  };

  const renderSlot = (
    side: 'front' | 'back',
    data: IdCardSide | null,
    inputRef: React.RefObject<HTMLInputElement | null>
  ) => {
    const label = side === 'front' ? t.frontSide : t.backSide;
    const prompt = side === 'front' ? t.uploadFrontPrompt : t.uploadBackPrompt;
    const isLoading = loadingSide === side;

    return (
      <div className="studio-card flex flex-col p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <CreditCard className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold text-slate-900">{label}</span>
          </div>
          {data && (
            <div className="flex items-center gap-2 text-xs">
              {(data.transform.crop.width < 0.96 ||
                data.transform.crop.height < 0.96) && (
                <span className="font-medium text-emerald-700 whitespace-nowrap">
                  {t.autoCroppedText}
                </span>
              )}
              <span className="max-w-[130px] truncate text-slate-500">
                {data.fileName}
              </span>
            </div>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/*,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) processUploadedFile(f, side);
            e.target.value = '';
          }}
        />

        {!data ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) processUploadedFile(f, side);
            }}
            className="flex min-h-[168px] flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-blue-200 bg-gradient-to-b from-blue-50/45 to-slate-50/50 px-4 py-6 text-center transition-colors hover:border-blue-500 hover:from-blue-50/85 hover:to-blue-50/35"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100/80 text-blue-700 shadow-2xs">
              <Upload className="h-5 w-5" />
            </span>
            <span className="text-sm font-semibold text-slate-800">
              {isLoading ? t.buildingPreview : prompt}
            </span>
            <span className="text-xs text-slate-500">{t.uploadHintId}</span>
          </button>
        ) : (
          <div className="space-y-3">
            {/* Small Cropped Preview Container */}
            <div className="relative flex h-40 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2">
              <img
                src={data.croppedPreviewUrl}
                alt={label}
                className="max-h-full max-w-full rounded object-contain shadow-xs"
              />
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditingSide(side)}
                className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
              >
                <Crop className="h-3.5 w-3.5" />
                <span>{t.cropPreviewBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => handleAutoTrim(data)}
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5 text-blue-700" />
                <span>{t.autoTrimBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleAutoColor(data)}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  data.transform.autoColor
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                }`}
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>{t.autoColorFixBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickRotate(data)}
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>90°</span>
              </button>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t.replaceBtn}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  side === 'front' ? onChangeFront(null) : onChangeBack(null)
                }
                aria-label={t.removeBtn}
                className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const activeEditData = editingSide === 'front' ? front : editingSide === 'back' ? back : null;

  return (
    <div className="space-y-5">
      {/* Header + Sample Action */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900">{t.idTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{t.idSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(front || back) && onMoveToPhotos && (
            <button
              type="button"
              onClick={onMoveToPhotos}
              className="btn-3d btn-3d-amber flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap"
            >
              <Images className="h-3.5 w-3.5" />
              <span>
                {t.moveToPhotosBtn} ({front && back ? 2 : 1})
              </span>
            </button>
          )}
          {(front || back) && (
            <button
              type="button"
              onClick={handleAutoColorAll}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                (!front || front.transform.autoColor) &&
                (!back || back.transform.autoColor)
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
              }`}
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>{t.autoColorFixAllBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLoadSample}
            className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap"
          >
            {t.trySample}
          </button>
          {(front || back) && (
            <button
              type="button"
              onClick={() => {
                onChangeFront(null);
                onChangeBack(null);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 whitespace-nowrap"
            >
              {t.clearAll}
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="rounded p-0.5 text-red-500 hover:bg-red-100 hover:text-red-800"
            aria-label={t.guideClose}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Front & Back Separate Uploaders */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {renderSlot('front', front, frontInputRef)}
        {renderSlot('back', back, backInputRef)}
      </div>

      {/* A4 / A3 Arrangement & Scale Settings */}
      <div className="studio-card p-4 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {/* Card Size Presets */}
          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              {t.cardSizeLabel}
            </label>
            <div className="flex flex-col gap-1.5">
              {(
                [
                  ['standard', t.sizeStandard, 100, 'btn-3d-blue', 'border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100/80'],
                  ['large', t.sizeLarge, 140, 'btn-3d-emerald', 'border-teal-200 bg-teal-50/70 text-teal-900 hover:bg-teal-100/80'],
                  ['max', t.sizeMax, 190, 'btn-3d-violet', 'border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:bg-indigo-100/80'],
                ] as const
              ).map(([val, lbl, pct, active3d, idleStyle]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() =>
                    onChangeSettings({
                      ...settings,
                      sizePreset: val,
                      scalePct: pct,
                    })
                  }
                  className={`btn-3d rounded-xl px-3 py-2 text-left text-xs font-bold ${
                    settings.sizePreset === val ? active3d : idleStyle
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Arrangement */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              {t.arrangementLabel}
            </label>
            <div className="flex flex-col gap-1.5">
              {(
                [
                  ['vertical', t.arrangeVertical, 'btn-3d-blue', 'border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100/80'],
                  ['horizontal', t.arrangeHorizontal, 'btn-3d-sky', 'border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100/80'],
                ] as const
              ).map(([val, lbl, active3d, idleStyle]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() =>
                    onChangeSettings({ ...settings, layoutPreset: val })
                  }
                  className={`btn-3d rounded-xl px-3 py-2 text-left text-xs font-bold ${
                    settings.layoutPreset === val ? active3d : idleStyle
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Copies */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              {t.copiesLabel}
            </label>
            <div className="flex flex-col gap-1.5">
              {(
                [
                  [1, t.copies1Set],
                  [2, t.copies2Sets],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() =>
                    onChangeSettings({ ...settings, copies: val })
                  }
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                    settings.copies === val
                      ? 'border-blue-600 bg-blue-50 text-blue-800 shadow-2xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Fine Scale Slider on Paper */}
        <div className="border-t border-slate-100 pt-3">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-700">
            <span>{t.cardScaleLabel}</span>
            <span className="font-mono-tabular text-blue-700">
              {settings.scalePct}% · {Math.round(85.6 * (settings.scalePct / 100))} ×{' '}
              {Math.round(54 * (settings.scalePct / 100))} mm
            </span>
          </div>
          <input
            type="range"
            min={80}
            max={220}
            step={5}
            value={settings.scalePct}
            onChange={(e) => {
              const nextPct = parseInt(e.target.value, 10);
              const nextPreset =
                nextPct === 100
                  ? 'standard'
                  : nextPct === 140
                  ? 'large'
                  : nextPct === 190
                  ? 'max'
                  : 'custom';
              onChangeSettings({
                ...settings,
                sizePreset: nextPreset,
                scalePct: nextPct,
              });
            }}
            className="w-full accent-blue-700"
          />
        </div>
      </div>

      {/* Interactive Crop Preview Modal */}
      {editingSide && activeEditData && (
        <CropPreviewModal
          title={editingSide === 'front' ? t.frontSide : t.backSide}
          sourceDataUrl={activeEditData.sourceDataUrl}
          initialTransform={activeEditData.transform}
          t={t}
          onClose={() => setEditingSide(null)}
          onApply={(nextTransform, nextCroppedUrl) => {
            const updated: IdCardSide = {
              ...activeEditData,
              transform: nextTransform,
              croppedPreviewUrl: nextCroppedUrl,
            };
            if (editingSide === 'front') onChangeFront(updated);
            else onChangeBack(updated);
            setEditingSide(null);
          }}
        />
      )}
    </div>
  );
};
