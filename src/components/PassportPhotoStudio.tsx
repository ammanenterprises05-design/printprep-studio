import React, { lazy, Suspense, useRef, useState } from 'react';
import {
  Camera,
  Crop,
  ImagePlus,
  Minus,
  Plus,
  RotateCw,
  Shirt,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_TRANSFORM,
  type ImageTransform,
  type Lang,
  type PassportPhotoSettings,
  type PassportPresetId,
  type PhotoItem,
} from '../types/print';
import type { Translations } from '../utils/i18n';
import {
  createSamplePhotos,
  loadImageElement,
  readFileAsDataUrl,
  renderTransformedImage,
} from '../utils/imageProcessing';
import {
  getPassportPreset,
  PASSPORT_PRESETS,
  PHOTO_SHEET_SPECS,
} from '../utils/passportPresets';
import { computePassportLayoutPlan } from '../utils/pdfTools';
import { CropPreviewModal } from './CropPreviewModal';
import { ColorBalanceModal, hasCustomColorBalance } from './ColorBalanceModal';

const PassportEnhanceModal = lazy(() =>
  import('./PassportEnhanceModal').then((m) => ({
    default: m.PassportEnhanceModal,
  }))
);

interface PassportPhotoStudioProps {
  photos: PhotoItem[];
  settings: PassportPhotoSettings;
  lang: Lang;
  t: Translations;
  onChangePhotos: (photos: PhotoItem[]) => void;
  onChangeSettings: (settings: PassportPhotoSettings) => void;
}

const POPULAR_QUICK_COUNTS = [4, 6, 8, 12, 16, 24, 32];

