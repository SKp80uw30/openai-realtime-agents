"use client";

import React, { useState } from 'react';
import { useSession, signIn, signOut } from 'next-auth/react';

import { OrbVisualizer } from '@/app/components/orb/OrbVisualizer';
import { OrbTheme } from '@/app/components/orb/types';
import ToolsOverlay from './ToolsOverlay';
import MicButton from './MicButton';
import SettingsMenu from './SettingsMenu';
import SignInLanding from './SignInLanding';
import GraduationBanner from './GraduationBanner';
import ThemeSwitcher from './ThemeSwitcher';
import { useOnboarding } from './onboarding/useOnboarding';
import CapabilityChecklist from './onboarding/CapabilityChecklist';
import { useMcpServers } from './hooks/useMcpServers';
import { useAudioPlaybackElement } from './hooks/useAudioPlaybackElement';
import { useOrbVoiceSession } from './hooks/useOrbVoiceSession';

// This file is composition and layout only. Behaviour lives in:
//   hooks/useMcpServers        — connected tools (persisted to localStorage)
//   hooks/useOrbVoiceSession   — Realtime connection, orb state, spoken nudges
//   hooks/useAudioPlaybackElement — the hidden <audio> the assistant plays into
//   lib/mcpServers             — pure logic (approval gating, session payload)
// Keep it that way: anything that isn't "what goes where on screen" belongs
// in one of those, where it can be tested without rendering this component.

const DEFAULT_THEME = OrbTheme.LiquidGlass;
// Liquid Glass is the only theme we want users to see for now — the other
// themes stay in the codebase, but the switcher that exposes them is hidden.
const SHOW_THEME_SWITCHER = false;

export default function OrbShowcase() {
  const { data: session, status: authStatus } = useSession();
  const isAuthenticated = authStatus === 'authenticated' && Boolean(session?.user);

  const [theme, setTheme] = useState<OrbTheme>(DEFAULT_THEME);
  const [showToolOverlay, setShowToolOverlay] = useState(false);

  const tools = useMcpServers();
  const onboarding = useOnboarding(isAuthenticated);
  const audioElement = useAudioPlaybackElement();
  const voice = useOrbVoiceSession({ mcpServers: tools.servers, onboarding, audioElement });

  if (!isAuthenticated) {
    return <SignInLanding theme={theme} onSignIn={() => void signIn('google')} />;
  }

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-slate-950 text-slate-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(56,189,248,0.12),transparent_60%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_bottom,rgba(168,85,247,0.08),transparent_55%)]" />

      {/*
        Three fixed bands — chrome / orb / action — as an explicit grid rather
        than a flex column with ad-hoc padding. The middle 1fr row is what
        actually centres the orb: it gets exactly the space the header and the
        action dock don't claim, so the orb sits at the optical centre of the
        remaining viewport at every height instead of drifting.

        dvh (not vh) so mobile browser chrome collapsing doesn't push the dock
        under the fold, and safe-area insets on both ends.

        --orb-size is the visualiser's *box*; --orb-diameter is the sphere drawn
        inside it, which the Liquid Glass scene insets to 71.5% of that box. The
        mic and the skills grid both measure themselves against the diameter, so
        the whole dock lines up with the orb's silhouette rather than with the
        invisible box around it.
      */}
      <div
        className="relative grid h-[100dvh] min-h-[100dvh] grid-rows-[auto_1fr_auto]"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          '--orb-size': 'min(62vw, 320px)',
          '--orb-diameter': 'calc(var(--orb-size) * 0.715)',
        } as React.CSSProperties}
      >
        {/* Wordmark is optically centred on the screen axis (the orb's axis), so
            it sits in the flow centre with the settings control floated out of
            it — a justify-between row would push it off-centre by the gear.

            z-20 is load-bearing: <main> comes later in the DOM, so without it
            the orb paints over the settings dropdown (e2e/smoke.spec.ts checks
            this). */}
        <header className="relative z-20 flex items-center justify-center px-5 pt-4 sm:px-8 sm:pt-6">
          <p className="font-orby text-[0.9rem] uppercase leading-none tracking-[0.5em] text-slate-200/90 [text-shadow:0_0_18px_rgba(129,140,248,0.45)] sm:text-base">
            <span className="pl-[0.5em]">Orby</span>
          </p>
          <div className="absolute right-5 top-1/2 -translate-y-1/2 sm:right-8">
            <SettingsMenu
              toolLabel={tools.toolLabel}
              toolsConnected={tools.isConnected}
              onOpenTools={() => setShowToolOverlay(true)}
              onSignOut={() => void signOut({ callbackUrl: '/', redirect: true })}
            />
          </div>
        </header>

        <main data-testid="orb-row" className="relative flex min-h-0 flex-col items-center justify-center gap-4 px-5 sm:px-8">
          {voice.graduationBannerStage !== null && (
            <GraduationBanner stage={voice.graduationBannerStage} onDismiss={voice.dismissGraduationBanner} />
          )}

          {/* The orb is capped by width (--orb-size) but sized by the height it
              actually has: `h-full` + `aspect-[1/1.12]` derive the width from
              this row, and max-width clamps it on tall screens, so whichever
              axis is scarcer wins. `min-w-0 w-auto` is load-bearing — without
              it CSS's automatic minimum size lets the scene's own min-content
              width override the aspect ratio, and the orb overflows the row
              instead of shrinking (see docs/orb-layout.md).

              This deliberately replaces an earlier `46dvh` term. A fraction of
              the *viewport* is not the orb's budget; the viewport minus the
              header and the dock is. Those drift apart every time the dock
              changes, and the orb silently overflows out of view when they do. */}
          <div className="flex min-h-0 w-full flex-1 items-center justify-center">
            <div className="aspect-[1/1.12] h-full w-auto min-w-0 max-w-[var(--orb-size)]">
              <OrbVisualizer theme={theme} state={voice.conversationState} analysis={voice.analysis} />
            </div>
          </div>

          <p aria-live="polite" className="text-[0.7rem] font-medium uppercase tracking-[0.35em] text-slate-400">
            {voice.orbCaption}
          </p>
        </main>

        {/* Action dock: the mic is the only thing in the thumb zone, with the
            skills rail directly beneath it — close enough to read as "what you
            can say into this", far enough not to be mistaken for a control. */}
        <div data-testid="action-dock" className="flex flex-col items-center gap-2 px-5 pb-5 pt-2 sm:px-8 sm:pb-8">
          <MicButton sessionStatus={voice.sessionStatus} onToggle={() => void voice.toggleConnection()} />
          <CapabilityChecklist data={onboarding.capabilities} />
        </div>

        {SHOW_THEME_SWITCHER && <ThemeSwitcher theme={theme} onChange={setTheme} />}
      </div>

      {showToolOverlay && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 px-4">
          <ToolsOverlay
            servers={tools.servers}
            onClose={() => setShowToolOverlay(false)}
            onConnected={tools.setServers}
          />
        </div>
      )}
    </div>
  );
}
