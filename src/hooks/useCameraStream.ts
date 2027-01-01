import { useCallback, useEffect, useRef, useState } from 'react';
import type { FacingMode, ResolutionPreset } from '../types';

const RESOLUTION_MAP: Record<ResolutionPreset, { width: number; height: number }> = {
  '480p': { width: 854, height: 480 },
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
};

export interface ZoomRange {
  min: number;
  max: number;
  step: number;
}

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

interface UseCameraStreamOptions {
  resolution: ResolutionPreset;
  facingMode: FacingMode;
  audioEnabled: boolean;
  defaultZoom?: number;
  onError?: (message: string) => void;
}

type ExtendedCapabilities = MediaTrackCapabilities & {
  torch?: boolean;
  zoom?: { min?: number; max?: number; step?: number };
};

export function useCameraStream({
  resolution,
  facingMode,
  audioEnabled,
  defaultZoom = 0.6,
  onError,
}: UseCameraStreamOptions) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [zoomSupported, setZoomSupported] = useState(false);
  const [zoomRange, setZoomRange] = useState<ZoomRange>({ min: 1, max: 1, step: 0.1 });
  const [zoomValue, setZoomValue] = useState<number>(1);
  const [zoomNotice, setZoomNotice] = useState<string | null>(null);
  const [videoDevices, setVideoDevices] = useState<CameraDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const zoomRangeRef = useRef<ZoomRange>({ min: 1, max: 1, step: 0.1 });
  const videoDevicesRef = useRef<CameraDeviceInfo[]>([]);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      // Ignore release errors
    } finally {
      setWakeLockActive(false);
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (!('wakeLock' in navigator)) return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }));
      videoDevicesRef.current = cams;
      setVideoDevices(cams);
    } catch {
      // ignore
    }
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setStream(null);
    setTorchEnabled(false);
    setTorchSupported(false);
    setZoomSupported(false);
    setZoomNotice(null);
    setActiveDeviceId(null);
    void releaseWakeLock();
  }, [releaseWakeLock]);

  const applyZoomConstraint = useCallback(async (track: MediaStreamTrack, target: number, range: ZoomRange): Promise<number | null> => {
    const clamped = Math.min(range.max, Math.max(range.min, Number(target.toFixed(2))));
    try {
      await track.applyConstraints({
        advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
      });
      setZoomValue(clamped);
      setZoomNotice(null);
      return clamped;
    } catch {
      return null;
    }
  }, []);

  const inspectTrackCapabilities = useCallback(
    async (videoTrack: MediaStreamTrack | undefined, desiredZoom?: number) => {
      if (!videoTrack || typeof videoTrack.getCapabilities !== 'function') {
        setTorchSupported(false);
        setZoomSupported(false);
        return;
      }
      try {
        const caps = videoTrack.getCapabilities() as ExtendedCapabilities;
        setTorchSupported(Boolean(caps.torch));

        if (caps.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number' && caps.zoom.max > caps.zoom.min) {
          const range: ZoomRange = {
            min: Number(caps.zoom.min.toFixed(2)),
            max: Number(caps.zoom.max.toFixed(2)),
            step: caps.zoom.step || 0.1,
          };
          zoomRangeRef.current = range;
          setZoomRange(range);
          setZoomSupported(true);

          const settings = videoTrack.getSettings?.() as MediaTrackSettings & { zoom?: number };
          const currentZoom = typeof settings?.zoom === 'number' ? settings.zoom : 1;
          setZoomValue(Number(currentZoom.toFixed(2)));

          if (typeof desiredZoom === 'number') {
            await applyZoomConstraint(videoTrack, desiredZoom, range);
          }
        } else {
          zoomRangeRef.current = { min: 1, max: 1, step: 0.1 };
          setZoomRange({ min: 1, max: 1, step: 0.1 });
          setZoomSupported(false);
          setZoomValue(1);
        }
      } catch {
        setTorchSupported(false);
        setZoomSupported(false);
      }
    },
    [applyZoomConstraint]
  );

  const startStream = useCallback(
    async (overrides?: {
      resolution?: ResolutionPreset;
      facingMode?: FacingMode;
      audioEnabled?: boolean;
      deviceId?: string;
      desiredZoom?: number;
    }): Promise<MediaStream | null> => {
      const targetRes = overrides?.resolution ?? resolution;
      const targetFacing = overrides?.facingMode ?? facingMode;
      const targetAudio = overrides?.audioEnabled ?? audioEnabled;
      const targetDeviceId = overrides?.deviceId;
      const targetZoom = overrides?.desiredZoom ?? (targetFacing === 'environment' ? defaultZoom : undefined);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const msg = 'Camera API requires HTTPS (like GitHub Pages) or localhost.';
        setError(msg);
        onError?.(msg);
        return null;
      }

      setIsStarting(true);
      setError(null);
      setZoomNotice(null);

      try {
        const dims = RESOLUTION_MAP[targetRes];
        const videoConstraints: MediaTrackConstraints = targetDeviceId
          ? {
              deviceId: { exact: targetDeviceId },
              width: { ideal: dims.width },
              height: { ideal: dims.height },
            }
          : {
              facingMode: { ideal: targetFacing },
              width: { ideal: dims.width },
              height: { ideal: dims.height },
            };

        const constraints: MediaStreamConstraints = {
          video: videoConstraints,
          audio: targetAudio
            ? {
                echoCancellation: true,
                noiseSuppression: true,
              }
            : false,
        };

        let nextStream: MediaStream;
        try {
          nextStream = await navigator.mediaDevices.getUserMedia(constraints);
        } catch (firstErr) {
          // If audio permission fails or mic is unavailable, retry video-only
          if (targetAudio) {
            nextStream = await navigator.mediaDevices.getUserMedia({
              video: videoConstraints,
              audio: false,
            });
          } else {
            throw firstErr;
          }
        }

        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }

        streamRef.current = nextStream;
        setStream(nextStream);
        setTorchEnabled(false);

        const videoTrack = nextStream.getVideoTracks()[0];
        const settings = videoTrack?.getSettings?.();
        if (settings?.deviceId) {
          setActiveDeviceId(settings.deviceId);
        }

        await inspectTrackCapabilities(videoTrack, targetZoom);
        await refreshDevices();
        void requestWakeLock();
        return nextStream;
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        let msg = 'Could not access the camera.';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          msg = 'Camera permission denied. Allow camera access in your browser settings and retry.';
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          msg = 'No camera device found on this browser.';
        } else if (name === 'NotReadableError') {
          msg = 'Camera is currently in use by another app.';
        } else if (err instanceof Error && err.message) {
          msg = err.message;
        }
        setError(msg);
        onError?.(msg);
        return null;
      } finally {
        setIsStarting(false);
      }
    },
    [audioEnabled, defaultZoom, facingMode, inspectTrackCapabilities, onError, refreshDevices, requestWakeLock, resolution]
  );

  const setZoom = useCallback(
    async (target: number): Promise<{ applied: boolean; switchedStream?: MediaStream | null }> => {
      const track = streamRef.current?.getVideoTracks()[0];
      if (!track) return { applied: false };

      const range = zoomRangeRef.current;
      // Direct hardware zoom supported in requested range
      if (zoomSupported && range.max > range.min && target >= range.min) {
        const applied = await applyZoomConstraint(track, target, range);
        if (applied !== null) {
          return { applied: true };
        }
      }

      // Fallback when asking for ultrawide (0.6x) on phones exposing it as a separate camera device
      if (target < 1 && videoDevicesRef.current.length > 1) {
        const ultra = videoDevicesRef.current.find(
          (d) =>
            d.deviceId !== activeDeviceId &&
            /ultra|0\.5|0\.6|wide|macro|camera2\s*2/i.test(d.label)
        );
        if (ultra) {
          const next = await startStream({ deviceId: ultra.deviceId, desiredZoom: target });
          if (next) {
            setZoomNotice(`Switched lens: ${ultra.label}`);
            return { applied: true, switchedStream: next };
          }
        }
      }

      // Clamp gracefully to closest supported hardware zoom
      if (zoomSupported && range.max > range.min) {
        const clamped = await applyZoomConstraint(track, target, range);
        if (clamped !== null && target < range.min) {
          setZoomNotice(`This lens minimum zoom is ${range.min}×. Use Lens selector if an ultrawide lens is available.`);
        }
        return { applied: clamped !== null };
      }

      setZoomNotice('Hardware 0.6× zoom is not exposed by this browser/camera.');
      return { applied: false };
    },
    [activeDeviceId, applyZoomConstraint, startStream, zoomSupported]
  );

  const toggleTorch = useCallback(async (enabled: boolean): Promise<boolean> => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return false;
    try {
      await track.applyConstraints({
        advanced: [{ torch: enabled } as MediaTrackConstraintSet],
      });
      setTorchEnabled(enabled);
      return true;
    } catch {
      return false;
    }
  }, []);

  const setAudioTrackEnabled = useCallback((enabled: boolean) => {
    const tracks = streamRef.current?.getAudioTracks() ?? [];
    tracks.forEach((t) => {
      t.enabled = enabled;
    });
  }, []);

  // Re-acquire wake lock when page becomes visible again
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && streamRef.current) {
        void requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [requestWakeLock]);

  useEffect(() => {
    return () => {
      stopStream();
    };
  }, [stopStream]);

  return {
    stream,
    streamRef,
    isStarting,
    error,
    setError,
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
  };
}
