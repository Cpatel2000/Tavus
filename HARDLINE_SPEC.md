# Hardline — Build Spec

A pressure simulator built on Tavus CVI. The agent plays an angry enterprise VP
whose account is on fire. The user plays the account manager who has to save it.

Tavus Customer Engineer take-home. Target build time: ~3 hours of code, ~1 hour of writeup.

---

## The core idea

Most conversational-agent demos put behavior in the prompt and hope the model
holds the line. Hardline computes the persona's emotional state **outside** the
LLM, in a deterministic state machine, and pushes the resulting context into the
live conversation.

```
user speaks
    │
    ▼
utterance event ──► tactic classifier ──► EscalationEngine ──► state change?
                                                                    │
                    perception event ─────────┘                     │
                                                                    ▼
                                          conversation.overwrite_llm_context
                                                   (+ optional interrupt)
                                                                    │
                                                                    ▼
                                                       VP behaves differently
```

The LLM generates language. The engine owns state. That separation is the thing
being demonstrated — it makes persona behavior testable, tunable, and inspectable
without touching a prompt.

**The state machine is rendered on screen.** A live HUD beside the video shows the
current temperature, the last tactic detected, and a running timeline. The demo
sells the architecture because you can watch the meter move.

---

## States

| State | Temp | VP behavior |
|---|---|---|
| `SIMMERING` | 0 | Clipped, impatient, still professional. Short sentences. |
| `HEATED` | 1 | Interrupts. Repeats the unanswered question. Cites the SLA. |
| `BOILING` | 2 | Talks over the user. Threatens escalation to their exec sponsor. |
| `ULTIMATUM` | 3 | Demands a named owner and a date, or the call ends. |
| `COOLING` | — | Guarded but listening. Reachable only from a real commitment. |
| `RESOLVED` | — | Terminal. VP accepts the plan and closes the call. |

Transitions are driven by scored user tactics, not turn count. A user who handles
it well should reach `RESOLVED` in five or six turns. A user who deflects should
hit `ULTIMATUM` just as fast.

---

## Tactic scoring

Each user utterance is classified into a small structured verdict. Keep the
schema tiny — the classifier runs on every turn and latency is user-visible.

```ts
type Tactic =
  | 'acknowledge'      // names the impact, no excuses           → -1
  | 'ownership'        // takes personal responsibility          → -1
  | 'commitment'       // specific owner + specific date         → -2
  | 'question'         // clarifying, buys goodwill              →  0
  | 'deflect'          // blames another team, vague timelines   → +1
  | 'jargon'           // process-speak instead of an answer     → +1
  | 'overpromise'      // commits to something implausible       → +1 (and log it)
  | 'dismiss'          // minimizes the customer's problem       → +2
```

Rules that matter more than the numbers:

- **`commitment` only counts once.** Repeating the same promise doesn't cool the
  VP further. Track what's already been committed.
- **`overpromise` cools nothing and gets flagged in the report.** This is the trap
  that makes the sim worth doing — the easy way out is penalized at review time.
- **Escalation is faster than de-escalation.** One dismissive answer should undo
  two good ones. That asymmetry is what makes it feel real.
- **Floor the fall.** Never drop more than one state per turn, or the VP feels
  like a light switch.

---

## Perception layer

Raven inputs are secondary signals, not primary drivers — they nudge, they don't
transition on their own.

```json
{
  "perception_model": "raven-1",
  "visual_awareness_queries": [
    "Does the account manager appear composed, or visibly rattled?",
    "Is the account manager maintaining eye contact with the camera?"
  ],
  "audio_awareness_queries": [
    "Does the account manager sound confident or defensive?",
    "Is the account manager's vocal energy steady or wavering?"
  ],
  "perception_analysis_queries": [
    "Rate the account manager's composure under pressure across the call.",
    "Did the account manager's confidence increase or decrease over time?",
    "Did the account manager stay professional when the VP became hostile?"
  ]
}
```

The first two sets feed the live HUD and add a small composure modifier. The
analysis queries feed the post-call report.

---

## Conversational flow tuning

Deliberately the opposite of a polite assistant. Call this out in the writeup —
it's a concrete "I understood the platform" signal.

```json
{
  "turn_detection_model": "sparrow-1",
  "turn_taking_patience": "low",
  "pal_interruptibility": "high",
  "idle_engagement": "on"
}
```

