import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { LakeShell } from '../components/LakeShell';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { settingsApi } from '../lib/api';
import type { SiteSettings } from '../lib/types';

const originalLetter = {
  aboutHeadline: '关于我',
  aboutParagraphs: [
    '你好，很高兴在这里遇见你。',
    '我做 AI Agent 开发。这里放着我亲手做的项目，也写下一些代码解析，把当时的思路留给下一次读到它的人。',
    '离开屏幕，我会用照片记下眼前的光。还有些事，怕自己过阵子忘了，就写进给自己的提醒里。',
  ],
  aboutSignature: 'See you by the lake.',
};

const topicLinks = new Map<string, string>([
  ['项目', '/projects'],
  ['代码解析', '/code'],
  ['照片', '/photos'],
  ['给自己的提醒', '/reminder'],
]);

const topicPattern = new RegExp(`(${Array.from(topicLinks.keys()).join('|')})`, 'u');

function renderParagraph(text: string) {
  return text.split(topicPattern).map((part, index) => {
    const destination = topicLinks.get(part);

    return destination ? (
      <Link key={index} to={destination}>
        {part}
      </Link>
    ) : (
      part
    );
  });
}

const styles = `
  .lake-about {
    --letter-gap: var(--gap, clamp(18px, 2.8dvh, 34px));
    --letter-size: var(--size, clamp(16px, 1.27vw, 21px));
    --letter-serif: var(--serif, "Songti SC", STSong, "Noto Serif CJK SC", SimSun, serif);
    color: var(--ink, #182e3b);
    min-width: 0;
  }

  .lake-about h1 {
    margin: calc(var(--letter-gap) * 1.4) 0 var(--letter-gap) -.05em;
    font: 500 clamp(40px, 4vw, 75px)/1.3 var(--letter-serif);
    letter-spacing: .025em;
    overflow-wrap: anywhere;
  }

  .lake-about .dot {
    color: var(--accent, #994c25);
    font-size: .8em;
  }

  .lake-about .letter {
    margin-top: calc(var(--letter-gap) * 1.7);
  }

  .lake-about .letter p {
    margin: 0;
    font: 500 calc(var(--letter-size) * 1.15)/1.98 var(--letter-serif);
    letter-spacing: .055em;
    white-space: pre-line;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }

  .lake-about .letter p + p {
    margin-top: 1.15em;
  }

  .lake-about .letter a {
    color: inherit;
    text-decoration: none;
    border-bottom: 1px solid #8b593d91;
    transition: color .22s ease, border-color .22s ease;
  }

  .lake-about .letter a:hover {
    color: #884621;
    border-color: currentColor;
  }

  .lake-about .sign {
    margin-top: calc(var(--letter-gap) * 1.8);
    color: var(--mid, #354f5d);
    font: italic clamp(21px, 2.35vw, 40px)/1.25
      Baskerville, "Baskerville Old Face", "Iowan Old Style", var(--latin, Georgia, serif);
    overflow-wrap: anywhere;
  }

  .lake-about .sign::before {
    content: none;
  }

  .lake-about .sign-rule {
    display: inline-block;
    width: 34px;
    height: 1px;
    margin-right: .7em;
    vertical-align: middle;
    overflow: hidden;
    white-space: pre;
    color: transparent;
    background: var(--accent, #994c25);
  }

  .lake-about .letter-edit,
  .lake-about .letter-actions button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 40px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--mid, #354f5d);
    font: 400 13px/1.6 var(--sans, system-ui, sans-serif);
    letter-spacing: .07em;
    cursor: pointer;
  }

  .lake-about .letter-edit {
    margin-top: calc(var(--letter-gap) * 1.15);
  }

  .lake-about .letter-edit:hover,
  .lake-about .letter-actions button:hover {
    color: var(--accent, #994c25);
  }

  .lake-about .letter-edit:disabled,
  .lake-about .letter-form fieldset:disabled {
    opacity: .58;
    cursor: wait;
  }

  .lake-about .letter-form {
    margin-top: calc(var(--letter-gap) * 1.25);
    border-top: 1px solid #2444524f;
  }

  .lake-about .letter-form fieldset {
    display: grid;
    gap: 21px;
    min-inline-size: 0;
    margin: 0;
    padding: var(--letter-gap) 0 0;
    border: 0;
  }

  .lake-about .letter-form label {
    display: grid;
    gap: 8px;
    min-width: 0;
    color: var(--mid, #354f5d);
    font: 400 13px/1.6 var(--sans, system-ui, sans-serif);
    letter-spacing: .09em;
  }

  .lake-about .letter-form small {
    margin-left: .9em;
    color: #566f7d;
    font-size: 12px;
    letter-spacing: .025em;
  }

  .lake-about .letter-form input,
  .lake-about .letter-form textarea {
    box-sizing: border-box;
    display: block;
    width: 100%;
    min-width: 0;
    margin: 0;
    padding: 10px 12px;
    border: 0;
    border-bottom: 1px solid #24445270;
    border-radius: 2px 2px 0 0;
    background: rgba(246, 248, 250, .55);
    color: var(--ink, #182e3b);
    font: 500 max(16px, var(--letter-size))/1.8 var(--letter-serif);
    letter-spacing: .04em;
    caret-color: var(--accent, #994c25);
  }

  .lake-about .letter-form textarea {
    min-height: 12em;
    resize: vertical;
  }

  .lake-about .letter-form input[name="aboutSignature"] {
    font-family: Baskerville, "Iowan Old Style", Georgia, serif;
    font-style: italic;
    font-size: max(19px, var(--letter-size));
  }

  .lake-about .letter-actions {
    display: flex;
    align-items: center;
    gap: 28px;
  }

  .lake-about .letter-actions button[type="submit"] {
    border-bottom: 1px solid var(--accent, #994c25);
    color: var(--accent, #994c25);
    font-weight: 500;
  }

  .lake-about :is(a, button, input, textarea):focus-visible {
    outline: 1px solid var(--accent, #994c25);
    outline-offset: 4px;
  }

  @media (max-width: 700px) and (orientation: portrait), (max-aspect-ratio: 4/5) {
    .lake-about {
      --letter-size: var(--size, clamp(16px, 3.85vw, 20px));
      --letter-gap: var(--gap, clamp(18px, 2.6dvh, 27px));
    }

    .lake-about h1 {
      font-size: clamp(36px, 9vw, 55px);
    }

    .lake-about .letter p {
      font-size: calc(var(--letter-size) * 1.06);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .lake-about .letter a {
      transition: none;
    }
  }
`;

