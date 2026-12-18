import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useAuth, type AuthContextValue } from '../context/AuthContext';
import { ApiError } from '../lib/types';

const styles = `
  .aeth-auth {
    box-sizing: border-box;
    position: fixed;
    z-index: 1100;
    inset: 0;
    width: 100%;
    max-width: none;
    height: 100%;
    max-height: none;
    margin: 0;
    padding: max(24px, env(safe-area-inset-top, 0px)) 20px
      max(24px, env(safe-area-inset-bottom, 0px));
    overflow: auto;
    overscroll-behavior: contain;
    border: 0;
    background: rgba(24, 46, 59, .19);
    color: #182e3b;
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    -webkit-font-smoothing: antialiased;
  }

  .aeth-auth[open] {
    display: flex;
  }

  .aeth-auth::backdrop {
    background: transparent;
  }

  .aeth-auth__sheet {
    position: relative;
    box-sizing: border-box;
    flex: none;
    width: min(100%, 432px);
    margin: auto;
    padding: 43px 44px 40px;
    border: 1px solid rgba(24, 46, 59, .17);
    border-radius: 3px;
    background: #f6f8fa;
    color: #182e3b;
    box-shadow: none;
  }

  .aeth-auth__close,
  .aeth-auth__reveal,
  .aeth-auth__submit,
  .aeth-auth__retry {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .aeth-auth__close {
    position: absolute;
    top: 15px;
    right: 15px;
    width: 38px;
    height: 38px;
    color: #566f7d;
    transition: color 180ms ease;
  }

  .aeth-auth__close:hover,
  .aeth-auth__reveal:hover {
    color: #994c25;
  }

  .aeth-auth__eyebrow {
    display: flex;
    align-items: center;
    gap: 11px;
    margin: 0 0 14px;
    color: #566f7d;
    font-family: var(--mono, ui-monospace, monospace);
    font-size: 10px;
    font-weight: 400;
    line-height: 1.5;
    letter-spacing: .14em;
  }

  .aeth-auth__eyebrow::before {
    width: 17px;
    height: 1px;
    background: #994c25;
    content: "";
  }

  .aeth-auth__title {
    margin: 0;
    color: #182e3b;
    font-family: var(--serif, "Songti SC", "STSong", serif);
    font-size: 33px;
    font-weight: 400;
    line-height: 1.45;
    letter-spacing: .045em;
  }

  .aeth-auth__field {
    margin-top: 33px;
  }

  .aeth-auth__label {
    display: block;
    margin-bottom: 10px;
    color: #354f5d;
    font-size: 13px;
    line-height: 1.6;
    letter-spacing: .07em;
  }

  .aeth-auth__input-line {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    min-height: 49px;
    border: 1px solid rgba(24, 46, 59, .21);
    border-radius: 2px;
    background: #fcfdfe;
    transition: border-color 180ms ease;
  }

  .aeth-auth__input-line:focus-within {
    border-color: #354f5d;
  }

  .aeth-auth__input-line[data-invalid="true"] {
    border-color: #994c25;
  }

  .aeth-auth__input {
    appearance: none;
    box-sizing: border-box;
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
    height: 47px;
    padding: 0 0 0 14px;
    border: 0;
    outline: none;
    background: transparent;
    color: #182e3b;
    font: inherit;
    font-size: 16px;
    line-height: 1.5;
    letter-spacing: .04em;
    caret-color: #994c25;
  }

  .aeth-auth__input[type="password"] {
    letter-spacing: .15em;
  }

  .aeth-auth__input::-ms-reveal {
    display: none;
  }

  .aeth-auth__input:read-only {
    color: #566f7d;
  }

  .aeth-auth__reveal {
    flex: 0 0 46px;
    width: 46px;
    height: 44px;
    color: #566f7d;
    transition: color 180ms ease;
  }

  .aeth-auth__feedback {
    min-height: 22px;
    margin-top: 9px;
    color: #566f7d;
    font-size: 12px;
    line-height: 1.75;
    letter-spacing: .025em;
    overflow-wrap: anywhere;
  }

  .aeth-auth__feedback[data-error="true"] {
    color: #994c25;
  }

  .aeth-auth__feedback p {
    margin: 0;
  }

  .aeth-auth__submit,
  .aeth-auth__retry {
    width: 100%;
    min-height: 48px;
    margin-top: 20px;
    gap: 15px;
    border: 1px solid #182e3b;
    border-radius: 2px;
    background: #182e3b;
    color: #fcfdfe;
    font-size: 14px;
    font-weight: 400;
    letter-spacing: .1em;
    transition: background-color 200ms ease, border-color 200ms ease;
  }

  .aeth-auth__submit svg {
    transition: transform 260ms cubic-bezier(.22, .61, .36, 1);
  }

  .aeth-auth__submit:not(:disabled):hover,
  .aeth-auth__retry:not(:disabled):hover {
    border-color: #354f5d;
    background: #354f5d;
  }

  .aeth-auth__submit:not(:disabled):hover svg {
    transform: translateX(3px);
  }

  .aeth-auth__submit:disabled,
  .aeth-auth__retry:disabled {
    border-color: rgba(24, 46, 59, .13);
    background: #e7edf0;
    color: #566f7d;
    cursor: default;
  }

  .aeth-auth__submit[aria-busy="true"] {
    cursor: wait;
  }

  .aeth-auth__close:focus-visible,
  .aeth-auth__reveal:focus-visible,
  .aeth-auth__submit:focus-visible,
  .aeth-auth__retry:focus-visible {
    outline: 1px solid #994c25;
    outline-offset: 3px;
  }

  @keyframes aeth-auth-arrive {
    from { opacity: 0; transform: translateY(7px); }
    to { opacity: 1; transform: translateY(0); }
  }

  @media (prefers-reduced-motion: no-preference) {
    body:not([data-motion="off"]) .aeth-auth[open] .aeth-auth__sheet {
      animation: aeth-auth-arrive 280ms cubic-bezier(.22, .61, .36, 1) both;
    }
  }

  @media (max-width: 480px) {
    .aeth-auth__sheet {
      padding: 38px 26px 30px;
    }

    .aeth-auth__title {
      font-size: 30px;
    }

    .aeth-auth__field {
      margin-top: 28px;
    }

    .aeth-auth__close {
      top: 11px;
      right: 11px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .aeth-auth__sheet *,
    .aeth-auth__submit svg {
      transition: none;
    }

    .aeth-auth__submit:not(:disabled):hover svg {
      transform: none;
    }
  }

  body[data-motion="off"] .aeth-auth__sheet * {
    transition: none;
  }

  body[data-motion="off"] .aeth-auth__submit svg {
    transform: none;
  }
`;

