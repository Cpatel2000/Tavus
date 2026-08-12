import type { Temper, TurnResult } from '../escalation';

/**
 * Status palette (fixed, validated against a #1a1a19 dark surface) mapped
 * onto the four tempers by severity: COOLING→good, HOSTILE→critical.
 */
const TEMPER_COLOR: Record<Temper, string> = {
  COOLING: '#0ca30c',
  GUARDED: '#fab219',
  HEATED: '#ec835a',
  HOSTILE: '#d03b3b',
};

const TEMPER_TRACK: Record<Temper, string> = {
  COOLING: 'rgba(12, 163, 12, 0.16)',
  GUARDED: 'rgba(250, 178, 25, 0.16)',
  HEATED: 'rgba(236, 131, 90, 0.16)',
  HOSTILE: 'rgba(208, 59, 59, 0.16)',
};

const INK = {
  primary: '#ffffff',
  secondary: '#c3c2b7',
  muted: '#898781',
  gridline: '#2c2c2a',
  surface: '#1a1a19',
  good: '#0ca30c',
} as const;

const DELTA_BAD = '#e66767';
const WARNING = '#fab219';

interface EscalationHUDProps {
  turns: TurnResult[];
}

export function EscalationHUD({ turns }: EscalationHUDProps) {
  const latest = turns.at(-1) ?? null;
  const heat = latest?.heat ?? 0;
  const temper = latest?.temper ?? null;
  const color = temper ? TEMPER_COLOR[temper] : INK.muted;
  const track = temper ? TEMPER_TRACK[temper] : 'rgba(255, 255, 255, 0.08)';
  const overpromised = latest?.movesDetected.some((m) => m.id === 'overpromise') ?? false;
  const fillPct = Math.max(0, Math.min(100, (heat / 10) * 100));

  return (
    <div
      style={{
        width: 340,
        flexShrink: 0,
        background: INK.surface,
        borderRadius: 16,
        padding: 24,
        color: INK.primary,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
      }}
    >
      <div style={{ fontSize: 14, color: INK.muted, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 600 }}>
        Temper
      </div>
      <div style={{ fontSize: 42, fontWeight: 700, color, lineHeight: 1.15, marginTop: 2 }}>
        {temper ?? 'Awaiting first turn'}
      </div>

      <div style={{ marginTop: 20, display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 64, fontWeight: 700, color: INK.primary }}>{heat.toFixed(2)}</span>
        <span style={{ fontSize: 24, color: INK.muted, fontWeight: 600 }}>/ 10</span>
      </div>

      <div
        style={{
          marginTop: 14,
          height: 40,
          borderRadius: 20,
          background: track,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${fillPct}%`,
            height: '100%',
            borderRadius: 20,
            background: color,
            transition: 'width 0.4s ease, background-color 0.4s ease',
          }}
        />
      </div>

      {overpromised && (
        <div
          style={{
            marginTop: 18,
            padding: '12px 16px',
            borderRadius: 10,
            background: 'rgba(250, 178, 25, 0.14)',
            border: `1px solid ${WARNING}`,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span style={{ fontSize: 22 }} aria-hidden>
            ⚠
          </span>
          <span style={{ fontWeight: 700, color: WARNING, fontSize: 17, letterSpacing: 0.3 }}>
            OVERPROMISE FLAGGED
          </span>
        </div>
      )}

      <div style={{ marginTop: 24 }}>
        <div style={{ fontSize: 13, color: INK.muted, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 600, marginBottom: 10 }}>
          Last turn
        </div>
        {latest ? (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {latest.movesDetected.map((m, i) => (
              <li key={i} style={{ display: 'flex', gap: 10, fontSize: 17, alignItems: 'baseline' }}>
                <span
                  style={{
                    fontWeight: 700,
                    color: m.direction === 'up' ? DELTA_BAD : INK.good,
                    width: 16,
                    flexShrink: 0,
                  }}
                >
                  {m.direction === 'up' ? '+' : '−'}
                </span>
                <span style={{ color: INK.secondary }}>{m.label}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div style={{ color: INK.muted, fontSize: 16 }}>No turns yet.</div>
        )}
      </div>

      <div style={{ marginTop: 24 }}>
        <div style={{ fontSize: 13, color: INK.muted, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 600, marginBottom: 10 }}>
          Heat over time
        </div>
        <Sparkline turns={turns} accentColor={color} />
      </div>
    </div>
  );
}

function Sparkline({ turns, accentColor }: { turns: TurnResult[]; accentColor: string }) {
  const width = 292;
  const height = 52;

  if (turns.length < 2) {
    return (
      <div style={{ height, display: 'flex', alignItems: 'center', color: INK.muted, fontSize: 14 }}>
        Not enough turns yet
      </div>
    );
  }

  const points = turns.map((t, i) => {
    const x = (i / (turns.length - 1)) * width;
    const y = height - (Math.max(0, Math.min(10, t.heat)) / 10) * height;
    return [x, y] as const;
  });
  const path = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [lastX, lastY] = points[points.length - 1];

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <line x1={0} y1={height} x2={width} y2={height} stroke={INK.gridline} strokeWidth={1} />
      <path d={path} fill="none" stroke={INK.secondary} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lastX} cy={lastY} r={5} fill={accentColor} stroke={INK.surface} strokeWidth={2} />
    </svg>
  );
}
