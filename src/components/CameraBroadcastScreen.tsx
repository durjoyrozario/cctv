import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import {
  Activity,
  Camera,
  Check,
  Circle,
  Copy,
  EyeOff,
  Flashlight,
  FlipHorizontal,
  Link2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  RefreshCw,
  RotateCw,
  Scan,
  Square,
  SwitchCamera,
  Users,
  Wifi,
} from 'lucide-react';
import { t } from '../i18n';
import { useCameraStream } from '../hooks/useCameraStream';
import type {
  CameraEvent,
  CameraSettings,
  CapturedSnapshot,
  Language,
  RemoteCommand,
  ResolutionPreset,
} from '../types';
import {
  buildWatchUrl,
  copyToClipboard,
  formatClock,
  generateRoomCode,
  ICE_SERVERS,
  roomCodeToPeerId,
} from '../utils/room';
import { QrCodeDisplay } from './QrCodeDisplay';
import { OfflinePairingModal } from './OfflinePairingModal';
import { lockScreenOrientation, unlockScreenOrientation } from '../utils/orientation';

interface CameraBroadcastScreenProps {
  lang: Language;
  onSaveSnapshot: (snapshot: CapturedSnapshot) => void;
}

interface ConnectedViewer {
  peerId: string;
  joinedAt: string;
  mediaCall?: MediaConnection;
  dataConn?: DataConnection;
}

