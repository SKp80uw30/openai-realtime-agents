"use client";

import { ORB_THEME_LABELS, ORB_THEME_ORDER, OrbTheme } from '@/app/components/orb/types';

interface Props {
  theme: OrbTheme;
  onChange: (theme: OrbTheme) => void;
}

// Developer-facing theme cycler. Hidden in the product (see SHOW_THEME_SWITCHER
// in OrbShowcase) — Liquid Glass is the only theme users see for now.
export default function ThemeSwitcher({ theme, onChange }: Props) {
  const index = ORB_THEME_ORDER.indexOf(theme);
  const step = (delta: number) =>
    onChange(ORB_THEME_ORDER[(index + delta + ORB_THEME_ORDER.length) % ORB_THEME_ORDER.length]);
  const buttonClass =
    'rounded-full border border-slate-200/20 bg-slate-800/60 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700/70 transition';

  return (
    <footer className="pointer-events-none absolute bottom-10 left-0 right-0 flex justify-center px-4">
      <div className="pointer-events-auto flex items-center gap-6 rounded-full border border-slate-200/20 bg-slate-900/70 px-6 py-3 shadow-[0_20px_40px_rgba(15,23,42,0.45)] backdrop-blur">
        <button type="button" onClick={() => step(-1)} className={buttonClass}>
          ←
        </button>
        <div className="text-center">
          <p className="text-[0.65rem] uppercase tracking-[0.35em] text-slate-400">Theme</p>
          <p className="text-base font-semibold text-slate-100">{ORB_THEME_LABELS[theme]}</p>
        </div>
        <button type="button" onClick={() => step(1)} className={buttonClass}>
          →
        </button>
      </div>
    </footer>
  );
}
