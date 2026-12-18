import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { TopicId } from '../lib/types';
import { WinterBackdrop } from './WinterBackdrop';

export type LakePage = 'about' | 'visit' | 'more';

export interface LakeShellProps {
  page: LakePage;
  enLabel: string;
  scenic?: boolean;
  onExitScenic?: () => void;
  children: ReactNode;
}

const navigation: ReadonlyArray<{ page: LakePage; label: string }> = [
  { page: 'about', label: '关于' },
  { page: 'visit', label: '探访' },
  { page: 'more', label: '更多' },
];

function readOrigin(value: string | null): TopicId {
  switch (value) {
    case 'projects':
    case 'code':
    case 'photos':
    case 'reminder':
      return value;
    default:
      return 'projects';
  }
}

const styles = `
  .aeth-lake {
    --lake-ink: #182e3b;
    --lake-mid: #354f5d;
    --lake-muted: #566f7d;
    --lake-rust: #994c25;
    --lake-rule: rgba(24, 46, 59, .13);
    --lake-gutter: clamp(24px, 5.2vw, 88px);
    --lake-inset: max(
      var(--lake-gutter),
      env(safe-area-inset-left, 0px),
      env(safe-area-inset-right, 0px)
    );
    position: relative;
    isolation: isolate;
    box-sizing: border-box;
    min-height: 100vh;
    min-height: 100svh;
    padding-bottom: clamp(80px, 12vh, 156px);
    background: #e8eff2;
    color: var(--lake-ink);
    -webkit-font-smoothing: antialiased;
  }

  .aeth-lake > .aeth-back {
    position: fixed;
    inset: 0;
    z-index: 0;
    pointer-events: none;
  }

  .aeth-lake > .aeth-back > .aeth-fog {
    background: linear-gradient(
      180deg,
      rgba(246, 248, 250, .61) 0%,
      rgba(246, 248, 250, .26) 42%,
      rgba(246, 248, 250, .35) 100%
    );
  }

  .aeth-lake > .aeth-header {
    position: relative;
    left: 0;
    top: auto;
    transform: none;
    z-index: 2;
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    width: 100%;
    max-width: none;
    height: auto;
    min-height: 92px;
    margin-inline: auto;
    padding: 18px var(--lake-inset);
  }

  .aeth-lake__brand {
    display: inline-flex;
    align-items: center;
    gap: 11px;
    min-height: 44px;
    color: var(--lake-ink);
    text-decoration: none;
    white-space: nowrap;
  }

  .aeth-lake__brand img {
    display: block;
    flex: none;
    width: 31px;
    height: 31px;
  }

  .aeth-lake__wordmark {
    font-family: var(--serif, "Songti SC", "STSong", serif);
    font-size: clamp(18px, 2.2vw, 23px);
    font-weight: 400;
    line-height: 1;
    letter-spacing: -.025em;
  }

  .aeth-lake__nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: clamp(23px, 3.1vw, 48px);
    min-width: 0;
  }

  .aeth-lake__nav a {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--lake-mid);
    font-size: 14px;
    line-height: 1.5;
    letter-spacing: .09em;
    text-decoration: none;
    white-space: nowrap;
    transition: color 200ms ease;
  }

  .aeth-lake__nav a::after {
    position: absolute;
    right: .09em;
    bottom: 5px;
    left: 0;
    height: 1px;
    background: currentColor;
    content: "";
    transform: scaleX(0);
    transform-origin: left center;
    transition: transform 280ms cubic-bezier(.22, .61, .36, 1);
  }

  .aeth-lake__nav a[aria-current="page"] {
    color: var(--lake-ink);
  }

  .aeth-lake__nav a[aria-current="page"]::after,
  .aeth-lake__nav a:is(:hover, :focus-visible)::after {
    transform: scaleX(1);
  }

  .aeth-lake__nav a:is(:hover, :focus-visible),
  .aeth-lake__return:is(:hover, :focus-visible) {
    color: var(--lake-rust);
  }

  .aeth-lake__brand:focus-visible,
  .aeth-lake__nav a:focus-visible,
  .aeth-lake__return:focus-visible {
    outline: 1px solid var(--lake-rust);
    outline-offset: 5px;
  }

  .aeth-lake > .paper {
    position: relative;
    z-index: 1;
    box-sizing: border-box;
    width: calc(100% - var(--lake-inset) - var(--lake-inset));
    max-width: none;
    margin: clamp(34px, 6.7vh, 86px) auto 0;
    padding: clamp(34px, 5.4vw, 76px) clamp(36px, 6.1vw, 88px)
      clamp(64px, 8vw, 112px);
    border: 1px solid rgba(24, 46, 59, .105);
    border-radius: 2px;
    background: rgba(252, 253, 254, .92);
    color: var(--lake-ink);
    box-shadow: none;
    backdrop-filter: blur(13px);
    -webkit-backdrop-filter: blur(13px);
  }

  .aeth-lake__topline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    margin-bottom: clamp(42px, 6vw, 74px);
    padding-bottom: 18px;
    border-bottom: 1px solid var(--lake-rule);
  }

  .aeth-lake__return {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 36px;
    color: var(--lake-mid);
    font-size: 13px;
    line-height: 1.5;
    letter-spacing: .055em;
    text-decoration: none;
    white-space: nowrap;
    transition: color 180ms ease;
  }

  .aeth-lake__return svg {
    display: block;
    flex: none;
    transition: transform 320ms cubic-bezier(.22, .61, .36, 1);
  }

  .aeth-lake__return:is(:hover, :focus-visible) svg {
    transform: translateX(-4px);
  }

  .aeth-lake__label {
    min-width: 0;
    color: var(--lake-muted);
    font-family: var(--mono, ui-monospace, monospace);
    font-size: 11px;
    font-weight: 400;
    line-height: 1.6;
    letter-spacing: .13em;
    text-align: right;
    overflow-wrap: anywhere;
  }

  .aeth-lake__reading {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .aeth-lake__reading :where(h1, h2, h3) {
    color: var(--lake-ink);
    font-family: var(--serif, "Songti SC", "STSong", serif);
    font-weight: 400;
  }

  .aeth-lake__reading :where(h1) {
    margin: 0 0 34px;
    font-size: clamp(32px, 4.1vw, 50px);
    line-height: 1.42;
    letter-spacing: .025em;
    text-wrap: balance;
  }

  .aeth-lake__reading :where(h2) {
    margin: 42px 0 20px;
    font-size: clamp(23px, 2.6vw, 30px);
    line-height: 1.55;
  }

  .aeth-lake__reading :where(p) {
    margin: 0 0 1.55em;
    color: var(--lake-mid);
    font-size: 16px;
    line-height: 2;
    letter-spacing: .035em;
  }

  .aeth-lake__reading > :last-child {
    margin-bottom: 0;
  }

  .aeth-lake > .aeth-header,
  .aeth-lake > .paper,
  .aeth-lake > .aeth-back > .aeth-fog {
    opacity: 1;
    transition: opacity 650ms cubic-bezier(.22, .61, .36, 1);
  }

  .aeth-lake[data-scenic="true"] > .aeth-header,
  .aeth-lake[data-scenic="true"] > .paper,
  .aeth-lake[data-scenic="true"] > .aeth-back > .aeth-fog {
    opacity: 0;
    pointer-events: none;
    user-select: none;
  }

  .aeth-lake__scenic-exit {
    appearance: none;
    position: fixed;
    z-index: 3;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: transparent;
    cursor: zoom-out;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  @media (min-width: 960px) {
    .aeth-lake > .aeth-back > .aeth-fog {
      background: linear-gradient(
        90deg,
        rgba(246, 248, 250, .86) 0%,
        rgba(246, 248, 250, .72) 28%,
        rgba(246, 248, 250, .49) 46%,
        rgba(246, 248, 250, .18) 57%,
        rgba(246, 248, 250, 0) 66%
      );
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }

    .aeth-lake > .aeth-header {
      margin-left: var(--x, 6.6vw);
      margin-right: auto;
      width: min(46vw, 680px);
      padding-inline: 0;
    }

    .aeth-lake > .paper {
      margin-left: var(--x, 6.6vw);
      margin-right: auto;
      width: min(46vw, 680px);
      padding-inline: clamp(32px, 3.8vw, 56px);
    }
  }

  @media (max-width: 639px) {
    .aeth-lake {
      --lake-gutter: 20px;
      padding-bottom: 52px;
    }

    .aeth-lake > .aeth-header {
      min-height: 74px;
      padding-block: 13px;
      gap: 15px;
    }

    .aeth-lake__brand {
      gap: 7px;
    }

    .aeth-lake__brand img {
      width: 25px;
      height: 25px;
    }

    .aeth-lake__wordmark {
      font-size: 20px;
    }

    .aeth-lake__nav {
      gap: clamp(15px, 5vw, 25px);
    }

    .aeth-lake__nav a {
      font-size: 13px;
      letter-spacing: .04em;
    }

    .aeth-lake > .paper {
      margin-top: 22px;
      padding: 25px 24px 54px;
    }

    .aeth-lake__topline {
      gap: 12px;
      margin-bottom: 36px;
      padding-bottom: 14px;
    }

    .aeth-lake__label {
      font-size: 10px;
      letter-spacing: .09em;
    }

    .aeth-lake__return {
      gap: 7px;
      font-size: 12px;
    }

    .aeth-lake__return svg {
      width: 21px;
    }

    .aeth-lake__reading :where(p) {
      font-size: 15px;
    }
  }

  @media (max-width: 359px) {
    .aeth-lake {
      --lake-gutter: 14px;
    }

    .aeth-lake__nav {
      gap: 13px;
    }

    .aeth-lake > .paper {
      padding-inline: 19px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .aeth-lake > .aeth-header,
    .aeth-lake > .paper,
    .aeth-lake > .aeth-back > .aeth-fog,
    .aeth-lake__nav a,
    .aeth-lake__nav a::after,
    .aeth-lake__return,
    .aeth-lake__return svg {
      transition: none;
    }

    .aeth-lake__return:is(:hover, :focus-visible) svg {
      transform: none;
    }
  }

  body[data-motion="off"] .aeth-lake > .aeth-header,
  body[data-motion="off"] .aeth-lake > .paper,
  body[data-motion="off"] .aeth-lake > .aeth-back > .aeth-fog,
  body[data-motion="off"] .aeth-lake__nav a,
  body[data-motion="off"] .aeth-lake__nav a::after,
  body[data-motion="off"] .aeth-lake__return,
  body[data-motion="off"] .aeth-lake__return svg {
    transition: none;
  }

  body[data-motion="off"] .aeth-lake__return svg {
    transform: none;
  }
`;