export const PassportPhotoStudio: React.FC<PassportPhotoStudioProps> = ({
  photos,
  settings,
  lang,
  t,
  onChangePhotos,
  onChangeSettings,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [balancingPhotoId, setBalancingPhotoId] = useState<string | null>(null);
  const [enhancingPhotoId, setEnhancingPhotoId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const totalCopies = photos.reduce((sum, p) => sum + Math.max(1, p.copies), 0);
  const activePlan = computePassportLayoutPlan(
    settings,
    Math.max(1, totalCopies)
  );
  const activePreset = getPassportPreset(settings.presetId);

  const defaultInitialCopies = activePlan.capacityPerSheet >= 8 ? 8 : activePlan.capacityPerSheet;

  const addFiles = async (fileList: FileList) => {
    setLoading(true);
    try {
      const added: PhotoItem[] = [];
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await readFileAsDataUrl(file);
        const img = await loadImageElement(dataUrl);
        const transform: ImageTransform = { ...DEFAULT_TRANSFORM };
        const preview = await renderTransformedImage(dataUrl, transform, 1600);
        added.push({
          id: `pp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          sourceDataUrl: dataUrl,
          naturalWidth: img.width,
          naturalHeight: img.height,
          transform,
          croppedPreviewUrl: preview,
          copies: photos.length === 0 && added.length === 0 ? defaultInitialCopies : 4,
        });
      }
      if (added.length > 0) {
        onChangePhotos([...photos, ...added]);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSample = async () => {
    setLoading(true);
    try {
      const sample = createSamplePhotos()[0];
      const img = await loadImageElement(sample.dataUrl);
      const transform: ImageTransform = {
        ...DEFAULT_TRANSFORM,
        crop: { x: 0.08, y: 0.08, width: 0.84, height: 0.84 },
      };
      const preview = await renderTransformedImage(sample.dataUrl, transform, 1400);
      onChangePhotos([
        {
          id: `sample-pp-${Date.now()}`,
          fileName: 'Sample_Indian_Passport.jpg',
          sourceDataUrl: sample.dataUrl,
          naturalWidth: img.width,
          naturalHeight: img.height,
          transform,
          croppedPreviewUrl: preview,
          copies: 8,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const setPhotoCopies = (id: string, nextCount: number) => {
    const safe = Math.max(1, Math.min(120, Math.round(nextCount || 1)));
    onChangePhotos(
      photos.map((p) => (p.id === id ? { ...p, copies: safe } : p))
    );
  };

  const applyQuickCount = (count: number) => {
    if (photos.length === 0) return;
    const safeTotal = Math.max(1, Math.min(120, count));
    if (photos.length === 1) {
      onChangePhotos([{ ...photos[0], copies: safeTotal }]);
      return;
    }
    const perPhoto = Math.max(1, Math.floor(safeTotal / photos.length));
    let rem = safeTotal - perPhoto * photos.length;
    onChangePhotos(
      photos.map((p) => {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem--;
        return { ...p, copies: perPhoto + extra };
      })
    );
  };

  const rotatePhoto = async (photo: PhotoItem) => {
    const nextRot = (((photo.transform.rotation + 90) % 360) as 0 | 90 | 180 | 270);
    const nextTransform: ImageTransform = {
      ...photo.transform,
      rotation: nextRot,
      crop: { x: 0, y: 0, width: 1, height: 1 },
      corners: undefined,
    };
    const preview = await renderTransformedImage(
      photo.sourceDataUrl,
      nextTransform,
      1600
    );
    onChangePhotos(
      photos.map((p) =>
        p.id === photo.id
          ? { ...p, transform: nextTransform, croppedPreviewUrl: preview }
          : p
      )
    );
  };

  const editingPhoto = photos.find((p) => p.id === editingPhotoId) ?? null;
  const balancingPhoto = photos.find((p) => p.id === balancingPhotoId) ?? null;
  const enhancingPhoto = photos.find((p) => p.id === enhancingPhotoId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900">{t.passportTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{t.passportSubtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap"
          >
            {t.trySample}
          </button>
          {photos.length > 0 && (
            <button
              type="button"
              onClick={() => onChangePhotos([])}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 whitespace-nowrap"
            >
              {t.clearAll}
            </button>
          )}
        </div>
      </div>

      {/* Country Passport Size + Sheet Size Configurator (always accessible) */}
      <div className="studio-card p-4 space-y-4">
        {/* 1. Country / Photo Dimensions */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            {t.countrySizeLabel}
          </label>
          <select
            value={settings.presetId}
            onChange={(e) =>
              onChangeSettings({
                ...settings,
                presetId: e.target.value as PassportPresetId,
              })
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {PASSPORT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.code}] {lang === 'ta' ? p.labelTa : p.labelEn}
              </option>
            ))}
          </select>

          {/* Popular quick buttons */}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(
              [
                ['in-passport', 'India 35×45 mm'],
                ['us-passport', 'USA 2×2" (51×51)'],
                ['uk-eu-passport', 'UK / EU / UAE 35×45'],
                ['in-stamp', 'Stamp 20×25'],
                ['ca-passport', 'Canada 50×70'],
                ['my-passport', 'Malaysia 35×50'],
              ] as [PassportPresetId, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeSettings({ ...settings, presetId: id })}
                className={`btn-3d rounded-xl px-2.5 py-1.5 text-[11px] font-bold ${
                  settings.presetId === id
                    ? 'btn-3d-violet'
                    : 'border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:bg-indigo-100/80'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {settings.presetId === 'custom' && (
            <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  {t.customWidthMmLabel}
                </label>
                <input
                  type="number"
                  min={10}
                  max={250}
                  step={0.5}
                  value={settings.customWidthMm}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      customWidthMm: Number(e.target.value) || 35,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-xs font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  {t.customHeightMmLabel}
                </label>
                <input
                  type="number"
                  min={10}
                  max={350}
                  step={0.5}
                  value={settings.customHeightMm}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      customHeightMm: Number(e.target.value) || 45,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-xs font-bold text-slate-900"
                />
              </div>
            </div>
          )}
        </div>

        {/* 2. Sheet Size (4x6, 5x7, 6x8, A4, A3) */}
        <div className="border-t border-slate-100 pt-3">
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            {t.sheetSizeLabel}
          </label>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            {PHOTO_SHEET_SPECS.map((spec) => {
              const active = settings.sheetSize === spec.id;
              const toneMap: Record<string, { active: string; idle: string }> = {
                '4x6': { active: 'btn-3d-sky', idle: 'border-sky-200 bg-sky-50/75 text-sky-900 hover:bg-sky-100/80' },
                '5x7': { active: 'btn-3d-emerald', idle: 'border-teal-200 bg-teal-50/75 text-teal-900 hover:bg-teal-100/80' },
                '6x8': { active: 'btn-3d-violet', idle: 'border-indigo-200 bg-indigo-50/75 text-indigo-900 hover:bg-indigo-100/80' },
                A4: { active: 'btn-3d-blue', idle: 'border-blue-200 bg-blue-50/75 text-blue-900 hover:bg-blue-100/80' },
                A3: { active: 'btn-3d-amber', idle: 'border-amber-200 bg-amber-50/75 text-amber-900 hover:bg-amber-100/80' },
              };
              const tone = toneMap[spec.id] ?? toneMap.A4;
              return (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() =>
                    onChangeSettings({ ...settings, sheetSize: spec.id })
                  }
                  className={`btn-3d rounded-xl px-2.5 py-2 text-center ${
                    active ? tone.active : tone.idle
                  }`}
                >
                  <div className="text-xs font-bold">{spec.shortLabel}</div>
                  <div className={`text-[10px] tabular-nums ${active ? 'text-white/85' : 'text-slate-600'}`}>
                    {Math.round(spec.wMm)}×{Math.round(spec.hMm)} mm
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Grid Summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-emerald-900">
            <Camera className="h-3.5 w-3.5 text-emerald-700" />
            <span>
              {t.gridCapacitySummary}: {activePlan.cols} × {activePlan.rows} ={' '}
              {activePlan.capacityPerSheet} / {settings.sheetSize} (
              {activePlan.isLandscape ? t.orientLandscape : t.orientPortrait})
            </span>
          </div>
          <span className="font-mono-tabular text-[11px] font-semibold text-emerald-800">
            {activePlan.cellWidthMm.toFixed(1)} × {activePlan.cellHeightMm.toFixed(1)} mm
          </span>
        </div>
      </div>

      {/* Upload / Uploaded Photos */}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void addFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {photos.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files);
          }}
          className="flex min-h-[180px] w-full flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-blue-200 bg-gradient-to-b from-blue-50/45 to-slate-50/50 px-6 py-8 text-center transition-colors hover:border-blue-500 hover:from-blue-50/85 hover:to-blue-50/35"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100/80 text-blue-700 shadow-2xs">
            <Upload className="h-6 w-6" />
          </span>
          <span className="text-sm font-semibold text-slate-800">
            {loading ? t.buildingPreview : t.uploadPassportPrompt}
          </span>
          <span className="text-xs text-slate-500">{t.uploadPassportHint}</span>
        </button>
      ) : (
        <>
          <div className="studio-card p-4 space-y-4">
            {/* Quick Multiple Count Bar */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  {t.quickQuantityLabel}: <span className="font-mono-tabular text-blue-700">{totalCopies}</span>
                </label>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{t.addMorePhotos}</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {POPULAR_QUICK_COUNTS.map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => applyQuickCount(cnt)}
                    className={`btn-3d rounded-xl px-3 py-1.5 font-mono-tabular text-xs font-bold ${
                      totalCopies === cnt
                        ? 'btn-3d-blue'
                        : 'border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100/80'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => applyQuickCount(activePlan.capacityPerSheet)}
                  className={`btn-3d rounded-xl px-3 py-1.5 text-xs font-bold ${
                    totalCopies === activePlan.capacityPerSheet
                      ? 'btn-3d-emerald'
                      : 'border-teal-200 bg-teal-50/70 text-teal-900 hover:bg-teal-100/80'
                  }`}
                >
                  {t.fillSheetBtn} ({activePlan.capacityPerSheet})
                </button>
              </div>
            </div>

            {/* Individual Uploaded Photos */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
                >
                  <div className="flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white p-0.5">
                    <img
                      src={photo.croppedPreviewUrl}
                      alt={photo.fileName}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="truncate text-xs font-semibold text-slate-800">
                      {photo.fileName}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingPhotoId(photo.id)}
                        className="flex items-center gap-1 rounded bg-blue-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                      >
                        <Crop className="h-3 w-3" />
                        <span>{t.cropPreviewBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBalancingPhotoId(photo.id)}
                        className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
                          hasCustomColorBalance(photo.transform)
                            ? 'border-amber-600 bg-amber-400 text-slate-950 ring-2 ring-amber-300/70'
                            : 'border-amber-400 bg-amber-400 text-slate-950 hover:bg-amber-500'
                        }`}
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        <span>{lang === 'ta' ? 'கலர் பேலன்ஸ்' : 'Color Balance'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEnhancingPhotoId(photo.id)}
                        className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition-colors ${
                          photo.passportEnhance &&
                          (photo.passportEnhance.bgColor !== 'original' ||
                            photo.passportEnhance.suitId !== 'none')
                            ? 'border-indigo-700 bg-indigo-700 text-white'
                            : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                        }`}
                      >
                        <Shirt className="h-3 w-3" />
                        <span>{lang === 'ta' ? 'BG / கோட்' : 'BG / Coat'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void rotatePhoto(photo)}
                        className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        title={t.rotateBtn}
                      >
                        <RotateCw className="h-3 w-3" />
                      </button>

                      {/* Per-photo numeric copies */}
                      <div className="flex items-center rounded border border-slate-200 bg-white">
                        <button
                          type="button"
                          onClick={() => setPhotoCopies(photo.id, photo.copies - 1)}
                          className="px-1.5 py-1 text-slate-600 hover:text-slate-900"
                          aria-label="Decrease copies"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={photo.copies}
                          onChange={(e) =>
                            setPhotoCopies(photo.id, Number(e.target.value))
                          }
                          className="w-10 bg-transparent text-center font-mono-tabular text-[11px] font-bold text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotoCopies(photo.id, photo.copies + 1)}
                          className="px-1.5 py-1 text-slate-600 hover:text-slate-900"
                          aria-label="Increase copies"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onChangePhotos(photos.filter((p) => p.id !== photo.id))
                        }
                        aria-label={t.removeBtn}
                        className="ml-auto rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Sheet Arrangement Fine Controls */}
            <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {t.sheetOrientationLabel}
                </label>
                <div className="flex rounded-lg bg-slate-100 p-0.5">
                  {(
                    [
                      ['auto', t.orientAuto],
                      ['portrait', t.orientPortrait],
                      ['landscape', t.orientLandscape],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        onChangeSettings({ ...settings, orientation: val })
                      }
                      className={`flex-1 rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors ${
                        settings.orientation === val
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {t.gapMmLabel} ({settings.gapMm} mm)
                </label>
                <input
                  type="range"
                  min={0}
                  max={6}
                  step={0.5}
                  value={settings.gapMm}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      gapMm: Number(e.target.value),
                    })
                  }
                  className="w-full accent-blue-700"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {t.marginMmLabel} ({settings.marginMm} mm)
                </label>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={0.5}
                  value={settings.marginMm}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      marginMm: Number(e.target.value),
                    })
                  }
                  className="w-full accent-blue-700"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 border-t border-slate-100 pt-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.showBorder}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      showBorder: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{t.borderToggle}</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.showCutMarks}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      showCutMarks: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{t.cutMarksLabel}</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.packOnSingleSheet}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      packOnSingleSheet: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{t.packSingleSheetLabel}</span>
              </label>
            </div>
          </div>
        </>
      )}

      {editingPhoto && (
        <CropPreviewModal
          title={`${editingPhoto.fileName} (${activePreset.widthMm}×${activePreset.heightMm} mm)`}
          sourceDataUrl={editingPhoto.sourceDataUrl}
          initialTransform={editingPhoto.transform}
          t={t}
          onClose={() => setEditingPhotoId(null)}
          onApply={(nextTransform, nextCroppedUrl) => {
            onChangePhotos(
              photos.map((p) =>
                p.id === editingPhoto.id
                  ? {
                      ...p,
                      transform: nextTransform,
                      croppedPreviewUrl: nextCroppedUrl,
                    }
                  : p
              )
            );
            setEditingPhotoId(null);
          }}
        />
      )}
      {balancingPhoto && (
        <ColorBalanceModal
          title={`${balancingPhoto.fileName} (${activePreset.widthMm}×${activePreset.heightMm} mm)`}
          sourceDataUrl={balancingPhoto.sourceDataUrl}
          initialTransform={balancingPhoto.transform}
          lang={lang}
          t={t}
          onClose={() => setBalancingPhotoId(null)}
          onApply={(nextTransform, nextCroppedUrl) => {
            onChangePhotos(
              photos.map((p) =>
                p.id === balancingPhoto.id
                  ? {
                      ...p,
                      transform: nextTransform,
                      croppedPreviewUrl: nextCroppedUrl,
                    }
                  : p
              )
            );
            setBalancingPhotoId(null);
          }}
        />
      )}
      {enhancingPhoto && (
        <Suspense fallback={null}>
          <PassportEnhanceModal
            sourceDataUrl={
              enhancingPhoto.originalSourceDataUrl ?? enhancingPhoto.sourceDataUrl
            }
            fileName={enhancingPhoto.fileName}
            initialEnhance={enhancingPhoto.passportEnhance}
            lang={lang}
            onClose={() => setEnhancingPhotoId(null)}
            onApply={async (enhancedDataUrl, nextOptions) => {
              const originalRaw =
                enhancingPhoto.originalSourceDataUrl ?? enhancingPhoto.sourceDataUrl;
              const isReset =
                nextOptions.bgColor === 'original' && nextOptions.suitId === 'none';
              const nextSource = isReset ? originalRaw : enhancedDataUrl;
              const nextPreview = await renderTransformedImage(
                nextSource,
                enhancingPhoto.transform,
                1600
              );
              const img = await loadImageElement(nextSource);
              onChangePhotos(
                photos.map((p) =>
                  p.id === enhancingPhoto.id
                    ? {
                        ...p,
                        originalSourceDataUrl: originalRaw,
                        sourceDataUrl: nextSource,
                        naturalWidth: img.width,
                        naturalHeight: img.height,
                        croppedPreviewUrl: nextPreview,
                        passportEnhance: isReset ? undefined : nextOptions,
                      }
                    : p
                )
              );
              setEnhancingPhotoId(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
