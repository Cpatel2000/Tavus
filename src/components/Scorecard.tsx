import type { EscalationEngine, Outcome, TurnResult } from '../escalation';
import { Sparkline } from './Sparkline';

type Summary = ReturnType<EscalationEngine['summary']>;

export interface Turn {
  result: TurnResult;
  speech: string;
}

const INK = {
  primary: '#ffffff',
  secondary: '#c3c2b7',
  muted: '#898781',
  gridline: '#2c2c2a',
  surface: '#1a1a19',
  good: '#0ca30c',
} as const;

const DELTA_BAD = '#e66767';

const OUTCOME_COLOR: Record<Outcome, string> = {
  RESOLVED: '#0ca30c',
  IN_PROGRESS: '#fab219',
  WALKOUT: '#d03b3b',
};

const OUTCOME_LABEL: Record<Outcome, string> = {
  RESOLVED: 'Resolved',
  IN_PROGRESS: 'In progress (call ended early)',
  WALKOUT: 'Walkout',
};

/** One coaching line per escalating move id — see escalation.ts's ESCALATORS. */
const COACHING: Record<string, string> = {
  deflect: "Stop routing him to another team — he has a relationship with you, not your org chart.",
  minimize: "Don't minimize the problem — he's already decided it's serious, and disagreeing costs you ground fast.",
  jargon: 'Drop the internal jargon — translate it into what it cost him, not how your systems work.',
  vague: "Trade vague reassurance for a specific owner and a specific date — \"soon\" reads as nothing.",
  freeze: "Don't let silence stretch — even a short acknowledgment beats a long pause while you think.",
  overpromise: 'Stop promising things outside your authority — it buys calm in the moment and costs you at review.',
  rattled: 'Steady your delivery — sounding uncertain reads as losing control of the room, not just the topic.',
  'talked-over': 'Let him finish before you respond — talking over an angry customer escalates faster than anything you say.',
  'repeat-commit': "Restating the same promise isn't new progress — bring something new or hold until you have it.",
  stall: 'Silence and hedging read as circling — say something concrete, even if it is small.',
};

interface ScorecardProps {
  summary: Summary;
  turns: Turn[];
}

export function Scorecard({ summary, turns }: ScorecardProps) {
  const helped = summary.moves.filter((m) => m.direction === 'down');
  const hurt = summary.moves.filter((m) => m.direction === 'up');
  const overpromises = turns
    .filter((t) => t.result.movesDetected.some((m) => m.id === 'overpromise'))
    .map((t) => t.speech);

  // summary.moves has no move id (only label/direction/n), so the most
  // frequent escalating move is derived straight from the turn log instead,
  // where each move still carries its id.
  const escalatingCounts = new Map<string, { label: string; n: number }>();
  for (const t of turns) {
    for (const m of t.result.movesDetected) {
      if (m.direction !== 'up') continue;
      const prev = escalatingCounts.get(m.id);
      escalatingCounts.set(m.id, { label: m.label, n: (prev?.n ?? 0) + 1 });
    }
  }
  const topEscalator = [...escalatingCounts.entries()].sort((a, b) => b[1].n - a[1].n)[0];
  const coachingLine = topEscalator
    ? (COACHING[topEscalator[0]] ??
        `Watch for "${topEscalator[1].label.toLowerCase()}" — it showed up ${topEscalator[1].n} time${topEscalator[1].n > 1 ? 's' : ''}.`)
    : 'Clean call — no recurring escalating move to flag.';

  return (
    <div
      style={{
        width: 640,
        maxWidth: '100%',
        background: INK.surface,
        borderRadius: 12,
        padding: 28,
        color: INK.primary,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
        <div>
          <div style={{ fontSize: 13, color: INK.muted, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 600 }}>
            Outcome
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, color: OUTCOME_COLOR[summary.outcome], lineHeight: 1.15, marginTop: 2 }}>
            {OUTCOME_LABEL[summary.outcome]}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 24, flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: 12, color: INK.muted, textTransform: 'uppercase', letterSpacing: 1 }}>Peak</div>
            <div style={{ fontSize: 30, fontWeight: 700 }}>{summary.peakHeat.toFixed(2)}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: INK.muted, textTransform: 'uppercase', letterSpacing: 1 }}>Final</div>
            <div style={{ fontSize: 30, fontWeight: 700 }}>{summary.finalHeat.toFixed(2)}</div>
          </div>
        </div>
      </div>

      <div style={{ marginTop: 20 }}>
        <Sparkline
          values={summary.heatCurve}
          width={584}
          height={80}
          lineColor={INK.secondary}
          accentColor={OUTCOME_COLOR[summary.outcome]}
          gridColor={INK.gridline}
          surfaceColor={INK.surface}
          emptyLabel="No turns recorded"
        />
      </div>

      <div style={{ display: 'flex', gap: 24, marginTop: 22 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, color: INK.muted, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 600, marginBottom: 8 }}>
            Helped
          </div>
          {helped.length ? (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {helped.map((m) => (
                <li key={m.label} style={{ display: 'flex', gap: 8, fontSize: 15 }}>
                  <span style={{ color: INK.good, fontWeight: 700 }}>{m.n}×</span>
                  <span style={{ color: INK.secondary }}>{m.label}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div style={{ color: INK.muted, fontSize: 14 }}>None</div>
          )}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, color: INK.muted, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 600, marginBottom: 8 }}>
            Hurt
          </div>
          {hurt.length ? (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {hurt.map((m) => (
                <li key={m.label} style={{ display: 'flex', gap: 8, fontSize: 15 }}>
                  <span style={{ color: DELTA_BAD, fontWeight: 700 }}>{m.n}×</span>
                  <span style={{ color: INK.secondary }}>{m.label}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div style={{ color: INK.muted, fontSize: 14 }}>None</div>
          )}
        </div>
      </div>

      {overpromises.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <div style={{ fontSize: 13, color: '#fab219', letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 600, marginBottom: 8 }}>
            Overpromised
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {overpromises.map((speech, i) => (
              <li key={i} style={{ fontSize: 15, color: INK.secondary, fontStyle: 'italic' }}>
                "{speech}"
              </li>
            ))}
          </ul>
        </div>
      )}

      <div
        style={{
          marginTop: 22,
          padding: '14px 16px',
          borderRadius: 10,
          background: 'rgba(255, 255, 255, 0.05)',
          borderLeft: `3px solid ${OUTCOME_COLOR[summary.outcome]}`,
        }}
      >
        <div style={{ fontSize: 12, color: INK.muted, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 600, marginBottom: 6 }}>
          Coaching
        </div>
        <div style={{ fontSize: 16, color: INK.primary, lineHeight: 1.4 }}>{coachingLine}</div>
      </div>
    </div>
  );
}