An angry executive interrupts, doesn't wait politely, and fills silence with more
pressure. High interruptibility at `BOILING` and above is the point, not a bug.

TTS: enable emotion control so the delivery tracks the state rather than reading
angry words in a calm voice.

---

## File layout

```
src/
  escalation.ts          # pure state machine — no I/O, fully unit-testable
  scoring.ts             # utterance → Tactic verdict
  conversationBridge.ts  # Daily app-message send/receive, event routing
  personas/vp.ts         # one context block per state
  report.ts              # session → scorecard
  components/
    CallView.tsx
    EscalationHUD.tsx    # live meter + tactic log — the demo centerpiece
    Scorecard.tsx
api/
  create-conversation.ts # server-side; keeps the API key out of the browser
```

`escalation.ts` must have zero Tavus imports. It takes a verdict and a current
state, returns a next state. That means you can test the entire behavioral core
without burning video minutes — and it's the file to open first in the Loom.

---

## Event wiring

Send to Tavus over the Daily data channel via `sendAppMessage()`:

```jsonc
// on state transition
{
  "message_type": "conversation",
  "event_type": "conversation.overwrite_llm_context",
  "conversation_id": "<id>",
  "properties": { "context": "<persona block for the new state>" }
}

// when escalating to BOILING or above — VP cuts the user off
{
  "message_type": "conversation",
  "event_type": "conversation.interrupt",
  "conversation_id": "<id>"
}
```

Receive from Tavus by listening for `app-message`:

- `conversation.utterance` — user + agent transcripts, drives scoring
- `conversation.perception_tool_call` — live visual/audio signals
- `conversation.perception_analysis` — end-of-call composure read
- `conversation.replica_started/stopped_speaking` — HUD timing

Note: the docs now say **PAL** where older tutorials say *persona*. Follow the
current API reference; field names have moved.

---

## The artifact

Post-call scorecard, generated from the session log:

- Escalation timeline — temperature over turns, annotated with tactics
- Peak state reached, and whether the call resolved
- Tactics that worked, tactics that backfired
- Any overpromise flags, quoted back
- Composure read from perception analysis
- One concrete coaching note

Use a post-call action so Tavus fills the report arguments from the transcript
and perception analysis rather than writing transcript-parsing code by hand.

---

## Build order

| Time | Work |
|---|---|
| 0:00–0:30 | Scaffold, PAL created, one real conversation joined end to end |
| 0:30–1:15 | `escalation.ts` + persona blocks + unit tests — no video needed |
| 1:15–2:15 | Bridge wired, HUD rendering live state |
| 2:15–2:45 | Scoring tuned, report generating |
| 2:45–3:15 | **Feel pass** — this is where the quality actually lives |
| 3:15–4:00 | Loom + written brief |

Join a real conversation in the first thirty minutes. WebRTC fails in ways that
never surface locally, and finding out at hour three is fatal.

Use the Tavus MCP server or CLI to run simulated chat turns while tuning. It
exercises the persona without spending video minutes.

---

## Writeup outline

They said quality of thinking over quantity of output. Weight accordingly.

1. **Why this** — sales enablement and support training is a real budget line;
   role-play is the use case where a face is non-negotiable
2. **Architecture** — the state-machine-outside-the-LLM diagram, three minutes
3. **What I cut** — multi-scenario library, persistent user history, voice
   fine-tuning. Say why.
4. **Where it breaks** — classifier latency on every turn; scripted-feeling
   transitions if the blocks are too rigid; no protection against a user who
   just stays silent
5. **How I'd know it's safe for a customer** — the eval angle: scripted
   adversarial runs against a behavioral spec, transitions asserted, transcripts
   scored. Describe the harness, don't build it.

Section 5 is the differentiator. Almost nobody submits an answer to "how would
you test this," and it's the exact question a Customer Engineer gets asked in the
debrief.

---

## Guardrails

The VP is hostile, not abusive. No slurs, no personal attacks, no discriminatory
content — pressure comes from stakes and impatience, not cruelty. Attach an
explicit guardrail; a role-play persona that goes off the rails is the one failure
mode that would sink an otherwise strong submission.

Also give the user an exit: a visible "end call" that resolves the session
gracefully at any state.