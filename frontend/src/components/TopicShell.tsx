import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { TopicId } from '../lib/types';

export interface TopicShellProps {
  topic: TopicId;
  indexLabel: string;
  enLabel: string;
  actionSlot?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}

const styles = `
  .aeth-topic {
    --topic-ground: #f6f8fa;
    --topic-ink: #182e3b;
    --topic-mid: #354f5d;
    --topic-muted: #566f7d;
    --topic-rust: #994c25;
    --topic-rule: rgba(24, 46, 59, .13);
    --topic-gutter: clamp(24px, 5.2vw, 88px);
    --topic-measure: 1080px;
    box-sizing: border-box;
    min-height: 100vh;
    min-height: 100svh;
    background: var(--topic-ground);
    color: var(--topic-ink);
    isolation: isolate;
    -webkit-font-smoothing: antialiased;
  }

  .aeth-topic[data-wide="true"] {
    --topic-measure: 1360px;
  }

  .aeth-topic__bar {
    position: sticky;
    top: 0;
    z-index: 30;
    box-sizing: border-box;
    border-bottom: 1px solid transparent;
    background: var(--topic-ground);
    transition: border-color 220ms ease;
  }

  .aeth-topic__bar[data-scrolled="true"] {
    border-bottom-color: var(--topic-rule);
  }

  .aeth-topic__bar-inner {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    width: 100%;
    max-width: 1720px;
    min-height: 78px;
    margin-inline: auto;
    padding: 12px var(--topic-gutter);
  }

  .aeth-topic__return,
  .aeth-topic__login,
  .aeth-topic__logout {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 40px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--topic-mid);
    font: inherit;
    font-size: 13px;
    font-weight: 400;
    line-height: 1.5;
    letter-spacing: .055em;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    transition: color 180ms ease;
    -webkit-tap-highlight-color: transparent;
  }

  .aeth-topic__return {
    flex: 0 0 auto;
    gap: 12px;
  }

  .aeth-topic__return svg {
    display: block;
    flex: none;
    transition: transform 320ms cubic-bezier(.22, .61, .36, 1);
  }

  .aeth-topic__return:is(:hover, :focus-visible) svg {
    transform: translateX(-4px);
  }

  .aeth-topic__return:is(:hover, :focus-visible),
  .aeth-topic__login:is(:hover, :focus-visible),
  .aeth-topic__logout:is(:hover, :focus-visible) {
    color: var(--topic-rust);
  }

  .aeth-topic__return:focus-visible,
  .aeth-topic__login:focus-visible,
  .aeth-topic__logout:focus-visible {
    outline: 1px solid var(--topic-rust);
    outline-offset: 5px;
  }

  .aeth-topic__right {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: clamp(20px, 3vw, 44px);
    min-width: 0;
  }

  .aeth-topic__index {
    display: inline-flex;
    align-items: baseline;
    gap: 9px;
    color: var(--topic-muted);
    font-family: var(--mono, ui-monospace, monospace);
    font-size: 11px;
    font-weight: 400;
    line-height: 1.6;
    letter-spacing: .105em;
    white-space: nowrap;
  }

  .aeth-topic__index-number {
    color: var(--topic-mid);
    font-variant-numeric: tabular-nums;
  }

  .aeth-topic__index-dash {
    color: rgba(53, 79, 93, .55);
    letter-spacing: 0;
  }

  .aeth-topic__login,
  .aeth-topic__logout {
    flex: none;
    color: var(--topic-muted);
    font-size: 12px;
  }

  .aeth-topic__login svg {
    flex: none;
  }

  .aeth-topic__session {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 10px 19px;
    min-width: 0;
  }

  .aeth-topic__session-dot {
    display: inline-block;
    flex: 0 0 5px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--topic-rust);
  }

  .aeth-topic__actions {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 12px;
    min-width: 0;
  }

  .aeth-topic__logout {
    position: relative;
    padding-left: 19px;
  }

  .aeth-topic__logout::before {
    position: absolute;
    top: 50%;
    left: 0;
    width: 1px;
    height: 13px;
    background: var(--topic-rule);
    transform: translateY(-50%);
    content: "";
  }

  .aeth-topic__logout:disabled {
    opacity: .6;
    cursor: wait;
  }

  .aeth-topic__main {
    box-sizing: border-box;
    width: min(
      var(--topic-measure),
      calc(100% - var(--topic-gutter) - var(--topic-gutter))
    );
    min-width: 0;
    margin-inline: auto;
    padding-top: clamp(46px, 7.3vw, 112px);
    padding-bottom: clamp(90px, 12vw, 188px);
  }

  .aeth-topic__main :where(h1, h2, h3) {
    font-family: var(--serif, "Songti SC", "STSong", serif);
    font-weight: 400;
  }

  @media (max-width: 800px) {
    .aeth-topic__bar-inner {
      min-height: 68px;
      gap: 16px;
    }

    .aeth-topic__right {
      gap: 20px;
    }

    .aeth-topic__session {
      gap: 8px 13px;
    }

    .aeth-topic__logout {
      padding-left: 13px;
    }

    .aeth-topic__bar-inner[data-authenticated="true"] {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 3px 16px;
    }

    .aeth-topic__bar-inner[data-authenticated="true"]
      .aeth-topic__right {
      display: contents;
    }

    .aeth-topic__bar-inner[data-authenticated="true"]
      .aeth-topic__session {
      grid-column: 2;
      grid-row: 1;
    }

    .aeth-topic__bar-inner[data-authenticated="true"]
      .aeth-topic__index {
      grid-column: 1 / -1;
      grid-row: 2;
      justify-self: end;
    }
  }

  @media (max-width: 639px) {
    .aeth-topic {
      --topic-gutter: 20px;
    }

    .aeth-topic__bar-inner {
      min-height: 64px;
      padding-block: 9px;
    }

    .aeth-topic__return {
      gap: 8px;
      font-size: 12px;
    }

    .aeth-topic__return svg {
      width: 21px;
    }

    .aeth-topic__right {
      gap: 10px;
    }

    .aeth-topic__index {
      gap: 6px;
      font-size: 10px;
      letter-spacing: .065em;
    }

    .aeth-topic__login {
      width: 36px;
      margin-right: -9px;
    }

    .aeth-topic__login-text {
      display: none;
    }

    .aeth-topic__logout {
      font-size: 11px;
    }

    .aeth-topic__main {
      padding-top: 42px;
    }
  }

  @media (max-width: 359px) {
    .aeth-topic {
      --topic-gutter: 16px;
    }

    .aeth-topic__bar-inner {
      gap: 8px;
    }

    .aeth-topic__index {
      font-size: 9px;
      letter-spacing: .025em;
    }

    .aeth-topic__session {
      gap: 6px 9px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .aeth-topic__bar,
    .aeth-topic__return,
    .aeth-topic__return svg,
    .aeth-topic__login,
    .aeth-topic__logout {
      transition: none;
    }

    .aeth-topic__return:is(:hover, :focus-visible) svg {
      transform: none;
    }
  }

  body[data-motion="off"] .aeth-topic__bar,
  body[data-motion="off"] .aeth-topic__return,
  body[data-motion="off"] .aeth-topic__return svg,
  body[data-motion="off"] .aeth-topic__login,
  body[data-motion="off"] .aeth-topic__logout {
    transition: none;
  }

  body[data-motion="off"] .aeth-topic__return svg {
    transform: none;
  }
`;

