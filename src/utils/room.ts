import type { CapturedSnapshot, RecentRoom } from '../types';

const PEER_PREFIX = 'camlink-wifi-cctv-';
const RECENT_KEY = 'camlink_recent_rooms_v1';
const SNAPSHOTS_KEY = 'camlink_snapshots_v1';
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CHARS[bytes[i] % ROOM_CHARS.length];
  }
  return code;
}

export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function roomCodeToPeerId(code: string): string {
  return `${PEER_PREFIX}${normalizeRoomCode(code)}`;
}

export function buildWatchUrl(code: string): string {
  const clean = normalizeRoomCode(code);
  const host = window.location.hostname;
  // Inside Capacitor APK (https://localhost) return plain code so any device can scan & connect directly
  if (!host || host === 'localhost' || host === '127.0.0.1') {
    return clean;
  }
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('watch', clean);
  return url.toString();
}

export function extractWatchCodeFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('watch');
    if (raw) {
      const normalized = normalizeRoomCode(raw);
      return normalized.length === 6 ? normalized : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function extractCodeFromScan(text: string): string | null {
  const trimmed = text.trim();
  try {
    const url = new URL(trimmed);
    const watchParam = url.searchParams.get('watch');
    if (watchParam) {
      const clean = normalizeRoomCode(watchParam);
      if (clean.length === 6) return clean;
    }
  } catch {
    // Plain code rather than URL
  }
  const clean = normalizeRoomCode(trimmed);
  return clean.length === 6 ? clean : null;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to textarea copy
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function loadRecentRooms(): RecentRoom[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function saveRecentRoom(code: string, label: string): RecentRoom[] {
  const clean = normalizeRoomCode(code);
  if (clean.length !== 6) return loadRecentRooms();
  const existing = loadRecentRooms().filter((r) => r.code !== clean);
  const next: RecentRoom[] = [
    { code: clean, label: label.trim() || `Camera ${clean.slice(0, 3)}`, lastConnectedAt: new Date().toISOString() },
    ...existing,
  ].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage quota full or unavailable
  }
  return next;
}

export function removeRecentRoom(code: string): RecentRoom[] {
  const next = loadRecentRooms().filter((r) => r.code !== normalizeRoomCode(code));
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadSnapshots(): CapturedSnapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 24) : [];
  } catch {
    return [];
  }
}

export function persistSnapshots(items: CapturedSnapshot[]): void {
  // Keep latest 18 to stay safely inside browser localStorage quota
  const bounded = items.slice(0, 18);
  try {
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(bounded));
  } catch {
    // If full, drop older snapshots progressively
    try {
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(bounded.slice(0, 6)));
    } catch {
      // Ignore quota errors
    }
  }
}

export function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};
