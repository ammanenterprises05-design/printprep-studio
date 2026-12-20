import React, { useRef, useState } from 'react';
import {
  CreditCard,
  Crop,
  ImagePlus,
  Minus,
  Plus,
  RotateCw,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  DEFAULT_TRANSFORM,
  type ImageTransform,
  type PaperSize,
  type PhotoItem,
  type PhotoLayoutPreset,
  type PhotoPrintSizePreset,
  type PhotoSettings,
} from '../types/print';
import type { Translations } from '../utils/i18n';
import { PHOTO_SHEET_SPECS } from '../utils/passportPresets';
import {
  createSamplePhotos,
  detectUniformMargins,
  loadImageElement,
  readFileAsDataUrl,
  renderTransformedImage,
} from '../utils/imageProcessing';
import { CropPreviewModal } from './CropPreviewModal';

interface PhotoStudioProps {
  photos: PhotoItem[];
  settings: PhotoSettings;
  t: Translations;
  onChangePhotos: (photos: PhotoItem[]) => void;
  onChangeSettings: (settings: PhotoSettings) => void;
  onMoveToIdCard?: () => void;
  idCardCount?: number;
  onMergeFromIdCard?: () => void;
}

export const PhotoStudio: React.FC<PhotoStudioProps> = ({
  photos,
  settings,
  t,
  onChangePhotos,
  onChangeSettings,
  onMoveToIdCard,
  idCardCount = 0,
  onMergeFromIdCard,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const addFiles = async (fileList: FileList) => {
    setLoading(true);
    try {
      const added: PhotoItem[] = [];
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await readFileAsDataUrl(file);
        const img = await loadImageElement(dataUrl);
        const autoCrop = await detectUniformMargins(dataUrl);
        const transform: ImageTransform = {
          ...DEFAULT_TRANSFORM,
          crop: autoCrop,
        };
        const preview = await renderTransformedImage(dataUrl, transform, 1400);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          sourceDataUrl: dataUrl,
          naturalWidth: img.width,
          naturalHeight: img.height,
          transform,
          croppedPreviewUrl: preview,
          copies: 1,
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
      const samples = createSamplePhotos();
      const items: PhotoItem[] = [];
      for (const s of samples) {
        const img = await loadImageElement(s.dataUrl);
        const autoCrop = await detectUniformMargins(s.dataUrl);
        const transform: ImageTransform = {
          ...DEFAULT_TRANSFORM,
          crop: autoCrop,
        };
        const preview = await renderTransformedImage(s.dataUrl, transform, 1200);
        items.push({
          id: `sample-${s.name}`,
          fileName: s.name,
          sourceDataUrl: s.dataUrl,
          naturalWidth: img.width,
          naturalHeight: img.height,
          transform,
          croppedPreviewUrl: preview,
          copies: 1,
        });
      }
      onChangePhotos(items);
    } finally {
      setLoading(false);
    }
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
      1400
    );
    onChangePhotos(
      photos.map((p) =>
        p.id === photo.id
          ? { ...p, transform: nextTransform, croppedPreviewUrl: preview }
          : p
      )
    );
  };

  const updateCopies = (id: string, delta: number) => {
    onChangePhotos(
      photos.map((p) =>
        p.id === id
          ? { ...p, copies: Math.max(1, Math.min(24, p.copies + delta)) }
          : p
      )
    );
  };

  const toggleAutoColorPhoto = async (photo: PhotoItem) => {
    const nextTransform: ImageTransform = {
      ...photo.transform,
      autoColor: !photo.transform.autoColor,
    };
    const preview = await renderTransformedImage(
      photo.sourceDataUrl,
      nextTransform,
      1400
    );
    onChangePhotos(
      photos.map((p) =>
        p.id === photo.id
          ? { ...p, transform: nextTransform, croppedPreviewUrl: preview }
          : p
      )
    );
  };

  const autoColorAllPhotos = async () => {
    const allOn = photos.length > 0 && photos.every((p) => Boolean(p.transform.autoColor));
    const target = !allOn;
    const updated = await Promise.all(
      photos.map(async (p) => {
        const nextTransform: ImageTransform = {
          ...p.transform,
          autoColor: target,
        };
        const preview = await renderTransformedImage(
          p.sourceDataUrl,
          nextTransform,
          1400
        );
        return { ...p, transform: nextTransform, croppedPreviewUrl: preview };
      })
    );
    onChangePhotos(updated);
  };

  const editingPhoto = photos.find((p) => p.id === editingPhotoId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900">{t.photosTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{t.photosSubtitle}</p>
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

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            addFiles(e.target.files);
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
            if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
          }}
          className="flex min-h-[200px] w-full flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-blue-200 bg-gradient-to-b from-blue-50/45 to-slate-50/50 px-6 py-10 text-center transition-colors hover:border-blue-500 hover:from-blue-50/85 hover:to-blue-50/35"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100/80 text-blue-700 shadow-2xs">
            <Upload className="h-6 w-6" />
          </span>
          <span className="text-sm font-semibold text-slate-800">
            {loading ? t.buildingPreview : t.uploadPhotosPrompt}
          </span>
          <span className="text-xs text-slate-500">{t.uploadPhotosHint}</span>
        </button>
      ) : (
        <>
          {/* Uploaded Photos List with Small Crop Previews */}
          <div className="studio-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 font-mono-tabular">
                {photos.length} files ·{' '}
                {photos.reduce((sum, p) => sum + p.copies, 0)} {t.copiesShort}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {photos.length === 2 && onMoveToIdCard && (
                  <button
                    type="button"
                    onClick={onMoveToIdCard}
                    className="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    <span>{t.moveToIdCardBtn}</span>
                  </button>
                )}
                {idCardCount > 0 && onMergeFromIdCard && (
                  <button
                    type="button"
                    onClick={onMergeFromIdCard}
                    className="btn-3d btn-3d-blue flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    <span>
                      + {t.mergeIdCardIntoPhotosBtn} ({idCardCount})
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={autoColorAllPhotos}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    photos.every((p) => Boolean(p.transform.autoColor))
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                  }`}
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>{t.autoColorFixAllBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{t.addMorePhotos}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
                >
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white p-1">
                    <img
                      src={photo.croppedPreviewUrl}
                      alt={photo.fileName}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-800">
                        {photo.fileName}
                      </span>
                      {(photo.transform.crop.width < 0.96 ||
                        photo.transform.crop.height < 0.96) && (
                        <span className="shrink-0 text-[11px] font-medium text-emerald-700">
                          {t.autoCroppedText}
                        </span>
                      )}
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
                        onClick={() => toggleAutoColorPhoto(photo)}
                        className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          photo.transform.autoColor
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                        }`}
                      >
                        <Wand2 className="h-3 w-3" />
                        <span>{t.autoColorFixBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => rotatePhoto(photo)}
                        className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <RotateCw className="h-3 w-3" />
                      </button>
                      <div className="flex items-center rounded border border-slate-200 bg-white">
                        <button
                          type="button"
                          onClick={() => updateCopies(photo.id, -1)}
                          className="px-1.5 py-1 text-slate-600 hover:text-slate-900"
                          aria-label="Decrease copies"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="px-1.5 font-mono-tabular text-[11px] font-semibold text-slate-800">
                          {photo.copies}×
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCopies(photo.id, 1)}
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
          </div>

          {/* Clean, User-Friendly Sheet & Photo Size Options */}
          <div className="studio-card p-4 space-y-4">
            {/* 1. Sheet Size */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t.sheetSizeLabel}
              </label>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {PHOTO_SHEET_SPECS.filter((s) => s.id !== '6x8').map((spec) => {
                  const isActive = settings.sheetSize === spec.id;
                  const toneMap: Record<string, { active: string; idle: string }> = {
                    '4x6': { active: 'btn-3d-sky', idle: 'border-sky-200 bg-sky-50/75 text-sky-900 hover:bg-sky-100/80' },
                    '5x7': { active: 'btn-3d-emerald', idle: 'border-teal-200 bg-teal-50/75 text-teal-900 hover:bg-teal-100/80' },
                    A4: { active: 'btn-3d-blue', idle: 'border-blue-200 bg-blue-50/75 text-blue-900 hover:bg-blue-100/80' },
                    A3: { active: 'btn-3d-amber', idle: 'border-amber-200 bg-amber-50/75 text-amber-900 hover:bg-amber-100/80' },
                  };
                  const tone = toneMap[spec.id] ?? toneMap.A4;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() =>
                        onChangeSettings({
                          ...settings,
                          sheetSize: spec.id as PaperSize,
                        })
                      }
                      className={`btn-3d rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap ${
                        isActive ? tone.active : tone.idle
                      }`}
                    >
                      {spec.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Photos Layout / Size (Unified 6-button Grid) */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t.photoLayoutLabel}
              </label>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {(
                  [
                    { id: '1-up', lbl: t.layout1Up, sizePreset: 'auto-grid' as PhotoPrintSizePreset, active: 'btn-3d-blue', idle: 'border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100/80' },
                    { id: '2-up', lbl: t.layout2Up, sizePreset: 'auto-grid' as PhotoPrintSizePreset, active: 'btn-3d-blue', idle: 'border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100/80' },
                    { id: '4-up', lbl: t.layout4Up, sizePreset: 'auto-grid' as PhotoPrintSizePreset, active: 'btn-3d-blue', idle: 'border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100/80' },
                    { id: '6-up', lbl: t.layout6Up, sizePreset: 'auto-grid' as PhotoPrintSizePreset, active: 'btn-3d-sky', idle: 'border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100/80' },
                    { id: '8-up', lbl: t.layout8Up, sizePreset: 'auto-grid' as PhotoPrintSizePreset, active: 'btn-3d-sky', idle: 'border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100/80' },
                    { id: 'custom', lbl: t.photoSizeCustom, sizePreset: 'custom' as PhotoPrintSizePreset, active: 'btn-3d-violet', idle: 'border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:bg-indigo-100/80' },
                  ] as const
                ).map((opt) => {
                  const isActive =
                    opt.sizePreset === 'custom'
                      ? settings.photoSizePreset === 'custom'
                      : settings.photoSizePreset === 'auto-grid' && settings.preset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onChangeSettings({
                          ...settings,
                          photoSizePreset: opt.sizePreset,
                          preset: opt.id === 'custom' ? settings.preset : (opt.id as PhotoLayoutPreset),
                        })
                      }
                      className={`btn-3d rounded-xl px-3 py-2 text-xs font-bold truncate whitespace-nowrap ${
                        isActive ? opt.active : opt.idle
                      }`}
                    >
                      {opt.lbl}
                    </button>
                  );
                })}
              </div>

              {settings.photoSizePreset === 'custom' && (
                <div className="mt-2.5 grid grid-cols-2 gap-3 rounded-lg border border-blue-100 bg-blue-50/40 p-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      {t.customWidthMmLabel}
                    </label>
                    <input
                      type="number"
                      min={15}
                      max={400}
                      value={settings.customWidthMm}
                      onChange={(e) =>
                        onChangeSettings({
                          ...settings,
                          customWidthMm: Math.max(15, Math.min(400, Number(e.target.value) || 90)),
                        })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono-tabular text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      {t.customHeightMmLabel}
                    </label>
                    <input
                      type="number"
                      min={15}
                      max={400}
                      value={settings.customHeightMm}
                      onChange={(e) =>
                        onChangeSettings({
                          ...settings,
                          customHeightMm: Math.max(15, Math.min(400, Number(e.target.value) || 130)),
                        })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono-tabular text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 3. Framing + Cut Marks */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  {t.fitModeLabel}:
                </span>
                <div className="flex rounded-lg bg-slate-100 p-0.5">
                  {(
                    [
                      ['contain', t.fitContain],
                      ['cover', t.fitCover],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        onChangeSettings({ ...settings, fitMode: val })
                      }
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        settings.fitMode === val
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.showCutMarks}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, showCutMarks: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{t.cutMarksLabel}</span>
              </label>
            </div>
          </div>
        </>
      )}

      {editingPhoto && (
        <CropPreviewModal
          title={editingPhoto.fileName}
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
    </div>
  );
};
