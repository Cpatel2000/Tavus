import { useCallback, useRef, useState } from 'react';
import DailyIframe, { type DailyEventObjectAppMessage, type DailyEventObjectTrack } from '@daily-co/daily-js';
import { EscalationEngine } from './escalation';
import { attachBridge } from './conversationBridge';
import { EscalationHUD } from './components/EscalationHUD';
import { Scorecard, type Turn } from './components/Scorecard';

type CallStatus = 'idle' | 'connecting' | 'joined' | 'error';

type DailyCall = ReturnType<typeof DailyIframe.createCallObject>;
type Summary = ReturnType<EscalationEngine['summary']>;

export default function App() {
  const [status, setStatus] = useState<CallStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [muted, setMuted] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const callRef = useRef<DailyCall | null>(null);
  const conversationIdRef = useRef<string | null>(null);
  const engineRef = useRef<EscalationEngine | null>(null);

  const startCall = useCallback(async () => {
    setStatus('connecting');
    setError(null);
    setTurns([]);
    setSummary(null);
    setMuted(false);

    try {
      const res = await fetch('/api/create-conversation', { method: 'POST' });
      if (!res.ok) {
        throw new Error(`create-conversation failed: ${res.status} ${await res.text()}`);
      }
      const { conversation_url, conversation_id } = (await res.json()) as {
        conversation_url: string;
        conversation_id: string;
      };
      conversationIdRef.current = conversation_id;

      const call = DailyIframe.createCallObject();
      callRef.current = call;

      // Every inbound Tavus event, unfiltered — for verifying the bridge's
      // assumptions about `properties` against what the API actually sends.
      call.on('app-message', (ev?: DailyEventObjectAppMessage) => {
        console.log('[tavus event]', ev?.data);
      });

      call.on('track-started', (ev?: DailyEventObjectTrack) => {
        if (!ev || ev.participant?.local) return;
        if (ev.track.kind === 'video' && videoRef.current) {
          videoRef.current.srcObject = new MediaStream([ev.track]);
        }
        // createCallObject() is headless — unlike createFrame(), it does not
        // attach remote audio for you. Without this, Marcus renders silently.
        if (ev.track.kind === 'audio' && audioRef.current) {
          audioRef.current.srcObject = new MediaStream([ev.track]);
          audioRef.current.play?.().catch((err) => console.warn('audio autoplay blocked', err));
        }
      });

      call.on('track-stopped', (ev?: DailyEventObjectTrack) => {
        if (!ev || ev.participant?.local) return;
        if (ev.track.kind === 'audio' && audioRef.current?.srcObject instanceof MediaStream) {
          const attached = audioRef.current.srcObject;
          if (attached.getTracks().some((t) => t.id === ev.track.id)) {
            audioRef.current.srcObject = null;
          }
        }
      });

      const engine = new EscalationEngine();
      engineRef.current = engine;
      attachBridge({
        call,
        conversationId: conversation_id,
        engine,
        onTurn: (result, speech) => {
          console.log('[turn]', speech, result);
          setTurns((prev) => [...prev, { result, speech }]);
        },
      });

      await call.join({ url: conversation_url, startVideoOff: false, startAudioOff: false });
      setStatus('joined');
    } catch (err) {
      console.error(err);
      setError((err as Error).message);
      setStatus('error');
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      // setLocalAudio only stops the track sent to Tavus/Marcus — it has no
      // effect on the OS-level mic capture a screen recorder uses, so
      // narration to the viewer keeps working while muted.
      callRef.current?.setLocalAudio(!next);
      return next;
    });
  }, []);

  const endCall = useCallback(async () => {
    const conversationId = conversationIdRef.current;
    setSummary(engineRef.current?.summary() ?? null);
    try {
      if (conversationId) {
        await fetch('/api/end-conversation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conversation_id: conversationId }),
        });
      }
    } catch (err) {
      // Demo-safety button: local leave must still happen even if the
      // server-side end call fails.
      console.error('end-conversation failed', err);
    } finally {
      await callRef.current?.leave();
      callRef.current?.destroy();
      callRef.current = null;
      conversationIdRef.current = null;
      engineRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      if (audioRef.current) audioRef.current.srcObject = null;
      setStatus('idle');
    }
  }, []);

  return (
    <div
      style={{
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        padding: 24,
        color: '#ffffff',
        background: '#1a1a19',
        minHeight: '100vh',
      }}
    >
      <h1>Hardline</h1>

      <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 16 }}>
        {status !== 'joined' && status !== 'connecting' && (
          <button onClick={startCall} style={{ fontSize: 18, padding: '10px 20px' }}>
            Start call
          </button>
        )}
        {status === 'connecting' && (
          <button disabled style={{ fontSize: 18, padding: '10px 20px' }}>
            Connecting…
          </button>
        )}
        {(status === 'joined' || status === 'connecting') && (
          <button
            onClick={toggleMute}
            style={{
              fontSize: 18,
              padding: '10px 20px',
              background: muted ? 'rgba(208, 59, 59, 0.15)' : '#2a2a28',
              color: muted ? '#ff6b6b' : '#ffffff',
              border: muted ? '2px solid #d03b3b' : '2px solid transparent',
              borderRadius: 8,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {muted ? 'Unmute' : "Mute (Marcus can't hear)"}
          </button>
        )}

        {(status === 'joined' || status === 'connecting') && (
          <button
            onClick={endCall}
            style={{
              fontSize: 18,
              padding: '10px 20px',
              background: '#d03b3b',
              color: '#ffffff',
              border: 'none',
              borderRadius: 8,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            End call
          </button>
        )}
      </div>

      {error && <p style={{ color: '#ff6b6b' }}>{error}</p>}

      <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
        {summary ? (
          <Scorecard summary={summary} turns={turns} />
        ) : (
          <div>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              style={{ width: 640, maxWidth: '100%', background: '#000', borderRadius: 12 }}
            />
            <audio ref={audioRef} autoPlay />
          </div>
        )}
        <EscalationHUD turns={turns.map((t) => t.result)} />
      </div>
    </div>
  );
}