function describeLoginError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) {
      return '口令不正确，请重新输入。';
    }

    if (error.status === 429) {
      return '尝试次数较多，请稍后再试。';
    }

    if (error.status === 0) {
      return '暂时无法连接，请检查网络后重试。';
    }

    if (error.status >= 500) {
      return '服务暂时不可用，请稍后重试。';
    }
  }

  return error instanceof Error && error.message
    ? error.message
    : '未能通过验证，请稍后重试。';
}

function PassphraseDialog({
  passwordConfigured,
  statusUnavailable,
  loading,
  closeAuthModal,
  login,
  refresh,
}: AuthContextValue) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const submitting = useRef(false);

  const titleId = useId();
  const inputId = useId();
  const feedbackId = useId();

  const [password, setPassword] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const needsStatusCheck = !loading && !passwordConfigured;
  const canSubmit =
    password.length > 0 && passwordConfigured && !loading && !pending;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    mounted.current = true;

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const previousOverflow = document.body.style.overflow;
    const supportsModal = typeof dialog.showModal === 'function';

    const inertSiblings: Element[] = [];

    if (supportsModal) {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');

      for (const sibling of Array.from(document.body.children)) {
        if (sibling === dialog || sibling.hasAttribute('inert')) continue;
        sibling.setAttribute('inert', '');
        inertSiblings.push(sibling);
      }
    }

    document.body.style.overflow = 'hidden';
    inputRef.current?.focus({ preventScroll: true });

    const handleKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeAuthModal();
        return;
      }

      if (event.key !== 'Tab') return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        event.preventDefault();
        return;
      }

      const active = document.activeElement;

      if (!active || !dialog.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const confineFocus = (event: FocusEvent) => {
      if (
        mounted.current &&
        event.target instanceof Node &&
        !dialog.contains(event.target)
      ) {
        inputRef.current?.focus({ preventScroll: true });
      }
    };

    document.addEventListener('keydown', handleKey, true);
    document.addEventListener('focusin', confineFocus);

    return () => {
      mounted.current = false;
      document.removeEventListener('keydown', handleKey, true);
      document.removeEventListener('focusin', confineFocus);

      if (supportsModal && dialog.open) {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }

      for (const sibling of inertSiblings) {
        sibling.removeAttribute('inert');
      }

      document.body.style.overflow = previousOverflow;

      if (previousFocus?.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [closeAuthModal]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canSubmit || submitting.current) return;

    submitting.current = true;
    setPending(true);
    setError('');

    try {
      await login(password);
    } catch (cause) {
      if (!mounted.current) return;

      setError(describeLoginError(cause));
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    } finally {
      submitting.current = false;
      if (mounted.current) setPending(false);
    }
  };

  const handleRetry = async () => {
    if (loading || pending) return;

    setError('');
    await refresh();

    if (mounted.current) {
      inputRef.current?.focus({ preventScroll: true });
    }
  };

  const feedback = error
    ? error
    : statusUnavailable
      ? '暂时无法读取登录状态，请重新连接。'
      : needsStatusCheck
        ? '本站尚未设置创作者口令。'
        : loading && !pending
          ? '正在确认登录状态…'
          : '';

  return (
    <dialog
      ref={dialogRef}
      className="aeth-auth"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={feedbackId}
      onCancel={(event) => {
        event.preventDefault();
        closeAuthModal();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeAuthModal();
      }}
    >
      <style>{styles}</style>

      <form
        className="aeth-auth__sheet"
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
      >
        <button
          type="button"
          className="aeth-auth__close"
          aria-label="关闭登录窗口"
          onClick={closeAuthModal}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 4l12 12M16 4 4 16" />
          </svg>
        </button>

        <p className="aeth-auth__eyebrow" lang="en">
          CREATOR ACCESS
        </p>

        <h2 className="aeth-auth__title" id={titleId}>
          创作者通行
        </h2>

        <div className="aeth-auth__field">
          <label className="aeth-auth__label" htmlFor={inputId}>
            管理口令
          </label>

          <div
            className="aeth-auth__input-line"
            data-invalid={error ? 'true' : 'false'}
          >
            <input
              ref={inputRef}
              className="aeth-auth__input"
              id={inputId}
              name="password"
              type={revealed ? 'text' : 'password'}
              value={password}
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              required
              readOnly={pending || needsStatusCheck}
              aria-invalid={Boolean(error)}
              aria-describedby={feedbackId}
              onChange={(event) => {
                setPassword(event.currentTarget.value);
                if (error) setError('');
              }}
            />

            <button
              type="button"
              className="aeth-auth__reveal"
              aria-label={revealed ? '隐藏口令' : '显示口令'}
              aria-pressed={revealed}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setRevealed((current) => !current)}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {revealed ? (
                  <>
                    <path d="M3 3l18 18M10.6 5.2c.46-.13.93-.2 1.4-.2 5.8 0 9.5 7 9.5 7a19 19 0 0 1-3.1 3.9M6.1 6.8A19.7 19.7 0 0 0 2.5 12S6.2 19 12 19c1.23 0 2.36-.32 3.39-.82M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                  </>
                ) : (
                  <>
                    <path d="M2.5 12S6.2 5 12 5s9.5 7 9.5 7-3.7 7-9.5 7-9.5-7-9.5-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </>
                )}
              </svg>
            </button>
          </div>

          <div
            id={feedbackId}
            className="aeth-auth__feedback"
            data-error={error || statusUnavailable ? 'true' : 'false'}
            aria-live="polite"
            aria-atomic="true"
          >
            {feedback && <p>{feedback}</p>}
          </div>
        </div>

        {needsStatusCheck ? (
          <button
            type="button"
            className="aeth-auth__retry"
            onClick={() => void handleRetry()}
          >
            重新确认
          </button>
        ) : (
          <button
            type="submit"
            className="aeth-auth__submit"
            disabled={!canSubmit}
            aria-busy={pending}
          >
            <span>{pending ? '正在验证…' : '进入管理'}</span>
            {!pending && (
              <svg
                width="22"
                height="12"
                viewBox="0 0 22 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M1 6h20M16 1l5 5-5 5" />
              </svg>
            )}
          </button>
        )}
      </form>
    </dialog>
  );
}

export function AuthModal() {
  const auth = useAuth();

  if (!auth.modalOpen || typeof document === 'undefined') return null;

  return createPortal(<PassphraseDialog {...auth} />, document.body);
}

export default AuthModal;
