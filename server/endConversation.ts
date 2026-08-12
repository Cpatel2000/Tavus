/**
 * Ends a conversation server-side. Called before call.leave() — this account
 * allows only one concurrent conversation, so a call left without ending it
 * blocks the next one until participant_left_timeout clears it.
 */

const TAVUS_CONVERSATIONS_API = 'https://tavusapi.com/v2/conversations';

export async function endConversation(conversationId: string): Promise<void> {
  const res = await fetch(`${TAVUS_CONVERSATIONS_API}/${conversationId}/end`, {
    method: 'POST',
    headers: { 'x-api-key': process.env.TAVUS_API_KEY! },
  });

  if (!res.ok) {
    throw new Error(`Tavus end conversation failed: ${res.status} ${await res.text()}`);
  }
}
