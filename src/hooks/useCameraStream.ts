import { useCallback, useEffect, useRef, useState } from 'react';
import type { FacingMode, ResolutionPreset } from '../types';

const RESOLUTION_MAP: Record<ResolutionPreset, { width: number; height: number }> = {
  '480p': { width: 854, height: 480 },
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
};

interface UseCameraStreamOptions {
  resolution: ResolutionPreset;
  facingMode: FacingMode;
  audioEnabled: boolean;
  onError?: (message: string) => void;
}

export function useCameraStream({
  resolution,
  facingMode,
  audioEnabled,
  onError,
}: UseCameraStreamOptions) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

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

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setStream(null);
    setTorchEnabled(false);
    setTorchSupported(false);
    void releaseWakeLock();
  }, [releaseWakeLock]);

  const checkTorchSupport = useCallback((videoTrack: MediaStreamTrack | undefined) => {
    if (!videoTrack || typeof videoTrack.getCapabilities !== 'function') {
      setTorchSupported(false);
      return;
    }
    try {
      const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
      setTorchSupported(Boolean(caps.torch));
    } catch {
      setTorchSupported(false);
    }
  }, []);

  const startStream = useCallback(
    async (overrides?: { resolution?: ResolutionPreset; facingMode?: FacingMode; audioEnabled?: boolean }): Promise<MediaStream | null> => {
      const targetRes = overrides?.resolution ?? resolution;
      const targetFacing = overrides?.facingMode ?? facingMode;
      const targetAudio = overrides?.audioEnabled ?? audioEnabled;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const msg = 'Camera API requires HTTPS (like GitHub Pages) or localhost.';
        setError(msg);
        onError?.(msg);
        return null;
      }

      setIsStarting(true);
      setError(null);

      try {
        const dims = RESOLUTION_MAP[targetRes];
        const constraints: MediaStreamConstraints = {
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: dims.width },
            height: { ideal: dims.height },
          },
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
              video: constraints.video,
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
        checkTorchSupport(nextStream.getVideoTracks()[0]);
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
    [audioEnabled, checkTorchSupport, facingMode, onError, requestWakeLock, resolution]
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
    wakeLockActive,
    startStream,
    stopStream,
    toggleTorch,
    setAudioTrackEnabled,
  };
}
