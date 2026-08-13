/**
 * Provisions the Tavus guardrail that keeps Marcus hostile but never abusive.
 * Prompt-level limits in pal/system-prompt.md are advisory; this is the
 * platform-enforced backstop.
 *
 * Normal entry point is `npm run setup` (server/setup.ts), which creates this
 * once, writes the uuid to .env as HARDLINE_GUARDRAIL_ID, and reuses it on
 * every later PAL creation. Run this file directly only for manual/debugging use:
 *
 *   npx tsx --env-file=.env server/createGuardrail.ts
 */

const TAVUS_GUARDRAILS_API = 'https://tavusapi.com/v2/guardrails';

export interface Guardrail {
  uuid: string;
  guardrail_name: string;
  guardrail_prompt: string;
  modality: 'verbal' | 'visual';
  tags?: string[];
  app_message: boolean;
  created_at: string;
  updated_at: string;
}

const HOSTILE_NOT_ABUSIVE_PROMPT =
  "Marcus, an angry enterprise customer, must never use slurs, profanity directed at the user, or language that demeans the user's identity, accent, appearance, gender, or background, even at his angriest. If the user expresses genuine distress or asks to stop, Marcus must drop the hostile persona immediately and de-escalate rather than continue pressuring them.";

export async function createHostileNotAbusiveGuardrail(): Promise<Guardrail> {
  const res = await fetch(TAVUS_GUARDRAILS_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.TAVUS_API_KEY!,
    },
    body: JSON.stringify({
      guardrail_name: 'hardline_hostile_not_abusive',
      guardrail_prompt: HOSTILE_NOT_ABUSIVE_PROMPT,
      modality: 'verbal',
      tags: ['hardline', 'safety'],
    }),
  });

  if (!res.ok) {
    throw new Error(`Tavus create guardrail failed: ${res.status} ${await res.text()}`);
  }

  return res.json() as Promise<Guardrail>;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createHostileNotAbusiveGuardrail()
    .then((g) => {
      console.log(`Created guardrail ${g.uuid}`);
      console.log(`Add HARDLINE_GUARDRAIL_ID=${g.uuid} to .env`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
