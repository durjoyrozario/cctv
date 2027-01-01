import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import {
  Activity,
  Camera,
  Circle,
  Flashlight,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Mic,
  MicOff,
  MonitorPlay,
  QrCode,
  RefreshCw,
  RotateCw,
  Scan,
  Square,
  SwitchCamera,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { t } from '../i18n';
import type {
  CameraEvent,
  CapturedSnapshot,
  FacingMode,
  Language,
  RecentRoom,
  RemoteCommand,
  StreamStats,
  ViewerSlot,
} from '../types';
import { formatClock, ICE_SERVERS, normalizeRoomCode, roomCodeToPeerId } from '../utils/room';
import { createStatsTracker, readInboundVideoStats } from '../utils/webrtcStats';
import { OfflinePairingModal } from './OfflinePairingModal';
import { lockScreenOrientation, unlockScreenOrientation } from '../utils/orientation';

interface ViewerFeedCardProps {
  slot: ViewerSlot;
  lang: Language;
  onRemove: (id: string) => void;
  onSaveSnapshot: (snapshot: CapturedSnapshot) => void;
  onConnectedMeta: (code: string, label: string) => void;
}

function ViewerFeedCard({
  slot,
  lang,
  onRemove,
  onSaveSnapshot,
  onConnectedMeta,
}: ViewerFeedCardProps) {
  const copy = t(lang);
  const [connState, setConnState] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [remoteState, setRemoteState] = useState<{
    label: string;
    facingMode: FacingMode;
    audioEnabled: boolean;
    torchEnabled: boolean;
    torchSupported: boolean;
    motionEnabled: boolean;
    resolution: string;
    zoom?: number;
    zoomMin?: number;
    zoomMax?: number;
    zoomSupported?: boolean;
  }>({
    label: slot.label,
    facingMode: 'environment',
    audioEnabled: true,
    torchEnabled: false,
    torchSupported: false,
    motionEnabled: false,
    resolution: '',
    zoom: 1,
    zoomSupported: false,
  });
  const [mutedLocal, setMutedLocal] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [showOverlay, setShowOverlay] = useState(true);
  const [isNativeLandscape, setIsNativeLandscape] = useState(false);
  const [stats, setStats] = useState<StreamStats>({
    width: 0,
    height: 0,
    fps: 0,
    bitrateKbps: 0,
    rttMs: null,
    connectionType: 'unknown',
  });
  const [motionNotice, setMotionNotice] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [clock, setClock] = useState(() => formatClock(new Date()));

  const cardRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const peerRef = useRef<Peer | null>(null);
  const dataConnRef = useRef<DataConnection | null>(null);
  const mediaCallRef = useRef<MediaConnection | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const statsTrackerRef = useRef(createStatsTracker());

  useEffect(() => {
    const id = window.setInterval(() => setClock(formatClock(new Date())), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!isRecording) {
      setRecordSeconds(0);
      return;
    }
    const id = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const sendCommand = useCallback((cmd: RemoteCommand) => {
    const conn = dataConnRef.current;
    if (conn?.open) {
      try {
        conn.send(cmd);
      } catch {
        // Ignore send errors on closed channel
      }
    }
  }, []);

  // Main PeerJS connection lifecycle
  useEffect(() => {
    let disposed = false;
    setConnState('connecting');
    setErrorText(null);
    statsTrackerRef.current = createStatsTracker();

    const viewerPeerId = `camlink-viewer-${Math.random().toString(36).slice(2, 9)}`;
    const targetPeerId = roomCodeToPeerId(slot.roomCode);

    const peer = new Peer(viewerPeerId, { config: ICE_SERVERS });
    peerRef.current = peer;

    const handleStream = (stream: MediaStream) => {
      if (disposed) return;
      remoteStreamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        video.play().catch(() => {
          // Wait for tap if browser blocks autoplay
        });
      }
      setConnState('live');
      setErrorText(null);
    };

    peer.on('open', () => {
      if (disposed) return;
      const conn = peer.connect(targetPeerId, { reliable: true });
      dataConnRef.current = conn;

      conn.on('open', () => {
        if (disposed) return;
        onConnectedMeta(slot.roomCode, remoteState.label || `Camera ${slot.roomCode.slice(0, 3)}`);
      });

      conn.on('data', (raw) => {
        if (disposed) return;
        const evt = raw as CameraEvent;
        if (!evt || typeof evt !== 'object' || !('type' in evt)) return;

        if (evt.type === 'state') {
          setRemoteState(evt.state);
          if (evt.state.label) {
            onConnectedMeta(slot.roomCode, evt.state.label);
          }
        } else if (evt.type === 'motion') {
          setMotionNotice(`Motion detected at ${formatClock(new Date(evt.timestamp))}`);
          window.setTimeout(() => setMotionNotice(null), 5000);
        } else if (evt.type === 'snapshot') {
          onSaveSnapshot({
            id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            roomCode: slot.roomCode,
            label: remoteState.label || slot.label,
            dataUrl: evt.dataUrl,
            capturedAt: evt.capturedAt,
            source: 'remote',
            width: evt.width,
            height: evt.height,
          });
        }
      });

      conn.on('close', () => {
        if (!disposed) setConnState('offline');
      });

      conn.on('error', () => {
        if (!disposed) {
          setConnState('offline');
          setErrorText('Could not reach camera room.');
        }
      });
    });

    peer.on('call', (incomingCall) => {
      if (disposed) {
        incomingCall.close();
        return;
      }
      mediaCallRef.current = incomingCall;
      incomingCall.answer();
      incomingCall.on('stream', handleStream);
      incomingCall.on('close', () => {
        if (!disposed) setConnState('offline');
      });
      incomingCall.on('error', () => {
        if (!disposed) setConnState('offline');
      });
    });

    peer.on('error', (err) => {
      if (disposed) return;
      const errType = (err as { type?: string }).type || '';
      if (errType === 'peer-unavailable') {
        setErrorText(`Camera ${slot.roomCode} is not broadcasting right now.`);
      } else {
        setErrorText(err.message || 'Connection error.');
      }
      setConnState('offline');
    });

    return () => {
      disposed = true;
      try {
        recorderRef.current?.stop();
      } catch {
        // ignore
      }
      try {
        mediaCallRef.current?.close();
        dataConnRef.current?.close();
        peer.destroy();
      } catch {
        // ignore
      }
      peerRef.current = null;
      dataConnRef.current = null;
      mediaCallRef.current = null;
      remoteStreamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot.roomCode, retryKey]);

  // Poll real WebRTC connection stats every 1.5s while live
  useEffect(() => {
    if (connState !== 'live') return;
    const interval = window.setInterval(() => {
      const pc = mediaCallRef.current?.peerConnection;
      if (!pc) return;
      void readInboundVideoStats(pc, statsTrackerRef.current)
        .then((next) => setStats(next))
        .catch(() => {
          // ignore transient stats error
        });
    }, 1500);
    return () => window.clearInterval(interval);
  }, [connState]);

  const handleLocalSnapshot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    onSaveSnapshot({
      id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      roomCode: slot.roomCode,
      label: remoteState.label || slot.label,
      dataUrl: canvas.toDataURL('image/jpeg', 0.85),
      capturedAt: new Date().toISOString(),
      source: 'manual',
      width: canvas.width,
      height: canvas.height,
    });
  };

  const lockLandscape = useCallback(async (): Promise<boolean> => {
    const locked = await lockScreenOrientation('landscape');
    if (locked) setIsNativeLandscape(true);
    return locked;
  }, []);

  const unlockOrientation = useCallback(() => {
    unlockScreenOrientation();
    setIsNativeLandscape(false);
  }, []);

  const enterFullscreen = useCallback(
    async (autoLandscape = true) => {
      setIsFullscreen(true);
      setShowOverlay(true);
      const el = cardRef.current;
      if (el && !document.fullscreenElement && el.requestFullscreen) {
        try {
          await el.requestFullscreen();
        } catch {
          // CSS fixed fullscreen fallback stays active
        }
      }
      if (autoLandscape) {
        const locked = await lockLandscape();
        // If native orientation lock is unavailable on a portrait screen, rotate video 90° so it fills landscape
        if (!locked && window.innerHeight > window.innerWidth) {
          setRotation(90);
        } else if (locked) {
          setRotation(0);
        }
      }
    },
    [lockLandscape]
  );

  const exitFullscreen = useCallback(async () => {
    unlockOrientation();
    setRotation(0);
    setIsFullscreen(false);
    setShowOverlay(true);
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    }
  }, [unlockOrientation]);

  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        // Allow CSS-only fullscreen to persist on devices without Fullscreen API;
        // only unlock orientation if browser exited native fullscreen via gesture/Back.
        unlockOrientation();
        setIsFullscreen(false);
        setRotation(0);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        void exitFullscreen();
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('keydown', handleKey);
    };
  }, [exitFullscreen, isFullscreen, unlockOrientation]);

  useEffect(() => {
    return () => {
      unlockOrientation();
    };
  }, [unlockOrientation]);

  const handleToggleRecord = () => {
    if (isRecording) {
      try {
        recorderRef.current?.stop();
      } catch {
        // ignore
      }
      setIsRecording(false);
      return;
    }

    const stream = remoteStreamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') return;

    chunksRef.current = [];
    const preferredTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    const mimeType = preferredTypes.find((mt) => MediaRecorder.isTypeSupported(mt));
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    recorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunksRef.current.push(e.data);
      }
    };
    recorder.onstop = () => {
      const ext = (recorder.mimeType || 'video/webm').includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `camlink-${slot.roomCode}-${Date.now()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    };

    recorder.start(500);
    setIsRecording(true);
    // Open fullscreen landscape automatically when recording starts
    if (!isFullscreen) {
      void enterFullscreen(true);
    } else {
      setShowOverlay(true);
    }
  };

  const handleFullscreen = () => {
    if (isFullscreen) {
      void exitFullscreen();
    } else {
      void enterFullscreen(true);
    }
  };

  const handleRotate = async () => {
    if (isFullscreen && isNativeLandscape) {
      const lockedPortrait = await lockScreenOrientation('portrait');
      setIsNativeLandscape(false);
      if (!lockedPortrait) {
        setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270));
      } else {
        setRotation(0);
      }
      return;
    }
    const locked = await lockLandscape();
    if (locked) {
      setRotation(0);
      return;
    }
    setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270));
  };

  const routeLabel =
    stats.connectionType === 'lan'
      ? copy.viewer.lanDirect
      : stats.connectionType === 'stun'
      ? copy.viewer.stunRoute
      : stats.connectionType === 'relay'
      ? copy.viewer.relayRoute
      : copy.viewer.unknownRoute;

  const isRotatedSideways = rotation === 90 || rotation === 270;
  const rotateClass =
    rotation === 90
      ? 'rotate-90'
      : rotation === 180
      ? 'rotate-180'
      : rotation === 270
      ? '-rotate-90'
      : '';

  return (
    <article
      ref={cardRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex h-dvh w-screen flex-col overflow-hidden bg-black'
          : 'flex flex-col overflow-hidden rounded-2xl border border-[#222938] bg-[#131720]'
      }
    >
      {/* Top Feed Header (hidden in fullscreen; replaced by floating overlay) */}
      {!isFullscreen && (
        <div className="flex items-center justify-between gap-2 border-b border-[#1e2533] px-4 py-2.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            {connState === 'live' && <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />}
            <span className="truncate font-semibold text-slate-100">{remoteState.label || slot.label}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="shrink-0 font-mono text-blue-400">{slot.roomCode}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setRetryKey((k) => k + 1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              title="Reconnect"
              aria-label="Reconnect camera"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onRemove(slot.id)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-red-400"
              title={copy.viewer.disconnect}
              aria-label={copy.viewer.disconnect}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Video Surface */}
      <div
        onClick={() => {
          if (isFullscreen) setShowOverlay((v) => !v);
        }}
        className={
          isFullscreen
            ? 'relative flex flex-1 items-center justify-center overflow-hidden bg-black'
            : 'relative flex aspect-video w-full items-center justify-center overflow-hidden bg-black'
        }
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={mutedLocal}
          className={`transition-transform duration-200 ${rotateClass} ${
            fitMode === 'cover' ? 'object-cover' : 'object-contain'
          } ${
            isFullscreen && isRotatedSideways
              ? 'h-[100dvw] w-[100dvh] max-w-none shrink-0'
              : 'h-full w-full'
          }`}
        />

        {connState !== 'live' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0d1118]/95 p-5 text-center">
            <MonitorPlay className="mb-3 h-7 w-7 text-slate-500" />
            <p className="text-sm font-medium text-slate-200">
              {connState === 'connecting' ? copy.viewer.connecting : copy.viewer.offline}
            </p>
            {errorText && <p className="mt-1.5 max-w-xs text-xs text-slate-400">{errorText}</p>}
            {connState === 'offline' && (
              <button
                type="button"
                onClick={() => setRetryKey((k) => k + 1)}
                className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry Connection</span>
              </button>
            )}
          </div>
        )}

        {connState === 'live' && (!isFullscreen || showOverlay) && (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/35 to-transparent px-4 py-3 text-[11px] text-white/95">
              <div className="flex items-center gap-2">
                {isRecording ? (
                  <span className="inline-flex items-center gap-1.5 font-mono text-red-400">
                    <span className="h-2 w-2 rounded-full bg-red-500" />
                    REC {Math.floor(recordSeconds / 60).toString().padStart(2, '0')}:
                    {(recordSeconds % 60).toString().padStart(2, '0')}
                  </span>
                ) : (
                  <span>
                    {isFullscreen ? `${remoteState.label || slot.label} · ` : ''}
                    {routeLabel}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono tabular-nums">{clock}</span>
                {isFullscreen && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void exitFullscreen();
                    }}
                    className="pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-lg bg-black/60 text-white backdrop-blur-sm hover:bg-black/80"
                    aria-label="Exit fullscreen"
                  >
                    <Minimize2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {motionNotice && (
              <div className="pointer-events-none absolute left-4 top-12 rounded-lg border border-amber-500/60 bg-amber-950/85 px-2.5 py-1 text-[11px] font-medium text-amber-200">
                {motionNotice}
              </div>
            )}

            {!isFullscreen && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-4 py-2.5 font-mono text-[11px] tabular-nums text-white/85">
                <span>
                  {stats.width > 0 ? `${stats.width}×${stats.height}` : remoteState.resolution || '—'}
                  {stats.fps > 0 ? ` · ${stats.fps} fps` : ''}
                </span>
                <span>
                  {stats.bitrateKbps > 0 ? `${stats.bitrateKbps} kbps` : '—'}
                  {stats.rttMs !== null ? ` · ${stats.rttMs} ms` : ''}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Interactive Viewer + Remote Control Toolbar (floating overlay in fullscreen) */}
      {(!isFullscreen || showOverlay) && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={
            isFullscreen
              ? 'absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-center gap-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 pb-5 pt-10'
              : 'flex flex-wrap items-center gap-1.5 border-t border-[#1e2533] p-2.5'
          }
        >
        <button
          type="button"
          onClick={() => setMutedLocal((m) => !m)}
          disabled={connState !== 'live'}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0b0e14] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1a2230] disabled:opacity-40"
        >
          {mutedLocal ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-blue-400" />}
          <span className="hidden sm:inline">{mutedLocal ? copy.viewer.unmuteLocal : copy.viewer.muteLocal}</span>
        </button>

        <button
          type="button"
          onClick={handleLocalSnapshot}
          disabled={connState !== 'live'}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0b0e14] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1a2230] disabled:opacity-40"
        >
          <Camera className="h-3.5 w-3.5" />
          <span>{copy.viewer.snapshot}</span>
        </button>

        <button
          type="button"
          onClick={handleToggleRecord}
          disabled={connState !== 'live'}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
            isRecording ? 'bg-red-600 text-white hover:bg-red-500' : 'bg-[#0b0e14] text-slate-200 hover:bg-[#1a2230]'
          }`}
        >
          {isRecording ? <Square className="h-3.5 w-3.5 fill-current" /> : <Circle className="h-3.5 w-3.5 text-red-400" />}
          <span>{isRecording ? copy.viewer.stopRecord : copy.viewer.record}</span>
        </button>

        <div className="mx-1 hidden h-5 w-px bg-[#222938] sm:block" />

        <div className="inline-flex items-center rounded-lg bg-[#0b0e14] p-0.5">
          {[0.6, 1, 2].map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={connState !== 'live'}
              onClick={() => sendCommand({ type: 'set_zoom', zoom: preset })}
              className={`min-h-[36px] rounded-md px-2 font-mono text-[11px] font-medium transition-colors disabled:opacity-40 ${
                Math.abs((remoteState.zoom ?? 1) - preset) < 0.12
                  ? 'bg-slate-100 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
              title={`Set camera zoom to ${preset}×`}
            >
              {preset}×
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => sendCommand({ type: 'switch_camera' })}
          disabled={connState !== 'live'}
          title="Switch camera lens remotely"
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-[#0b0e14] text-slate-300 transition-colors hover:bg-[#1a2230] disabled:opacity-40"
          aria-label="Switch camera lens"
        >
          <SwitchCamera className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => sendCommand({ type: 'toggle_audio', enabled: !remoteState.audioEnabled })}
          disabled={connState !== 'live'}
          title="Toggle camera microphone"
          className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg transition-colors disabled:opacity-40 ${
            remoteState.audioEnabled
              ? 'bg-[#0b0e14] text-slate-300 hover:bg-[#1a2230]'
              : 'bg-amber-950/60 text-amber-300'
          }`}
          aria-label="Toggle remote microphone"
        >
          {remoteState.audioEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
        </button>

        {remoteState.torchSupported && (
          <button
            type="button"
            onClick={() => sendCommand({ type: 'toggle_torch', enabled: !remoteState.torchEnabled })}
            disabled={connState !== 'live'}
            title="Toggle camera flash"
            className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg transition-colors disabled:opacity-40 ${
              remoteState.torchEnabled
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-[#0b0e14] text-slate-300 hover:bg-[#1a2230]'
            }`}
            aria-label="Toggle remote flash"
          >
            <Flashlight className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => sendCommand({ type: 'toggle_motion', enabled: !remoteState.motionEnabled })}
          disabled={connState !== 'live'}
          title="Toggle motion detection"
          className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg transition-colors disabled:opacity-40 ${
            remoteState.motionEnabled
              ? 'bg-blue-950/70 text-blue-300'
              : 'bg-[#0b0e14] text-slate-300 hover:bg-[#1a2230]'
          }`}
          aria-label="Toggle remote motion detection"
        >
          <Activity className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => void handleRotate()}
          disabled={connState !== 'live'}
          title="Rotate video / landscape"
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-[#0b0e14] text-slate-300 transition-colors hover:bg-[#1a2230] disabled:opacity-40"
          aria-label="Rotate video"
        >
          <RotateCw className="h-3.5 w-3.5" />
        </button>

        {isFullscreen && (
          <button
            type="button"
            onClick={() => setFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
            disabled={connState !== 'live'}
            title={fitMode === 'contain' ? 'Fill screen' : 'Fit video'}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#0b0e14] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1a2230] disabled:opacity-40"
            aria-label="Toggle fit or fill"
          >
            <Scan className="h-3.5 w-3.5" />
            <span>{fitMode === 'contain' ? 'Fill' : 'Fit'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleFullscreen}
          disabled={connState !== 'live'}
          className={`${isFullscreen ? '' : 'ml-auto '}inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-[#0b0e14] text-slate-300 transition-colors hover:bg-[#1a2230] disabled:opacity-40`}
          aria-label={isFullscreen ? 'Exit fullscreen' : copy.viewer.fullscreen}
        >
          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>
      </div>
      )}
    </article>
  );
}

interface ViewerScreenProps {
  lang: Language;
  slots: ViewerSlot[];
  recentRooms: RecentRoom[];
  onAddSlot: (code: string) => void;
  onRemoveSlot: (id: string) => void;
  onSaveSnapshot: (snapshot: CapturedSnapshot) => void;
  onConnectedMeta: (code: string, label: string) => void;
  onOpenScanner: () => void;
}

export function ViewerScreen({
  lang,
  slots,
  recentRooms,
  onAddSlot,
  onRemoveSlot,
  onSaveSnapshot,
  onConnectedMeta,
  onOpenScanner,
}: ViewerScreenProps) {
  const copy = t(lang);
  const [codeInput, setCodeInput] = useState('');
  const [layout, setLayout] = useState<'single' | 'grid'>(slots.length > 1 ? 'grid' : 'single');
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [offlineStream, setOfflineStream] = useState<MediaStream | null>(null);
  const offlineVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (offlineVideoRef.current && offlineStream) {
      offlineVideoRef.current.srcObject = offlineStream;
      offlineVideoRef.current.play().catch(() => {
        // ignore
      });
    }
  }, [offlineStream]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(codeInput);
    if (cleaned.length === 6) {
      onAddSlot(cleaned);
      setCodeInput('');
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-16">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">{copy.viewer.title}</h1>
          <p className="mt-1 text-sm text-slate-400">{copy.viewer.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#222938] bg-[#131720] p-1">
            <button
              type="button"
              onClick={() => setLayout('single')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors ${
                layout === 'single' ? 'bg-slate-100 text-slate-950' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <MonitorPlay className="h-3.5 w-3.5" />
              <span>{copy.viewer.layoutSingle}</span>
            </button>
            <button
              type="button"
              onClick={() => setLayout('grid')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors ${
                layout === 'grid' ? 'bg-slate-100 text-slate-950' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>{copy.viewer.layoutGrid}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Add Camera Toolbar */}
      <form
        onSubmit={handleSubmit}
        className="mb-6 flex flex-col gap-2.5 rounded-2xl border border-[#222938] bg-[#131720] p-4 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          maxLength={6}
          value={codeInput}
          onChange={(e) => setCodeInput(normalizeRoomCode(e.target.value))}
          placeholder={copy.viewer.codePlaceholder}
          className="min-h-[46px] flex-1 rounded-xl border border-[#222938] bg-[#0b0e14] px-4 font-mono text-sm tracking-[0.2em] text-slate-100 placeholder:tracking-normal placeholder:text-slate-600"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={normalizeRoomCode(codeInput).length !== 6}
            className="inline-flex min-h-[46px] flex-1 items-center justify-center whitespace-nowrap rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-40 sm:flex-none"
          >
            {copy.viewer.connectBtn}
          </button>
          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#222938] bg-[#0b0e14] px-4 text-xs font-medium text-slate-200 transition-colors hover:bg-[#19202d]"
          >
            <QrCode className="h-4 w-4" />
            <span>{copy.viewer.scanQrBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setOfflineOpen(true)}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#222938] bg-[#0b0e14] px-4 text-xs font-medium text-slate-200 transition-colors hover:bg-[#19202d]"
          >
            <Wifi className="h-4 w-4 text-blue-400" />
            <span>{copy.viewer.offlineBtn}</span>
          </button>
        </div>
      </form>

      {/* Offline Manual Feed (if active) */}
      {offlineStream && (
        <div className="mb-6 overflow-hidden rounded-2xl border border-[#222938] bg-[#131720]">
          <div className="flex items-center justify-between border-b border-[#1e2533] px-4 py-2.5 text-xs">
            <span className="font-semibold text-slate-100">Offline Direct WiFi Camera</span>
            <button
              type="button"
              onClick={() => {
                offlineStream.getTracks().forEach((tr) => tr.stop());
                setOfflineStream(null);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-red-400"
              aria-label="Close offline stream"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="aspect-video w-full bg-black">
            <video ref={offlineVideoRef} autoPlay playsInline controls className="h-full w-full object-contain" />
          </div>
        </div>
      )}

      {/* Active Feeds */}
      {slots.length === 0 && !offlineStream ? (
        <div className="rounded-2xl border border-dashed border-[#242d3e] bg-[#0f131b] px-6 py-16 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#222938] bg-[#131720]">
            <MonitorPlay className="h-5 w-5 text-slate-400" />
          </div>
          <p className="text-base font-semibold text-slate-200">{copy.viewer.emptyTitle}</p>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500">{copy.viewer.emptyDesc}</p>

          {recentRooms.length > 0 && (
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {recentRooms.slice(0, 4).map((r) => (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => onAddSlot(r.code)}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#222938] bg-[#131720] px-4 text-xs text-slate-200 transition-colors hover:border-blue-500/60"
                >
                  <span>{r.label}</span>
                  <span className="font-mono text-blue-400">{r.code}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div
          className={`grid gap-5 ${
            layout === 'grid' && slots.length > 1 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {slots.map((slot) => (
            <ViewerFeedCard
              key={slot.id}
              slot={slot}
              lang={lang}
              onRemove={onRemoveSlot}
              onSaveSnapshot={onSaveSnapshot}
              onConnectedMeta={onConnectedMeta}
            />
          ))}
        </div>
      )}

      <OfflinePairingModal
        open={offlineOpen}
        mode="viewer"
        onViewerStream={(stream) => {
          setOfflineStream(stream);
        }}
        onClose={() => setOfflineOpen(false)}
      />
    </div>
  );
}
