import React, { useRef, useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import type {
  ExcelOrientation,
  ExcelSettings,
  ExcelSheetParsed,
} from '../types/print';
import type { Translations } from '../utils/i18n';
import { createSampleExcelArrayBuffer } from '../utils/imageProcessing';
import { parseExcelFile } from '../utils/pdfTools';

interface ExcelStudioProps {
  fileName: string;
  sheets: ExcelSheetParsed[];
  activeSheetIndex: number;
  settings: ExcelSettings;
  t: Translations;
  onLoadWorkbook: (fileName: string, sheets: ExcelSheetParsed[]) => void;
  onSelectSheet: (index: number) => void;
  onChangeSettings: (settings: ExcelSettings) => void;
  onClear: () => void;
}

export const ExcelStudio: React.FC<ExcelStudioProps> = ({
  fileName,
  sheets,
  activeSheetIndex,
  settings,
  t,
  onLoadWorkbook,
  onSelectSheet,
  onChangeSettings,
  onClear,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);

  const handleFile = async (file: File) => {
    setLoading(true);
    try {
      const buf = await file.arrayBuffer();
      const parsed = await parseExcelFile(buf);
      onLoadWorkbook(file.name, parsed);
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSample = async () => {
    setLoading(true);
    try {
      const buf = createSampleExcelArrayBuffer();
      const parsed = await parseExcelFile(buf);
      onLoadWorkbook('Sample_PrintShop_Log.xlsx', parsed);
    } finally {
      setLoading(false);
    }
  };

  const activeSheet = sheets[activeSheetIndex] ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900">{t.excelTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{t.excelSubtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap"
          >
            {t.trySample}
          </button>
          {sheets.length > 0 && (
            <button
              type="button"
              onClick={onClear}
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
        accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
          e.target.value = '';
        }}
      />

      {sheets.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) handleFile(f);
          }}
          className="flex min-h-[200px] w-full flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-emerald-200 bg-gradient-to-b from-emerald-50/45 to-slate-50/50 px-6 py-10 text-center transition-colors hover:border-emerald-500 hover:from-emerald-50/85 hover:to-emerald-50/35"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100/80 text-emerald-700 shadow-2xs">
            <Upload className="h-6 w-6" />
          </span>
          <span className="text-sm font-semibold text-slate-800">
            {loading ? t.buildingPreview : t.uploadExcelPrompt}
          </span>
          <span className="text-xs text-slate-500">{t.uploadExcelHint}</span>
        </button>
      ) : (
        <>
          {/* Workbook info + Sheet Tabs */}
          <div className="studio-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700" />
                <span className="truncate text-sm font-semibold text-slate-900">
                  {fileName}
                </span>
                {activeSheet && (
                  <span className="font-mono-tabular text-xs text-slate-500 shrink-0">
                    · {activeSheet.rows.length} rows ×{' '}
                    {activeSheet.colWidthsPx.length} cols
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {t.replaceBtn}
              </button>
            </div>

            {sheets.length > 1 && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {t.chooseSheetLabel}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {sheets.map((s, idx) => (
                    <button
                      key={s.name}
                      type="button"
                      onClick={() => onSelectSheet(idx)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        idx === activeSheetIndex
                          ? 'border-blue-600 bg-blue-50 text-blue-800 shadow-2xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Data Peek */}
            {activeSheet && (
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <tbody>
                    {activeSheet.rows.slice(0, 6).map((row, rIdx) => (
                      <tr key={rIdx} className="text-slate-800">
                        {row.slice(0, 8).map((cell, cIdx) => {
                          const st = activeSheet.styles?.[rIdx]?.[cIdx];
                          const b = st?.borders;
                          const borderCss = (side: 'top' | 'right' | 'bottom' | 'left') => {
                            const bs = b?.[side];
                            if (!bs || bs === 'none') return '1px dashed #f1f5f9';
                            const col =
                              (side === 'top'
                                ? b?.topColor
                                : side === 'right'
                                ? b?.rightColor
                                : side === 'bottom'
                                ? b?.bottomColor
                                : b?.leftColor) ||
                              b?.color ||
                              '#000000';
                            const w = bs === 'thick' ? '2px' : bs === 'medium' ? '1.5px' : '1px';
                            const kind =
                              bs === 'dashed'
                                ? 'dashed'
                                : bs === 'dotted'
                                ? 'dotted'
                                : bs === 'double'
                                ? 'double'
                                : 'solid';
                            return `${w} ${kind} ${col}`;
                          };
                          return (
                            <td
                              key={cIdx}
                              style={{
                                backgroundColor: st?.fillHex || undefined,
                                color: st?.textHex || '#000000',
                                fontWeight: st?.bold ? 700 : 400,
                                fontStyle: st?.italic ? 'italic' : 'normal',
                                textDecoration: st?.underline ? 'underline' : 'none',
                                textAlign: st?.align || 'left',
                                verticalAlign:
                                  st?.valign === 'top'
                                    ? 'top'
                                    : st?.valign === 'center'
                                    ? 'middle'
                                    : 'bottom',
                                borderTop: borderCss('top'),
                                borderRight: borderCss('right'),
                                borderBottom: borderCss('bottom'),
                                borderLeft: borderCss('left'),
                              }}
                              className="max-w-[140px] truncate px-2.5 py-1.5"
                            >
                              {cell}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* A4 Auto-Fit Settings */}
          <div className="studio-card p-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {t.orientationLabel}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['auto', t.orientAuto, 'btn-3d-emerald', 'border-teal-200 bg-teal-50/70 text-teal-900 hover:bg-teal-100/80'],
                      ['portrait', t.orientPortrait, 'btn-3d-blue', 'border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100/80'],
                      ['landscape', t.orientLandscape, 'btn-3d-violet', 'border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:bg-indigo-100/80'],
                    ] as [ExcelOrientation, string, string, string][]
                  ).map(([val, lbl, active3d, idleStyle]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        onChangeSettings({ ...settings, orientation: val })
                      }
                      className={`btn-3d rounded-xl px-2 py-2 text-xs font-bold truncate ${
                        settings.orientation === val ? active3d : idleStyle
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-xs font-semibold text-slate-700">
                  <span>{t.fontScaleLabel}</span>
                  <span className="font-mono-tabular">
                    {Math.round(settings.fontScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={2.0}
                  step={0.05}
                  value={settings.fontScale}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      fontScale: parseFloat(e.target.value),
                    })
                  }
                  className="mt-2 w-full accent-blue-700"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 border-t border-slate-100 pt-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.fitAllColumns}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      fitAllColumns: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{t.fitColumnsLabel}</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.fitEntireSheet}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      fitEntireSheet: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{t.fitEntireSheetLabel}</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(settings.fillFullPage)}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      fillFullPage: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{t.fillFullPageLabel}</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.repeatHeader}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      repeatHeader: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{t.repeatHeaderLabel}</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.showGridlines}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      showGridlines: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{t.gridlinesLabel}</span>
              </label>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
