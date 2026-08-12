/**
 * Bridge between the Tavus interactions protocol (Daily app-message) and the
 * escalation engine.
 *
 * Inbound:  conversation.utterance  -> signals -> engine
 * Outbound: conversation.overwrite_llm_context (affect change)
 *           conversation.interrupt              (cut the user off when hostile)
 */

import type DailyIframe from '@daily-co/daily-js';
import { EscalationEngine, type TurnResult } from './escalation';

type DailyCall = ReturnType<typeof DailyIframe.createCallObject>;

interface UtteranceEvent {
  message_type: 'conversation';
  event_type: string;
  conversation_id: string;
  properties: {
    role: 'user' | 'replica';
    speech: string;
    user_audio_analysis?: string;
    user_visual_analysis?: string;
    interrupted?: boolean;
  };
}

export interface BridgeOptions {
  call: DailyCall;
  conversationId: string;
  engine: EscalationEngine;
  onTurn: (result: TurnResult, speech: string) => void;
}

/**
 * Tavus emits both a legacy dotted-role event (`conversation.replica.*`) and
 * a newer generic one (`conversation.*_speaking` + `properties.role`) for the
 * same moment — both were observed live. Check for either shape rather than
 * betting on one.
 */
function isUserStartedSpeaking(msg: { event_type: string; properties?: { role?: string } }): boolean {
  if (msg.event_type === 'conversation.user.started_speaking') return true;
  if (msg.event_type === 'conversation.started_speaking' && msg.properties?.role === 'user') return true;
  return false;
}

export function attachBridge({ call, conversationId, engine, onTurn }: BridgeOptions) {
  let lastReplicaStoppedAt: number | null = null;
  // Latency is the gap between the replica going quiet and the user actually
  // starting to talk — captured at start-of-speech, not at the utterance
  // event, which fires only after the user finishes speaking and STT catches
  // up. Using the utterance event's own timestamp would fold speaking
  // duration and STT latency into "hesitation," firing `freeze` on
  // essentially every turn.
  let pendingLatencySec: number | undefined;

  const send = (event_type: string, properties?: Record<string, unknown>) => {
    call.sendAppMessage(
      { message_type: 'conversation', event_type, conversation_id: conversationId, properties },
      '*'
    );
  };

  const handler = (ev: { data: unknown }) => {
    const msg = ev.data as UtteranceEvent;
    if (msg?.message_type !== 'conversation') return;

    if (msg.event_type === 'conversation.replica.stopped_speaking') {
      lastReplicaStoppedAt = Date.now();
      pendingLatencySec = undefined;
      return;
    }

    if (isUserStartedSpeaking(msg)) {
      if (lastReplicaStoppedAt !== null) {
        pendingLatencySec = Math.max(0, (Date.now() - lastReplicaStoppedAt) / 1000);
      }
      return;
    }

    if (msg.event_type !== 'conversation.utterance') return;
    if (msg.properties.role !== 'user') return;

    const latencySec = pendingLatencySec;
    pendingLatencySec = undefined;
    lastReplicaStoppedAt = null;

    const result = engine.ingest({
      speech: msg.properties.speech,
      audioAnalysis: msg.properties.user_audio_analysis,
      visualAnalysis: msg.properties.user_visual_analysis,
      interrupted: msg.properties.interrupted,
      latencySec,
    });

    // Affect only changes on band transitions. Overwriting every turn makes the
    // persona twitchy and burns context for no benefit.
    if (result.contextOverwrite) {
      send('conversation.overwrite_llm_context', { context: result.contextOverwrite });
    }

    if (result.shouldInterrupt) {
      send('conversation.interrupt');
    }

    onTurn(result, msg.properties.speech);
  };

  call.on('app-message', handler);
  return () => call.off('app-message', handler);
}