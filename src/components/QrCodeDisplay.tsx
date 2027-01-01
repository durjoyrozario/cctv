import { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

interface QrCodeDisplayProps {
  value: string;
  size?: number;
  className?: string;
}

export function QrCodeDisplay({ value, size = 180, className = '' }: QrCodeDisplayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;
    QRCode.toCanvas(
      canvas,
      value,
      {
        width: size,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0b0e14',
          light: '#ffffff',
        },
      },
      () => {
        // Rendered cleanly onto canvas
      }
    );
  }, [value, size]);

  return (
    <div
      className={`inline-flex items-center justify-center rounded-xl bg-white p-2 ${className}`}
      style={{ width: size + 16, height: size + 16 }}
    >
      <canvas ref={canvasRef} width={size} height={size} className="block rounded-md" aria-label={`QR code for ${value}`} />
    </div>
  );
}
