import type { StreamStats } from '../types';

export interface StatsTracker {
  lastBytes: number;
  lastTimestamp: number;
}

export function createStatsTracker(): StatsTracker {
  return { lastBytes: 0, lastTimestamp: 0 };
}

export async function readInboundVideoStats(
  pc: RTCPeerConnection,
  tracker: StatsTracker
): Promise<StreamStats> {
  const stats = await pc.getStats();
  let width = 0;
  let height = 0;
  let fps = 0;
  let bytesReceived = 0;
  let timestamp = 0;
  let rttMs: number | null = null;
  let connectionType: StreamStats['connectionType'] = 'unknown';

  const localCandidates = new Map<string, string>();
  const remoteCandidates = new Map<string, string>();
  let selectedLocalId = '';
  let selectedRemoteId = '';

  stats.forEach((report) => {
    if (report.type === 'inbound-rtp' && report.kind === 'video') {
      width = report.frameWidth || width;
      height = report.frameHeight || height;
      fps = Math.round(report.framesPerSecond || 0);
      bytesReceived = report.bytesReceived || 0;
      timestamp = report.timestamp || Date.now();
    }
    if (report.type === 'local-candidate' && report.id) {
      localCandidates.set(report.id, report.candidateType || 'unknown');
    }
    if (report.type === 'remote-candidate' && report.id) {
      remoteCandidates.set(report.id, report.candidateType || 'unknown');
    }
    if (report.type === 'candidate-pair' && report.state === 'succeeded' && (report.nominated || report.selected)) {
      if (typeof report.currentRoundTripTime === 'number') {
        rttMs = Math.round(report.currentRoundTripTime * 1000);
      }
      selectedLocalId = report.localCandidateId || '';
      selectedRemoteId = report.remoteCandidateId || '';
    }
  });

  if (selectedLocalId || selectedRemoteId) {
    const localType = localCandidates.get(selectedLocalId);
    const remoteType = remoteCandidates.get(selectedRemoteId);
    if (localType === 'relay' || remoteType === 'relay') {
      connectionType = 'relay';
    } else if (localType === 'host' && remoteType === 'host') {
      connectionType = 'lan';
    } else if (localType || remoteType) {
      connectionType = 'stun';
    }
  }

  let bitrateKbps = 0;
  if (tracker.lastTimestamp > 0 && timestamp > tracker.lastTimestamp && bytesReceived >= tracker.lastBytes) {
    const dtSec = (timestamp - tracker.lastTimestamp) / 1000;
    const dBytes = bytesReceived - tracker.lastBytes;
    bitrateKbps = Math.round((dBytes * 8) / dtSec / 1000);
  }
  tracker.lastBytes = bytesReceived;
  tracker.lastTimestamp = timestamp;

  return { width, height, fps, bitrateKbps, rttMs, connectionType };
}
