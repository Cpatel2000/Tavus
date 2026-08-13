/**
 * One-command bootstrap: creates the guardrail and the PAL (skipping either
 * if it already exists and is still live), and writes their ids into .env.
 * Safe to re-run — re-running never creates duplicates.
 *
 *   npm run setup
 */

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHostileNotAbusiveGuardrail } from './createGuardrail';
import { createPal } from './createPal';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(HERE, '..', '.env');

async function readEnvFile(): Promise<Record<string, string>> {
  let raw = '';
  try {
    raw = await readFile(ENV_PATH, 'utf-8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    return {};
  }
  const vars: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    vars[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
  return vars;
}

async function upsertEnvVar(key: string, value: string): Promise<void> {
  let raw = '';
  try {
    raw = await readFile(ENV_PATH, 'utf-8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const lines = raw.length ? raw.replace(/\n$/, '').split('\n') : [];
  const idx = lines.findIndex((l) => l.startsWith(`${key}=`));
  if (idx !== -1) {
    lines[idx] = `${key}=${value}`;
  } else {
    lines.push(`${key}=${value}`);
  }
  await writeFile(ENV_PATH, lines.join('\n') + '\n');
}

async function guardrailExists(id: string, apiKey: string): Promise<boolean> {
  const res = await fetch(`https://tavusapi.com/v2/guardrails/${id}`, {
    headers: { 'x-api-key': apiKey },
  });
  return res.ok;
}

async function palExists(id: string, apiKey: string): Promise<boolean> {
  const res = await fetch(`https://tavusapi.com/v2/pals/${id}`, {
    headers: { 'x-api-key': apiKey },
  });
  return res.ok;
}

async function main() {
  const apiKey = process.env.TAVUS_API_KEY;
  if (!apiKey) {
    console.error('TAVUS_API_KEY is not set. Add it to .env first (see .env.example), then re-run.');
    process.exit(1);
  }

  const env = await readEnvFile();

  let guardrailId = env.HARDLINE_GUARDRAIL_ID;
  if (guardrailId && (await guardrailExists(guardrailId, apiKey))) {
    console.log(`Guardrail ${guardrailId} already exists — reusing.`);
  } else {
    if (guardrailId) {
      console.log(`Guardrail ${guardrailId} in .env no longer exists on this account — recreating.`);
    }
    const guardrail = await createHostileNotAbusiveGuardrail();
    guardrailId = guardrail.uuid;
    await upsertEnvVar('HARDLINE_GUARDRAIL_ID', guardrailId);
    console.log(`Created guardrail ${guardrailId}`);
  }

  let palId = env.TAVUS_PAL_ID;
  if (palId && (await palExists(palId, apiKey))) {
    console.log(`PAL ${palId} already exists — reusing.`);
    console.log('(Edited pal/pal.json or system-prompt.md since it was created? Delete TAVUS_PAL_ID');
    console.log(' from .env and re-run to recreate it, or PATCH the live PAL directly.)');
  } else {
    if (palId) {
      console.log(`PAL ${palId} in .env no longer exists on this account — recreating.`);
    }
    const pal = await createPal(guardrailId);
    palId = pal.pal_id;
    await upsertEnvVar('TAVUS_PAL_ID', palId);
    console.log(`Created PAL ${palId} (${pal.pal_name})`);
  }

  console.log('\nSetup complete. Run `npm run dev` and click Start call to talk to Marcus.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
