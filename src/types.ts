export type AppRoute = 'overview' | 'camera' | 'viewer' | 'snapshots' | 'guide';

export type Language = 'en' | 'bn';

export type ResolutionPreset = '480p' | '720p' | '1080p';

export type FacingMode = 'environment' | 'user';

export interface CameraSettings {
  label: string;
  resolution: ResolutionPreset;
  facingMode: FacingMode;
  audioEnabled: boolean;
  mirror: boolean;
  torchEnabled: boolean;
  motionEnabled: boolean;
  motionSensitivity: number; // 1 (low) to 10 (high)
}

export interface StreamStats {
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  rttMs: number | null;
  connectionType: 'lan' | 'stun' | 'relay' | 'unknown';
}

export interface CapturedSnapshot {
  id: string;
  roomCode: string;
  label: string;
  dataUrl: string;
  capturedAt: string;
  source: 'manual' | 'motion' | 'remote';
  width: number;
  height: number;
}

export interface RecentRoom {
  code: string;
  label: string;
  lastConnectedAt: string;
}

export type RemoteCommand =
  | { type: 'switch_camera' }
  | { type: 'toggle_audio'; enabled: boolean }
  | { type: 'toggle_torch'; enabled: boolean }
  | { type: 'toggle_motion'; enabled: boolean }
  | { type: 'set_zoom'; zoom: number }
  | { type: 'request_snapshot' }
  | { type: 'ping'; sentAt: number };

export type CameraEvent =
  | {
      type: 'state';
      state: {
        facingMode: FacingMode;
        audioEnabled: boolean;
        torchEnabled: boolean;
        torchSupported: boolean;
        motionEnabled: boolean;
        label: string;
        resolution: ResolutionPreset;
        zoom?: number;
        zoomMin?: number;
        zoomMax?: number;
        zoomSupported?: boolean;
      };
    }
  | { type: 'motion'; timestamp: string; level: number }
  | { type: 'snapshot'; dataUrl: string; width: number; height: number; capturedAt: string }
  | { type: 'pong'; sentAt: number };

export interface ViewerSlot {
  id: string;
  roomCode: string;
  label: string;
}