export function CameraBroadcastScreen({ lang, onSaveSnapshot }: CameraBroadcastScreenProps) {
  const copy = t(lang);

  const [roomCode, setRoomCode] = useState<string>(() => generateRoomCode());
  const [settings, setSettings] = useState<CameraSettings>({
    label: 'Front Door',
    resolution: '720p',
    facingMode: 'environment',
    audioEnabled: true,
    mirror: false,
    torchEnabled: false,
    motionEnabled: false,
    motionSensitivity: 5,
  });

  const [broadcastStatus, setBroadcastStatus] = useState<'idle' | 'starting' | 'connecting' | 'live' | 'error'>('idle');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [viewers, setViewers] = useState<ConnectedViewer[]>([]);
  const [dimMode, setDimMode] = useState(false);
  const [motionCount, setMotionCount] = useState(0);
  const [lastMotionAt, setLastMotionAt] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'code' | 'link' | null>(null);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [clock, setClock] = useState(() => formatClock(new Date()));
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('cover');
  const [showOverlay, setShowOverlay] = useState(true);
  const [isNativeLandscape, setIsNativeLandscape] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const previewRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const motionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const lastMotionEmitRef = useRef<number>(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const peerRef = useRef<Peer | null>(null);
  const viewersRef = useRef<Map<string, ConnectedViewer>>(new Map());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const {
    stream,
    streamRef,
    error: cameraError,
    torchSupported,
    torchEnabled,
    zoomSupported,
    zoomRange,
    zoomValue,
    zoomNotice,
    videoDevices,
    activeDeviceId,
    wakeLockActive,
    startStream,
    stopStream,
    setZoom,
    toggleTorch,
    setAudioTrackEnabled,
  } = useCameraStream({
    resolution: settings.resolution,
    facingMode: settings.facingMode,
    audioEnabled: settings.audioEnabled,
    defaultZoom: 0.6,
    onError: (msg) => {
      setStatusError(msg);
      setBroadcastStatus('error');
    },
  });

  const torchSupportedRef = useRef(torchSupported);
  torchSupportedRef.current = torchSupported;
  const torchEnabledRef = useRef(torchEnabled);
  torchEnabledRef.current = torchEnabled;
  const zoomSupportedRef = useRef(zoomSupported);
  zoomSupportedRef.current = zoomSupported;
  const zoomRangeRef = useRef(zoomRange);
  zoomRangeRef.current = zoomRange;
  const zoomValueRef = useRef(zoomValue);
  zoomValueRef.current = zoomValue;

  // Live clock for CCTV overlay
  useEffect(() => {
    const id = window.setInterval(() => setClock(formatClock(new Date())), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Bind video preview
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) {
      el.play().catch(() => {
        // Autoplay might wait on user interaction
      });
    }
  }, [stream]);

  const syncViewerList = useCallback(() => {
    setViewers(Array.from(viewersRef.current.values()));
  }, []);

  const broadcastEvent = useCallback((event: CameraEvent) => {
    viewersRef.current.forEach((viewer) => {
      if (viewer.dataConn?.open) {
        try {
          viewer.dataConn.send(event);
        } catch {
          // Ignore send failure on closing socket
        }
      }
    });
  }, []);

  const sendStateToViewer = useCallback((conn?: DataConnection) => {
    const current = settingsRef.current;
    const payload: CameraEvent = {
      type: 'state',
      state: {
        facingMode: current.facingMode,
        audioEnabled: current.audioEnabled,
        torchEnabled: torchEnabledRef.current,
        torchSupported: torchSupportedRef.current,
        motionEnabled: current.motionEnabled,
        label: current.label,
        resolution: current.resolution,
        zoom: zoomValueRef.current,
        zoomMin: zoomRangeRef.current.min,
        zoomMax: zoomRangeRef.current.max,
        zoomSupported: zoomSupportedRef.current,
      },
    };
    if (conn?.open) {
      conn.send(payload);
    } else {
      broadcastEvent(payload);
    }
  }, [broadcastEvent]);

  const captureFrameData = useCallback((): { dataUrl: string; width: number; height: number } | null => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return null;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (settingsRef.current.mirror) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    return { dataUrl, width: canvas.width, height: canvas.height };
  }, []);

  const handleManualSnapshot = useCallback((source: 'manual' | 'motion' | 'remote' = 'manual') => {
    const frame = captureFrameData();
    if (!frame) return null;
    const snap: CapturedSnapshot = {
      id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      roomCode,
      label: settingsRef.current.label || `Camera ${roomCode.slice(0, 3)}`,
      dataUrl: frame.dataUrl,
      capturedAt: new Date().toISOString(),
      source,
      width: frame.width,
      height: frame.height,
    };
    onSaveSnapshot(snap);
    return snap;
  }, [captureFrameData, onSaveSnapshot, roomCode]);

  const replaceStreamTrackForViewers = useCallback((nextStream: MediaStream) => {
    const nextVideo = nextStream.getVideoTracks()[0];
    const nextAudio = nextStream.getAudioTracks()[0];
    viewersRef.current.forEach((viewer) => {
      const pc = viewer.mediaCall?.peerConnection;
      if (!pc) return;
      pc.getSenders().forEach((sender) => {
        if (sender.track?.kind === 'video' && nextVideo) {
          void sender.replaceTrack(nextVideo);
        } else if (sender.track?.kind === 'audio' && nextAudio) {
          void sender.replaceTrack(nextAudio);
        }
      });
    });
  }, []);

  const handleSwitchCamera = useCallback(async () => {
    const nextFacing = settingsRef.current.facingMode === 'environment' ? 'user' : 'environment';
    setSettings((prev) => ({ ...prev, facingMode: nextFacing, torchEnabled: false }));
    if (streamRef.current) {
      const next = await startStream({ facingMode: nextFacing });
      if (next) {
        replaceStreamTrackForViewers(next);
        window.setTimeout(() => sendStateToViewer(), 250);
      }
    }
  }, [replaceStreamTrackForViewers, sendStateToViewer, startStream, streamRef]);

  const handleToggleAudio = useCallback((nextEnabled?: boolean) => {
    const target = typeof nextEnabled === 'boolean' ? nextEnabled : !settingsRef.current.audioEnabled;
    setAudioTrackEnabled(target);
    setSettings((prev) => ({ ...prev, audioEnabled: target }));
    window.setTimeout(() => sendStateToViewer(), 50);
  }, [sendStateToViewer, setAudioTrackEnabled]);

  const handleToggleTorch = useCallback(async (nextEnabled?: boolean) => {
    const target = typeof nextEnabled === 'boolean' ? nextEnabled : !torchEnabledRef.current;
    const ok = await toggleTorch(target);
    if (ok) {
      setSettings((prev) => ({ ...prev, torchEnabled: target }));
      window.setTimeout(() => sendStateToViewer(), 50);
    }
  }, [sendStateToViewer, toggleTorch]);

  const handleResolutionChange = useCallback(async (res: ResolutionPreset) => {
    setSettings((prev) => ({ ...prev, resolution: res }));
    if (streamRef.current) {
      const next = await startStream({ resolution: res });
      if (next) {
        replaceStreamTrackForViewers(next);
        window.setTimeout(() => sendStateToViewer(), 250);
      }
    }
  }, [replaceStreamTrackForViewers, sendStateToViewer, startStream, streamRef]);

  const handleSetZoom = useCallback(async (target: number) => {
    const result = await setZoom(target);
    if (result.switchedStream) {
      replaceStreamTrackForViewers(result.switchedStream);
    }
    window.setTimeout(() => sendStateToViewer(), 120);
  }, [replaceStreamTrackForViewers, sendStateToViewer, setZoom]);

  const handleSelectLens = useCallback(async (deviceId: string) => {
    const next = await startStream({ deviceId });
    if (next) {
      replaceStreamTrackForViewers(next);
      window.setTimeout(() => sendStateToViewer(), 250);
    }
  }, [replaceStreamTrackForViewers, sendStateToViewer, startStream]);

  const handleRemoteCommand = useCallback(async (cmd: RemoteCommand, conn: DataConnection) => {
    if (cmd.type === 'switch_camera') {
      await handleSwitchCamera();
    } else if (cmd.type === 'toggle_audio') {
      handleToggleAudio(cmd.enabled);
    } else if (cmd.type === 'toggle_torch') {
      await handleToggleTorch(cmd.enabled);
    } else if (cmd.type === 'toggle_motion') {
      setSettings((prev) => ({ ...prev, motionEnabled: cmd.enabled }));
      window.setTimeout(() => sendStateToViewer(), 50);
    } else if (cmd.type === 'set_zoom') {
      await handleSetZoom(cmd.zoom);
    } else if (cmd.type === 'request_snapshot') {
      const snap = handleManualSnapshot('remote');
      if (snap && conn.open) {
        conn.send({
          type: 'snapshot',
          dataUrl: snap.dataUrl,
          width: snap.width,
          height: snap.height,
          capturedAt: snap.capturedAt,
        } satisfies CameraEvent);
      }
    } else if (cmd.type === 'ping') {
      if (conn.open) {
        conn.send({ type: 'pong', sentAt: cmd.sentAt } satisfies CameraEvent);
      }
    }
  }, [handleManualSnapshot, handleSetZoom, handleSwitchCamera, handleToggleAudio, handleToggleTorch, sendStateToViewer]);

  const destroyPeer = useCallback(() => {
    viewersRef.current.forEach((v) => {
      try {
        v.mediaCall?.close();
        v.dataConn?.close();
      } catch {
        // ignore
      }
    });
    viewersRef.current.clear();
    syncViewerList();
    if (peerRef.current) {
      try {
        peerRef.current.destroy();
      } catch {
        // ignore
      }
      peerRef.current = null;
    }
  }, [syncViewerList]);

  const startBroadcast = useCallback(async (overrideCode?: string) => {
    const targetCode = overrideCode || roomCode;
    setStatusError(null);
    setBroadcastStatus('starting');

    const activeStream = await startStream();
    if (!activeStream) {
      return;
    }

    setBroadcastStatus('connecting');
    destroyPeer();

    const peerId = roomCodeToPeerId(targetCode);
    const peer = new Peer(peerId, {
      config: ICE_SERVERS,
    });
    peerRef.current = peer;

    peer.on('open', () => {
      setBroadcastStatus('live');
      setStatusError(null);
    });

    peer.on('connection', (conn) => {
      const entry = viewersRef.current.get(conn.peer) || {
        peerId: conn.peer,
        joinedAt: new Date().toISOString(),
      };
      entry.dataConn = conn;
      viewersRef.current.set(conn.peer, entry);
      syncViewerList();

      conn.on('open', () => {
        sendStateToViewer(conn);
        // Call back with media stream once viewer announces itself via data channel
        if (streamRef.current) {
          const call = peer.call(conn.peer, streamRef.current, {
            metadata: { label: settingsRef.current.label, roomCode: targetCode },
          });
          entry.mediaCall = call;
          viewersRef.current.set(conn.peer, entry);
          call.on('close', () => {
            viewersRef.current.delete(conn.peer);
            syncViewerList();
          });
          call.on('error', () => {
            viewersRef.current.delete(conn.peer);
            syncViewerList();
          });
        }
      });

      conn.on('data', (raw) => {
        const cmd = raw as RemoteCommand;
        if (cmd && typeof cmd === 'object' && 'type' in cmd) {
          void handleRemoteCommand(cmd, conn);
        }
      });

      conn.on('close', () => {
        viewersRef.current.delete(conn.peer);
        syncViewerList();
      });

      conn.on('error', () => {
        viewersRef.current.delete(conn.peer);
        syncViewerList();
      });
    });

    peer.on('call', (incomingCall) => {
      if (streamRef.current) {
        incomingCall.answer(streamRef.current);
      } else {
        incomingCall.close();
      }
    });

    peer.on('disconnected', () => {
      if (peerRef.current && !peerRef.current.destroyed) {
        try {
          peerRef.current.reconnect();
        } catch {
          // ignore
        }
      }
    });

    peer.on('error', (err) => {
      const errType = (err as { type?: string }).type || '';
      if (errType === 'unavailable-id') {
        const fresh = generateRoomCode();
        setRoomCode(fresh);
        setStatusError(`Code ${targetCode} was already in use. Generated ${fresh} — press Start again.`);
        setBroadcastStatus('error');
      } else {
        setStatusError(`Signaling note: ${err.message || 'Could not reach PeerJS server.'} You can still use Offline WiFi Pairing.`);
        if (!streamRef.current) {
          setBroadcastStatus('error');
        }
      }
    });
  }, [destroyPeer, handleRemoteCommand, roomCode, sendStateToViewer, startStream, streamRef, syncViewerList]);

  const stopBroadcast = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsRecording(false);
    unlockScreenOrientation();
    setIsNativeLandscape(false);
    setRotation(0);
    setIsFullscreen(false);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    destroyPeer();
    stopStream();
    setDimMode(false);
    setBroadcastStatus('idle');
    setStatusError(null);
  }, [destroyPeer, stopStream]);

  const handleRegenerateCode = () => {
    const fresh = generateRoomCode();
    setRoomCode(fresh);
    if (broadcastStatus === 'live' || broadcastStatus === 'connecting') {
      void startBroadcast(fresh);
    }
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
      const el = previewRef.current;
      if (el && !document.fullscreenElement && el.requestFullscreen) {
        try {
          await el.requestFullscreen();
        } catch {
          // CSS fixed fullscreen fallback stays active
        }
      }
      if (autoLandscape) {
        const locked = await lockLandscape();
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

  const handleToggleFullscreen = () => {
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
    const activeStream = streamRef.current;
    if (!activeStream || typeof MediaRecorder === 'undefined') return;

    chunksRef.current = [];
    const preferredTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    const mimeType = preferredTypes.find((mt) => MediaRecorder.isTypeSupported(mt));
    const recorder = mimeType ? new MediaRecorder(activeStream, { mimeType }) : new MediaRecorder(activeStream);
    recorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const ext = (recorder.mimeType || 'video/webm').includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `camlink-cam-${roomCode}-${Date.now()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    };

    recorder.start(500);
    setIsRecording(true);
    if (!isFullscreen) {
      void enterFullscreen(true);
    } else {
      setShowOverlay(true);
    }
  };

  useEffect(() => {
    if (!isRecording) {
      setRecordSeconds(0);
      return;
    }
    const id = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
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

  // Cleanup peer, recorder, and orientation on unmount
  useEffect(() => {
    return () => {
      try {
        recorderRef.current?.stop();
      } catch {
        // ignore
      }
      unlockOrientation();
      destroyPeer();
    };
  }, [destroyPeer, unlockOrientation]);

  // Lightweight client-side motion detection using hidden canvas frame diff
  useEffect(() => {
    if (!settings.motionEnabled || !stream) {
      prevFrameRef.current = null;
      return;
    }

    const interval = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = motionCanvasRef.current;
      if (!video || !canvas || video.videoWidth === 0) return;

      const w = 96;
      const h = 54;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, w, h);
      const curr = ctx.getImageData(0, 0, w, h).data;
      const prev = prevFrameRef.current;
      prevFrameRef.current = new Uint8ClampedArray(curr);
      if (!prev) return;

      let changedPixels = 0;
      const pixelThreshold = Math.max(12, 46 - settings.motionSensitivity * 3);
      for (let i = 0; i < curr.length; i += 4) {
        const diff =
          Math.abs(curr[i] - prev[i]) +
          Math.abs(curr[i + 1] - prev[i + 1]) +
          Math.abs(curr[i + 2] - prev[i + 2]);
        if (diff > pixelThreshold * 3) {
          changedPixels++;
        }
      }

      const ratio = changedPixels / (w * h);
      const triggerRatio = Math.max(0.015, 0.14 - settings.motionSensitivity * 0.012);
      const now = Date.now();
      if (ratio > triggerRatio && now - lastMotionEmitRef.current > 8000) {
        lastMotionEmitRef.current = now;
        const iso = new Date().toISOString();
        setMotionCount((c) => c + 1);
        setLastMotionAt(iso);
        handleManualSnapshot('motion');
        broadcastEvent({ type: 'motion', timestamp: iso, level: Math.min(100, Math.round(ratio * 400)) });
      }
    }, 650);

    return () => window.clearInterval(interval);
  }, [broadcastEvent, handleManualSnapshot, settings.motionEnabled, settings.motionSensitivity, stream]);

  // Keep camera metadata synced to viewers when user updates label
  useEffect(() => {
    if (broadcastStatus === 'live') {
      sendStateToViewer();
    }
  }, [broadcastStatus, sendStateToViewer, settings.label, settings.motionEnabled]);

  const watchUrl = buildWatchUrl(roomCode);

  const handleCopy = async (value: string, key: 'code' | 'link') => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    }
  };

  const statusText =
    broadcastStatus === 'live'
      ? copy.camera.statusLive
      : broadcastStatus === 'starting'
      ? copy.camera.statusStarting
      : broadcastStatus === 'connecting'
      ? copy.camera.statusConnecting
      : broadcastStatus === 'error'
      ? copy.camera.statusError
      : copy.camera.statusIdle;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-16">
      {/* Screen Header */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">{copy.camera.title}</h1>
          <p className="mt-1 text-sm text-slate-400">{copy.camera.subtitle}</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span className="inline-flex items-center gap-2 font-medium">
            {broadcastStatus === 'live' && <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />}
            <span>{statusText}</span>
          </span>
          {wakeLockActive && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="text-slate-400">{copy.camera.wakeLockActive}</span>
            </>
          )}
        </div>
      </div>

      {(statusError || cameraError) && (
        <div className="mb-6 rounded-xl border border-red-900/70 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {statusError || cameraError}
        </div>
      )}

      {/* Main 2-column layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Camera Preview Column */}
        <div className="space-y-4 lg:col-span-8">
          <div
            ref={previewRef}
            onClick={() => {
              if (isFullscreen) setShowOverlay((v) => !v);
            }}
            className={
              isFullscreen
                ? 'fixed inset-0 z-40 flex h-dvh w-screen items-center justify-center overflow-hidden bg-black'
                : 'relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl border border-[#222938] bg-black'
            }
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`transition-transform duration-200 ${fitMode === 'cover' ? 'object-cover' : 'object-contain'} ${
                settings.mirror ? 'scale-x-[-1]' : ''
              } ${
                rotation === 90
                  ? 'rotate-90'
                  : rotation === 180
                  ? 'rotate-180'
                  : rotation === 270
                  ? '-rotate-90'
                  : ''
              } ${
                isFullscreen && (rotation === 90 || rotation === 270)
                  ? 'h-[100dvw] w-[100dvh] max-w-none shrink-0'
                  : 'h-full w-full'
              }`}
            />

            {!stream && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0f131b] p-6 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#222938] bg-[#131720]">
                  <Camera className="h-6 w-6 text-slate-400" />
                </div>
                <p className="text-sm font-medium text-slate-200">{copy.camera.statusIdle}</p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Press Start Camera Broadcast to activate this device&apos;s camera and open a WiFi room for viewers.
                </p>
              </div>
            )}

            {/* Measured contrast overlay when live */}
            {stream && (!isFullscreen || showOverlay) && (
              <>
                <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/35 to-transparent px-4 py-3 text-xs text-white">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
                    {isRecording ? (
                      <span className="font-mono text-red-400">
                        REC {Math.floor(recordSeconds / 60).toString().padStart(2, '0')}:
                        {(recordSeconds % 60).toString().padStart(2, '0')}
                      </span>
                    ) : (
                      <span className="font-semibold">{settings.label || 'CCTV'}</span>
                    )}
                    <span className="text-white/50">·</span>
                    <span className="font-mono text-white/95">{roomCode}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono tabular-nums text-white/90">{clock}</span>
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

                {!isFullscreen && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 via-black/25 to-transparent px-4 py-3 text-xs text-white/90">
                    <span className="font-mono tabular-nums">
                      {settings.resolution} · {settings.facingMode === 'environment' ? 'Rear lens' : 'Front lens'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {viewers.length} {viewers.length === 1 ? 'viewer' : 'viewers'}
                      {motionCount > 0 ? ` · ${motionCount} motion` : ''}
                    </span>
                  </div>
                )}

                {isFullscreen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-center gap-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 pb-5 pt-10"
                  >
                    <div className="inline-flex items-center rounded-xl bg-black/55 p-0.5 backdrop-blur-sm">
                      {[0.6, 1, 2].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => void handleSetZoom(preset)}
                          className={`min-h-[36px] rounded-lg px-2.5 font-mono text-xs font-medium transition-colors ${
                            Math.abs(zoomValue - preset) < 0.12
                              ? 'bg-slate-100 text-slate-950'
                              : 'text-white/80 hover:text-white'
                          }`}
                        >
                          {preset}×
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleRecord}
                      className={`inline-flex min-h-[42px] items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-semibold transition-colors ${
                        isRecording ? 'bg-red-600 text-white hover:bg-red-500' : 'bg-white/15 text-white hover:bg-white/25'
                      }`}
                    >
                      {isRecording ? <Square className="h-3.5 w-3.5 fill-current" /> : <Circle className="h-3.5 w-3.5 text-red-400" />}
                      <span>{isRecording ? copy.viewer.stopRecord : copy.viewer.record}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSwitchCamera()}
                      className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                      aria-label="Switch camera lens"
                    >
                      <SwitchCamera className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleAudio()}
                      className={`inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl ${
                        settings.audioEnabled ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-amber-600/80 text-white'
                      }`}
                      aria-label="Toggle microphone"
                    >
                      {settings.audioEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                    </button>

                    {torchSupported && (
                      <button
                        type="button"
                        onClick={() => void handleToggleTorch()}
                        className={`inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl ${
                          torchEnabled ? 'bg-amber-500/80 text-slate-950' : 'bg-white/15 text-white hover:bg-white/25'
                        }`}
                        aria-label="Toggle flash"
                      >
                        <Flashlight className="h-4 w-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleManualSnapshot('manual')}
                      className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                      aria-label="Take snapshot"
                    >
                      <Camera className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDimMode(true)}
                      className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                      aria-label="Dim screen"
                    >
                      <EyeOff className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleRotate()}
                      className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                      aria-label="Rotate screen"
                    >
                      <RotateCw className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/15 px-3 text-xs font-medium text-white hover:bg-white/25"
                      aria-label="Toggle fit or fill"
                    >
                      <Scan className="h-4 w-4" />
                      <span>{fitMode === 'contain' ? 'Fill' : 'Fit'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={stopBroadcast}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-red-600/90 px-3.5 text-xs font-semibold text-white hover:bg-red-500"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>Stop</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <canvas ref={motionCanvasRef} className="hidden" />

          {/* Primary Camera Action Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            {broadcastStatus === 'live' || broadcastStatus === 'connecting' || broadcastStatus === 'starting' ? (
              <button
                type="button"
                onClick={stopBroadcast}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-red-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-red-500"
              >
                <Square className="h-4 w-4 fill-current" />
                <span>{copy.camera.stopBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startBroadcast()}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
              >
                <Camera className="h-4 w-4" />
                <span>{copy.camera.startBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleRecord}
              disabled={!stream}
              className={`inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-medium transition-colors disabled:opacity-40 ${
                isRecording
                  ? 'border-red-500 bg-red-600 text-white hover:bg-red-500'
                  : 'border-[#222938] bg-[#131720] text-slate-200 hover:bg-[#1b2230]'
              }`}
            >
              {isRecording ? <Square className="h-4 w-4 fill-current" /> : <Circle className="h-4 w-4 text-red-400" />}
              <span>{isRecording ? copy.viewer.stopRecord : copy.viewer.record}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSwitchCamera()}
              disabled={!stream}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#222938] bg-[#131720] px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-[#1b2230] disabled:opacity-40"
            >
              <SwitchCamera className="h-4 w-4" />
              <span>{copy.camera.switchBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleAudio()}
              disabled={!stream}
              className={`inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-medium transition-colors disabled:opacity-40 ${
                settings.audioEnabled
                  ? 'border-[#222938] bg-[#131720] text-slate-200 hover:bg-[#1b2230]'
                  : 'border-amber-800/70 bg-amber-950/40 text-amber-200'
              }`}
            >
              {settings.audioEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              <span>{settings.audioEnabled ? copy.camera.audioOn : copy.camera.audioOff}</span>
            </button>

            {torchSupported && (
              <button
                type="button"
                onClick={() => void handleToggleTorch()}
                disabled={!stream}
                className={`inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-medium transition-colors disabled:opacity-40 ${
                  torchEnabled
                    ? 'border-amber-500/70 bg-amber-500/20 text-amber-200'
                    : 'border-[#222938] bg-[#131720] text-slate-200 hover:bg-[#1b2230]'
                }`}
              >
                <Flashlight className="h-4 w-4" />
                <span>{torchEnabled ? copy.camera.torchOn : copy.camera.torchOff}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettings((p) => ({ ...p, mirror: !p.mirror }))}
              disabled={!stream}
              className={`inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-medium transition-colors disabled:opacity-40 ${
                settings.mirror
                  ? 'border-blue-500/60 bg-blue-950/50 text-blue-200'
                  : 'border-[#222938] bg-[#131720] text-slate-200 hover:bg-[#1b2230]'
              }`}
            >
              <FlipHorizontal className="h-4 w-4" />
              <span>{copy.camera.mirrorBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => handleManualSnapshot('manual')}
              disabled={!stream}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#222938] bg-[#131720] px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-[#1b2230] disabled:opacity-40"
            >
              <Camera className="h-4 w-4" />
              <span>{copy.camera.takeSnap}</span>
            </button>

            <button
              type="button"
              onClick={() => setDimMode(true)}
              disabled={!stream}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#222938] bg-[#131720] px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-[#1b2230] disabled:opacity-40"
            >
              <EyeOff className="h-4 w-4" />
              <span>{copy.camera.dimBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRotate()}
              disabled={!stream}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#222938] bg-[#131720] px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-[#1b2230] disabled:opacity-40"
            >
              <RotateCw className="h-4 w-4" />
              <span>Rotate</span>
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              disabled={!stream}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#222938] bg-[#131720] px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-[#1b2230] disabled:opacity-40"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              <span>{copy.viewer.fullscreen}</span>
            </button>
          </div>

          {/* Camera Settings Row */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[#222938] bg-[#131720] p-5 sm:grid-cols-3">
            <div>
              <label htmlFor="cam-label" className="mb-1.5 block text-xs font-medium text-slate-400">
                {copy.camera.cameraName}
              </label>
              <input
                id="cam-label"
                type="text"
                value={settings.label}
                maxLength={28}
                onChange={(e) => setSettings((p) => ({ ...p, label: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[#222938] bg-[#0b0e14] px-3 text-sm text-slate-100"
              />
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-400">{copy.camera.resolution}</p>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#222938] bg-[#0b0e14] p-1">
                {(['480p', '720p', '1080p'] as ResolutionPreset[]).map((res) => (
                  <button
                    key={res}
                    type="button"
                    onClick={() => void handleResolutionChange(res)}
                    className={`min-h-[34px] rounded-lg font-mono text-xs font-medium transition-colors ${
                      settings.resolution === res
                        ? 'bg-slate-100 text-slate-950'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {res}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-400">{copy.camera.motionLabel}</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {copy.camera.motionCount}: {motionCount}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSettings((p) => ({ ...p, motionEnabled: !p.motionEnabled }))}
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  settings.motionEnabled
                    ? 'border-blue-500/70 bg-blue-950/50 text-blue-200'
                    : 'border-[#222938] bg-[#0b0e14] text-slate-300 hover:bg-[#19202d]'
                }`}
              >
                <Activity className="h-4 w-4" />
                <span>{settings.motionEnabled ? copy.camera.motionOn : copy.camera.motionOff}</span>
              </button>
              {settings.motionEnabled && (
                <div className="mt-2.5 flex items-center gap-2">
                  <span className="text-[11px] text-slate-500">{copy.camera.sensitivity}</span>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={settings.motionSensitivity}
                    onChange={(e) => setSettings((p) => ({ ...p, motionSensitivity: Number(e.target.value) }))}
                    className="flex-1 accent-blue-500"
                    aria-label="Motion sensitivity"
                  />
                  <span className="font-mono text-[11px] tabular-nums text-slate-300">{settings.motionSensitivity}</span>
                </div>
              )}
              {lastMotionAt && (
                <p className="mt-1 font-mono text-[11px] text-slate-500">
                  Last event: {formatClock(new Date(lastMotionAt))}
                </p>
              )}
            </div>

            {/* Camera Zoom & Ultrawide 0.6x Row */}
            <div className="border-t border-[#1e2533] pt-4 sm:col-span-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-medium text-slate-400">Zoom</span>
                  <div className="inline-flex rounded-xl border border-[#222938] bg-[#0b0e14] p-1">
                    {[0.6, 1, 2].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={!stream}
                        onClick={() => void handleSetZoom(preset)}
                        className={`min-h-[34px] rounded-lg px-3 font-mono text-xs font-medium transition-colors disabled:opacity-40 ${
                          Math.abs(zoomValue - preset) < 0.12
                            ? 'bg-slate-100 text-slate-950'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {preset}×
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-300">
                    {zoomValue.toFixed(1)}×
                  </span>
                </div>

                {zoomSupported && zoomRange.max > zoomRange.min && (
                  <div className="flex flex-1 items-center gap-2 sm:max-w-xs">
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">{zoomRange.min}×</span>
                    <input
                      type="range"
                      min={zoomRange.min}
                      max={zoomRange.max}
                      step={zoomRange.step || 0.1}
                      value={Math.min(zoomRange.max, Math.max(zoomRange.min, zoomValue))}
                      onChange={(e) => void handleSetZoom(Number(e.target.value))}
                      className="flex-1 accent-blue-500"
                      aria-label="Camera zoom"
                    />
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">{zoomRange.max}×</span>
                  </div>
                )}
              </div>

              {zoomNotice && (
                <p className="mt-2 text-xs text-amber-300">{zoomNotice}</p>
              )}

              {videoDevices.length > 1 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">Lens:</span>
                  {videoDevices.map((dev, idx) => (
                    <button
                      key={dev.deviceId}
                      type="button"
                      onClick={() => void handleSelectLens(dev.deviceId)}
                      className={`min-h-[34px] max-w-[200px] truncate rounded-lg border px-2.5 text-xs transition-colors ${
                        activeDeviceId === dev.deviceId
                          ? 'border-blue-500/70 bg-blue-950/50 text-blue-200'
                          : 'border-[#222938] bg-[#0b0e14] text-slate-400 hover:text-slate-100'
                      }`}
                      title={dev.label}
                    >
                      {dev.label || `Lens ${idx + 1}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Pairing Sidebar Column */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-[#222938] bg-[#131720] p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-100">{copy.camera.pairingTitle}</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{copy.camera.pairingDesc}</p>
              </div>
              <button
                type="button"
                onClick={handleRegenerateCode}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#222938] bg-[#0b0e14] text-slate-400 transition-colors hover:text-slate-100"
                title="Generate new room code"
                aria-label="Generate new room code"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex justify-center">
              <QrCodeDisplay value={watchUrl} size={172} />
            </div>

            <div className="mt-5 rounded-xl border border-[#222938] bg-[#0b0e14] px-4 py-3 text-center">
              <p className="text-[11px] text-slate-500">Room Code</p>
              <p className="mt-1 font-mono text-2xl font-semibold tracking-[0.28em] text-slate-50 tabular-nums">
                {roomCode}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(roomCode, 'code')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#222938] bg-[#0b0e14] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#19202d]"
              >
                {copiedKey === 'code' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedKey === 'code' ? copy.camera.copied : copy.camera.copyCode}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy(watchUrl, 'link')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#222938] bg-[#0b0e14] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#19202d]"
              >
                {copiedKey === 'link' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Link2 className="h-3.5 w-3.5" />}
                <span>{copiedKey === 'link' ? copy.camera.copied : copy.camera.copyLink}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setOfflineOpen(true)}
              className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#222938] bg-[#0b0e14] px-3 text-xs font-medium text-slate-300 transition-colors hover:bg-[#19202d]"
            >
              <Wifi className="h-3.5 w-3.5 text-blue-400" />
              <span>{copy.camera.offlinePairBtn}</span>
            </button>
          </div>

          {/* Connected Viewers List */}
          <div className="rounded-2xl border border-[#222938] bg-[#131720] p-5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-200">
                <Users className="h-4 w-4 text-slate-400" />
                <span>{copy.camera.viewersTitle}</span>
              </div>
              <span className="font-mono tabular-nums text-slate-400">{viewers.length}</span>
            </div>

            {viewers.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">{copy.camera.noViewers}</p>
            ) : (
              <ul className="mt-3 divide-y divide-[#1e2533]">
                {viewers.map((v, idx) => (
                  <li key={v.peerId} className="flex items-center justify-between py-2.5 text-xs">
                    <span className="font-medium text-slate-200">Viewer {idx + 1}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {formatClock(new Date(v.joinedAt))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {/* Battery-saver dim screen overlay */}
      {dimMode && (
        <button
          type="button"
          onClick={() => setDimMode(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black p-6 text-center"
        >
          <span className="font-mono text-xs tracking-widest text-slate-700">{roomCode}</span>
          <p className="mt-3 max-w-xs text-xs text-slate-600">{copy.camera.dimWakeHint}</p>
        </button>
      )}

      <OfflinePairingModal
        open={offlineOpen}
        mode="camera"
        localStream={stream}
        onClose={() => setOfflineOpen(false)}
      />
    </div>
  );
}
