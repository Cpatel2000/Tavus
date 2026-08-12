# CLAUDE.md

## What this is

Hardline — a practice environment where the user plays an account manager on a
call with an angry enterprise customer (Marcus Feld, VP Ops at Northgate
Logistics). Built on Tavus CVI. This is a 3-4 hour take-home for a Customer
Engineer role at Tavus, due within 48 hours.

**Read `README.md` first.** It holds the architecture and the reasoning behind
it. Do not restate that reasoning here or duplicate it in code comments.

## The one idea that must not be broken

Marcus's emotional state is computed in `src/escalation.ts`, not decided by the
LLM. User turns are scored against service-recovery moves, that score moves a
`heat` value, and band changes push new stage direction via
`conversation.overwrite_llm_context`.

If you are ever tempted to solve a behaviour problem by adding "get angrier when
the user deflects" to the system prompt — stop. That is the thing this project
exists to avoid. Fix it in the engine.

## Constraints

- **Time is the binding constraint, not capability.** Prefer the smaller version
  of anything. If a feature would take more than ~30 minutes, propose it before
  building it.
- **Do not add scenarios, personas, or difficulty modes.** One well-tuned
  scenario is the deliverable. Breadth actively hurts the submission.
- **No Magic Canvas.** Handing the user a UI card mid-confrontation breaks the
  pressure. This was a deliberate cut; see README.
- **Never commit `.env`.** `TAVUS_API_KEY` stays server-side. The browser must
  never see it — the conversation is created through `server/createConversation.ts`.
- Conversation minutes are limited (100 total). Use `npx tsx src/simulate.ts` to
  test engine changes. Only start a real conversation when testing something
  that genuinely requires video.

## Stack

- React + TypeScript + Vite
- `@tavus/cvi-ui` components, `@daily-co/daily-js` for the data channel
- Serverless function for conversation creation (Vercel-style `/api` route)
- No state library. `useState` and the engine instance are enough.

## Layout

```
src/escalation.ts          state machine — the core, treat as load-bearing
src/conversationBridge.ts  Daily app-message <-> engine wiring
src/simulate.ts            offline harness for tuning weights
pal/pal.json               PAL config (pipeline layer tuning)
pal/system-prompt.md       Marcus's character
server/createConversation.ts
```

## Conventions

- British-ish plain prose in comments. Explain *why*, never *what* — the code
  already says what.
- No em-dashes in any prose that ships (README, UI copy, comments). Commas or
  colons instead.
- Comments earn their place or get deleted. No `// increment counter`.
- Strict TypeScript. No `any` without a comment justifying it.
- Interfaces for the scoring rubric stay stable: `Move.test` is the seam where a
  classifier will eventually replace regex. Do not inline that logic elsewhere.

## Tavus API notes that will trip you up

- The docs now say **PAL** where older tutorials say *persona*, and **face**
  where they say *replica*. Follow the current docs at
  https://docs.tavus.io/llms.txt — training data on this API is likely stale.
- `conversation.utterance` events already carry `user_audio_analysis` and
  `user_visual_analysis`. Do not build separate perception tool calls to get
  composure signals; they arrive with the transcript.
- Context overwrites fire on band transitions only, never per turn.
- There is a hosted Tavus MCP server and a CLI for building and testing PALs.
  If MCP is available in this session, prefer it over hand-rolled curl for PAL
  edits.

## Current state

Done: escalation engine (tuned, simulated), conversation bridge, PAL config,
system prompt, server route, README.

Not done: React app, live HUD, post-call scorecard.

## What's next, in order

1. Vite app that creates a conversation and embeds the CVI video.
2. Live HUD beside the video: current temper band, heat as a bar, and the moves
   detected on the last turn. This is what makes the architecture visible to
   someone watching a Loom rather than reading code — it is not optional polish.
3. Post-call scorecard from `EscalationEngine.summary()`: heat curve, outcome,
   most frequent moves.

## Design direction for the UI

Read `/mnt/skills/public/frontend-design/SKILL.md` conventions if available.
Otherwise: this is an instrument panel, not a marketing page. The video is the
subject; the HUD is telemetry beside it. Restraint everywhere except the heat
indicator, which should be the one element that visibly reacts. Do not use a
cream background with a serif display face and a terracotta accent.