import { useEffect, useRef, useState } from 'react';
import { LakeShell } from '../components/LakeShell';
import { UploadDropzone } from '../components/UploadDropzone';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { settingsApi } from '../lib/api';
import type { SiteSettings } from '../lib/types';

const networks = [
  {
    id: 'bilibili',
    name: '哔哩哔哩',
    labelKey: 'bilibiliLabel',
    urlKey: 'bilibiliQrUrl',
    noteKey: 'bilibiliNote',
  },
  {
    id: 'x',
    name: 'X',
    labelKey: 'xLabel',
    urlKey: 'xQrUrl',
    noteKey: 'xNote',
  },
] as const;

type Network = (typeof networks)[number];
type Platform = Network['id'];

const pendingCaption = '二维码待添加';

function editableNote(value: string) {
  const note = value.trim();
  return note === pendingCaption ? '' : note;
}

function NetworkIcon({ platform, label }: { platform: Platform; label: string }) {
  if (platform === 'bilibili') {
    return (
      <svg
        viewBox="0 0 56 48"
        width="55"
        height="48"
        role="img"
        aria-label={label}
        fill="none"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinecap="round"
      >
        <path d="m15 3 7 8m19-8-7 8" />
        <rect x="4" y="11" width="48" height="33" rx="8" />
        <path d="M18 24v7m20-7v7" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 32 32"
      width="40"
      height="40"
      fill="currentColor"
      role="img"
      aria-label={label}
    >
      <path
        d="M3 3h8.1L29 29h-8.1Zm3.3 1.8 15.6 22.4h3.8L10.1 4.8Z"
        fillRule="evenodd"
      />
      <path d="M25.8 3h2.7L18.3 14.7l-1.2-1.8ZM4 29H1.4l11.3-13 1.2 1.8Z" />
    </svg>
  );
}

const styles = `
  .lake-visit {
    --visit-gap: var(--gap, clamp(18px, 2.8dvh, 34px));
    --visit-size: var(--size, clamp(16px, 1.27vw, 21px));
    --visit-serif: var(--serif, "Songti SC", STSong, "Noto Serif CJK SC", SimSun, serif);
    color: var(--ink, #182e3b);
    min-width: 0;
  }

  .lake-visit h1 {
    margin: calc(var(--visit-gap) * 1.4) 0 var(--visit-gap) -.05em;
    font: 500 clamp(40px, 4vw, 75px)/1.3 var(--visit-serif);
    letter-spacing: .025em;
    overflow-wrap: anywhere;
  }

  .lake-visit .dot {
    color: var(--accent, #994c25);
    font-size: .8em;
  }

  .lake-visit .visit-intro {
    margin: 0;
    font-size: var(--visit-size);
    line-height: 1.93;
    letter-spacing: .04em;
    text-wrap: pretty;
    overflow-wrap: anywhere;
  }

  .lake-visit .networks {
    display: flex;
    align-items: flex-start;
    gap: 10%;
    margin-top: calc(1.7 * var(--visit-gap));
    padding-top: var(--visit-gap);
    border-top: 1px solid #29495750;
  }

  .lake-visit .networks figure {
    width: 42%;
    min-width: 0;
    margin: 0;
  }

  .lake-visit .stamp {
    position: relative;
    display: grid;
    place-items: center;
    width: min(100%, 192px);
    aspect-ratio: 1;
    border-radius: 5px;
    background: linear-gradient(115deg, #fff8, #e4f0f75c);
    color: var(--ink, #182e3b);
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
  }

  .lake-visit .stamp::after {
    --stamp-corners:
      linear-gradient(#000, #000) 0 0 / 17px 17px no-repeat,
      linear-gradient(#000, #000) 100% 0 / 17px 17px no-repeat,
      linear-gradient(#000, #000) 0 100% / 17px 17px no-repeat,
      linear-gradient(#000, #000) 100% 100% / 17px 17px no-repeat;
    content: "";
    position: absolute;
    inset: 0;
    box-sizing: border-box;
    border: 1.5px solid #224251a8;
    border-radius: 5px;
    -webkit-mask: var(--stamp-corners);
    mask: var(--stamp-corners);
    pointer-events: none;
  }

  .lake-visit .stamp svg {
    display: block;
    opacity: .72;
  }

  .lake-visit .stamp img {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    border-radius: 4px;
  }

  .lake-visit figcaption {
    margin-top: 18px;
    font: 500 calc(var(--visit-size) * 1.3)/1.4 var(--visit-serif);
    overflow-wrap: anywhere;
  }

  .lake-visit figcaption > small {
    display: block;
    margin-top: .62em;
    color: var(--mid, #354f5d);
    font: 400 clamp(13px, 1vw, 16px)/1.6 var(--sans, system-ui, sans-serif);
    letter-spacing: .06em;
  }

  .lake-visit .qr-editor {
    display: grid;
    gap: 13px;
    box-sizing: border-box;
    width: 100%;
    max-width: 240px;
    min-inline-size: 0;
    margin: 22px 0 0;
    padding: 16px 0 0;
    border: 0;
    border-top: 1px solid #24445238;
    color: var(--mid, #354f5d);
    font: 400 13px/1.6 var(--sans, system-ui, sans-serif);
    letter-spacing: .035em;
  }

  .lake-visit .qr-editor:disabled {
    opacity: .65;
    pointer-events: none;
  }

  .lake-visit .qr-editor form {
    display: grid;
    gap: 8px;
    min-width: 0;
    margin: 0;
  }

  .lake-visit .qr-editor label {
    display: grid;
    gap: 6px;
    min-width: 0;
  }

  .lake-visit .qr-editor input[type="text"] {
    display: block;
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    margin: 0;
    padding: 7px 8px;
    border: 0;
    border-bottom: 1px solid #24445266;
    border-radius: 2px 2px 0 0;
    background: rgba(246, 248, 250, .52);
    color: var(--ink, #182e3b);
    font: 400 14px/1.65 var(--sans, system-ui, sans-serif);
    caret-color: var(--accent, #994c25);
  }

  .lake-visit .qr-editor input::placeholder {
    color: #566f7d;
    opacity: 1;
  }

  .lake-visit .qr-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 12px;
  }

  .lake-visit .qr-actions button,
  .lake-visit .visit-retry {
    min-height: 36px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--mid, #354f5d);
    font: 400 13px/1.6 var(--sans, system-ui, sans-serif);
    letter-spacing: .035em;
    cursor: pointer;
  }

  .lake-visit .visit-retry {
    margin-top: var(--visit-gap);
  }

  .lake-visit .qr-actions button[type="submit"]:not(:disabled),
  .lake-visit .qr-actions button:not(:disabled):hover,
  .lake-visit .visit-retry:hover {
    color: var(--accent, #994c25);
  }

  .lake-visit .qr-actions button:disabled {
    opacity: .48;
    cursor: default;
  }

  .lake-visit :is(button, input):focus-visible {
    outline: 1px solid var(--accent, #994c25);
    outline-offset: 3px;
  }

  @media (max-width: 700px) and (orientation: portrait), (max-aspect-ratio: 4/5) {
    .lake-visit {
      --visit-gap: var(--gap, clamp(18px, 2.6dvh, 27px));
      --visit-size: var(--size, clamp(16px, 3.85vw, 20px));
    }

    .lake-visit h1 {
      font-size: clamp(36px, 9vw, 55px);
    }

    .lake-visit .qr-editor input[type="text"] {
      font-size: 16px;
    }
  }

  @media (max-width: 480px) {
    .lake-visit .networks.is-editable {
      gap: 6%;
    }

    .lake-visit .networks.is-editable figure {
      width: 47%;
    }

    .lake-visit .qr-editor {
      margin-top: 18px;
      padding-top: 13px;
    }
  }

  @media (max-width: 355px) {
    .lake-visit .qr-actions button {
      font-size: 12px;
      letter-spacing: 0;
    }
  }
`;

export function VisitPage() {
  const { authenticated } = useAuth();
  const { showToast } = useToast();

  const [settings, setSettings] = useState<SiteSettings | null>();
  const [notes, setNotes] = useState<Record<Platform, string>>({
    bilibili: '',
    x: '',
  });
  const [pendingWrites, setPendingWrites] = useState(0);

  // Settings are written as a complete document. Serialize uploads and caption
  // edits so two simultaneous QR uploads cannot overwrite one another.
  const latestWrite = useRef<Promise<SiteSettings> | null>(null);

  useEffect(() => {
    if (settings !== undefined) return;

    let active = true;

    void settingsApi.get().then(
      (loaded) => {
        if (!active) return;

        latestWrite.current = Promise.resolve(loaded);
        setSettings(loaded);
        setNotes({
          bilibili: editableNote(loaded.bilibiliNote),
          x: editableNote(loaded.xNote),
        });
      },
      () => {
        if (!active) return;

        setSettings(null);
        showToast('暂时无法读取探访信息，请稍后重试。', 'error');
      },
    );

    return () => {
      active = false;
    };
  }, [settings, showToast]);

  async function saveNetwork(network: Network, nextUrl?: string) {
    const previous = latestWrite.current;

    if (!authenticated || !previous) return;

    const clearing = nextUrl === '';
    const nextNote = clearing ? '' : notes[network.id].trim();

    const write = previous.then(({ updatedAt: _updatedAt, ...input }) => {
      input[network.noteKey] = nextNote;

      if (nextUrl !== undefined) {
        input[network.urlKey] = nextUrl;
      }

      return settingsApi.update(input);
    });

    // A failed request must not poison subsequent saves.
    latestWrite.current = write.catch(() => previous);
    setPendingWrites((count) => count + 1);

    try {
      const updated = await write;

      setSettings(updated);
      setNotes((current) => ({
        ...current,
        [network.id]: editableNote(updated[network.noteKey]),
      }));

      const name = updated[network.labelKey].trim() || network.name;
      const message = clearing
        ? `${name}二维码已清除。`
        : nextUrl === undefined
          ? `${name}说明已保存。`
          : `${name}二维码已更新。`;

      showToast(message, 'success');
    } catch (error) {
      showToast(
        error instanceof Error && error.message
          ? error.message
          : '保存失败，请稍后重试。',
        'error',
      );
    } finally {
      setPendingWrites((count) => count - 1);
    }
  }

  const headline = settings?.visitHeadline.trim() || '探访';
  const intro = settings?.visitIntro.trim() || '在湖的另一边，也可以找到我。';
  const canEdit = authenticated && Boolean(settings);
  const saving = pendingWrites > 0;

  return (
    <LakeShell page="visit" enLabel="ELSEWHERE">
      <style>{styles}</style>

      <section className="lake-visit" aria-labelledby="visit-heading">
        <h1 id="visit-heading">
          {headline.replace(/[。.]$/u, '')}
          <span className="dot">。</span>
        </h1>

        <p className="visit-intro">{intro}</p>

        <div className={`networks${canEdit ? ' is-editable' : ''}`}>
          {networks.map((network) => {
            const label = settings?.[network.labelKey].trim() || network.name;
            const url = settings?.[network.urlKey].trim() ?? '';
            const savedNote = editableNote(settings?.[network.noteKey] ?? '');
            const draftNote = notes[network.id];
            const caption = url ? savedNote || '扫码访问' : pendingCaption;

            return (
              <figure key={network.id} data-platform={network.id}>
                <div className="stamp">
                  {url ? (
                    <img
                      src={url}
                      alt={`${label}二维码`}
                      className="w-full h-full object-contain rounded-[4px]"
                    />
                  ) : (
                    <NetworkIcon platform={network.id} label={label} />
                  )}
                </div>

                <figcaption>
                  {label}
                  <small>{caption}</small>

                  {canEdit && (
                    <fieldset
                      className="qr-editor"
                      aria-label={`${label}二维码管理`}
                      aria-busy={saving}
                      disabled={saving}
                    >
                      <UploadDropzone
                        category="qr"
                        accept="image/*"
                        compact
                        label={url ? '更换二维码' : '上传二维码'}
                        hint="点击或拖放图片"
                        onUploaded={(result) => {
                          const uploadedUrl = result.url.trim();

                          if (!uploadedUrl) {
                            showToast('未能取得二维码图片地址，请重新上传。', 'error');
                            return;
                          }

                          void saveNetwork(network, uploadedUrl);
                        }}
                        onError={(error) => {
                          showToast(error.message || '二维码上传失败，请重试。', 'error');
                        }}
                      />

                      <form
                        aria-label={`${label}说明设置`}
                        onSubmit={(event) => {
                          event.preventDefault();

                          if (!saving && draftNote.trim() !== savedNote) {
                            void saveNetwork(network);
                          }
                        }}
                      >
                        <label>
                          二维码说明
                          <input
                            type="text"
                            name={network.noteKey}
                            aria-label={`${label}二维码说明`}
                            placeholder="扫码访问"
                            value={draftNote}
                            onChange={(event) => {
                              const value = event.currentTarget.value;

                              setNotes((current) => ({
                                ...current,
                                [network.id]: value,
                              }));
                            }}
                          />
                        </label>

                        <div className="qr-actions">
                          <button
                            type="submit"
                            disabled={saving || draftNote.trim() === savedNote}
                          >
                            保存说明
                          </button>

                          <button
                            type="button"
                            disabled={saving || (!url && !savedNote && !draftNote)}
                            onClick={() => {
                              void saveNetwork(network, '');
                            }}
                          >
                            清除
                          </button>
                        </div>
                      </form>
                    </fieldset>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>

        {settings === null && (
          <button
            type="button"
            className="visit-retry"
            onClick={() => setSettings(undefined)}
          >
            重新读取探访信息
          </button>
        )}
      </section>
    </LakeShell>
  );
}

export default VisitPage;
