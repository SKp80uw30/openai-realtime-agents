"use client";

import React from 'react';
import { OrbVisualizer } from '@/app/components/orb/OrbVisualizer';
import { DEFAULT_ANALYSIS } from '@/app/components/orb/hooks/useOrbAudioAnalysis';
import { OrbState, OrbTheme } from '@/app/components/orb/types';

const ICON_PROPS = {
  width: 14,
  height: 14,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

const LANDING_CAPABILITIES: { label: string; icon: React.ReactNode }[] = [
  {
    label: 'Gmail',
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="m2 6 10 7 10-7" />
      </svg>
    ),
  },
  {
    label: 'Calendar',
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M3 9h18M8 2v4M16 2v4" />
      </svg>
    ),
  },
  {
    label: 'Drive',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M8 2 2 12l4 8h12l4-8-6-10z" />
        <path d="M6 20 12 10l6 10" />
      </svg>
    ),
  },
];

interface Props {
  theme: OrbTheme;
  onSignIn: () => void;
}

// Shown to signed-out visitors. The orb idles here — there's no session yet,
// so it gets a silent analysis rather than live audio.
export default function SignInLanding({ theme, onSignIn }: Props) {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-slate-950 text-slate-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(56,189,248,0.16),transparent_60%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_bottom,rgba(168,85,247,0.12),transparent_55%)]" />

      <div className="relative flex h-screen flex-col items-center overflow-hidden px-6 py-6 sm:py-8">
        <div className="flex w-full items-center justify-between">
          <p className="font-orby text-[0.9rem] uppercase leading-none tracking-[0.5em] text-slate-200/90 [text-shadow:0_0_18px_rgba(129,140,248,0.45)]">
            Orby
          </p>
          <span className="text-[0.65rem] font-medium uppercase tracking-[0.2em] text-slate-500">
            Research Preview
          </span>
        </div>

        <div className="flex w-full flex-1 flex-col items-center justify-center gap-5 text-center">
          <div className="w-[min(46vw,220px)] sm:w-[min(38vw,280px)]">
            <OrbVisualizer theme={theme} state={OrbState.Idle} analysis={DEFAULT_ANALYSIS} />
          </div>

          <div className="max-w-xl space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Hands-Free Email</h1>
            <p className="text-lg font-medium tracking-tight text-slate-400 sm:text-xl">AI Voice Agent</p>
          </div>

          <button
            type="button"
            onClick={onSignIn}
            className="group relative overflow-hidden rounded-full border border-cyan-300/40 bg-gradient-to-r from-cyan-500/20 via-sky-500/20 to-purple-500/20 px-8 py-3.5 text-base font-semibold text-white shadow-[0_0_30px_rgba(56,189,248,0.3)] transition hover:border-cyan-200/60 hover:shadow-[0_0_50px_rgba(168,85,247,0.45)]"
          >
            <span className="relative">Login with Google</span>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {LANDING_CAPABILITIES.map(({ label, icon }) => (
              <div
                key={label}
                className="flex items-center gap-2 rounded-full border border-slate-200/15 bg-slate-900/60 px-3.5 py-1.5 text-xs font-medium text-slate-300 backdrop-blur"
              >
                <span className="text-cyan-300">{icon}</span>
                {label}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
