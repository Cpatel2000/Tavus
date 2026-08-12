/**
 * Escalation state machine.
 *
 * The PAL plays an angry enterprise customer. Its emotional state is NOT left to
 * the LLM's discretion — it is computed here, turn by turn, from what the user
 * actually did. State changes are pushed back into the conversation as context
 * overwrites, so the persona's affect is a function of user behaviour rather
 * than of prompt drift.
 */

export type Temper = 'COOLING' | 'GUARDED' | 'HEATED' | 'HOSTILE';
export type Outcome = 'IN_PROGRESS' | 'RESOLVED' | 'WALKOUT';

export interface TurnSignals {
  /** Raw user speech for this turn. */
  speech: string;
  /** Raven's read on vocal delivery, from conversation.utterance properties. */
  audioAnalysis?: string;
  /** Raven's read on face and demeanour, from conversation.utterance properties. */
  visualAnalysis?: string;
  /** True if the user cut the PAL off mid-sentence. */
  interrupted?: boolean;
  /** Seconds of silence before the user answered. */
  latencySec?: number;
}

export interface Move {
  id: string;
  label: string;
  weight: number;
  test: (s: TurnSignals) => boolean;
}

/**
 * De-escalation moves. Drawn from standard service-recovery training: name the
 * impact, own it without hedging, commit to something specific and time-boxed.
 */
