declare global {
  interface Window {
    CamLinkNative?: {
      setOrientation?: (mode: 'landscape' | 'portrait' | 'auto') => void;
    };
  }
}

export async function lockScreenOrientation(mode: 'landscape' | 'portrait'): Promise<boolean> {
  // 1. Native Android APK bridge (works even if phone Auto-Rotate is OFF)
  try {
    if (window.CamLinkNative?.setOrientation) {
      window.CamLinkNative.setOrientation(mode);
      return true;
    }
  } catch {
    // Fall through to Web Screen Orientation API
  }

  // 2. Standard Browser Screen Orientation API
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orientation?.lock) {
      await orientation.lock(mode);
      return true;
    }
  } catch {
    // Unsupported (e.g. desktop / iOS Safari)
  }

  return false;
}

export function unlockScreenOrientation(): void {
  try {
    if (window.CamLinkNative?.setOrientation) {
      window.CamLinkNative.setOrientation('auto');
      return;
    }
  } catch {
    // Fall through
  }

  try {
    screen.orientation?.unlock?.();
  } catch {
    // ignore
  }
}
