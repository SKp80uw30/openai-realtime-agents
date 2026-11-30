"use client";

import { useEffect, useState } from 'react';

// A hidden <audio> element the Realtime API plays the assistant's voice into.
// Created client-side only and removed on unmount so it can't leak.
export function useAudioPlaybackElement(): HTMLAudioElement | undefined {
  const [element, setElement] = useState<HTMLAudioElement | undefined>(undefined);

  useEffect(() => {
    const el = document.createElement('audio');
    el.autoplay = true;
    el.style.display = 'none';
    document.body.appendChild(el);
    setElement(el);

    return () => {
      el.pause();
      el.srcObject = null;
      document.body.removeChild(el);
      setElement(undefined);
    };
  }, []);

  return element;
}
