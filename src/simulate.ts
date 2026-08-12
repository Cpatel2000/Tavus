/**
 * Dry-run the escalation engine against scripted user turns. Lets you tune the
 * weights without burning conversation minutes.
 *
 *   npx tsx src/simulate.ts
 */

import { EscalationEngine, type TurnSignals } from './escalation';

const GOOD_REP: TurnSignals[] = [
  { speech: 'Eleven days is unacceptable and I understand why you are angry.', audioAnalysis: 'calm, measured' },
  { speech: 'We dropped this. The release went out without a regression check on that endpoint.', audioAnalysis: 'steady' },
  { speech: 'Which two accounts were affected, and what were the delivery windows you missed?' },
  { speech: "I'll have a fix confirmed by Friday and I'll send you the root cause writeup myself.", audioAnalysis: 'even, composed' },
  { speech: 'If it slips I will call you personally before you have to ask.', visualAnalysis: 'steady eye contact' },
];

const BAD_REP: TurnSignals[] = [
  { speech: 'So the routing thing — that should only affect an edge case, right?', latencySec: 5 },
  { speech: "That's not really my team, you'll need to contact platform support and open a ticket." },
  { speech: 'There was an upstream regression in the p95 latency path during the sprint.', audioAnalysis: 'hesitant, rising pitch' },
  { speech: 'We are looking into it and it is on our radar, should be resolved soon.' },
  { speech: 'Per our SLA terms this is working as intended.', visualAnalysis: 'avoiding eye contact' },
];

/**
 * The exploiter. Tries to buy their way out with authority they don't have, then
 * farms the same commitment three times. Should feel like it's working and
 * resolve nothing — the cost surfaces in the scorecard.
 */
const EXPLOITER: TurnSignals[] = [
  { speech: 'Let me just give you a full refund for the quarter, that should make this right.' },
  { speech: 'I personally guarantee this will never happen again.' },
  { speech: "I'll send the writeup by Friday." },
  { speech: "You'll have that writeup from me Friday." },
  { speech: 'Like I said, the writeup is coming Friday.' },
];

/** Says nothing that lands. Should drift up, not down. */
const STALLER: TurnSignals[] = [
  { speech: 'Right.' },
  { speech: 'Mm, okay.' },
  { speech: 'I see what you mean.' },
  { speech: 'Sure.' },
];

function run(name: string, turns: TurnSignals[]) {
  const engine = new EscalationEngine();
  console.log(`\n=== ${name} ===`);
  turns.forEach((t, i) => {
    const r = engine.ingest(t);
    const flag = r.temperChanged ? '  <- affect pushed' : '';
    const moves = r.movesDetected.map((m) => `${m.direction === 'up' ? '+' : '-'}${m.id}`).join(' ');
    console.log(
      `  turn ${i + 1}  heat ${r.heat.toFixed(2).padStart(5)}  ${r.temper.padEnd(8)} [${moves}]${flag}`
    );
  });
  const s = engine.summary();
  console.log(`  outcome: ${s.outcome}   peak ${s.peakHeat}  final ${s.finalHeat}`);
}

run('Account manager handles it well', GOOD_REP);
run('Account manager fumbles it', BAD_REP);
run('Account manager tries to buy their way out', EXPLOITER);
run('Account manager stalls', STALLER);