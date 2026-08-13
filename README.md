# Hardline

A practice environment for the conversation nobody rehearses: an enterprise
customer who is eleven days into an outage and has run out of patience.

You play the account manager. Marcus does not.

## Run this in 5 minutes

All you need is a Tavus API key — no code changes.

```bash
git clone <this repo> && cd hardline
npm install
cp .env.example .env         # paste your TAVUS_API_KEY in
npm run setup                # creates the guardrail + PAL, writes their ids into .env
npm run dev                  # opens the app — click "Start call"
```

`npm run setup` is safe to re-run: if `TAVUS_PAL_ID` or `HARDLINE_GUARDRAIL_ID`
already point at live resources it reuses them, otherwise it (re)creates
whichever is missing.

## Why this

Customer-facing teams rehearse demos and pitches. They do not rehearse the call
where someone is angry at them, because the only way to practice that is to find
a colleague willing to role-play, and colleagues are bad at staying hostile.
They soften. They break to give notes. They cannot be run twice with the same
opening conditions.

That is the specific thing CVI makes possible: a difficult person who is
available on demand, does not soften out of politeness, and behaves consistently
enough that you can measure whether you got better.

## The idea worth stealing

The persona's emotional state is not left to the model.

The obvious build is a system prompt that says "you are an angry customer, get
less angry if the user does well." That drifts. LLMs are agreeable by default,
and across fifteen turns the anger leaks out regardless of what the user says.

Instead the affect is computed outside the model. Every user turn is scored
against a rubric of service-recovery moves. That score moves a single `heat`
value, `heat` maps to one of four bands, and a band change pushes new stage
direction into the conversation via `conversation.overwrite_llm_context`.

The model performs the emotion. It does not decide it.

## Architecture

```
  browser
  ├── CVI video (Daily)
  │      ▲                        conversation.utterance
  │      │                        (speech + user_audio_analysis
  │      │                         + user_visual_analysis)
  │      │                              │
  │      │                              ▼
  │   conversationBridge.ts ──────► EscalationEngine
  │      │                              │
  │      │  overwrite_llm_context ◄─────┤ band change
  │      │  interrupt             ◄─────┤ hostile + bad move
  │      │                              │
  │      └── live HUD  ◄────────────────┘ heat, temper, moves
  │
  └── /api/conversation  ──► Tavus Create Conversation (API key stays server-side)

  after the call ──► post-call action ──► scorecard
```

Three things worth noting:

**Raven's read arrives for free.** `conversation.utterance` events already carry
`user_audio_analysis` and `user_visual_analysis`. No separate perception tool
call is needed to know whether the user sounded rattled — it is in the same
event as their words. Composure is scored from that.

**Affect is pushed on transitions, not turns.** Overwriting context every turn
makes the persona twitchy and wastes tokens. Only band changes push.

**A single turn cannot swing the room.** Per-turn heat change is clamped to
±0.9 on a 0–10 scale, so a full arc takes 8–12 turns. Without the clamp one good
sentence undoes eleven days of anger, which is both unrealistic and unsatisfying
to play against.

## Pipeline tuning, and why

| Setting | Value | Reason |
|---|---|---|
| `turn_taking_patience` | `low` | An angry customer does not wait politely for you to finish. |
| `pal_interruptibility` | `low` | Marcus does not yield the floor when you try to talk over him. |
| `tts_emotion_control` | `true` | The band changes need to be audible, not just semantic. |
| `idle_engagement` | `patient` | Silence should be filled with pressure, not dead air — but `eager` misread normal thinking pauses as dead air; see tuning notes below. |
| `max_call_duration` | 480s | Long enough for a full arc, short enough to run twice. |

This is deliberately close to the inverse of the Casting Director template,
which uses high patience and low interruptibility to avoid stepping on an
actor's monologue. Here, being stepped on is the point.

## Running it

See "Run this in 5 minutes" above for the full path from clean clone. Once
`.env` has `TAVUS_PAL_ID` and `HARDLINE_GUARDRAIL_ID` (from `npm run setup`,
or already set):

```bash
npm run dev
```

Tune the escalation weights without burning conversation minutes:

```bash
npm run simulate
```

## Tuning notes from live testing

**`idle_engagement` enum drift.** The original config used `on`, which the live
PAL API rejects (`400 Invalid idle_engagement: on`). The current valid values
are `off`, `patient`, `eager`.

**`eager` was too aggressive for a hostile persona.** Set initially as the
closest match to the old `on` value, it read normal conversational thinking
pauses as dead air — it produced "are you still there, or did the connection
drop," which breaks character completely. An account manager pausing to think
under pressure is exactly the moment Marcus should stay quiet and let it sit,
not the moment to check if the call dropped. Moved to `patient`.

**`latencySec` was measuring the wrong interval.** `conversationBridge.ts`
originally computed it as the time from `conversation.replica.stopped_speaking`
to the `conversation.utterance` event — but the utterance event fires only
after the user finishes speaking and STT catches up, so that interval
conflated genuine hesitation with the user's own speech duration plus STT
latency. In practice `freeze` fired on essentially every turn. Fixed to
measure from `replica.stopped_speaking` to the user actually starting to talk
(`conversation.started_speaking` / `conversation.user.started_speaking`,
depending on which event shape fires), captured at start-of-speech rather than
at the utterance event. This only surfaced in live testing — the offline
simulator passes `latencySec` explicitly per turn, so it never exercises the
timestamp math at all. Also raised the `freeze` threshold from 4s to 6s: 4
seconds of thinking is normal in a hard conversation.

## What I cut, and what I would build next

**Cut:** Magic Canvas cards mid-call. Handing the user a UI card while a customer
is shouting at them breaks the pressure, which is the entire product.

**Cut:** multi-scenario library. One well-tuned scenario demonstrates the
architecture; five shallow ones do not.

**Next:** the scoring rubric is regex over transcript text. That is honest for a
prototype and wrong for production — it misses paraphrase and cannot read tone in
words. A small classifier per turn would be the first thing I would replace, and
the interface is already isolated behind `Move.test` to make that a drop-in swap.

**Next:** run the same scripted user turns against the PAL nightly and assert the
band transitions land where expected. Persona drift is the failure mode that will
not show up in manual testing, and it is the one that matters if a customer ships
this to a sales org.