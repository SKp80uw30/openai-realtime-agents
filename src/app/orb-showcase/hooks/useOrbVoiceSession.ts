"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';

import { ORB_STATE_LABELS, OrbState } from '@/app/components/orb/types';
import { useOrbAudioAnalysis } from '@/app/components/orb/hooks/useOrbAudioAnalysis';
import { useOrbConversationState } from '@/app/components/orb/hooks/useOrbConversationState';
import { useRealtimeSession } from '@/app/hooks/useRealtimeSession';
import { useTranscript } from '@/app/contexts/TranscriptContext';
import { useEvent } from '@/app/contexts/EventContext';
import { createModerationGuardrail } from '@/app/agentConfigs/guardrails';
import {
  createPersonalAssistantScenario,
  personalAssistantCompanyName,
} from '@/app/agentConfigs/personalAssistant';
import { classifyGmailToolCompletion } from '@/app/agentConfigs/emailAgent/toolCompletionClassifier';
import type { McpServerConfig } from '@/app/types/mcp';
import { ONBOARDING_STAGE } from '@/app/types/onboarding';
import type { useOnboarding } from '../onboarding/useOnboarding';
import { buildSessionPayload } from '../lib/mcpServers';

const MODEL = 'gpt-realtime-mini';

interface Options {
  mcpServers: McpServerConfig[];
  onboarding: ReturnType<typeof useOnboarding>;
  audioElement: HTMLAudioElement | undefined;
}