export function AboutPage() {
  const { authenticated } = useAuth();
  const { showToast } = useToast();

  // Undefined is loading; null means the server copy could not be read.
  const [settings, setSettings] = useState<SiteSettings | null>();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (settings !== undefined) return;

    let active = true;

    void settingsApi.get().then(
      (loaded) => {
        if (active) setSettings(loaded);
      },
      () => {
        if (!active) return;

        setSettings(null);
        showToast('暂时无法读取自我介绍，已显示原文。', 'error');
      },
    );

    return () => {
      active = false;
    };
  }, [settings, showToast]);

  useEffect(() => {
    if (!authenticated) {
      setEditing(false);
      restoreFocus.current = false;
    }
  }, [authenticated]);

  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false;
      editButton.current?.focus();
    }
  }, [editing]);

  const headline = settings?.aboutHeadline.trim() || originalLetter.aboutHeadline;
  const savedParagraphs = settings?.aboutParagraphs.filter((paragraph) => paragraph.trim());
  const paragraphs = savedParagraphs?.length
    ? savedParagraphs
    : originalLetter.aboutParagraphs;
  const signature = settings?.aboutSignature.trim() || originalLetter.aboutSignature;

  function closeEditor() {
    restoreFocus.current = true;
    setEditing(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!authenticated || !settings || saving) return;

    const form = new FormData(event.currentTarget);
    const aboutHeadline = String(form.get('aboutHeadline') ?? '').trim();
    const aboutParagraphs = String(form.get('aboutParagraphs') ?? '')
      .split(/\r?\n\s*\r?\n/u)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean);
    const aboutSignature = String(form.get('aboutSignature') ?? '').trim();

    if (!aboutHeadline || !aboutParagraphs.length || !aboutSignature) {
      showToast('请填写标题、正文和落款。', 'error');
      return;
    }

    setSaving(true);

    try {
      const { updatedAt: _updatedAt, ...current } = settings;
      const updated = await settingsApi.update({
        ...current,
        aboutHeadline,
        aboutParagraphs,
        aboutSignature,
      });

      setSettings(updated);
      closeEditor();
      showToast('自我介绍已保存。', 'success');
    } catch (error) {
      showToast(
        error instanceof Error && error.message
          ? error.message
          : '保存失败，请稍后重试。',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <LakeShell page="about" enLabel="ABOUT">
      <style>{styles}</style>

      <article className="lake-about" aria-labelledby="about-heading">
        <h1 id="about-heading">
          {headline.replace(/[。.]$/u, '')}
          <span className="dot">。</span>
        </h1>

        {authenticated && settings && editing ? (
          <form
            className="letter-form"
            aria-label="编辑自我介绍"
            aria-busy={saving}
            onSubmit={handleSubmit}
            onKeyDown={(event) => {
              if (
                event.key === 'Escape' &&
                !event.nativeEvent.isComposing &&
                !saving
              ) {
                event.preventDefault();
                event.stopPropagation();
                closeEditor();
              }
            }}
          >
            <fieldset disabled={saving}>
              <label>
                标题
                <input
                  name="aboutHeadline"
                  type="text"
                  defaultValue={headline}
                  autoFocus
                  required
                />
              </label>

              <label>
                <span>
                  正文
                  <small id="about-paragraphs-hint">段落之间空一行</small>
                </span>
                <textarea
                  name="aboutParagraphs"
                  rows={8}
                  defaultValue={paragraphs.join('\n\n')}
                  aria-describedby="about-paragraphs-hint"
                  required
                />
              </label>

              <label>
                落款
                <input
                  name="aboutSignature"
                  type="text"
                  defaultValue={signature}
                  required
                />
              </label>

              <div className="letter-actions">
                <button type="submit">{saving ? '保存中…' : '保存'}</button>
                <button type="button" onClick={closeEditor}>
                  取消
                </button>
              </div>
            </fieldset>
          </form>
        ) : (
          <>
            <div className="letter">
              {paragraphs.map((paragraph, index) => (
                <p key={index}>{renderParagraph(paragraph)}</p>
              ))}
            </div>

            <div className="sign">
              <span className="sign-rule">— </span>
              <span>{signature.replace(/^—\s*/u, '')}</span>
            </div>

            {settings === null ? (
              <button
                type="button"
                className="letter-edit"
                onClick={() => setSettings(undefined)}
              >
                重新读取自我介绍
              </button>
            ) : authenticated ? (
              <button
                ref={editButton}
                type="button"
                className="letter-edit"
                disabled={!settings}
                onClick={() => setEditing(true)}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m3 13.5-.8 4.3 4.3-.8L17 6.5 13.5 3 3 13.5Z" />
                  <path d="m11.5 5 3.5 3.5M10 17.5h7.5" />
                </svg>
                编辑自我介绍
              </button>
            ) : null}
          </>
        )}
      </article>
    </LakeShell>
  );
}

export default AboutPage;
