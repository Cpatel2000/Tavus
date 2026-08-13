/**
 * Creates the Marcus Feld PAL from pal/pal.json + pal/system-prompt.md.
 * guardrail_ids is account-specific, so it's never stored in pal.json — it's
 * injected here from whatever guardrail was created for this account (see
 * server/setup.ts, the normal entry point).
 *
 *   npx tsx --env-file=.env server/createPal.ts
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const TAVUS_PALS_API = 'https://tavusapi.com/v2/pals';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAL_JSON_PATH = path.join(HERE, '..', 'pal', 'pal.json');
const SYSTEM_PROMPT_PATH = path.join(HERE, '..', 'pal', 'system-prompt.md');

export interface CreatePalResponse {
  pal_id: string;
  pal_name: string;
  conferencing_email: string | null;
  created_at: string;
}

export async function createPal(guardrailId: string): Promise<CreatePalResponse> {
  const [palConfigRaw, systemPrompt] = await Promise.all([
    readFile(PAL_JSON_PATH, 'utf-8'),
    readFile(SYSTEM_PROMPT_PATH, 'utf-8'),
  ]);

  const palConfig = JSON.parse(palConfigRaw);

  const res = await fetch(TAVUS_PALS_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.TAVUS_API_KEY!,
    },
    body: JSON.stringify({ ...palConfig, system_prompt: systemPrompt, guardrail_ids: [guardrailId] }),
  });

  if (!res.ok) {
    throw new Error(`Tavus create PAL failed: ${res.status} ${await res.text()}`);
  }

  return res.json() as Promise<CreatePalResponse>;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const guardrailId = process.env.HARDLINE_GUARDRAIL_ID;
  if (!guardrailId) {
    console.error('HARDLINE_GUARDRAIL_ID is not set. Run `npm run setup` instead, or set it first.');
    process.exit(1);
  }
  createPal(guardrailId)
    .then((p) => {
      console.log(`Created PAL ${p.pal_id} (${p.pal_name})`);
      console.log(`Add TAVUS_PAL_ID=${p.pal_id} to .env`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