export function LakeShell({
  page,
  enLabel,
  scenic = false,
  onExitScenic,
  children,
}: LakeShellProps) {
  const [searchParams] = useSearchParams();
  const from = readOrigin(searchParams.get('from'));

  const headerRef = useRef<HTMLElement>(null);
  const paperRef = useRef<HTMLElement>(null);
  const exitRef = useRef<HTMLButtonElement>(null);
  const [dismissed, setDismissed] = useState(false);

  const viewingScenery = scenic && !dismissed;

  const exitScenic = useCallback(() => {
    if (!viewingScenery) return;

    setDismissed(true);
    onExitScenic?.();
  }, [onExitScenic, viewingScenery]);

  useEffect(() => {
    if (!scenic) setDismissed(false);
  }, [scenic]);

  useLayoutEffect(() => {
    if (!viewingScenery) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const header = headerRef.current;
    const paper = paperRef.current;
    const previousOverflow = document.body.style.overflow;

    exitRef.current?.focus({ preventScroll: true });

    header?.setAttribute('inert', '');
    paper?.setAttribute('inert', '');
    document.body.style.overflow = 'hidden';

    return () => {
      header?.removeAttribute('inert');
      paper?.removeAttribute('inert');
      document.body.style.overflow = previousOverflow;

      if (previousFocus?.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [viewingScenery]);

  useEffect(() => {
    if (!viewingScenery) return;

    const handleKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return;
      }

      if (
        event.target instanceof Element &&
        event.target.closest('dialog[open], [aria-modal="true"]')
      ) {
        return;
      }

      if (
        event.key === 'Escape' ||
        event.key === 'Enter' ||
        event.key === ' ' ||
        event.code === 'Space'
      ) {
        event.preventDefault();
        exitScenic();
      }
    };

    window.addEventListener('keydown', handleKey);

    return () => window.removeEventListener('keydown', handleKey);
  }, [exitScenic, viewingScenery]);

  const returnLocation = { pathname: '/', hash: `#${from}` };

  return (
    <div
      className="aeth-lake"
      data-page={page}
      data-scenic={viewingScenery ? 'true' : 'false'}
    >
      <style>{styles}</style>
      <WinterBackdrop />

      <header
        ref={headerRef}
        className="aeth-header"
        aria-hidden={viewingScenery || undefined}
      >
        <Link
          className="aeth-lake__brand"
          to={returnLocation}
          aria-label="Aeth-kiritsugu，返回卷轴"
        >
          <img
            src="/assets/mark.svg"
            width={31}
            height={31}
            alt=""
            draggable={false}
          />
          <span className="aeth-lake__wordmark">Aeth-kiritsugu</span>
        </Link>

        <nav className="aeth-lake__nav" aria-label="站点导航">
          {navigation.map((item) => (
            <Link
              key={item.page}
              to={{
                pathname: `/${item.page}`,
                search: `?from=${from}`,
              }}
              aria-current={page === item.page ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      <main
        ref={paperRef}
        className="paper"
        aria-hidden={viewingScenery || undefined}
      >
        <div className="aeth-lake__topline">
          <Link className="aeth-lake__return" to={returnLocation}>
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

          <span className="aeth-lake__label" lang="en">
            {enLabel}
          </span>
        </div>

        <div className="aeth-lake__reading">{children}</div>
      </main>

      {viewingScenery && (
        <button
          ref={exitRef}
          type="button"
          className="aeth-lake__scenic-exit"
          aria-label="退出只看风景"
          aria-keyshortcuts="Escape Enter Space"
          onClick={exitScenic}
        />
      )}
    </div>
  );
}

export default LakeShell;
