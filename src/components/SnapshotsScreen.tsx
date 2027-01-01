import { useState } from 'react';
import { Camera, Download, Trash2, X } from 'lucide-react';
import { t } from '../i18n';
import type { CapturedSnapshot, Language } from '../types';

interface SnapshotsScreenProps {
  lang: Language;
  snapshots: CapturedSnapshot[];
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

export function SnapshotsScreen({ lang, snapshots, onDelete, onClearAll }: SnapshotsScreenProps) {
  const copy = t(lang);
  const [selected, setSelected] = useState<CapturedSnapshot | null>(null);

  const downloadImage = (snap: CapturedSnapshot) => {
    const a = document.createElement('a');
    a.href = snap.dataUrl;
    a.download = `camlink-${snap.roomCode}-${snap.capturedAt.replace(/[:.]/g, '-')}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const sourceLabel = (source: CapturedSnapshot['source']) => {
    if (source === 'motion') return copy.snapshots.sourceMotion;
    if (source === 'remote') return copy.snapshots.sourceRemote;
    return copy.snapshots.sourceManual;
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-16">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">{copy.snapshots.title}</h1>
          <p className="mt-1 text-sm text-slate-400">{copy.snapshots.subtitle}</p>
        </div>
        {snapshots.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#222938] bg-[#131720] px-4 text-xs font-medium text-slate-300 transition-colors hover:border-red-900 hover:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{copy.snapshots.clearAll}</span>
          </button>
        )}
      </div>

      {snapshots.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#242d3e] bg-[#0f131b] px-6 py-20 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#222938] bg-[#131720]">
            <Camera className="h-5 w-5 text-slate-400" />
          </div>
          <p className="text-sm font-semibold text-slate-200">{copy.snapshots.emptyTitle}</p>
          <p className="mt-1 max-w-sm text-xs text-slate-500">{copy.snapshots.emptyDesc}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {snapshots.map((snap) => (
            <article key={snap.id} className="overflow-hidden rounded-2xl border border-[#222938] bg-[#131720]">
              <button
                type="button"
                onClick={() => setSelected(snap)}
                className="block aspect-video w-full overflow-hidden bg-black text-left"
              >
                <img
                  src={snap.dataUrl}
                  alt={`Snapshot from ${snap.label}`}
                  className="h-full w-full object-cover transition-transform duration-200 hover:scale-[1.02]"
                  referrerPolicy="no-referrer"
                />
              </button>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-100">{snap.label}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      <span>{sourceLabel(snap.source)}</span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-600">·</span>
                      <span className="font-mono tabular-nums">{new Date(snap.capturedAt).toLocaleTimeString()}</span>
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-slate-500">
                    {snap.width}×{snap.height}
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-2 border-t border-[#1e2533] pt-3">
                  <button
                    type="button"
                    onClick={() => downloadImage(snap)}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0b0e14] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#19202d]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{copy.snapshots.download}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(snap.id)}
                    className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg bg-[#0b0e14] text-slate-400 transition-colors hover:text-red-400"
                    aria-label={copy.snapshots.delete}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-4xl overflow-hidden rounded-2xl border border-[#222938] bg-[#131720]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#222938] px-5 py-3">
              <div className="text-xs text-slate-300">
                <span className="font-semibold text-slate-100">{selected.label}</span>
                <span className="mx-2 text-slate-600">·</span>
                <span className="font-mono tabular-nums">{new Date(selected.capturedAt).toLocaleString()}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={selected.dataUrl}
              alt={`Full snapshot from ${selected.label}`}
              className="max-h-[75vh] w-full bg-black object-contain"
              referrerPolicy="no-referrer"
            />
            <div className="flex items-center justify-end gap-2 border-t border-[#222938] px-5 py-3">
              <button
                type="button"
                onClick={() => downloadImage(selected)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{copy.snapshots.download}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
