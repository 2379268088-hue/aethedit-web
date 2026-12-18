import { useEffect, useState } from 'react';

export type MotionPreference = 'on' | 'off';

const STORAGE_KEY = 'aeth-motion';
const CHANGE_EVENT = 'aeth-motion-change';

function browserPreference(): MotionPreference {
  if (typeof window === 'undefined') return 'on';

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'on' || stored === 'off') return stored;
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }

  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'off' : 'on';
}

function syncDocument(preference: MotionPreference): void {
  if (typeof document !== 'undefined' && document.body) {
    document.body.dataset.motion = preference;
  }
}

export function readMotionPreference(): MotionPreference {
  return browserPreference();
}

export function saveMotionPreference(preference: MotionPreference): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // Keep the in-memory and document state useful even without storage access.
    }
  }
  syncDocument(preference);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
}

export function useMotionPreference(): [MotionPreference, (preference: MotionPreference) => void] {
  const [preference, setPreference] = useState<MotionPreference>(browserPreference);

  useEffect(() => {
    const update = () => setPreference(browserPreference());
    syncDocument(browserPreference());
    window.addEventListener(CHANGE_EVENT, update);
    window.addEventListener('storage', update);

    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    media?.addEventListener?.('change', update);

    return () => {
      window.removeEventListener(CHANGE_EVENT, update);
      window.removeEventListener('storage', update);
      media?.removeEventListener?.('change', update);
    };
  }, []);

  const save = (next: MotionPreference) => {
    saveMotionPreference(next);
    setPreference(next);
  };

  return [preference, save];
}
