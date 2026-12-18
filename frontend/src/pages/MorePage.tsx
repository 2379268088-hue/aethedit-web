import { useState } from 'react';
import { LakeShell } from '../components/LakeShell';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useMotionPreference } from '../lib/motion';

const styles = `
  .lake-more {
    --choice-gap: var(--gap, clamp(18px, 2.8dvh, 34px));
    --choice-size: var(--size, clamp(16px, 1.27vw, 21px));
    --choice-serif: var(--serif, "Songti SC", STSong, "Noto Serif CJK SC", SimSun, serif);
    color: var(--ink, #182e3b);
    min-width: 0;
  }

  .lake-more h1 {
    margin: calc(var(--choice-gap) * 1.4) 0 var(--choice-gap) -.05em;
    font: 500 clamp(40px, 4vw, 75px)/1.3 var(--choice-serif);
    letter-spacing: .025em;
  }

  .lake-more .dot {
    color: var(--accent, #994c25);
    font-size: .8em;
  }

  .lake-more .more-intro {
    margin: 0;
    font-size: var(--choice-size);
    line-height: 1.93;
    letter-spacing: .04em;
    text-wrap: pretty;
  }

  .lake-more .choices {
    margin: calc(1.7 * var(--choice-gap)) 0 var(--choice-gap);
    border-bottom: 1px solid #24445250;
  }

  .lake-more .choices > a,
  .lake-more .choices > button {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    gap: 1.1em;
    width: 100%;
    min-height: clamp(68px, 10dvh, 102px);
    margin: 0;
    padding: 10px 0;
    border: 0;
    border-top: 1px solid #24445250;
    border-radius: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    transition: color .22s ease;
  }

  .lake-more .choices > a:hover,
  .lake-more .choices > button:not(:disabled):hover {
    color: #8b4725;
  }

  .lake-more .choices > :is(a, button):focus-visible {
    outline: 1px solid var(--accent, #994c25);
    outline-offset: 5px;
  }

  .lake-more .choices > button:disabled {
    cursor: wait;
  }

  .lake-more .choices > :is(a, button) > span {
    flex-shrink: 0;
    font: 500 calc(var(--choice-size) * 1.22)/1.45 var(--choice-serif);
    letter-spacing: .055em;
  }

  .lake-more .choices small {
    min-width: 0;
    margin-left: auto;
    color: var(--mid, #354f5d);
    font: 400 clamp(12px, calc(var(--choice-size) * .8), 17px)/1.6
      var(--sans, system-ui, sans-serif);
    text-align: right;
    text-wrap: balance;
  }

  .lake-more .choices svg {
    flex-shrink: 0;
  }

  .lake-more .choices i {
    position: relative;
    display: block;
    flex: 0 0 32px;
    width: 32px;
    height: 19px;
    border-radius: 1em;
    background: #718590;
    transition: background-color .2s ease;
  }

  .lake-more .choices i::after {
    content: "";
    position: absolute;
    top: 3px;
    left: 3px;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: #f2fafc;
    translate: 0;
    transition: translate .2s ease;
  }

  .lake-more .choices button[aria-checked="true"] i {
    background: #305869;
  }

  .lake-more .choices button[aria-checked="true"] i::after {
    translate: 13px;
  }

  .lake-more .hint {
    margin: 0;
    color: var(--mid, #354f5d);
    font: 400 clamp(13px, calc(var(--choice-size) * .82), 17px)/1.8
      var(--sans, system-ui, sans-serif);
    letter-spacing: .04em;
    text-wrap: pretty;
  }

  @media (max-width: 700px) and (orientation: portrait), (max-aspect-ratio: 4/5) {
    .lake-more {
      --choice-gap: var(--gap, clamp(18px, 2.6dvh, 27px));
      --choice-size: var(--size, clamp(16px, 3.85vw, 20px));
    }

    .lake-more h1 {
      font-size: clamp(36px, 9vw, 55px);
    }

    .lake-more .choices > a,
    .lake-more .choices > button {
      gap: 9px;
    }

    .lake-more .choices > :is(a, button) > span {
      font-size: clamp(16px, 4.2vw, 23px);
    }
  }

  @media (max-width: 355px) {
    .lake-more .choices small {
      font-size: 11px;
    }

    .lake-more .choices > :is(a, button) > span {
      letter-spacing: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .lake-more .choices > a,
    .lake-more .choices > button,
    .lake-more .choices i,
    .lake-more .choices i::after {
      transition: none;
    }
  }

  body[data-motion="off"] .lake-more .choices > a,
  body[data-motion="off"] .lake-more .choices > button,
  body[data-motion="off"] .lake-more .choices i,
  body[data-motion="off"] .lake-more .choices i::after {
    transition: none;
  }
`;

export function MorePage() {
  const [scenic, setScenic] = useState(false);
  const [motion, setMotion] = useMotionPreference();
  const { authenticated, loading, logout, openAuthModal } = useAuth();
  const { showToast } = useToast();

  const motionEnabled = motion === 'on';

  async function handleCreatorAccess() {
    if (loading) return;

    if (!authenticated) {
      openAuthModal();
      return;
    }

    try {
      await logout();
      showToast('已退出管理。', 'success');
    } catch (error) {
      showToast(
        error instanceof Error && error.message
          ? error.message
          : '未能退出管理，请重试。',
        'error',
      );
    }
  }

  return (
    <LakeShell
      page="more"
      enLabel="MORE"
      scenic={scenic}
      onExitScenic={() => setScenic(false)}
    >
      <style>{styles}</style>

      <section className="lake-more" aria-labelledby="more-heading">
        <h1 id="more-heading">
          湖边小憩<span className="dot">。</span>
        </h1>

        <p className="more-intro">如果刚好有空，就在这里看一会儿雪。</p>

        <div className="choices">
          <button
            id="hide-ui"
            type="button"
            onClick={() => setScenic(true)}
          >
            <span>只看风景</span>
            <small>轻触画面返回</small>
            <svg
              viewBox="0 0 24 24"
              width="21"
              height="21"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.45"
              aria-hidden="true"
            >
              <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6" />
            </svg>
          </button>

          <a
            href="/assets/winter-lake.webp"
            download="Aeth-kiritsugu-Winter-Lake.webp"
          >
            <span>收藏冬湖壁纸</span>
            <small>1920 × 1080</small>
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.45"
              aria-hidden="true"
            >
              <path d="M12 2v14M6 10l6 6 6-6M3 17v4h18v-4" />
            </svg>
          </a>

          <button
            id="motion"
            type="button"
            role="switch"
            aria-label="画面动效"
            aria-checked={motionEnabled}
            onClick={() => setMotion(motionEnabled ? 'off' : 'on')}
          >
            <span>画面动效</span>
            <small aria-hidden="true">
              {motionEnabled ? '已开启' : '已暂停'}
            </small>
            <i aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={loading}
            aria-busy={loading}
            onClick={() => {
              void handleCreatorAccess();
            }}
          >
            <span>创作者通行</span>
            <small>
              {authenticated ? '已登录 · 点击退出管理' : '口令验证 · 开通上传与编辑'}
            </small>
            <svg
              viewBox="0 0 24 24"
              width="21"
              height="21"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {authenticated ? (
                <path d="M10 3H4v18h6M9 12h12m-5-5 5 5-5 5" />
              ) : (
                <>
                  <rect x="5" y="10" width="14" height="11" rx="2" />
                  <path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3" />
                </>
              )}
            </svg>
          </button>
        </div>

        <p className="hint">
          在首页上下滚动切换栏目，向左滑动或按 → 进入。
        </p>
      </section>
    </LakeShell>
  );
}

export default MorePage;
