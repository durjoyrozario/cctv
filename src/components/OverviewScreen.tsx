import { useState, type FormEvent } from 'react';
import { ArrowRight, Camera, MonitorPlay, QrCode, Trash2 } from 'lucide-react';
import { t } from '../i18n';
import type { Language, RecentRoom } from '../types';
import { formatRelativeTime, normalizeRoomCode } from '../utils/room';

interface OverviewScreenProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  recentRooms: RecentRoom[];
  onStartCamera: () => void;
  onOpenViewer: (code?: string) => void;
  onOpenScanner: () => void;
  onRemoveRecent: (code: string) => void;
}

export function OverviewScreen({
  lang,
  onChangeLang,
  recentRooms,
  onStartCamera,
  onOpenViewer,
  onOpenScanner,
  onRemoveRecent,
}: OverviewScreenProps) {
  const copy = t(lang);
  const [quickCode, setQuickCode] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(quickCode);
    if (cleaned.length === 6) {
      onOpenViewer(cleaned);
    } else {
      onOpenViewer();
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-16 lg:pt-12">
      {/* Compact language toggle row */}
      <div className="mb-8 flex items-center justify-between gap-4">
        <p className="text-xs font-medium text-slate-400">{copy.heroKicker}</p>
        <div className="inline-flex shrink-0 items-center rounded-lg border border-[#222938] bg-[#131720] p-0.5">
          <button
            type="button"
            onClick={() => onChangeLang('en')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              lang === 'en' ? 'bg-slate-100 text-slate-950' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onChangeLang('bn')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              lang === 'bn' ? 'bg-slate-100 text-slate-950' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            বাংলা
          </button>
        </div>
      </div>

      {/* Hero Split */}
      <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="flex flex-col justify-between lg:col-span-7">
          <div>
            <h1 className="max-w-2xl text-3xl font-bold leading-tight tracking-tight text-slate-50 sm:text-4xl lg:text-5xl">
              {copy.heroTitle}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-400">
              {copy.heroSubtitle}
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onStartCamera}
                className="inline-flex min-h-[48px] items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 active:scale-[0.99]"
              >
                <Camera className="h-4 w-4" />
                <span>{copy.btnStartCamera}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenViewer()}
                className="inline-flex min-h-[48px] items-center justify-center gap-2.5 whitespace-nowrap rounded-xl border border-[#2a3346] bg-[#131720] px-6 py-3 text-sm font-semibold text-slate-100 transition-colors hover:border-slate-500 hover:bg-[#19202d]"
              >
                <MonitorPlay className="h-4 w-4 text-slate-300" />
                <span>{copy.btnOpenViewer}</span>
              </button>
            </div>
          </div>

          {/* Quick Room Code Form */}
          <form onSubmit={handleSubmit} className="mt-10 border-t border-[#1e2533] pt-6">
            <label htmlFor="quick-room-code" className="mb-2 block text-xs font-medium text-slate-400">
              {copy.quickWatchLabel}
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                id="quick-room-code"
                type="text"
                inputMode="text"
                maxLength={6}
                value={quickCode}
                onChange={(e) => setQuickCode(normalizeRoomCode(e.target.value))}
                placeholder={copy.quickWatchPlaceholder}
                className="min-h-[46px] flex-1 rounded-xl border border-[#222938] bg-[#131720] px-4 font-mono text-sm tracking-[0.2em] text-slate-100 placeholder:tracking-normal placeholder:text-slate-600"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="inline-flex min-h-[46px] min-w-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#222938] bg-[#131720] px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-[#19202d]"
                  aria-label="Scan QR code"
                >
                  <QrCode className="h-4 w-4" />
                  <span className="sm:hidden">Scan QR</span>
                </button>
                <button
                  type="submit"
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-slate-100 px-5 text-sm font-semibold text-slate-950 transition-colors hover:bg-white sm:flex-none"
                >
                  <span>{copy.quickWatchBtn}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Architectural Topology Panel */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#222938] bg-[#131720] p-6 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[#1e2533] pb-4 text-xs text-slate-400">
            <span className="font-medium text-slate-200">Local WiFi Stream Architecture</span>
            <span className="font-mono tabular-nums">WebRTC P2P</span>
          </div>

          {/* Crisp SVG Diagram showing Phone A <-> WiFi Router <-> Phone B / Laptop */}
          <div className="my-6 flex flex-1 items-center justify-center">
            <svg viewBox="0 0 420 220" className="w-full max-w-md" role="img" aria-label="Phone camera streams directly over same WiFi network to viewer device">
              {/* Connecting dashed paths */}
              <path d="M 105 110 L 175 110" stroke="#3b82f6" strokeWidth="2" strokeDasharray="5 4" />
              <path d="M 245 110 L 315 110" stroke="#3b82f6" strokeWidth="2" strokeDasharray="5 4" />
              {/* Subtle direct lane arc */}
              <path d="M 70 60 Q 210 10 350 60" fill="none" stroke="#1e293b" strokeWidth="1.5" />
              <text x="210" y="28" textAnchor="middle" fill="#64748b" fontSize="10" fontFamily="Plus Jakarta Sans, sans-serif">
                Direct peer-to-peer video (no cloud storage)
              </text>

              {/* Camera Phone */}
              <g transform="translate(30, 62)">
                <rect x="0" y="0" width="75" height="96" rx="12" fill="#0b0e14" stroke="#334155" strokeWidth="1.5" />
                <rect x="10" y="14" width="55" height="60" rx="4" fill="#172033" />
                <circle cx="37.5" cy="44" r="14" fill="#0b0e14" stroke="#3b82f6" strokeWidth="2" />
                <circle cx="37.5" cy="44" r="5" fill="#60a5fa" />
                <rect x="27" y="81" width="21" height="3" rx="1.5" fill="#334155" />
                <text x="37.5" y="118" textAnchor="middle" fill="#f1f5f9" fontSize="11" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
                  Camera Phone
                </text>
                <text x="37.5" y="133" textAnchor="middle" fill="#64748b" fontSize="10" fontFamily="JetBrains Mono, monospace">
                  Broadcast
                </text>
              </g>

              {/* WiFi Router Hub */}
              <g transform="translate(175, 76)">
                <rect x="0" y="0" width="70" height="68" rx="14" fill="#0f172a" stroke="#2563eb" strokeWidth="1.5" />
                <path d="M 22 40 Q 35 28 48 40" fill="none" stroke="#60a5fa" strokeWidth="2" strokeLinecap="round" />
                <path d="M 27 46 Q 35 39 43 46" fill="none" stroke="#60a5fa" strokeWidth="2" strokeLinecap="round" />
                <circle cx="35" cy="51" r="2.2" fill="#93c5fd" />
                <text x="35" y="92" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
                  Same WiFi
                </text>
                <text x="35" y="107" textAnchor="middle" fill="#64748b" fontSize="10" fontFamily="JetBrains Mono, monospace">
                  LAN Route
                </text>
              </g>

              {/* Viewer Device */}
              <g transform="translate(315, 62)">
                <rect x="0" y="10" width="76" height="64" rx="8" fill="#0b0e14" stroke="#334155" strokeWidth="1.5" />
                <rect x="6" y="16" width="64" height="44" rx="3" fill="#172033" />
                <path d="M 32 31 L 46 38 L 32 45 Z" fill="#60a5fa" />
                <rect x="-6" y="74" width="88" height="6" rx="3" fill="#334155" />
                <text x="38" y="118" textAnchor="middle" fill="#f1f5f9" fontSize="11" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
                  Viewer Device
                </text>
                <text x="38" y="133" textAnchor="middle" fill="#64748b" fontSize="10" fontFamily="JetBrains Mono, monospace">
                  Live Watch
                </text>
              </g>
            </svg>
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-[#1e2533] pt-4 text-xs">
            <div>
              <p className="text-slate-500">Hosting</p>
              <p className="mt-0.5 font-medium text-slate-200">GitHub Pages</p>
            </div>
            <div>
              <p className="text-slate-500">Transport</p>
              <p className="mt-0.5 font-medium text-slate-200">WebRTC</p>
            </div>
            <div>
              <p className="text-slate-500">Fallback</p>
              <p className="mt-0.5 font-medium text-slate-200">Offline SDP</p>
            </div>
          </div>
        </div>
      </section>

      {/* Recently Paired Cameras */}
      <section className="mt-14 border-t border-[#1e2533] pt-10">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-100">{copy.recentTitle}</h2>
          <span className="font-mono text-xs tabular-nums text-slate-500">{recentRooms.length} saved</span>
        </div>

        {recentRooms.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#242d3e] bg-[#0f131b] px-6 py-8 text-center text-sm text-slate-400">
            {copy.recentEmpty}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentRooms.map((room) => (
              <div
                key={room.code}
                className="flex items-center justify-between rounded-xl border border-[#222938] bg-[#131720] p-4 transition-colors hover:border-[#334155]"
              >
                <button
                  type="button"
                  onClick={() => onOpenViewer(room.code)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-semibold text-slate-100">{room.label}</p>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono tracking-wider text-blue-400">{room.code}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatRelativeTime(room.lastConnectedAt)}</span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveRecent(room.code)}
                  className="ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-800 hover:text-red-400"
                  aria-label={`Remove ${room.label}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3-Step Guide Strip */}
      <section className="mt-14 border-t border-[#1e2533] pt-10">
        <h2 className="mb-6 text-lg font-semibold text-slate-100">{copy.howTitle}</h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {copy.steps.map((step) => (
            <div key={step.num} className="rounded-2xl border border-[#222938] bg-[#131720] p-6">
              <p className="font-mono text-xs font-medium text-blue-400">{step.num}</p>
              <h3 className="mt-2 text-base font-semibold text-slate-100">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
