import { useRef, useState } from 'react';
import { Check, Copy, Wifi, X } from 'lucide-react';
import { copyToClipboard } from '../utils/room';
import { decodeSessionDescription, encodeSessionDescription, waitForIceGathering } from '../utils/manualSdp';

interface OfflinePairingModalProps {
  open: boolean;
  mode: 'camera' | 'viewer';
  localStream?: MediaStream | null;
  onViewerStream?: (stream: MediaStream, pc: RTCPeerConnection) => void;
  onClose: () => void;
}

export function OfflinePairingModal({
  open,
  mode,
  localStream,
  onViewerStream,
  onClose,
}: OfflinePairingModalProps) {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const [step, setStep] = useState<'idle' | 'ready' | 'connected'>('idle');
  const [offerCode, setOfferCode] = useState('');
  const [answerCode, setAnswerCode] = useState('');
  const [remoteInput, setRemoteInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  if (!open) return null;

  const handleClose = () => {
    setError(null);
    setStatus('');
    onClose();
  };

  const handleCopy = async (text: string, field: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    }
  };

  const createCameraOffer = async () => {
    if (!localStream) {
      setError('Start your camera broadcast first before creating an offline offer.');
      return;
    }
    setBusy(true);
    setError(null);
    setStatus('Gathering local WiFi network addresses...');
    try {
      pcRef.current?.close();
      const pc = new RTCPeerConnection({ iceServers: [] });
      pcRef.current = pc;
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setStep('connected');
          setStatus('Direct offline WiFi video connected.');
        } else if (pc.connectionState === 'failed') {
          setError('Connection failed. Ensure both devices are on the exact same WiFi network.');
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIceGathering(pc, 4000);
      if (!pc.localDescription) throw new Error('Failed to create offer.');
      setOfferCode(encodeSessionDescription(pc.localDescription));
      setStep('ready');
      setStatus('Step 1 done. Copy this Offer Code and paste it into the Viewer device.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create offline offer.');
    } finally {
      setBusy(false);
    }
  };

  const applyCameraAnswer = async () => {
    if (!pcRef.current || !remoteInput.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const answer = decodeSessionDescription(remoteInput);
      await pcRef.current.setRemoteDescription(answer);
      setStatus('Answer accepted. Connecting directly over local WiFi...');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Answer Code.');
    } finally {
      setBusy(false);
    }
  };

  const createViewerAnswer = async () => {
    if (!remoteInput.trim()) return;
    setBusy(true);
    setError(null);
    setStatus('Accepting Offer and preparing local WiFi Answer...');
    try {
      pcRef.current?.close();
      const pc = new RTCPeerConnection({ iceServers: [] });
      pcRef.current = pc;
      const inbound = new MediaStream();

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((t) => inbound.addTrack(t));
        if (!event.streams[0] && event.track) {
          inbound.addTrack(event.track);
        }
        onViewerStream?.(inbound, pc);
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setStep('connected');
          setStatus('Direct offline WiFi video connected.');
        } else if (pc.connectionState === 'failed') {
          setError('Connection failed. Ensure both devices are on the same WiFi.');
        }
      };

      const offer = decodeSessionDescription(remoteInput);
      await pc.setRemoteDescription(offer);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIceGathering(pc, 4000);
      if (!pc.localDescription) throw new Error('Failed to generate Answer Code.');
      setAnswerCode(encodeSessionDescription(pc.localDescription));
      setStep('ready');
      setStatus('Copy this Answer Code and paste it back into the Camera phone.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Offer Code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Offline WiFi Pairing"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#222938] bg-[#131720]">
        <div className="flex items-center justify-between border-b border-[#222938] px-5 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Wifi className="h-4 w-4 text-blue-400" />
            <span>Offline WiFi Pairing ({mode === 'camera' ? 'Camera' : 'Viewer'})</span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-sm">
          <p className="text-slate-400">
            Use this fallback when your WiFi router has no internet access. No signaling server is used — both devices exchange pairing codes directly.
          </p>

          {error && (
            <div className="rounded-xl border border-red-900/60 bg-red-950/40 p-3 text-xs text-red-200">
              {error}
            </div>
          )}

          {status && !error && (
            <div className="rounded-xl border border-slate-700 bg-slate-800/60 p-3 text-xs text-slate-200">
              {status}
            </div>
          )}

          {mode === 'camera' ? (
            <>
              <div>
                <button
                  type="button"
                  onClick={createCameraOffer}
                  disabled={busy}
                  className="min-h-[44px] w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
                >
                  {busy ? 'Generating...' : '1. Generate Offer Code'}
                </button>
              </div>

              {offerCode && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Camera Offer Code</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(offerCode, 'offer')}
                      className="inline-flex items-center gap-1.5 text-blue-400 hover:text-blue-300"
                    >
                      {copiedField === 'offer' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedField === 'offer' ? 'Copied' : 'Copy Offer'}
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={offerCode}
                    rows={3}
                    className="w-full rounded-xl border border-[#222938] bg-[#0b0e14] p-3 font-mono text-[11px] text-slate-300"
                  />
                </div>
              )}

              {offerCode && (
                <div className="space-y-2 pt-2">
                  <label className="block text-xs text-slate-400">2. Paste Answer Code from Viewer device</label>
                  <textarea
                    value={remoteInput}
                    onChange={(e) => setRemoteInput(e.target.value)}
                    rows={3}
                    placeholder="Paste Viewer Answer Code here..."
                    className="w-full rounded-xl border border-[#222938] bg-[#0b0e14] p-3 font-mono text-[11px] text-slate-100 placeholder:text-slate-600"
                  />
                  <button
                    type="button"
                    onClick={applyCameraAnswer}
                    disabled={busy || !remoteInput.trim()}
                    className="min-h-[44px] w-full rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-white disabled:opacity-50"
                  >
                    Connect Viewer
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="space-y-2">
                <label className="block text-xs text-slate-400">1. Paste Offer Code from Camera phone</label>
                <textarea
                  value={remoteInput}
                  onChange={(e) => setRemoteInput(e.target.value)}
                  rows={3}
                  placeholder="Paste Camera Offer Code here..."
                  className="w-full rounded-xl border border-[#222938] bg-[#0b0e14] p-3 font-mono text-[11px] text-slate-100 placeholder:text-slate-600"
                />
                <button
                  type="button"
                  onClick={createViewerAnswer}
                  disabled={busy || !remoteInput.trim()}
                  className="min-h-[44px] w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
                >
                  {busy ? 'Generating Answer...' : 'Generate Answer Code'}
                </button>
              </div>

              {answerCode && (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>2. Send this Answer Code back to Camera phone</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(answerCode, 'answer')}
                      className="inline-flex items-center gap-1.5 text-blue-400 hover:text-blue-300"
                    >
                      {copiedField === 'answer' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedField === 'answer' ? 'Copied' : 'Copy Answer'}
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={answerCode}
                    rows={3}
                    className="w-full rounded-xl border border-[#222938] bg-[#0b0e14] p-3 font-mono text-[11px] text-slate-300"
                  />
                </div>
              )}
            </>
          )}

          {step === 'connected' && (
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-500"
            >
              Done — View Live Stream
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
