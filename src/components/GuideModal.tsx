import React from 'react';
import { BookOpen, Printer, X } from 'lucide-react';
import type { Translations } from '../utils/i18n';

interface GuideModalProps {
  t: Translations;
  onClose: () => void;
}

export const GuideModal: React.FC<GuideModalProps> = ({ t, onClose }) => {
  const sections = [
    { title: t.guideSection1Title, points: t.guideSection1Points },
    { title: t.guideSection2Title, points: t.guideSection2Points },
    { title: t.guideSection3Title, points: t.guideSection3Points },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-blue-700" />
            <h3 className="text-base font-bold text-slate-900">{t.guideTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label={t.guideClose}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {sections.map((sec) => (
            <div
              key={sec.title}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-4"
            >
              <h4 className="text-sm font-bold text-slate-900">{sec.title}</h4>
              <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-slate-700">
                {sec.points.map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-700" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-blue-900">
              <Printer className="h-4 w-4" />
              <span>{t.guidePrinterTipTitle}</span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-blue-900/90">
              {t.guidePrinterTipBody}
            </p>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            {t.guideClose}
          </button>
        </div>
      </div>
    </div>
  );
};
