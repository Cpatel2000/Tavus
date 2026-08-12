/**
 * Creates a conversation server-side so the API key never reaches the browser.
 * Deploy as a serverless function (Vercel /api route, Netlify function, etc).
 */

const TAVUS_API = 'https://tavusapi.com/v2/conversations';

export interface CreateBody {
  /** Difficulty preset chosen in the UI; sets the engine's opening heat too. */
  preset?: 'firm' | 'angry' | 'ready-to-churn';
}

const OPENING_CONTEXT: Record<string, string> = {
  firm: 'You are annoyed but still assume good faith. You want answers, not blood.',
  angry:
    'You have lost patience. You are here because escalating twice produced nothing.',
  'ready-to-churn':
    'You have already had an internal conversation about replacing this vendor. This call is a formality unless something changes.',
};

export async function createConversation(body: CreateBody) {
  const preset = body.preset ?? 'angry';

  const res = await fetch(TAVUS_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.TAVUS_API_KEY!,
    },
    body: JSON.stringify({
      pal_id: process.env.TAVUS_PAL_ID,
      conversation_name: `Hardline session — ${preset}`,
      conversational_context: OPENING_CONTEXT[preset],
      properties: {
        max_call_duration: 480,
        participant_left_timeout: 30,
        enable_closed_captions: true,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Tavus create conversation failed: ${res.status} ${await res.text()}`);
  }

  return res.json() as Promise<{
    conversation_id: string;
    conversation_url: string;
    status: string;
  }>;
}