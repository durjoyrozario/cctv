import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Camera, Home, Images, MonitorPlay } from 'lucide-react';
import { t } from './i18n';
import type { AppRoute, CapturedSnapshot, Language, RecentRoom, ViewerSlot } from './types';
import {
  extractWatchCodeFromUrl,
  loadRecentRooms,
  loadSnapshots,
  normalizeRoomCode,
  persistSnapshots,
  removeRecentRoom,
  saveRecentRoom,
} from './utils/room';
import { OverviewScreen } from './components/OverviewScreen';
import { CameraBroadcastScreen } from './components/CameraBroadcastScreen';
import { ViewerScreen } from './components/ViewerScreen';
import { SnapshotsScreen } from './components/SnapshotsScreen';
import { DeployGuideScreen } from './components/DeployGuideScreen';
import { QrScannerModal } from './components/QrScannerModal';

const LANG_STORAGE_KEY = 'camlink_lang_v1';

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      return saved === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });

  const [route, setRoute] = useState<AppRoute>(() => {
    return extractWatchCodeFromUrl() ? 'viewer' : 'overview';
  });

  const [recentRooms, setRecentRooms] = useState<RecentRoom[]>(() => loadRecentRooms());
  const [snapshots, setSnapshots] = useState<CapturedSnapshot[]>(() => loadSnapshots());
  const [viewerSlots, setViewerSlots] = useState<ViewerSlot[]>(() => {
    const initialCode = extractWatchCodeFromUrl();
    if (!initialCode) return [];
    return [
      {
        id: `slot_${initialCode}`,
        roomCode: initialCode,
        label: `Camera ${initialCode.slice(0, 3)}`,
      },
    ];
  });
  const [scannerOpen, setScannerOpen] = useState(false);

  const copy = t(lang);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const handleSaveSnapshot = useCallback((snapshot: CapturedSnapshot) => {
    setSnapshots((prev) => {
      const next = [snapshot, ...prev].slice(0, 24);
      persistSnapshots(next);
      return next;
    });
  }, []);

  const handleDeleteSnapshot = useCallback((id: string) => {
    setSnapshots((prev) => {
      const next = prev.filter((s) => s.id !== id);
      persistSnapshots(next);
      return next;
    });
  }, []);

  const handleClearSnapshots = useCallback(() => {
    setSnapshots([]);
    persistSnapshots([]);
  }, []);

  const handleAddViewerSlot = useCallback((rawCode: string) => {
    const code = normalizeRoomCode(rawCode);
    if (code.length !== 6) return;
    setViewerSlots((prev) => {
      if (prev.some((s) => s.roomCode === code)) return prev;
      return [
        ...prev,
        {
          id: `slot_${code}_${Date.now()}`,
          roomCode: code,
          label: `Camera ${code.slice(0, 3)}`,
        },
      ];
    });
    setRecentRooms(saveRecentRoom(code, `Camera ${code.slice(0, 3)}`));
    setRoute('viewer');
  }, []);

  const handleRemoveViewerSlot = useCallback((id: string) => {
    setViewerSlots((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const handleConnectedMeta = useCallback((code: string, label: string) => {
    setRecentRooms(saveRecentRoom(code, label));
  }, []);

  const handleRemoveRecent = useCallback((code: string) => {
    setRecentRooms(removeRecentRoom(code));
  }, []);

  const navItems: Array<{ id: AppRoute; label: string; icon: typeof Home }> = [
    { id: 'overview', label: copy.nav.overview, icon: Home },
    { id: 'camera', label: copy.nav.camera, icon: Camera },
    { id: 'viewer', label: copy.nav.viewer, icon: MonitorPlay },
    { id: 'snapshots', label: copy.nav.snapshots, icon: Images },
    { id: 'guide', label: copy.nav.guide, icon: BookOpen },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-[#0b0e14] text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-12 border-b border-[#1c2230] bg-[#0b0e14]/90 backdrop-blur-md md:h-16">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => setRoute('overview')}
            className="shrink-0 whitespace-nowrap text-base font-bold tracking-tight text-slate-50 transition-opacity hover:opacity-85 md:text-lg"
          >
            {copy.brand}
          </button>

          {/* Zone 2: Concise single-line nav links (desktop) */}
          <nav className="hidden items-center gap-6 md:flex" aria-label="Main navigation">
            {navItems.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRoute(item.id)}
                  className={`relative shrink-0 whitespace-nowrap py-2 text-sm font-medium transition-colors ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-blue-500" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => setRoute('camera')}
            className="shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 md:px-4"
          >
            {copy.primaryAction}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {route === 'overview' && (
          <OverviewScreen
            lang={lang}
            onChangeLang={setLang}
            recentRooms={recentRooms}
            onStartCamera={() => setRoute('camera')}
            onOpenViewer={(code) => {
              if (code) {
                handleAddViewerSlot(code);
              } else {
                setRoute('viewer');
              }
            }}
            onOpenScanner={() => setScannerOpen(true)}
            onRemoveRecent={handleRemoveRecent}
          />
        )}

        {route === 'camera' && (
          <CameraBroadcastScreen lang={lang} onSaveSnapshot={handleSaveSnapshot} />
        )}

        {route === 'viewer' && (
          <ViewerScreen
            lang={lang}
            slots={viewerSlots}
            recentRooms={recentRooms}
            onAddSlot={handleAddViewerSlot}
            onRemoveSlot={handleRemoveViewerSlot}
            onSaveSnapshot={handleSaveSnapshot}
            onConnectedMeta={handleConnectedMeta}
            onOpenScanner={() => setScannerOpen(true)}
          />
        )}

        {route === 'snapshots' && (
          <SnapshotsScreen
            lang={lang}
            snapshots={snapshots}
            onDelete={handleDeleteSnapshot}
            onClearAll={handleClearSnapshots}
          />
        )}

        {route === 'guide' && <DeployGuideScreen lang={lang} />}
      </main>

      {/* Clean Footer (desktop) */}
      <footer className="hidden border-t border-[#1c2230] py-6 md:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 text-xs text-slate-500 lg:px-8">
          <span>{copy.footerNote}</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
              className="font-medium text-slate-400 transition-colors hover:text-slate-100"
            >
              {lang === 'en' ? 'বাংলা' : 'English'}
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation (h-14 + h-12 top bar = 104px, well under 15% cap) */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid h-14 grid-cols-5 border-t border-[#1c2230] bg-[#0b0e14]/95 backdrop-blur-md md:hidden"
        aria-label="Mobile navigation"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setRoute(item.id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-blue-400' : 'text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanCode={(code) => handleAddViewerSlot(code)}
      />
    </div>
  );
}