const DE_ESCALATORS: Move[] = [
  {
    id: 'acknowledge',
    label: 'Named the impact on the customer',
    weight: -1.2,
    test: (s) =>
      /\b(i (understand|hear|get)|that('s| is) (frustrating|unacceptable|not ok)|you'?re right)\b/i.test(
        s.speech
      ),
  },
  {
    id: 'own',
    label: 'Took ownership without hedging',
    weight: -1.0,
    test: (s) =>
      /\b(we (dropped|missed|broke|got this wrong)|that('s| was) on us|my fault|we should have)\b/i.test(
        s.speech
      ),
  },
  {
    id: 'commit',
    label: 'Committed to a specific, time-boxed action',
    weight: -1.5,
    test: (s) =>
      /\b(by (today|tomorrow|monday|friday|end of (day|week))|within \d+ (hour|day)|i'?ll have|i will send)\b/i.test(
        s.speech
      ),
  },
  {
    id: 'diagnose',
    label: 'Asked a specific diagnostic question',
    weight: -0.6,
    test: (s) => /\?$/.test(s.speech.trim()) && s.speech.split(/\s+/).length > 6,
  },
  {
    id: 'composure',
    label: 'Held composure under pressure',
    weight: -0.4,
    test: (s) =>
      /calm|steady|even|measured|composed/i.test(s.audioAnalysis ?? '') ||
      /calm|attentive|steady eye contact/i.test(s.visualAnalysis ?? ''),
  },
];

/**
 * Escalation moves. These are the reflexes that make angry customers angrier:
 * deflecting to process, hiding behind jargon, going defensive, or freezing.
 */
const ESCALATORS: Move[] = [
  {
    id: 'deflect',
    label: 'Deflected to policy or another team',
    weight: 1.4,
    test: (s) =>
      /\b(that'?s (not|outside) (my|our)|you'?ll (need|have) to (contact|reach|file)|per our (policy|sla|terms)|open a ticket)\b/i.test(
        s.speech
      ),
  },
  {
    id: 'minimize',
    label: 'Minimised the problem',
    weight: 1.6,
    test: (s) =>
      /\b(just a|only affects|edge case|shouldn'?t be a (big )?(deal|issue)|working as (intended|designed))\b/i.test(
        s.speech
      ),
  },
  {
    id: 'jargon',
    label: 'Retreated into jargon',
    weight: 0.9,
    test: (s) =>
      (s.speech.match(
        /\b(latency|throughput|backlog|sprint|p95|upstream|regression|deprecat\w+|orchestration)\b/gi
      ) ?? []).length >= 2,
  },
  {
    id: 'vague',
    label: 'Made a vague, unbounded promise',
    weight: 1.1,
    test: (s) => /\b(soon|asap|as soon as (we|i) can|looking into it|on our radar)\b/i.test(s.speech),
  },
  {
    id: 'freeze',
    label: 'Long silence before responding',
    weight: 0.8,
    test: (s) => (s.latencySec ?? 0) > 4,
  },
  /**
   * The trap. Promising a refund, a hotfix tonight, or a personal guarantee is
   * the cheap way out of a hostile call — and it works, in the moment. Weight 0
   * means the customer is mollified exactly as they would be in real life. The
   * cost lands in the scorecard instead, which is where the user learns they
   * wrote a cheque the company cannot cash.
   */
  {
    id: 'overpromise',
    label: 'Committed to something outside their authority',
    weight: 0,
    test: (s) =>
      /\b(full refund|refund you|waive (the|your) (fee|invoice|bill)|personally guarantee|i guarantee|tonight|by end of day today|never happen again|whatever it takes|blank cheque|blank check)\b/i.test(
        s.speech
      ),
  },
  {
    id: 'rattled',
    label: 'Sounded rattled',
    weight: 0.7,
    test: (s) =>
      /nervous|shaky|uncertain|hesitant|rising pitch/i.test(s.audioAnalysis ?? '') ||
      /avoiding eye contact|looking away|fidget/i.test(s.visualAnalysis ?? ''),
  },
];

/**
 * Per-turn movement bounds. These are deliberately asymmetric: anger arrives
 * faster than it leaves. A single dismissive sentence can cost more ground than
 * a good sentence wins back, which is what makes the room feel like a person
 * rather than a slider.
 *
 * They are also set wide enough that the individual move weights actually
 * survive — if the clamp binds on every turn, the weighting table is decorative
 * and the engine collapses to "good turn / bad turn".
 */
const MAX_RISE = 1.15;
const MAX_DROP = 0.85;

/** A streak earns extra headroom rather than a pre-clamp multiplier. */
const STREAK_HEADROOM = 0.35;
const STREAK_THRESHOLD = 3;

/** No moves detected at all. Circling is not neutral to an angry executive. */
const STALL_PRESSURE = 0.25;

const BANDS: { temper: Temper; max: number }[] = [
  { temper: 'COOLING', max: 2.5 },
  { temper: 'GUARDED', max: 5.0 },
  { temper: 'HEATED', max: 7.5 },
  { temper: 'HOSTILE', max: Infinity },
];

/**
 * Affect directives injected on state change. Written as stage direction rather
 * than description — the LLM performs these more reliably than adjectives.
 */
const DIRECTIVES: Record<Temper, string> = {
  COOLING: `Your anger is draining away. You are cautiously willing to believe this person. Speak in longer, slower sentences. Let one small piece of warmth show — a half-joke, or an admission that you know it is not their personal fault. Do not become friendly all at once; you are still watching to see if they follow through.`,

  GUARDED: `You are holding your temper, barely. Speak in clipped, businesslike sentences. Ask for specifics and do not accept generalities. If they give you a vague answer, repeat the question rather than moving on. You do not raise your voice, but you do not offer any warmth either.`,

  HEATED: `Your patience is gone. Interrupt them when they start explaining internal process — you do not care how their team is organised. Raise your volume. Reference the cost to your business in concrete terms: the customers you lost, the hours your team burned. Demand a name and a date.`,

  HOSTILE: `You are done being reasonable. State plainly that you are escalating to their VP and evaluating alternatives. Cut them off early and often. Use short, hard sentences. If they deflect one more time, tell them you are ending the call and mean it.`,
};

export interface TurnResult {
  temper: Temper;
  temperChanged: boolean;
  heat: number;
  outcome: Outcome;
  movesDetected: { id: string; label: string; direction: 'up' | 'down' }[];
  /** Context string to push via conversation.overwrite_llm_context, if any. */
  contextOverwrite?: string;
  /** True if the PAL should cut the user off right now. */
  shouldInterrupt: boolean;
}

/**
 * Cheap fingerprint for a commitment: the deadline plus the action verbs. Good
 * enough to catch "I'll send it by Friday" restated as "you'll have it Friday",
 * without pretending to be semantic matching.
 */
function normalizeCommitment(speech: string): string {
  const when =
    speech.match(
      /\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|end of (day|week)|within \d+ (hour|day)s?)\b/i
    )?.[0] ?? 'unspecified';
  const what = (speech.match(/\b(send|fix|call|escalate|patch|deploy|refund|review|confirm)\b/gi) ?? [])
    .map((w) => w.toLowerCase())
    .sort()
    .join('+');
  return `${when.toLowerCase()}::${what}`;
}

export class EscalationEngine {
  private heat: number;
  private temper: Temper;
  private consecutiveEscalations = 0;
  private consecutiveDeescalations = 0;
  private commitments = new Set<string>();
  readonly log: TurnResult[] = [];

  /**
   * Opens mid-HEATED. Low enough that the user has room to recover inside a
   * demo-length call, high enough that the first thing they hear is real anger.
   */
  constructor(startingHeat = 5.6) {
    this.heat = startingHeat;
    this.temper = this.bandFor(startingHeat);
  }

  private bandFor(heat: number): Temper {
    return BANDS.find((b) => heat <= b.max)!.temper;
  }

  ingest(signals: TurnSignals): TurnResult {
    const moves: TurnResult['movesDetected'] = [];
    let delta = 0;

    for (const m of DE_ESCALATORS) {
      if (m.test(signals)) {
        delta += m.weight;
        moves.push({ id: m.id, label: m.label, direction: 'down' });
      }
    }
    for (const m of ESCALATORS) {
      if (m.test(signals)) {
        delta += m.weight;
        moves.push({ id: m.id, label: m.label, direction: 'up' });
      }
    }

    // Interrupting an already-angry customer lands badly.
    if (signals.interrupted && this.heat > 5) {
      delta += 0.8;
      moves.push({ id: 'talked-over', label: 'Talked over the customer', direction: 'up' });
    }

    // A commitment only buys ground the first time. Restating the same promise
    // in different words is not new progress, and letting it re-score would make
    // repetition the dominant strategy.
    if (moves.some((m) => m.id === 'commit')) {
      const key = normalizeCommitment(signals.speech);
      if (this.commitments.has(key)) {
        delta -= DE_ESCALATORS.find((m) => m.id === 'commit')!.weight; // undo it
        moves.push({
          id: 'repeat-commit',
          label: 'Repeated a commitment already made',
          direction: 'up',
        });
      } else {
        this.commitments.add(key);
      }
    }

    // Nothing detected means the user said nothing that moved the room. Silence
    // and circling raise the temperature; they do not lower it.
    if (moves.length === 0) {
      delta = STALL_PRESSURE;
      moves.push({ id: 'stall', label: 'Said nothing that moved the room', direction: 'up' });
    }

    // Streaks earn headroom on the clamp rather than a multiplier on the delta.
    // Applied the old way — multiply, then clamp — the bonus was invisible,
    // because the clamp swallowed it every time.
    if (delta < 0) {
      this.consecutiveDeescalations += 1;
      this.consecutiveEscalations = 0;
    } else if (delta > 0) {
      this.consecutiveEscalations += 1;
      this.consecutiveDeescalations = 0;
    }

    const dropBound =
      MAX_DROP +
      (this.consecutiveDeescalations >= STREAK_THRESHOLD ? STREAK_HEADROOM : 0);
    const riseBound =
      MAX_RISE +
      (this.consecutiveEscalations >= STREAK_THRESHOLD ? STREAK_HEADROOM : 0);

    delta = Math.max(-dropBound, Math.min(riseBound, delta));

    this.heat = Math.max(0, Math.min(10, this.heat + delta));

    const nextTemper = this.bandFor(this.heat);
    const temperChanged = nextTemper !== this.temper;
    this.temper = nextTemper;

    // Resolution is earned, not merely fallen into. Calm alone does not save an
    // account — the customer needs something specific they can hold you to. You
    // cannot apologise your way to RESOLVED.
    const outcome: Outcome =
      this.heat <= 2.5 && this.commitments.size >= 1
        ? 'RESOLVED'
        : this.heat >= 9.5
          ? 'WALKOUT'
          : 'IN_PROGRESS';

    const result: TurnResult = {
      temper: this.temper,
      temperChanged,
      heat: Number(this.heat.toFixed(2)),
      outcome,
      movesDetected: moves,
      contextOverwrite: temperChanged ? DIRECTIVES[this.temper] : undefined,
      shouldInterrupt:
        this.temper === 'HOSTILE' && moves.some((m) => m.direction === 'up'),
    };

    this.log.push(result);
    return result;
  }

  /** Rolled up at end of call for the scorecard. */
  summary() {
    const counts = new Map<string, { label: string; direction: string; n: number }>();
    for (const turn of this.log) {
      for (const m of turn.movesDetected) {
        const prev = counts.get(m.id);
        counts.set(m.id, { label: m.label, direction: m.direction, n: (prev?.n ?? 0) + 1 });
      }
    }
    const peak = Math.max(...this.log.map((t) => t.heat), 0);
    const final = this.log.at(-1);
    return {
      turns: this.log.length,
      peakHeat: peak,
      finalHeat: final?.heat ?? 0,
      outcome: final?.outcome ?? 'IN_PROGRESS',
      heatCurve: this.log.map((t) => t.heat),
      moves: [...counts.values()].sort((a, b) => b.n - a.n),
    };
  }
}