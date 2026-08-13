# CLAUDE.md

## What this is

Hardline is a Tavus CVI application: a practice environment where the user
plays an account manager on a call with Marcus Feld, an angry enterprise VP
whose account is on fire. It's a demonstration of a specific architecture
pattern — read on before you read anything else.

`README.md` has the full reasoning, the tuning history, and the "what I cut"
notes. This file is operational: what's where, what must not change, how to
verify a change, and what to leave alone.

## The invariant

**Behavior changes go in `src/escalation.ts`. Never in the system prompt.**

Marcus's emotional state is not decided by the LLM. Every user turn is scored
against a fixed rubric of moves (`DE_ESCALATORS` / `ESCALATORS` in
`escalation.ts`), that score moves a single `heat` value (0–10), `heat` maps
to one of four tempers (`COOLING` / `GUARDED` / `HEATED` / `HOSTILE`), and a
temper-band change — not every turn — pushes new stage direction into the live
conversation via `conversation.overwrite_llm_context`. The LLM performs the
emotion in that stage direction. It does not decide how angry Marcus is.

If you're tempted to fix a behavior problem by editing `pal/system-prompt.md`
— "say X when the user does Y" — stop. That's the exact failure mode this
architecture exists to avoid: prompt-level behavior drifts across a long
conversation, because LLMs are agreeable by default and the anger leaks out
regardless of what the user says. Fix it in `escalation.ts`'s scoring rubric
or its per-temper directive text instead, so the behavior is deterministic
and testable offline.

The narrow exception: static character voice and hard safety limits (never
break character, never use slurs, never use connection-checking language)
belong in the system prompt, because they don't depend on conversation state
— they're always true. Anything conditional on what the user just did is
engine territory, not prompt territory.

## Where each concern lives

```
src/escalation.ts           The state machine. Pure — zero Tavus/React/network
                             imports. TurnSignals in, TurnResult out. Treat as
                             load-bearing; see "What not to touch" below.
src/conversationBridge.ts   Wires the live Daily call object to the engine:
                             listens for conversation.utterance and the
                             speaking-start/stop events (used to measure real
                             hesitation, not speech duration), calls
                             engine.ingest(), sends
                             conversation.overwrite_llm_context /
                             conversation.interrupt back on transitions.
src/simulate.ts             Offline harness, four scripted scenarios, no
                             network calls. Primary way to check a scoring
                             change. Run via `npm run simulate`.
src/App.tsx                 Call lifecycle (Start/End call), holds the
                             EscalationEngine + turn history in React state,
                             attaches the bridge to the Daily call object,
                             renders video / EscalationHUD / Scorecard.
src/components/
  EscalationHUD.tsx           Live heat gauge, temper, last-turn moves,
                               sparkline — shown beside the video during a call.
  Scorecard.tsx                Post-call summary from engine.summary() plus the
                               turn/speech log — shown in place of the video
                               after End Call.
  Sparkline.tsx                 Shared SVG sparkline (both of the above use it).
pal/pal.json                 PAL config: face, greeting, perception queries,
                              STT hotwords, conversational-flow tuning.
                              Deliberately has no guardrail_ids — that's
                              account-specific, injected at creation time.
pal/system-prompt.md         Marcus's static character: identity, voice, what
                              moves him, hard rules, hard safety limits. Does
                              not change based on conversation state.
server/createConversation.ts  Creates a Tavus conversation. Server-side only —
                               keeps TAVUS_API_KEY out of the browser.
server/createPal.ts            Creates the PAL from pal.json + system-prompt.md
                                plus a guardrail id passed in.
server/createGuardrail.ts       Creates the "hostile, never abusive" platform
                                 guardrail — the enforced backstop behind the
                                 system prompt's own hard limits (prompt-level
                                 limits are advisory; this is enforced).
server/endConversation.ts        Ends a conversation. Called by End Call
                                  before call.leave() — this account allows
                                  only one concurrent conversation, so an
                                  unended one blocks the next call.
server/setup.ts                   Entry point: `npm run setup`. Idempotently
                                   creates the guardrail + PAL (or reuses them
                                   if .env already points at live ones) and
                                   writes their ids into .env.
vite.config.ts                     Dev-server middleware exposing
                                    /api/create-conversation and
                                    /api/end-conversation. This is the
                                    "server" — there's no separate backend
                                    process.
```

## How to verify a change

```bash
npm run simulate
```

Four scripted scenarios run against `escalation.ts` with no network calls,
and **all four must still land on their expected outcome**:

| Scenario | Expected outcome |
|---|---|
| Good rep | `RESOLVED`, final heat ≈ 1.7 |
| Bad rep | `WALKOUT`, heat 10 |
| Exploiter (overpromise) | `IN_PROGRESS`, final heat ≈ 5.25 |
| Staller | `IN_PROGRESS`, final heat ≈ 6.6 |

If a scoring or threshold change moves these numbers, that's fine *if it's the
intended effect of your change* — say what changed and why, the same way the
`freeze`-threshold change is documented in README's tuning notes. If it moves
and you can't explain why, that's a regression — fix the change, don't edit
the expected values to match a broken run.

`npm run simulate` is necessary but not sufficient for anything touching the
live call path — bridge event handling, `pal.json`, or the system prompt.
Tavus's actual event shapes have drifted from documented ones before (see
README's tuning notes: the `idle_engagement` enum, the undocumented `greeting`
field, the `hotwords` string format), and the simulator never touches the live
event path at all — it hands `TurnSignals` straight to `engine.ingest()`. For
those changes, join a real call: `npm run setup && npm run dev`.

## What not to touch

- **Tuning constants in `escalation.ts`** — `MAX_RISE`, `MAX_DROP`,
  `STREAK_HEADROOM`, `STREAK_THRESHOLD`, `STALL_PRESSURE`, individual move
  weights, the constructor's starting heat. Tuned against the simulator and
  live testing. If one looks wrong, say so and wait for confirmation — don't
  silently retune.
- **`EscalationEngine`'s public interface** — the constructor, `ingest()`,
  `summary()`, and the `TurnResult` / `Move` / `TurnSignals` shapes.
  `conversationBridge.ts` and every UI component depend on these as-is.
- **`escalation.ts`'s import list.** It must stay free of Tavus/React/network
  imports — that's what makes it unit-testable without spending conversation
  minutes on every tuning pass.
- **A hardcoded `guardrail_ids` in `pal.json`.** It's account-specific and
  gets injected by `createPal.ts` from `HARDLINE_GUARDRAIL_ID` at creation
  time. Hardcoding one back in breaks the "clone with just an API key" path
  for every account that isn't the one that created it.
- **`.env`.** Never commit it, never print `TAVUS_API_KEY` (or the PAL/
  guardrail ids, though those are lower stakes) to a log a user didn't ask to
  see. `.env.example` documents the shape.
- **Scope.** One well-tuned scenario is the deliverable — no additional
  personas, difficulty presets, or scenario libraries. Deliberate cut, see
  README's "What I cut."
