"use client";

import { STAGE_LABELS } from '@/app/agentConfigs/emailAgent';
import type { OnboardingStage } from '@/app/types/onboarding';

interface Props {
  stage: number;
  onDismiss: () => void;
}

export default function GraduationBanner({ stage, onDismiss }: Props) {
  return (
    <div className="absolute inset-x-5 top-0 flex items-center justify-between gap-3 rounded-xl border border-cyan-400/30 bg-gradient-to-r from-cyan-500/10 via-sky-500/10 to-purple-500/10 px-4 py-3 text-sm text-cyan-100 sm:inset-x-8">
      <span>
        You&apos;ve unlocked <strong>{STAGE_LABELS[stage as OnboardingStage]}</strong> — new things are possible now
        hands-free.
      </span>
      <button type="button" onClick={onDismiss} className="shrink-0 text-xs text-cyan-200/70 hover:text-cyan-100">
        Dismiss
      </button>
    </div>
  );
}
