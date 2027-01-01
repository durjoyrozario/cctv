import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, X } from 'lucide-react';
import { extractCodeFromScan } from '../utils/room';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScanCode: (code: string) => void;
}

export function QrScannerModal({ open, onClose, onScanCode }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    let rafId = 0;
    let mediaStream: MediaStream | null = null;

    async function start() {
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera access requires HTTPS or localhost.');
        return;
      }
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = mediaStream;
          await video.play();
        }

        const tick = () => {
          if (!active) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState >= 2 && v.videoWidth > 0) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imageData = ctx.getImageData(0, 0, c.width, c.height);
              const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (decoded?.data) {
                const code = extractCodeFromScan(decoded.data);
                if (code) {
                  active = false;
                  mediaStream?.getTracks().forEach((t) => t.stop());
                  onScanCode(code);
                  onClose();
                  return;
                }
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to open camera for QR scanning.');
      }
    }

    void start();

    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      mediaStream?.getTracks().forEach((t) => t.stop());
    };
  }, [open, onClose, onScanCode]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Scan camera QR code"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#222938] bg-[#131720]">
        <div className="flex items-center justify-between border-b border-[#222938] px-5 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Camera className="h-4 w-4 text-blue-400" />
            <span>Scan Camera QR Code</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Close scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5">
          {error ? (
            <div className="rounded-xl border border-red-900/60 bg-red-950/40 p-4 text-sm text-red-200">
              {error}
            </div>
          ) : (
            <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-black">
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-52 w-52 rounded-2xl border-2 border-blue-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
              </div>
              <canvas ref={canvasRef} className="hidden" />
            </div>
          )}
          <p className="mt-4 text-center text-xs text-slate-400">
            Point your camera at the QR code shown on the CCTV phone screen.
          </p>
        </div>
      </div>
    </div>
  );
}