export function TopicShell({
  topic,
  indexLabel,
  enLabel,
  actionSlot,
  wide = false,
  children,
}: TopicShellProps) {
  const { authenticated, loading, openAuthModal, logout } = useAuth();
  const { showToast } = useToast();

  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 2);

    update();
    window.addEventListener('scroll', update, { passive: true });

    return () => window.removeEventListener('scroll', update);
  }, []);

  const handleLogout = async () => {
    if (loading) return;

    try {
      await logout();
      showToast('已退出管理。', 'success');
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : '未能退出管理，请稍后重试。',
        'error',
      );
    }
  };

  return (
    <div
      className="aeth-topic"
      data-topic={topic}
      data-wide={wide ? 'true' : 'false'}
    >
      <style>{styles}</style>

      <header
        className="aeth-topic__bar"
        data-scrolled={scrolled ? 'true' : 'false'}
      >
        <div
          className="aeth-topic__bar-inner"
          data-authenticated={authenticated ? 'true' : 'false'}
        >
          <Link
            className="aeth-topic__return"
            to={{ pathname: '/', hash: '#' + topic }}
          >
            <svg
              width="25"
              height="14"
              viewBox="0 0 25 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M24 7H1.5M7.5 1l-6 6 6 6" />
            </svg>
            <span>返回卷轴</span>
          </Link>

          <div className="aeth-topic__right">
            <span className="aeth-topic__index" lang="en">
              <span className="aeth-topic__index-number">{indexLabel}</span>
              <span className="aeth-topic__index-dash">—</span>
              <span>{enLabel}</span>
            </span>

            {authenticated ? (
              <div className="aeth-topic__session">
                <span
                  className="aeth-topic__session-dot"
                  role="img"
                  aria-label="创作者管理中"
                  title="创作者管理中"
                />

                {actionSlot != null && (
                  <div className="aeth-topic__actions">{actionSlot}</div>
                )}

                <button
                  type="button"
                  className="aeth-topic__logout"
                  disabled={loading}
                  onClick={() => void handleLogout()}
                >
                  退出管理
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="aeth-topic__login"
                aria-label="创作者登录"
                aria-haspopup="dialog"
                aria-keyshortcuts="Control+Shift+U Meta+Shift+U"
                title="创作者登录"
                onClick={openAuthModal}
              >
                <svg
                  width="15"
                  height="17"
                  viewBox="0 0 16 18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="2.25" y="7.5" width="11.5" height="9" rx="1.5" />
                  <path d="M4.5 7.5V5a3.5 3.5 0 0 1 7 0v2.5M8 11v2" />
                </svg>
                <span className="aeth-topic__login-text">创作者</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="aeth-topic__main">{children}</main>
    </div>
  );
}

export default TopicShell;