// Everything about the live voice conversation: connecting to the Realtime
// API, what the orb should show, and the spoken progress nudges (first use,
// stage graduation, streaks). OrbShowcase only renders what this returns.
export function useOrbVoiceSession({ mcpServers, onboarding, audioElement }: Options) {
  const { addTranscriptBreadcrumb } = useTranscript();
  const { logClientEvent, logServerEvent } = useEvent();
  const { completeCapability } = onboarding;

  // sendEvent doesn't exist until useRealtimeSession() below returns, but the
  // completion callback we pass INTO that same hook call needs to send a
  // follow-up event once it resolves an async capability check. A ref sidesteps
  // the circular dependency without making the callback identity unstable.
  const sendEventRef = useRef<((ev: any) => void) | null>(null);

  // Matches the established sendSimulatedUserMessage pattern (see App.tsx)
  // for injecting a hidden directive: conversation.item.create only supports
  // user/assistant roles here, so a bracketed note on a 'user' item is how
  // this codebase already nudges the model out-of-band without it being
  // mistaken for something the user said.
  const sendHiddenNudge = useCallback((text: string) => {
    sendEventRef.current?.({
      type: 'conversation.item.create',
      item: {
        id: uuidv4().slice(0, 32),
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: `[SYSTEM NOTE — not spoken by the user: ${text}]` }],
      },
    } as any);
    sendEventRef.current?.({ type: 'response.create' } as any);
  }, []);

  // Optional screen-side echo of a graduation moment — only shown if the
  // user happens to be looking (e.g. post-drive); the spoken nudge is the
  // version that matters mid-drive. Self-clears after a few seconds.
  const [graduationBannerStage, setGraduationBannerStage] = useState<number | null>(null);
  useEffect(() => {
    if (graduationBannerStage === null) return;
    const timeout = setTimeout(() => setGraduationBannerStage(null), 8000);
    return () => clearTimeout(timeout);
  }, [graduationBannerStage]);

  const handleMcpToolCompleted = useCallback(
    ({ toolName }: { toolName: string; serverLabel?: string }) => {
      const capabilityKey = classifyGmailToolCompletion(toolName);
      if (!capabilityKey) return;

      void completeCapability(capabilityKey).then((result) => {
        if (!result) return;

        if (result.stageAdvanced) {
          // The bigger moment — a graduation to a new trust-ladder stage —
          // takes precedence over the routine first-use acknowledgment below.
          setGraduationBannerStage(result.stage);
          sendHiddenNudge(
            `the user just unlocked a new hands-free email stage (now stage ${result.stage}) by building up real usage. This is a bigger deal than a routine first-use — acknowledge it warmly as a milestone in your own words, mention that new things are now possible, then continue naturally. Never repeat this for the same stage transition again.`,
          );
          return;
        }

        if (!result.alreadyCompleted) {
          sendHiddenNudge(
            `they just used a hands-free email capability for the first time (${capabilityKey}). Briefly and warmly acknowledge this as a small milestone in one short sentence, then continue naturally. Never repeat this acknowledgment again for the same capability.`,
          );
        }
      });
    },
    [completeCapability, sendHiddenNudge],
  );

  const realtimeCallbacks = useMemo(
    () => ({ onMcpToolCompleted: handleMcpToolCompleted }),
    [handleMcpToolCompleted],
  );

  const {
    status: sessionStatus,
    connect,
    disconnect,
    sendEvent,
    mute,
    getLocalMediaStream,
  } = useRealtimeSession(realtimeCallbacks);

  useEffect(() => {
    sendEventRef.current = sendEvent;
  }, [sendEvent]);

  const conversationState = useOrbConversationState({ sessionStatus });

  // The mic track only exists once the WebRTC connection finishes negotiating,
  // so it's picked up right as the session goes CONNECTED rather than at mount.
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  useEffect(() => {
    setMicStream(sessionStatus === 'CONNECTED' ? getLocalMediaStream() : null);
  }, [sessionStatus, getLocalMediaStream]);

  // Two independent analysers: the assistant's playback element, and the
  // user's own mic track. Which one drives the orb's audio-reactive motion
  // switches with who is actually talking, so the orb stays visually alive
  // during the user's turn instead of only reacting to the assistant.
  const remoteAnalysis = useOrbAudioAnalysis({ audioElement, enabled: sessionStatus === 'CONNECTED' });
  const localAnalysis = useOrbAudioAnalysis({
    stream: micStream,
    enabled: sessionStatus === 'CONNECTED' && Boolean(micStream),
  });
  const isUserTurn = conversationState === OrbState.Listening || conversationState === OrbState.Interrupted;
  const analysis = isUserTurn ? localAnalysis : remoteAnalysis;

  // One caption under the orb. It reads as the orb's own label rather than a
  // corner readout — the orb is meant to be the state, and this caption is the
  // training wheel until its motion alone carries it.
  const orbCaption = useMemo(() => {
    if (sessionStatus === 'CONNECTING') return 'Connecting…';
    if (sessionStatus === 'CONNECTED') return ORB_STATE_LABELS[conversationState];
    return 'Standby';
  }, [sessionStatus, conversationState]);

  useEffect(() => {
    if (sessionStatus !== 'CONNECTED') return;
    try {
      mute(false);
      sendEvent({
        type: 'session.update',
        session: {
          turn_detection: {
            type: 'server_vad',
            threshold: 0.9,
            prefix_padding_ms: 250,
            silence_duration_ms: 450,
            create_response: true,
          },
        },
      });
    } catch (error) {
      console.warn('Failed to push orb session update', error);
    }
  }, [sessionStatus, mute, sendEvent]);

  // Infrequent, session-start-only streak callout — never mid-triage. Fires
  // at most once per connection (guarded by the ref, reset on disconnect),
  // and only when there's an actual multi-day streak worth mentioning.
  const streakAnnouncedRef = useRef(false);
  useEffect(() => {
    if (sessionStatus === 'CONNECTED' && !streakAnnouncedRef.current) {
      streakAnnouncedRef.current = true;
      if (onboarding.streakDays >= 2) {
        sendHiddenNudge(
          `the user has now used hands-free email ${onboarding.streakDays} days in a row. Mention this briefly and warmly once, right at the start of this conversation, then move on to helping them — never mention it again later in this same conversation.`,
        );
      }
    }
    if (sessionStatus === 'DISCONNECTED') {
      streakAnnouncedRef.current = false;
    }
  }, [sessionStatus, onboarding.streakDays, sendHiddenNudge]);

  const fetchEphemeralKey = useCallback(async (): Promise<string | null> => {
    const payload = buildSessionPayload(mcpServers, MODEL);
    logClientEvent(payload, 'fetch_session_token_request');

    try {
      const response = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      logServerEvent(data, 'fetch_session_token_response');

      if (!response.ok) {
        console.error('Failed to create realtime session', data);
        return null;
      }
      if (!data.client_secret?.value) {
        console.error('No ephemeral key provided by the server');
        return null;
      }
      return data.client_secret.value as string;
    } catch (error) {
      console.error('Error fetching ephemeral key', error);
      return null;
    }
  }, [mcpServers, logClientEvent, logServerEvent]);

  const connectToRealtime = useCallback(async () => {
    if (sessionStatus !== 'DISCONNECTED') return;
    if (!audioElement) {
      console.warn('Audio element not ready yet');
      return;
    }

    const key = await fetchEphemeralKey();
    if (!key) return;

    try {
      await connect({
        getEphemeralKey: async () => key,
        initialAgents: createPersonalAssistantScenario({
          stage: onboarding.stage ?? ONBOARDING_STAGE.Listening,
          contacts: onboarding.contacts,
          categories: onboarding.categories,
        }),
        audioElement,
        extraContext: { addTranscriptBreadcrumb },
        outputGuardrails: [createModerationGuardrail(personalAssistantCompanyName)],
        model: MODEL,
      });
    } catch (error) {
      console.error('Unable to start realtime session', error);
    }
  }, [
    sessionStatus,
    audioElement,
    fetchEphemeralKey,
    connect,
    addTranscriptBreadcrumb,
    onboarding.stage,
    onboarding.contacts,
    onboarding.categories,
  ]);

  const toggleConnection = useCallback(async () => {
    if (sessionStatus === 'CONNECTED' || sessionStatus === 'CONNECTING') {
      disconnect();
      return;
    }
    await connectToRealtime();
  }, [sessionStatus, disconnect, connectToRealtime]);

  return {
    sessionStatus,
    conversationState,
    analysis,
    orbCaption,
    toggleConnection,
    graduationBannerStage,
    dismissGraduationBanner: () => setGraduationBannerStage(null),
  };
}
