import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
}

interface ToastEntry {
  id: number;
  message: string;
  tone: ToastTone;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TOAST_DURATION = 3600;
const MAX_VISIBLE_TOASTS = 4;

const styles = `
  .aeth-notices {
    position: fixed;
    z-index: 1200;
    right: max(24px, env(safe-area-inset-right, 0px));
    bottom: max(24px, env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 9px;
    width: min(390px, calc(100vw - 48px));
    pointer-events: none;
  }

  .aeth-notice {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 11px;
    max-width: 100%;
    min-height: 44px;
    padding: 5px 7px 5px 17px;
    border: 1px solid rgba(24, 46, 59, .16);
    border-radius: 24px;
    background: #fcfdfe;
    color: #182e3b;
    font-size: 13px;
    font-weight: 400;
    line-height: 1.65;
    letter-spacing: .025em;
    pointer-events: auto;
  }

  .aeth-notice__dot {
    flex: 0 0 6px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #566f7d;
  }

  .aeth-notice[data-tone="success"] .aeth-notice__dot {
    background: #3e7069;
  }

  .aeth-notice[data-tone="error"] {
    border-color: rgba(153, 76, 37, .31);
    color: #994c25;
  }

  .aeth-notice[data-tone="error"] .aeth-notice__dot {
    background: #994c25;
  }

  .aeth-notice__message {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .aeth-notice__close {
    appearance: none;
    display: inline-grid;
    flex: 0 0 32px;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: #566f7d;
    cursor: pointer;
  }

  .aeth-notice__close:hover {
    color: #182e3b;
    background: rgba(24, 46, 59, .045);
  }

  .aeth-notice__close:focus-visible {
    outline: 1px solid #994c25;
    outline-offset: 1px;
  }

  @keyframes aeth-notice-arrive {
    from { opacity: 0; transform: translateY(5px); }
    to { opacity: 1; transform: translateY(0); }
  }

  @media (prefers-reduced-motion: no-preference) {
    body:not([data-motion="off"]) .aeth-notice {
      animation: aeth-notice-arrive 220ms cubic-bezier(.22, .61, .36, 1) both;
    }
  }

  @media (max-width: 560px) {
    .aeth-notices {
      right: max(16px, env(safe-area-inset-right, 0px));
      bottom: max(16px, env(safe-area-inset-bottom, 0px));
      width: calc(100vw - 32px);
    }
  }
`;

function ToastItem({
  entry,
  onDismiss,
}: {
  entry: ToastEntry;
  onDismiss: (id: number) => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onDismiss(entry.id);
    }, TOAST_DURATION);

    return () => window.clearTimeout(timer);
  }, [entry.id, onDismiss]);

  return (
    <div className="aeth-notice" data-tone={entry.tone}>
      <span className="aeth-notice__dot" aria-hidden="true" />
      <span className="aeth-notice__message">{entry.message}</span>
      <button
        type="button"
        className="aeth-notice__close"
        aria-label="关闭通知"
        onClick={() => onDismiss(entry.id)}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5" />
        </svg>
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<ToastEntry[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setEntries((current) => current.filter((entry) => entry.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const text = message.trim();
      if (!text) return;

      const entry: ToastEntry = {
        id: ++nextId.current,
        message: text,
        tone,
      };

      setEntries((current) => [
        ...current.slice(-(MAX_VISIBLE_TOASTS - 1)),
        entry,
      ]);
    },
    [],
  );

  const value = useMemo<ToastContextValue>(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <style>{styles}</style>
      <div
        className="aeth-notices"
        aria-live="polite"
        aria-relevant="additions text"
        aria-atomic="false"
      >
        {entries.map((entry) => (
          <ToastItem key={entry.id} entry={entry} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error('useToast must be used within ToastProvider.');
  }

  return context;
}

export default ToastProvider;
