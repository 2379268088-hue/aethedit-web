import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { motion } from 'motion/react';
import { TopicShell } from '../components/TopicShell';
import { UploadDropzone } from '../components/UploadDropzone';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { codeNotesApi } from '../lib/api';
import { CodeBlock, MarkdownView } from '../lib/markdown';
import { useMotionPreference } from '../lib/motion';
import type {
  CodeAgentIngestRequest,
  CodeAgentStatusResponse,
  CodeNote,
  CodeNoteFields,
  UploadResult,
} from '../lib/types';

const SOURCE_ACCEPT = '.md,.txt,.py,.ts,.tsx,.js,.jsx,.json,.rs,.go,.cpp,.c,.css,.html,.yaml,.yml,.sql';

const LANGUAGES: Record<string, string> = {
  txt: 'Text',
  py: 'Python',
  ts: 'TypeScript',
  tsx: 'TSX',
  js: 'JavaScript',
  jsx: 'JSX',
  json: 'JSON',
  rs: 'Rust',
  go: 'Go',
  cpp: 'C++',
  c: 'C',
  css: 'CSS',
  html: 'HTML',
  yaml: 'YAML',
  yml: 'YAML',
  sql: 'SQL',
};

const AGENT_EXAMPLE: CodeAgentIngestRequest = {
  title: '滚动的惯性从哪来',
  content: '当输入停止，剩余距离按指数规律衰减。一个时间常数后，剩余约 37%。',
  filePath: 'src/lib/inertia.ts',
  language: 'TypeScript',
};

const AGENT_RESERVED_MESSAGE = '代码解析 Agent 尚未接入，当前可手动上传与编辑解析笔记。';

const ICONS = {
  close: 'M4 4 16 16M16 4 4 16',
  arrow: 'M3 10h14m-5-5 5 5-5 5',
  external: 'M5 15 15 5M6 5h9v9',
  edit: 'm4 12 9.5-9.5 4 4L8 16l-5 1 1-5Zm7.5-7.5 4 4',
  remove: 'M3 5h14M7 5V2.5h6V5M5 5l1 12h8l1-12M8.5 8v6m3-6v6',
  copy: 'M7 7h10v10H7zM13 5V3H3v10h2',
  expand: 'M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5',
  index: 'M3 5h2m3 0h9M3 10h2m3 0h9M3 15h2m3 0h6',
  plus: 'M3 10h14M10 3v14',
  retry: 'M16 8a6.5 6.5 0 1 0 .2 4M16 3v5h-5',
  check: 'm3.5 10 4.5 4.5L16.5 6',
} as const;

type IndexEntry = {
  note: CodeNote;
  serial: string;
};

type PageOverlay =
  | { kind: 'editor'; note: CodeNote | null }
  | { kind: 'delete'; note: CodeNote }
  | { kind: 'diagram'; note: CodeNote };

type NoteDraft = Omit<CodeNoteFields, 'tags'> & {
  tags: string;
};

function Icon({ name, size = 16 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

function serialNumber(value: number): string {
  return String(value).padStart(2, '0');
}

function archiveDate(value: string): string {
  return value.slice(0, 10).replace(/-/g, '.');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function messageFor(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) return value.trim();

  if (isRecord(value)) {
    for (const part of [value.details, value.detail, value.error, value.status, value]) {
      if (isRecord(part) && typeof part.message === 'string' && part.message.trim()) {
        return part.message.trim();
      }
    }

    if (typeof value.detail === 'string' && value.detail.trim()) {
      return value.detail.trim();
    }
  }

  return fallback;
}

function safeRepository(value: string): string | null {
  if (!value.trim()) return null;

  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function makeSlug(title: string): string {
  const stem = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42)
    .replace(/-+$/g, '');

  return `${stem || 'code-note'}-${Date.now().toString(36)}`;
}

function makeDraft(note: CodeNote | null): NoteDraft {
  return {
    title: note?.title ?? '',
    subtitle: note?.subtitle ?? '',
    language: note?.language ?? '',
    summary: note?.summary ?? '',
    codeSnippet: note?.codeSnippet ?? '',
    analysisMd: note?.analysisMd ?? '',
    interactiveDemo: note?.interactiveDemo ?? null,
    diagramUrl: note?.diagramUrl ?? '',
    repoUrl: note?.repoUrl ?? '',
    filePath: note?.filePath ?? '',
    tags: note?.tags.join('，') ?? '',
    sourceType: note?.sourceType ?? 'manual',
    featured: note?.featured ?? false,
    sortOrder: note?.sortOrder ?? 0,
  };
}

function draftFields(draft: NoteDraft): CodeNoteFields {
  return {
    ...draft,
    title: draft.title.trim(),
    subtitle: draft.subtitle.trim(),
    language: draft.language.trim() || 'Text',
    summary: draft.summary.trim(),
    filePath: draft.filePath.trim(),
    repoUrl: draft.repoUrl.trim(),
    diagramUrl: draft.diagramUrl.trim(),
    tags: Array.from(
      new Set(draft.tags.split(/[,，、;；\n]+/).map((tag) => tag.trim()).filter(Boolean)),
    ),
  };
}

function agentConnected(status: CodeAgentStatusResponse | null): boolean {
  if (!status) return false;
  if ('connected' in status && typeof status.connected === 'boolean') {
    return status.connected;
  }
  return status.available === true;
}

function agentSnippet(status: CodeAgentStatusResponse | null): string {
  const fields: string[] = [];

  if (status && 'acceptedFields' in status && Array.isArray(status.acceptedFields)) {
    for (const field of status.acceptedFields) {
      if (typeof field === 'string' && field.trim()) fields.push(field.trim());
    }
  }

  const names = fields.length ? Array.from(new Set(fields)) : Object.keys(AGENT_EXAMPLE);
  const examples = new Map<string, unknown>([
    ...Object.entries(AGENT_EXAMPLE),
    ['subtitle', '指数阻尼与时间常数'],
    ['summary', AGENT_EXAMPLE.content],
    ['analysisMd', AGENT_EXAMPLE.content],
    ['codeSnippet', 'const x = 1 - Math.exp(-elapsed / tau);'],
    ['tags', ['滚动', '交互']],
    ['interactiveDemo', 'inertia'],
    ['sourceType', 'agent'],
    ['featured', false],
    ['sortOrder', 0],
    ['slug', 'scroll-inertia'],
  ]);

  const body = Object.fromEntries(names.map((name) => [name, examples.get(name) ?? '']));

  return [
    'POST /api/code-agent/ingest HTTP/1.1',
    'Content-Type: application/json',
    'X-Agent-Token: {{AGENT_TOKEN}}',
    '',
    JSON.stringify(body, null, 2),
  ].join('\n');
}

// The reserved trigger is optional until the agent integration is deployed.
function hasAgentTrigger(
  api: object,
): api is { agentTrigger: (input: Record<string, never>) => Promise<unknown> } {
  return 'agentTrigger' in api && typeof api.agentTrigger === 'function';
}

function FolioRule() {
  return (
    <span className="cn-folio-rule" aria-hidden="true">
      <svg width="48" height="11" viewBox="0 0 48 11" fill="none">
        <path
          d="M.5 5.5H48M8.5 3v5m8-5v5m8-7v9m8-7v5m8-5v5"
          stroke="currentColor"
          strokeWidth="1"
        />
      </svg>
    </span>
  );
}

function NoteIndex({
  entries,
  total,
  tags,
  filter,
  selectedId,
  loading,
  onFilter,
  onSelect,
}: {
  entries: IndexEntry[];
  total: number;
  tags: string[];
  filter: string;
  selectedId: string | null;
  loading: boolean;
  onFilter: (tag: string) => void;
  onSelect: (id: string) => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLButtonElement>('[aria-current="true"]');
    if (!list || !current) return;

    const bounds = list.getBoundingClientRect();
    const item = current.getBoundingClientRect();

    if (list.scrollWidth > list.clientWidth) {
      if (item.left < bounds.left) list.scrollLeft -= bounds.left - item.left;
      if (item.right > bounds.right) list.scrollLeft += item.right - bounds.right;
    }

    if (list.scrollHeight > list.clientHeight) {
      if (item.top < bounds.top) list.scrollTop -= bounds.top - item.top;
      if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
    }
  }, [selectedId, filter]);

  return (
    <aside className="cn-index" aria-label="解析笔记目录">
      <div className="cn-index-head">
        <h2>
          <Icon name="index" size={17} />
          篇目索引
        </h2>
        <span className="cn-index-total">
          {filter && <>{serialNumber(entries.length)} <span>/</span> </>}
          {serialNumber(total)}
        </span>
      </div>

      {tags.length > 0 && (
        <div className="cn-filters" role="group" aria-label="按标签筛选解析">
          <button
            type="button"
            className="cn-btn cn-tag"
            aria-pressed={!filter}
            onClick={() => onFilter('')}
          >
            全部
          </button>
          {tags.map((tag) => (
            <button
              type="button"
              key={tag}
              className="cn-btn cn-tag"
              aria-pressed={filter === tag}
              onClick={() => onFilter(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      <nav className="cn-index-nav" aria-label="选择解析笔记" aria-busy={loading}>
        <ol ref={listRef} className="cn-index-list">
          {entries.map(({ note, serial }) => (
            <li key={note.id}>
              <button
                type="button"
                className="cn-btn cn-index-entry"
                aria-current={note.id === selectedId ? 'true' : undefined}
                aria-controls="cn-reading"
                onClick={() => onSelect(note.id)}
              >
                <span className="cn-entry-number">{serial}</span>
                <span className="cn-entry-body">
                  <span className="cn-entry-title">{note.title}</span>
                  <span className="cn-entry-caption">
                    <span className="cn-language">{note.language || 'Text'}</span>
                    <span>{note.sourceType === 'agent' ? 'AGENT' : 'MANUAL'}</span>
                  </span>
                </span>
                <span className="cn-entry-arrow">
                  <Icon name="arrow" size={15} />
                </span>
              </button>
            </li>
          ))}
        </ol>
        {!entries.length && (
          <p className="cn-index-empty">
            {loading ? '正在整理索引…' : '暂无归档'}
          </p>
        )}
      </nav>
    </aside>
  );
}

function DecayPlot({ tau }: { tau: number }) {
  const curve = useMemo(() => {
    const points: string[] = [];
    for (let t = 0; t <= 1500; t += 6) {
      const x = 5 + (t / 1500) * 199;
      const y = 5 + 54 * (1 - Math.exp(-t / tau));
      points.push(`${t === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
    }
    return points.join(' ');
  }, [tau]);

  const tickX = 5 + (tau / 1500) * 199;
  const tickY = 5 + 54 * (1 - Math.exp(-1));

  return (
    <svg
      className="cn-decay-plot"
      viewBox="0 0 242 80"
      role="img"
      aria-label={`剩余距离随时间衰减的曲线。经过 ${tau} 毫秒，剩余约百分之三十七。`}
    >
      <g fill="none" stroke="currentColor" strokeWidth="0.8">
        <path d="M5 4v55h199" opacity=".46" />
        <path d="M54.75 5v54m49.75-54v54m49.75-54v54M204 5v54" opacity=".12" />
        <path d={`M5 ${tickY}H204`} strokeDasharray="2.5 3" opacity=".52" />
        <path d={`M${tickX} ${tickY}V59`} strokeDasharray="2 2" opacity=".7" />
      </g>
      <path
        d={curve}
        fill="none"
        stroke="#354f5d"
        strokeWidth="1.45"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={tickX} cy={tickY} r="2.8" fill="#994c25" />
      <g fill="currentColor" fontSize="9.5">
        <text x="212" y={tickY + 3}>37%</text>
        <text x="5" y="73">0</text>
        <text x="204" y="73" textAnchor="end">1 500 ms</text>
      </g>
    </svg>
  );
}

function InertiaLab({ moving }: { moving: boolean }) {
  const labRef = useRef<HTMLElement>(null);
  const tauId = useId();
  const sampleId = useId();
  const [tau, setTau] = useState(132);
  const [elapsed, setElapsed] = useState(0);
  const [sample, setSample] = useState(132);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (!moving || run !== 0) return;

    const lab = labRef.current;
    if (!lab || typeof IntersectionObserver === 'undefined') {
      setRun(1);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setRun(1);
        }
      },
      { threshold: 0.25 },
    );

    observer.observe(lab);
    return () => observer.disconnect();
  }, [moving, run]);

  useEffect(() => {
    if (!moving || !run) return;

    let frameId = 0;
    let origin: number | null = null;
    const duration = tau * 8;

    const frame = (now: number) => {
      if (origin === null) origin = now;
      const time = Math.min(now - origin, duration);
      setElapsed(time);
      if (time < duration) frameId = window.requestAnimationFrame(frame);
    };

    setElapsed(0);
    frameId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(frameId);
  }, [moving, run, tau]);

  const time = moving ? elapsed : sample;
  const left = 1 - Math.exp(-time / tau);
  const percentage = left * 100;

  const replay = () => {
    if (!moving) {
      setSample(0);
      return;
    }

    setElapsed(0);
    setRun((current) => current + 1);
  };

  return (
    <section className="cn-lab" ref={labRef} aria-labelledby="cn-lab-title">
      <span className="cn-register cn-register-start" aria-hidden="true" />
      <span className="cn-register cn-register-end" aria-hidden="true" />

      <div className="cn-lab-head">
        <div className="cn-figure-title">
          <span className="cn-figure-number">FIG. 01</span>
          <h2 id="cn-lab-title">指数阻尼实验</h2>
        </div>
        <span className="cn-equation" aria-label="位移等于一减去 e 的负 t 除以 τ 次方">
          x(t) = 1 − e<sup>−t/τ</sup>
        </span>
      </div>

      <div className="cn-lab-parameters">
        <div className="cn-tau-group">
          <div className="cn-tau-label">
            <label htmlFor={tauId}>时间常数 <span>τ</span></label>
            <output htmlFor={tauId}>{tau} ms</output>
          </div>
          <input
            className="cn-range"
            id={tauId}
            type="range"
            min={40}
            max={500}
            step={4}
            value={tau}
            aria-valuetext={`${tau} 毫秒`}
            onChange={(event) => {
              setTau(Number(event.currentTarget.value));
              if (moving) replay();
            }}
          />
          <div className="cn-range-scale" aria-hidden="true">
            <span>40</span>
            <span>500 ms</span>
          </div>
        </div>

        <DecayPlot tau={tau} />
      </div>

      <div className="cn-track-region" aria-hidden="true">
        <div className="cn-track">
          <span className="cn-track-distance" style={{ width: `${percentage}%` }} />
          <span className="cn-track-start" />
          <span className="cn-track-end" />
          <span className="cn-track-tick" style={{ right: `${100 / Math.E}%` }}>
            <span>1τ · 余 37%</span>
          </span>
          <span className="cn-track-bead" style={{ left: `${percentage}%` }} />
          <span className="cn-track-zero">0</span>
          <span className="cn-track-one">1</span>
        </div>
      </div>

      {!moving && (
        <div className="cn-static-sample">
          <div className="cn-tau-label">
            <label htmlFor={sampleId}>静态取样 · 时间 t</label>
            <output htmlFor={sampleId}>{sample} ms</output>
          </div>
          <input
            className="cn-range"
            type="range"
            id={sampleId}
            min={0}
            max={4000}
            step={4}
            value={sample}
            aria-valuetext={`${sample} 毫秒`}
            onChange={(event) => setSample(Number(event.currentTarget.value))}
          />
        </div>
      )}

      <div className="cn-lab-foot">
        <div className="cn-lab-readout" aria-live="off">
          <span>位移</span>
          <strong>{percentage.toFixed(1)}<small>%</small></strong>
          <span className="cn-elapsed">{Math.round(time)} ms</span>
        </div>
        <button type="button" className="cn-btn cn-replay" onClick={replay}>
          再试一次 <span aria-hidden="true">↻</span>
        </button>
      </div>

      <p className="cn-lab-note">
        一个时间常数后，走完约 63% 的距离。τ 越大，靠近终点的过程越缓。
        {!moving && ' 动效已关闭，可拖动取样时间观察位移。'}
      </p>
    </section>
  );
}

function NoteReading({
  entry,
  authenticated,
  busy,
  moving,
  open,
}: {
  entry: IndexEntry;
  authenticated: boolean;
  busy: boolean;
  moving: boolean;
  open: (overlay: PageOverlay) => void;
}) {
  const { note, serial } = entry;
  const repository = safeRepository(note.repoUrl);
  const date = note.updatedAt || note.createdAt;

  return (
    <motion.article
      className="cn-article"
      aria-labelledby="cn-note-title"
      initial={moving ? { opacity: 0, y: 7 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: moving ? 0.38 : 0, ease: [0.22, 0.61, 0.36, 1] }}
    >
      <header className="cn-article-head">
        <div className="cn-folio">
          <span className="cn-folio-id">
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
              <path d="M1.5 13.5 6.5 1.5m2 12 5-12" stroke="currentColor" strokeWidth="1.15" />
            </svg>
            NOTE {serial}
          </span>
          <FolioRule />
          {date && (
            <time dateTime={date} title="最后更新">
              {archiveDate(date)}
            </time>
          )}
          {authenticated && (
            <div className="cn-admin">
              <button
                type="button"
                className="cn-btn cn-text-button"
                disabled={busy}
                onClick={() => open({ kind: 'editor', note })}
              >
                <Icon name="edit" size={14} />
                编辑
              </button>
              <button
                type="button"
                className="cn-btn cn-text-button cn-delete-link"
                disabled={busy}
                onClick={() => open({ kind: 'delete', note })}
              >
                <Icon name="remove" size={14} />
                删除
              </button>
            </div>
          )}
        </div>

        <h1 id="cn-note-title">{note.title}</h1>
        {note.subtitle && <p className="cn-subtitle">{note.subtitle}</p>}

        <dl className="cn-metadata">
          <div>
            <dt>LANGUAGE</dt>
            <dd>{note.language || 'Text'}</dd>
          </div>
          {note.tags.length > 0 && (
            <div className="cn-meta-tags">
              <dt>TAGS</dt>
              <dd>{note.tags.join(' · ')}</dd>
            </div>
          )}
          {note.filePath && (
            <div className="cn-meta-path">
              <dt>FILE PATH</dt>
              <dd>{note.filePath}</dd>
            </div>
          )}
          {repository && (
            <div>
              <dt>REPO LINK</dt>
              <dd>
                <a
                  href={repository}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="打开代码仓库（新窗口）"
                  className="cn-repository"
                >
                  查看仓库 <Icon name="external" size={13} />
                </a>
              </dd>
            </div>
          )}
          <div>
            <dt>SOURCE</dt>
            <dd>{note.sourceType === 'agent' ? 'AGENT' : 'MANUAL'}</dd>
          </div>
        </dl>
      </header>

      {note.summary && <p className="cn-lead">{note.summary}</p>}

      {note.codeSnippet.trim() && (
        <div className="cn-code-exhibit" aria-label="代码清单">
          <CodeBlock code={note.codeSnippet} language={note.language} />
        </div>
      )}

      {note.interactiveDemo === 'inertia' && <InertiaLab moving={moving} />}

      {note.diagramUrl && (
        <figure className="cn-diagram">
          <button
            type="button"
            className="cn-btn cn-diagram-frame"
            onClick={() => open({ kind: 'diagram', note })}
            aria-label={`放大查看《${note.title}》的架构图`}
            aria-haspopup="dialog"
          >
            <img
              src={note.diagramUrl}
              alt={`${note.title}的架构图`}
              loading="lazy"
              decoding="async"
            />
            <span className="cn-diagram-expand" aria-hidden="true">
              <Icon name="expand" size={17} />
            </span>
          </button>
          <figcaption>
            <span>
              <span className="cn-figure-number">
                FIG. {note.interactiveDemo === 'inertia' ? '02' : '01'}
              </span>
              架构图
            </span>
            <span>点击放大</span>
          </figcaption>
        </figure>
      )}

      {note.analysisMd.trim() && (
        <section className="cn-analysis" aria-labelledby="cn-analysis-heading">
          <div className="cn-section-heading">
            <h2 id="cn-analysis-heading">代码解析</h2>
            <span aria-hidden="true" />
            <span>ANALYSIS</span>
          </div>
          <MarkdownView content={note.analysisMd} className="cn-prose" />
        </section>
      )}
    </motion.article>
  );
}

function AgentColophon({ authenticated }: { authenticated: boolean }) {
  const { showToast } = useToast();
  const [status, setStatus] = useState<CodeAgentStatusResponse | null>(null);
  const [testing, setTesting] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    let current = true;
    mounted.current = true;

    void codeNotesApi.agentStatus().then(
      (response) => {
        if (current) setStatus(response);
      },
      () => {
        if (current) setStatus(null);
      },
    );

    return () => {
      current = false;
      mounted.current = false;
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const connected = agentConnected(status);
  const snippet = useMemo(() => agentSnippet(status), [status]);

  const copyContract = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      if (!mounted.current) return;
      setCopied(true);
      showToast('接入示例已复制。', 'success');

      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('无法访问剪贴板，请选中示例手动复制。', 'error');
    }
  };

  const testAgent = async () => {
    if (!authenticated || testing) return;

    if (!hasAgentTrigger(codeNotesApi)) {
      showToast(connected ? '当前接口版本尚未提供测试触发功能。' : AGENT_RESERVED_MESSAGE);
      return;
    }

    setTesting(true);
    try {
      const response: unknown = await codeNotesApi.agentTrigger({});
      if (!mounted.current) return;
      showToast(
        messageFor(response, connected ? '已向代码解析 Agent 发送测试请求。' : AGENT_RESERVED_MESSAGE),
        'info',
      );
    } catch (error) {
      if (!mounted.current) return;
      showToast(
        messageFor(error, connected ? '测试请求未能送达，请稍后重试。' : AGENT_RESERVED_MESSAGE),
        connected ? 'error' : 'info',
      );
    } finally {
      if (mounted.current) setTesting(false);
    }
  };

  return (
    <section className="cn-agent" aria-labelledby="cn-agent-heading">
      <div className="cn-agent-head">
        <h2 id="cn-agent-heading">
          <svg
            width="31"
            height="15"
            viewBox="0 0 31 15"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            aria-hidden="true"
          >
            <circle cx="3.5" cy="7.5" r="2.5" />
            <path d="M6 7.5h7m3 0h3m3 0h3" />
            <path d="M25 4.5h5v6h-5z" />
          </svg>
          CODE ANALYSIS AGENT
        </h2>
        <span className="cn-agent-status" data-connected={connected}>
          <span aria-hidden="true" />
          {connected ? '已连接' : '未接入 · 接口已预留'}
        </span>
      </div>

      <p className="cn-agent-description">
        {connected
          ? '代码解析 Agent 已连接，可通过下方标准接口自动推送解析笔记；所有笔记仍支持手动上传与编辑。'
          : '代码解析 Agent 暂时留空，待后续编写完成后直接对接下方标准接口即可自动推送解析笔记；当前所有笔记均支持手动上传与编辑。'}
      </p>

      <div className="cn-contract">
        <details>
          <summary>
            <span className="cn-disclosure" aria-hidden="true" />
            查看预留接入契约 <span className="cn-contract-version">(v1)</span>
          </summary>
          <div className="cn-contract-sheet">
            <div className="cn-contract-head">
              <span>HTTP / JSON</span>
              <button
                type="button"
                className="cn-btn cn-text-button"
                onClick={() => void copyContract()}
              >
                <Icon name={copied ? 'check' : 'copy'} size={14} />
                {copied ? '已复制' : '复制示例'}
              </button>
            </div>
            <pre tabIndex={0} aria-label="代码解析 Agent 接入请求示例">
              <code>{snippet}</code>
            </pre>
            <p>由服务端在请求头中传递令牌，请勿将令牌写入前端代码。</p>
          </div>
        </details>

        {authenticated && (
          <button
            type="button"
            className="cn-btn cn-agent-test"
            onClick={() => void testAgent()}
            disabled={testing}
            aria-busy={testing}
          >
            {testing ? '正在测试…' : '测试触发 Agent'}
            <Icon name="arrow" size={14} />
          </button>
        )}
      </div>
    </section>
  );
}

function ModalSurface({
  variant,
  label,
  moving,
  onDismiss,
  children,
}: {
  variant: PageOverlay['kind'];
  label: string;
  moving: boolean;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const previousFocus = document.activeElement;
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
      dialog.querySelector<HTMLElement>('button, input, textarea, select')?.focus();
    }

    return () => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
      document.documentElement.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      } else {
        document.getElementById('cn-reading')?.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`cn-dialog cn-dialog-${variant}`}
      aria-label={label}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          onDismiss();
        }
      }}
      onClick={(event) => {
        if (event.currentTarget === event.target) onDismiss();
      }}
    >
      <motion.div
        className="cn-dialog-surface"
        initial={
          moving
            ? { opacity: 0, x: variant === 'editor' ? 32 : 0, y: variant === 'editor' ? 0 : 7 }
            : false
        }
        animate={{ opacity: 1, x: 0, y: 0 }}
        transition={{ duration: moving ? 0.3 : 0, ease: [0.22, 0.61, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </dialog>
  );
}

function DiagramPreview({ note, onDismiss }: { note: CodeNote; onDismiss: () => void }) {
  const [actualSize, setActualSize] = useState(false);
  const imageRegion = useRef<HTMLDivElement>(null);

  return (
    <div className="cn-preview">
      <header className="cn-preview-head">
        <div>
          <span className="cn-eyebrow">ARCHITECTURE</span>
          <h2>{note.title}</h2>
        </div>
        <div className="cn-preview-actions">
          <button
            type="button"
            className="cn-btn cn-text-button"
            aria-pressed={actualSize}
            onClick={() => {
              setActualSize((value) => !value);
              if (imageRegion.current) {
                imageRegion.current.scrollTop = 0;
                imageRegion.current.scrollLeft = 0;
              }
            }}
          >
            {actualSize ? '适应窗口' : '原始尺寸'}
          </button>
          <button
            type="button"
            className="cn-btn cn-icon-button"
            aria-label="关闭架构图预览"
            onClick={onDismiss}
          >
            <Icon name="close" size={21} />
          </button>
        </div>
      </header>
      <div
        ref={imageRegion}
        className="cn-preview-image"
        data-actual={actualSize}
        tabIndex={0}
        role="region"
        aria-label="架构图，可使用方向键滚动查看"
      >
        <img src={note.diagramUrl} alt={`${note.title}的架构图`} />
      </div>
    </div>
  );
}

function EditorSection({
  serial,
  title,
  children,
}: {
  serial: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="cn-editor-section">
      <h3>
        <span>{serial}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function NoteEditor({
  note,
  busy,
  serverError,
  onSave,
  onDismiss,
}: {
  note: CodeNote | null;
  busy: boolean;
  serverError: string;
  onSave: (fields: CodeNoteFields) => void;
  onDismiss: () => void;
}) {
  const [draft, setDraft] = useState<NoteDraft>(() => makeDraft(note));
  const [preview, setPreview] = useState(false);
  const [validation, setValidation] = useState('');
  const [importMessage, setImportMessage] = useState('');
  const [uploadError, setUploadError] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);
  const repoRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLTextAreaElement>(null);
  const analysisId = useId();

  const patch = (change: Partial<NoteDraft>) => {
    setDraft((current) => ({ ...current, ...change }));
    setValidation('');
  };

  const onSourceUploaded = (result: UploadResult) => {
    const text = result.textContent;
    const filename = result.filename;
    const extension = filename.split('.').pop()?.toLowerCase() ?? '';

    setImportMessage('');
    setUploadError('');

    if (text === null || !text.trim()) {
      setUploadError('文件中没有可读取的文本，请检查文件内容或手动填写。');
      return;
    }

    if (extension === 'md') {
      setDraft((current) => ({
        ...current,
        analysisMd: text,
        title: current.title.trim() ? current.title : filename.replace(/\.md$/i, ''),
      }));
      setPreview(false);
      setImportMessage(`已将 ${filename} 导入解析正文。`);
    } else {
      setDraft((current) => ({
        ...current,
        codeSnippet: text,
        language: LANGUAGES[extension] ?? 'Text',
        filePath: filename,
      }));
      setImportMessage(`已从 ${filename} 读取代码、语言与文件路径。`);
    }

    setValidation('');
  };

  const onDiagramUploaded = (result: UploadResult) => {
    setUploadError('');
    patch({ diagramUrl: result.url });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    const fields = draftFields(draft);

    if (!fields.title) {
      setValidation('请填写解析标题。');
      titleRef.current?.focus();
      return;
    }

    if (!fields.codeSnippet.trim() && !fields.analysisMd.trim()) {
      setValidation('请导入文件，或填写代码片段与解析正文中的至少一项。');
      codeRef.current?.focus();
      return;
    }

    if (fields.repoUrl && !safeRepository(fields.repoUrl)) {
      setValidation('仓库链接须使用完整的 http:// 或 https:// 地址。');
      repoRef.current?.focus();
      return;
    }

    setValidation('');
    onSave(fields);
  };

  return (
    <form className="cn-editor" onSubmit={handleSubmit} aria-busy={busy}>
      <header className="cn-editor-head">
        <div>
          <span className="cn-eyebrow">{note ? 'EDIT NOTE' : 'NEW NOTE'} / 02</span>
          <h2>{note ? '编辑解析' : '上传解析'}</h2>
        </div>
        <button
          type="button"
          className="cn-btn cn-icon-button"
          aria-label="关闭解析编辑面板"
          onClick={onDismiss}
        >
          <Icon name="close" size={22} />
        </button>
      </header>

      <div className="cn-editor-scroll">
        <fieldset className="cn-editor-fields" disabled={busy}>
          <legend className="cn-sr-only">解析笔记内容</legend>

          <EditorSection serial="01" title="导入文件">
            <UploadDropzone
              category="code"
              accept={SOURCE_ACCEPT}
              label="拖入 Markdown 或源代码文件"
              hint="Markdown 将填入解析正文；源文件将填入代码片段。可依次导入两份文件。"
              onUploaded={onSourceUploaded}
              onError={(error) => {
                setImportMessage('');
                setUploadError(messageFor(error, '文件上传失败，请重试。'));
              }}
            />
            {importMessage && (
              <p className="cn-import-message" role="status">
                <Icon name="check" size={15} />
                {importMessage}
              </p>
            )}
          </EditorSection>

          <EditorSection serial="02" title="笔记信息">
            <label className="cn-field">
              <span>标题 <small>必填</small></span>
              <input
                ref={titleRef}
                type="text"
                required
                value={draft.title}
                placeholder="用一句话提出问题"
                onChange={(event) => patch({ title: event.currentTarget.value })}
              />
            </label>

            <label className="cn-field">
              <span>副标题</span>
              <input
                type="text"
                value={draft.subtitle}
                placeholder="补充背景或一句简短的说明"
                onChange={(event) => patch({ subtitle: event.currentTarget.value })}
              />
            </label>

            <div className="cn-form-pair">
              <label className="cn-field">
                <span>语言</span>
                <input
                  type="text"
                  className="cn-mono-input"
                  value={draft.language}
                  placeholder="TypeScript"
                  spellCheck={false}
                  onChange={(event) => patch({ language: event.currentTarget.value })}
                />
              </label>

              <label className="cn-field">
                <span>标签 <small>逗号分隔</small></span>
                <input
                  type="text"
                  value={draft.tags}
                  placeholder="交互，滚动，物理"
                  onChange={(event) => patch({ tags: event.currentTarget.value })}
                />
              </label>
            </div>

            <label className="cn-field">
              <span>摘要</span>
              <textarea
                rows={4}
                value={draft.summary}
                placeholder="在进入代码之前，概括这篇笔记的核心思路。"
                onChange={(event) => patch({ summary: event.currentTarget.value })}
              />
            </label>
          </EditorSection>

          <EditorSection serial="03" title="代码与解析">
            <label className="cn-field">
              <span>代码片段 <small>保留原始缩进</small></span>
              <textarea
                ref={codeRef}
                className="cn-mono-input cn-source-input"
                rows={11}
                wrap="off"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                value={draft.codeSnippet}
                placeholder="粘贴源代码，或由文件自动填入"
                onChange={(event) => patch({ codeSnippet: event.currentTarget.value })}
              />
            </label>

            <div className="cn-writing">
              <div className="cn-writing-head">
                <span>解析正文 <small>Markdown</small></span>
                <div className="cn-writing-switch" role="group" aria-label="解析正文模式">
                  <button
                    type="button"
                    className="cn-btn"
                    aria-pressed={!preview}
                    aria-controls={analysisId}
                    onClick={() => setPreview(false)}
                  >
                    编写
                  </button>
                  <button
                    type="button"
                    className="cn-btn"
                    aria-pressed={preview}
                    aria-controls={analysisId}
                    onClick={() => setPreview(true)}
                  >
                    预览
                  </button>
                </div>
              </div>

              <div id={analysisId}>
                {preview ? (
                  <div className="cn-writing-preview">
                    {draft.analysisMd.trim() ? (
                      <MarkdownView content={draft.analysisMd} className="cn-prose" />
                    ) : (
                      <p className="cn-field-hint">写入 Markdown 后，可在此检查排版。</p>
                    )}
                  </div>
                ) : (
                  <textarea
                    className="cn-mono-input cn-analysis-input"
                    aria-label="解析正文 Markdown"
                    rows={15}
                    spellCheck={false}
                    value={draft.analysisMd}
                    placeholder="从实现思路、关键步骤到边界条件，逐段写下解析。"
                    onChange={(event) => patch({ analysisMd: event.currentTarget.value })}
                  />
                )}
              </div>
            </div>

            <label className="cn-field">
              <span>交互实验</span>
              <select
                value={draft.interactiveDemo ?? 'none'}
                onChange={(event) => patch({
                  interactiveDemo: event.currentTarget.value === 'inertia' ? 'inertia' : null,
                })}
              >
                <option value="none">无交互实验</option>
                <option value="inertia">滚动惯性 · 指数阻尼实验</option>
              </select>
            </label>
          </EditorSection>

          <EditorSection serial="04" title="出处与图纸">
            <label className="cn-field">
              <span>文件路径</span>
              <input
                type="text"
                className="cn-mono-input"
                value={draft.filePath}
                placeholder="src/lib/inertia.ts"
                spellCheck={false}
                onChange={(event) => patch({ filePath: event.currentTarget.value })}
              />
            </label>

            <label className="cn-field">
              <span>仓库链接</span>
              <input
                ref={repoRef}
                type="url"
                className="cn-mono-input"
                value={draft.repoUrl}
                placeholder="https://"
                spellCheck={false}
                autoCapitalize="off"
                onChange={(event) => patch({ repoUrl: event.currentTarget.value })}
              />
            </label>

            <div className="cn-diagram-upload">
              <span className="cn-field-label">架构图 <small>可选</small></span>
              {draft.diagramUrl && (
                <div className="cn-diagram-current">
                  <img src={draft.diagramUrl} alt="当前架构图" />
                  <button
                    type="button"
                    className="cn-btn cn-text-button"
                    onClick={() => patch({ diagramUrl: '' })}
                  >
                    <Icon name="close" size={14} />
                    移除图片
                  </button>
                </div>
              )}
              <UploadDropzone
                category="general"
                accept="image/*"
                compact
                label={draft.diagramUrl ? '上传替换图片' : '上传架构图'}
                hint="原图将在阅读页支持放大查看。"
                onUploaded={onDiagramUploaded}
                onError={(error) => setUploadError(messageFor(error, '架构图上传失败，请重试。'))}
              />
            </div>

            <label className="cn-featured">
              <input
                type="checkbox"
                checked={draft.featured}
                onChange={(event) => patch({ featured: event.currentTarget.checked })}
              />
              <span>标记为精选解析</span>
            </label>
          </EditorSection>
        </fieldset>
      </div>

      <footer className="cn-editor-foot">
        {(validation || serverError || uploadError) && (
          <p className="cn-form-error" role="alert">
            {validation || serverError || uploadError}
          </p>
        )}
        <div className="cn-editor-buttons">
          <span className="cn-editor-origin">
            {draft.sourceType === 'agent' ? 'AGENT' : 'MANUAL'}
          </span>
          <button type="button" className="cn-btn cn-secondary" onClick={onDismiss}>
            取消
          </button>
          <button type="submit" className="cn-btn cn-primary" disabled={busy}>
            {busy ? '正在保存…' : note ? '保存修改' : '发布解析'}
            {!busy && <Icon name="arrow" size={16} />}
          </button>
        </div>
      </footer>
    </form>
  );
}

function DeleteConfirmation({
  note,
  busy,
  error,
  onConfirm,
  onDismiss,
}: {
  note: CodeNote;
  busy: boolean;
  error: string;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="cn-confirm">
      <span className="cn-eyebrow">REMOVE NOTE</span>
      <h2>删除这篇解析？</h2>
      <p>《{note.title}》将从索引中移除，删除后无法恢复。</p>
      {error && <p className="cn-form-error" role="alert">{error}</p>}
      <div className="cn-confirm-actions">
        <button type="button" className="cn-btn cn-secondary" onClick={onDismiss}>
          取消
        </button>
        <button
          type="button"
          className="cn-btn cn-primary cn-danger"
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? '正在删除…' : '确认删除'}
        </button>
      </div>
    </div>
  );
}

function EmptyReading({
  loading,
  error,
  authenticated,
  onRetry,
  onCreate,
}: {
  loading: boolean;
  error: string;
  authenticated: boolean;
  onRetry: () => void;
  onCreate: () => void;
}) {
  return (
    <div className="cn-empty" aria-busy={loading}>
      <div className="cn-folio">
        <span className="cn-folio-id">CODE NOTES</span>
        <FolioRule />
        <span>02</span>
      </div>
      <svg
        className="cn-empty-drawing"
        viewBox="0 0 268 116"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        aria-hidden="true"
      >
        <path d="M1 92.5h266M19.5 1v114M247.5 1v114" opacity=".25" />
        <path d="M19.5 26.5h228M19.5 59.5h228M133.5 9v96" opacity=".2" strokeDasharray="3 4" />
        <path d="M19.5 92.5C65 92.5 51 26.5 106 26.5H247.5" />
        <path d="M19.5 92.5c67 0 70-33 114-33h114" opacity=".38" />
        <circle cx="19.5" cy="92.5" r="3" fill="#f6f8fa" />
        <circle cx="106" cy="26.5" r="3" fill="#994c25" stroke="#994c25" />
        <path d="M242.5 26.5h10m-5-5v10M14.5 26.5h10m-5-5v10" />
      </svg>
      <h1>代码解析</h1>
      <p role="status">
        {loading
          ? '正在读取解析笔记…'
          : error || '第一篇解析尚未归档。'}
      </p>
      {!loading && error && (
        <button type="button" className="cn-btn cn-text-button" onClick={onRetry}>
          <Icon name="retry" />
          重新读取
        </button>
      )}
      {!loading && !error && authenticated && (
        <button type="button" className="cn-btn cn-text-button" onClick={onCreate}>
          <Icon name="plus" />
          上传第一篇解析
        </button>
      )}
    </div>
  );
}

export function CodePage() {
  const { authenticated } = useAuth();
  const { showToast } = useToast();
  const [preference] = useMotionPreference();
  const moving = preference === 'on';

  const [notes, setNotes] = useState<CodeNote[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [overlay, setOverlay] = useState<PageOverlay | null>(null);
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState('');
  const requestId = useRef(0);
  const mounted = useRef(false);
  const mutationPending = useRef(false);
  const readingRef = useRef<HTMLDivElement>(null);

  const loadNotes = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setLoadError('');

    try {
      const items = new Map<string, CodeNote>();
      let page = 1;

      while (true) {
        const result = await codeNotesApi.list({ page, pageSize: 50 });
        if (request !== requestId.current) return;

        for (const note of result.items) items.set(note.id, note);
        if (!result.items.length || page >= (result.pagination?.totalPages ?? 1)) break;
        page += 1;
      }

      if (request === requestId.current) setNotes(Array.from(items.values()));
    } catch (error) {
      if (request === requestId.current) {
        setLoadError(messageFor(error, '暂时无法读取解析笔记，请稍后重试。'));
      }
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void loadNotes();

    return () => {
      mounted.current = false;
      requestId.current += 1;
    };
  }, [loadNotes]);

  useEffect(() => {
    if (!authenticated) {
      setOverlay((current) => current?.kind === 'diagram' ? current : null);
      setMutationError('');
    }
  }, [authenticated]);

  const tags = useMemo(
    () => Array.from(new Set(notes.flatMap((note) => note.tags).filter(Boolean))),
    [notes],
  );

  const currentFilter = tags.includes(filter) ? filter : '';

  const entries = useMemo(
    () => notes
      .map((note, index) => ({ note, serial: serialNumber(index + 1) }))
      .filter(({ note }) => !currentFilter || note.tags.includes(currentFilter)),
    [notes, currentFilter],
  );

  const active = entries.find(({ note }) => note.id === selectedId) ?? entries[0];

  const revealReading = () => {
    const reading = readingRef.current;
    if (reading && reading.getBoundingClientRect().top < 78) {
      reading.scrollIntoView?.({ block: 'start', behavior: moving ? 'smooth' : 'auto' });
    }
  };

  const selectNote = (id: string) => {
    setSelectedId(id);
    revealReading();
  };

  const filterNotes = (tag: string) => {
    setFilter(tag);
    if (active && (!tag || active.note.tags.includes(tag))) {
      setSelectedId(active.note.id);
    } else {
      setSelectedId(null);
    }
    revealReading();
  };

  const open = (next: PageOverlay) => {
    if (next.kind !== 'diagram' && (!authenticated || mutationPending.current)) return;
    setMutationError('');
    setOverlay(next);
  };

  const dismiss = () => {
    setOverlay(null);
    setMutationError('');
  };

  const createNote = () => open({ kind: 'editor', note: null });

  const commit = async (fields?: CodeNoteFields) => {
    const operation = overlay;

    if (
      !authenticated ||
      !operation ||
      operation.kind === 'diagram' ||
      mutationPending.current ||
      (operation.kind === 'editor' && !fields)
    ) return;

    mutationPending.current = true;
    setBusy(true);
    setMutationError('');

    try {
      if (operation.kind === 'delete') {
        await codeNotesApi.remove(operation.note.id);
        if (!mounted.current) return;

        const position = entries.findIndex(({ note }) => note.id === operation.note.id);
        const adjacent = entries[position + 1] ?? entries[position - 1];

        setNotes((current) => current.filter((note) => note.id !== operation.note.id));
        setSelectedId(adjacent?.note.id ?? null);
        if (!adjacent) setFilter('');
        showToast('已删除这篇解析。', 'success');
      } else if (fields) {
        const saved = operation.note
          ? await codeNotesApi.update(operation.note.id, fields)
          : await codeNotesApi.create({ ...fields, slug: makeSlug(fields.title) });

        if (!mounted.current) return;

        setNotes((current) => {
          if (current.some((note) => note.id === saved.id)) {
            return current.map((note) => note.id === saved.id ? saved : note);
          }
          return [saved, ...current];
        });
        setSelectedId(saved.id);
        if (currentFilter && !saved.tags.includes(currentFilter)) setFilter('');
        showToast(operation.note ? '解析已更新。' : '解析已发布。', 'success');
      }

      setOverlay((current) => current === operation ? null : current);
      void loadNotes();
      window.requestAnimationFrame(() => {
        if (mounted.current) revealReading();
      });
    } catch (error) {
      if (!mounted.current) return;
      const message = messageFor(
        error,
        operation.kind === 'delete' ? '删除失败，请稍后重试。' : '保存失败，请检查内容后重试。',
      );
      setMutationError(message);
      showToast(message, 'error');
    } finally {
      mutationPending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <TopicShell
      topic="code"
      indexLabel="02"
      enLabel="CODE NOTES"
      wide
      actionSlot={authenticated ? (
        <button
          type="button"
          className="cn-btn cn-upload-action"
          data-motion={preference}
          onClick={createNote}
          disabled={busy}
          aria-haspopup="dialog"
        >
          <span aria-hidden="true">+</span> 上传解析
        </button>
      ) : undefined}
    >
      <div className="cn-root" data-motion={preference}>
        <style>{styles}</style>

        <a href="#cn-reading" className="cn-skip">跳至解析正文</a>

        <div className="cn-layout">
          <NoteIndex
            entries={entries}
            total={notes.length}
            tags={tags}
            filter={currentFilter}
            selectedId={active?.note.id ?? null}
            loading={loading}
            onFilter={filterNotes}
            onSelect={selectNote}
          />

          <div className="cn-reading" id="cn-reading" tabIndex={-1} ref={readingRef}>
            <span className="cn-sr-only" role="status" aria-live="polite" aria-atomic="true">
              {active ? `当前解析：${active.note.title}` : ''}
            </span>

            {active && loadError && (
              <div className="cn-load-warning" role="alert">
                <span>{loadError}</span>
                <button
                  type="button"
                  className="cn-btn cn-text-button"
                  onClick={() => void loadNotes()}
                >
                  <Icon name="retry" size={14} />
                  重试
                </button>
              </div>
            )}

            {active ? (
              <NoteReading
                key={active.note.id}
                entry={active}
                authenticated={authenticated}
                busy={busy}
                moving={moving}
                open={open}
              />
            ) : (
              <EmptyReading
                loading={loading}
                error={loadError}
                authenticated={authenticated}
                onRetry={() => void loadNotes()}
                onCreate={createNote}
              />
            )}

            <AgentColophon authenticated={authenticated} />
          </div>
        </div>

        {overlay && (overlay.kind === 'diagram' || authenticated) && (
          <ModalSurface
            key={overlay.kind}
            variant={overlay.kind}
            label={
              overlay.kind === 'editor'
                ? overlay.note ? '编辑解析' : '上传解析'
                : overlay.kind === 'delete' ? '确认删除解析' : '架构图预览'
            }
            moving={moving}
            onDismiss={dismiss}
          >
            {overlay.kind === 'editor' && (
              <NoteEditor
                note={overlay.note}
                busy={busy}
                serverError={mutationError}
                onSave={(fields) => void commit(fields)}
                onDismiss={dismiss}
              />
            )}
            {overlay.kind === 'delete' && (
              <DeleteConfirmation
                note={overlay.note}
                busy={busy}
                error={mutationError}
                onConfirm={() => void commit()}
                onDismiss={dismiss}
              />
            )}
            {overlay.kind === 'diagram' && (
              <DiagramPreview note={overlay.note} onDismiss={dismiss} />
            )}
          </ModalSurface>
        )}
      </div>
    </TopicShell>
  );
}

const styles = `
  .cn-root,
  .cn-upload-action {
    --cn-paper: #f6f8fa;
    --cn-sheet: #fcfdfe;
    --cn-ink: #182e3b;
    --cn-mid: #354f5d;
    --cn-muted: #566f7d;
    --cn-rust: #994c25;
    --cn-pine: #132835;
    --cn-rule: rgba(24, 46, 59, .13);
    --cn-strong-rule: rgba(24, 46, 59, .24);
    --cn-serif: var(--serif, "Source Han Serif SC", "Songti SC", "STSong", serif);
    --cn-sans: var(--sans, "PingFang SC", "Microsoft YaHei", sans-serif);
    --cn-mono: var(--mono, "SFMono-Regular", Consolas, "Liberation Mono", monospace);
    font-family: var(--cn-sans);
    color: var(--cn-ink);
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
    font-kerning: normal;
    font-optical-sizing: auto;
  }

  .cn-root,
  .cn-root *,
  .cn-root *::before,
  .cn-root *::after,
  .cn-upload-action {
    box-sizing: border-box;
  }

  .cn-root {
    position: relative;
    width: 100%;
    max-width: 74rem;
    min-width: 0;
    margin-inline: auto;
    padding-block: clamp(22px, 4.1vw, 68px) clamp(72px, 10vw, 152px);
    font-size: 15px;
    line-height: 1.75;
    overflow-wrap: anywhere;
  }

  .cn-root ::selection {
    color: var(--cn-ink);
    background: rgba(153, 76, 37, .16);
  }

  .cn-root :where(button, a, input, textarea, select, summary, [tabindex]):focus-visible,
  .cn-upload-action:focus-visible {
    outline: 2px solid var(--cn-rust);
    outline-offset: 4px;
  }

  .cn-root .cn-reading:focus {
    outline: none;
  }

  .cn-sr-only,
  .cn-skip:not(:focus) {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    border: 0;
    overflow: hidden;
    white-space: nowrap;
    clip-path: inset(50%);
  }

  .cn-skip:focus {
    position: absolute;
    z-index: 4;
    top: 0;
    left: 0;
    padding: 9px 16px;
    color: var(--cn-ink);
    background: var(--cn-sheet);
    font-size: 14px;
  }

  .cn-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    line-height: 1.5;
    text-align: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .cn-btn svg {
    display: block;
    flex-shrink: 0;
  }

  .cn-btn:disabled {
    opacity: .48;
    cursor: not-allowed;
  }

  .cn-root[data-motion="on"] .cn-btn,
  .cn-upload-action[data-motion="on"],
  .cn-root[data-motion="on"] .cn-repository,
  .cn-root[data-motion="on"] .cn-contract summary {
    transition: color 180ms ease, border-color 180ms ease, background-color 180ms ease;
  }

  .cn-upload-action {
    min-height: 36px;
    padding: 4px 12px;
    gap: 5px;
    border: 1px solid var(--cn-strong-rule);
    border-radius: 2px;
    color: var(--cn-mid);
    font-size: 13px;
    font-weight: 450;
    letter-spacing: .04em;
    white-space: nowrap;
  }

  .cn-upload-action > span {
    font: 400 18px/1 var(--cn-mono);
    color: var(--cn-rust);
  }

  .cn-upload-action:hover:not(:disabled) {
    border-color: var(--cn-rust);
    color: var(--cn-rust);
    background: var(--cn-sheet);
  }

  .cn-layout {
    display: grid;
    grid-template-columns: 16rem minmax(0, 48rem);
    align-items: start;
    justify-content: space-between;
    column-gap: clamp(42px, 6.4vw, 104px);
    min-width: 0;
  }

  .cn-index {
    position: sticky;
    top: clamp(86px, 8.6vw, 116px);
    display: flex;
    flex-direction: column;
    align-self: start;
    min-width: 0;
    max-height: calc(100vh - 144px);
    max-height: calc(100dvh - 144px);
  }

  .cn-index-head,
  .cn-folio {
    display: flex;
    align-items: center;
    min-height: 34px;
  }

  .cn-index-head {
    justify-content: space-between;
    gap: 12px;
  }

  .cn-index-head h2 {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    color: var(--cn-ink);
    font: 500 15px/1.6 var(--cn-sans);
    letter-spacing: .13em;
  }

  .cn-index-head h2 svg {
    color: var(--cn-muted);
  }

  .cn-index-total,
  .cn-entry-number,
  .cn-entry-caption,
  .cn-folio,
  .cn-metadata,
  .cn-figure-number,
  .cn-equation,
  .cn-range-scale,
  .cn-track,
  .cn-decay-plot,
  .cn-eyebrow,
  .cn-editor-origin {
    font-family: var(--cn-mono);
    font-variant-numeric: tabular-nums;
    font-feature-settings: "tnum" 1;
  }

  .cn-index-total {
    color: var(--cn-muted);
    font-size: 12px;
    letter-spacing: .06em;
  }

  .cn-index-total span {
    opacity: .5;
  }

  .cn-filters {
    display: flex;
    flex-wrap: wrap;
    flex-shrink: 0;
    gap: 7px;
    max-height: min(28vh, 208px);
    margin: 19px 0 24px;
    overflow: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--cn-strong-rule) transparent;
  }

  .cn-tag {
    min-height: 29px;
    max-width: 100%;
    padding: 4px 11px;
    border: 1px solid var(--cn-rule);
    border-radius: 20px;
    color: var(--cn-muted);
    font-size: 12px;
    letter-spacing: .03em;
    font-weight: 400;
  }

  .cn-tag[aria-pressed="true"] {
    color: var(--cn-rust);
    border-color: rgba(153, 76, 37, .36);
    background-color: rgba(153, 76, 37, .045);
  }

  .cn-tag:hover {
    color: var(--cn-rust);
    border-color: rgba(153, 76, 37, .42);
  }

  .cn-root .cn-tag:focus-visible,
  .cn-root .cn-index-entry:focus-visible {
    outline-offset: -2px;
  }

  .cn-index-nav {
    display: flex;
    flex-direction: column;
    min-height: 0;
    margin-top: 21px;
    border-top: 1px solid var(--cn-rule);
  }

  .cn-filters + .cn-index-nav {
    margin-top: 0;
  }

  .cn-index-list {
    min-width: 0;
    min-height: 0;
    padding: 0;
    margin: 0;
    list-style: none;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-color: var(--cn-strong-rule) transparent;
    scrollbar-width: thin;
  }

  .cn-index-list > li {
    min-width: 0;
    margin: 0;
    padding: 0;
    border-bottom: 1px solid var(--cn-rule);
  }

  .cn-index-entry {
    position: relative;
    display: grid;
    grid-template-columns: 26px minmax(0, 1fr) 15px;
    align-items: start;
    column-gap: 9px;
    width: 100%;
    min-height: 92px;
    padding: 21px 3px 20px 0;
    text-align: left;
    color: var(--cn-mid);
  }

  .cn-index-entry::before {
    position: absolute;
    top: 0;
    left: 0;
    width: 19px;
    height: 1px;
    content: "";
    background-color: transparent;
  }

  .cn-index-entry[aria-current="true"]::before {
    background-color: var(--cn-rust);
  }

  .cn-entry-number {
    padding-top: 4px;
    color: var(--cn-muted);
    font-size: 11px;
    line-height: 1.6;
    letter-spacing: .035em;
  }

  .cn-entry-body {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 10px;
  }

  .cn-entry-title {
    color: inherit;
    font-family: var(--cn-serif);
    font-weight: 500;
    font-size: 16px;
    line-height: 1.65;
    letter-spacing: .045em;
  }

  .cn-entry-caption {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px 12px;
    color: var(--cn-muted);
    font-size: 10px;
    line-height: 1.4;
    letter-spacing: .075em;
  }

  .cn-language {
    padding: 2px 8px;
    max-width: 100%;
    border: 1px solid var(--cn-rule);
    border-radius: 12px;
    font-size: 10.5px;
    letter-spacing: .015em;
  }

  .cn-entry-arrow {
    display: flex;
    align-items: center;
    padding-top: 5px;
    opacity: 0;
    color: var(--cn-rust);
  }

  .cn-root[data-motion="on"] .cn-entry-arrow {
    transition: opacity 180ms ease, transform 200ms ease;
    transform: translateX(-3px);
  }

  .cn-index-entry[aria-current="true"],
  .cn-index-entry:hover {
    color: var(--cn-ink);
  }

  .cn-index-entry[aria-current="true"] .cn-entry-number,
  .cn-index-entry:hover .cn-entry-number {
    color: var(--cn-rust);
  }

  .cn-index-entry[aria-current="true"] .cn-entry-title {
    font-weight: 600;
  }

  .cn-index-entry[aria-current="true"] .cn-entry-arrow,
  .cn-index-entry:hover .cn-entry-arrow,
  .cn-root[data-motion="on"] .cn-index-entry[aria-current="true"] .cn-entry-arrow,
  .cn-root[data-motion="on"] .cn-index-entry:hover .cn-entry-arrow {
    opacity: 1;
    transform: translateX(0);
  }

  .cn-index-empty {
    margin: 20px 0;
    color: var(--cn-muted);
    font-size: 13px;
    letter-spacing: .06em;
  }

  .cn-reading {
    min-width: 0;
    width: 100%;
    max-width: 48rem;
    scroll-margin-top: 108px;
  }

  .cn-article,
  .cn-article-head,
  .cn-analysis,
  .cn-code-exhibit,
  .cn-prose {
    min-width: 0;
    max-width: 100%;
  }

  .cn-folio {
    gap: 18px;
    min-width: 0;
    font-size: 11px;
    color: var(--cn-muted);
    line-height: 1.45;
    letter-spacing: .055em;
    white-space: nowrap;
  }

  .cn-folio-id {
    display: inline-flex;
    flex-shrink: 0;
    gap: 10px;
    align-items: center;
    color: var(--cn-rust);
    font-weight: 500;
    letter-spacing: .1em;
  }

  .cn-folio-rule {
    position: relative;
    display: flex;
    justify-content: flex-end;
    align-items: center;
    flex: 1 1 40px;
    height: 11px;
    min-width: 8px;
    overflow: hidden;
    color: rgba(24, 46, 59, .2);
  }

  .cn-folio-rule::before {
    content: "";
    height: 1px;
    flex: 1;
    background: var(--cn-rule);
  }

  .cn-folio-rule svg {
    flex: 0 0 48px;
  }

  .cn-admin {
    display: inline-flex;
    align-items: center;
    gap: 15px;
    padding-left: 17px;
    border-left: 1px solid var(--cn-rule);
  }

  .cn-text-button,
  .cn-agent-test {
    min-height: 32px;
    gap: 5px;
    color: var(--cn-mid);
    font: 400 13px/1.6 var(--cn-sans);
    letter-spacing: .035em;
    white-space: nowrap;
  }

  .cn-text-button:hover:not(:disabled),
  .cn-agent-test:hover:not(:disabled) {
    color: var(--cn-rust);
  }

  .cn-delete-link {
    color: var(--cn-muted);
  }

  .cn-article-head h1,
  .cn-empty h1 {
    margin: clamp(26px, 3vw, 44px) 0 0;
    color: var(--cn-ink);
    font-family: var(--cn-serif);
    font-size: clamp(35px, 3.8vw, 55px);
    font-weight: 500;
    letter-spacing: .05em;
    line-height: 1.38;
    text-wrap: balance;
    line-break: strict;
  }

  .cn-subtitle {
    max-width: 43em;
    margin: 15px 0 0;
    color: var(--cn-muted);
    font-size: clamp(15px, 1.22vw, 17px);
    font-weight: 400;
    letter-spacing: .055em;
    line-height: 1.9;
    text-wrap: pretty;
  }

  .cn-metadata {
    display: flex;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 17px clamp(23px, 2.7vw, 42px);
    margin: clamp(27px, 3.1vw, 40px) 0 0;
    padding: 17px 0 18px;
    border-block: 1px solid var(--cn-rule);
    font-size: 12px;
    font-weight: 400;
    line-height: 1.7;
  }

  .cn-metadata > div {
    display: flex;
    min-width: 0;
    max-width: 100%;
    flex-direction: column;
    gap: 5px;
  }

  .cn-metadata .cn-meta-tags {
    flex: 1 1 96px;
  }

  .cn-metadata .cn-meta-path {
    flex: 1.4 1 142px;
  }

  .cn-metadata dt {
    padding: 0;
    margin: 0;
    color: var(--cn-muted);
    font-size: 10px;
    line-height: 1.5;
    letter-spacing: .105em;
    white-space: nowrap;
  }

  .cn-metadata dd {
    margin: 0;
    color: var(--cn-mid);
    letter-spacing: .015em;
  }

  .cn-repository {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: var(--cn-mid);
    text-decoration: none;
    white-space: nowrap;
  }

  .cn-repository:hover {
    color: var(--cn-rust);
  }

  .cn-lead {
    max-width: 38em;
    margin: clamp(30px, 3.3vw, 44px) 0 0;
    font-family: var(--cn-serif);
    color: var(--cn-mid);
    font-size: clamp(17px, 1.45vw, 20px);
    font-weight: 400;
    line-height: 2;
    letter-spacing: .045em;
    text-wrap: pretty;
    white-space: pre-line;
  }

  .cn-code-exhibit {
    display: flow-root;
    margin-top: clamp(26px, 3vw, 40px);
    background: var(--cn-pine);
    color: var(--cn-paper);
  }

  .cn-code-exhibit > section {
    margin: 0 !important;
    max-width: 100%;
    border-radius: 0 !important;
    background: var(--cn-pine);
  }

  .cn-code-exhibit pre,
  .cn-prose pre,
  .cn-contract pre {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    overflow-wrap: normal;
    tab-size: 2;
    scrollbar-width: thin;
  }

  .cn-code-exhibit pre,
  .cn-prose pre {
    scrollbar-color: rgba(246, 248, 250, .32) transparent;
  }

  .cn-code-exhibit pre code,
  .cn-prose pre code {
    font-family: var(--cn-mono);
    white-space: pre;
    word-break: normal;
  }

  .cn-code-exhibit button:focus-visible,
  .cn-prose section button:focus-visible {
    outline-color: var(--cn-paper);
  }

  .cn-code-exhibit ::selection,
  .cn-prose pre ::selection {
    color: var(--cn-paper);
    background: rgba(246, 248, 250, .2);
  }

  .cn-lab {
    position: relative;
    min-width: 0;
    margin-top: clamp(28px, 3vw, 42px);
    padding: clamp(22px, 2.6vw, 34px) clamp(21px, 2.8vw, 38px) 24px;
    border: 1px solid var(--cn-rule);
    background: var(--cn-sheet);
  }

  .cn-register {
    position: absolute;
    width: 11px;
    height: 11px;
    pointer-events: none;
    color: rgba(24, 46, 59, .42);
  }

  .cn-register::before,
  .cn-register::after {
    position: absolute;
    content: "";
    background: currentColor;
  }

  .cn-register::before {
    top: 5px;
    left: 0;
    width: 11px;
    height: 1px;
  }

  .cn-register::after {
    top: 0;
    left: 5px;
    width: 1px;
    height: 11px;
  }

  .cn-register-start {
    top: -6px;
    left: -6px;
  }

  .cn-register-end {
    bottom: -6px;
    right: -6px;
  }

  .cn-lab-head,
  .cn-lab-foot,
  .cn-tau-label,
  .cn-range-scale,
  .cn-diagram figcaption,
  .cn-agent-head,
  .cn-contract-head,
  .cn-editor-head,
  .cn-writing-head,
  .cn-preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .cn-lab-head {
    flex-wrap: wrap;
    gap: 12px 22px;
  }

  .cn-figure-title {
    display: flex;
    align-items: baseline;
    gap: 15px;
  }

  .cn-figure-title h2 {
    margin: 0;
    font-family: var(--cn-serif);
    font-size: clamp(19px, 1.6vw, 23px);
    font-weight: 500;
    color: var(--cn-ink);
    letter-spacing: .065em;
    line-height: 1.45;
  }

  .cn-figure-number {
    color: var(--cn-rust);
    font-size: 11px;
    font-weight: 500;
    line-height: 1.5;
    letter-spacing: .06em;
    white-space: nowrap;
  }

  .cn-equation {
    color: var(--cn-mid);
    font-size: 14px;
    letter-spacing: .01em;
    white-space: nowrap;
  }

  .cn-equation sup {
    position: relative;
    top: -.1em;
    font-size: .78em;
  }

  .cn-lab-parameters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 22px clamp(30px, 5vw, 72px);
    margin-top: 30px;
  }

  .cn-tau-group {
    min-width: 0;
    flex: 1 1 216px;
  }

  .cn-tau-label {
    gap: 12px;
    color: var(--cn-mid);
    font-size: 13px;
    line-height: 1.7;
    letter-spacing: .04em;
  }

  .cn-tau-label label > span {
    margin-left: 3px;
    font-family: var(--cn-mono);
  }

  .cn-tau-label output {
    color: var(--cn-ink);
    font-family: var(--cn-mono);
    font-size: 17px;
    font-variant-numeric: tabular-nums;
    letter-spacing: -.02em;
    white-space: nowrap;
  }

  .cn-range {
    appearance: none;
    display: block;
    width: 100%;
    height: 34px;
    padding: 0;
    margin: 2px 0 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--cn-rust);
    cursor: pointer;
    accent-color: var(--cn-rust);
    touch-action: pan-y;
  }

  .cn-range::-webkit-slider-runnable-track {
    width: 100%;
    height: 1px;
    background: rgba(24, 46, 59, .32);
  }

  .cn-range::-moz-range-track {
    width: 100%;
    height: 1px;
    background: rgba(24, 46, 59, .32);
  }

  .cn-range::-webkit-slider-thumb {
    appearance: none;
    width: 15px;
    height: 15px;
    margin-top: -7px;
    border: 2px solid var(--cn-sheet);
    border-radius: 50%;
    outline: 1px solid var(--cn-rust);
    background: var(--cn-rust);
  }

  .cn-range::-moz-range-thumb {
    width: 11px;
    height: 11px;
    border: 2px solid var(--cn-sheet);
    border-radius: 50%;
    outline: 1px solid var(--cn-rust);
    background: var(--cn-rust);
  }

  .cn-root .cn-range:focus-visible {
    outline-offset: 3px;
    outline-width: 1px;
  }

  .cn-range-scale {
    color: var(--cn-muted);
    font-size: 10.5px;
    line-height: 1.35;
    letter-spacing: .02em;
  }

  .cn-decay-plot {
    display: block;
    flex: 1 1 192px;
    min-width: 0;
    width: 100%;
    max-width: 264px;
    margin-inline: auto;
    color: var(--cn-muted);
  }

  .cn-track-region {
    padding: 34px 7px 38px;
    margin-top: 12px;
  }

  .cn-track {
    position: relative;
    height: 1px;
    background: rgba(24, 46, 59, .22);
    color: var(--cn-muted);
    font-size: 10.5px;
    line-height: 1.5;
    letter-spacing: .02em;
  }

  .cn-track-distance {
    position: absolute;
    top: 0;
    left: 0;
    height: 1px;
    background: rgba(153, 76, 37, .65);
  }

  .cn-track-start,
  .cn-track-end,
  .cn-track-tick {
    position: absolute;
    top: -4px;
    width: 1px;
    height: 9px;
    background: rgba(24, 46, 59, .42);
  }

  .cn-track-start {
    left: 0;
  }

  .cn-track-end {
    right: 0;
  }

  .cn-track-tick {
    top: -8px;
    height: 17px;
    background: rgba(153, 76, 37, .55);
  }

  .cn-track-tick > span {
    position: absolute;
    left: 50%;
    top: 23px;
    transform: translateX(-50%);
    white-space: nowrap;
  }

  .cn-track-zero,
  .cn-track-one {
    position: absolute;
    top: 15px;
  }

  .cn-track-zero {
    left: -3px;
  }

  .cn-track-one {
    right: -3px;
  }

  .cn-track-bead {
    position: absolute;
    top: 50%;
    width: 13px;
    height: 13px;
    border: 2px solid var(--cn-sheet);
    border-radius: 50%;
    background: var(--cn-rust);
    outline: 1px solid rgba(153, 76, 37, .7);
    transform: translate(-50%, -50%);
  }

  .cn-static-sample {
    padding-top: 17px;
  }

  .cn-static-sample .cn-tau-label output {
    font-size: 13px;
  }

  .cn-lab-foot {
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 8px;
    padding-top: 18px;
    border-top: 1px solid var(--cn-rule);
  }

  .cn-lab-readout {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 9px 12px;
    color: var(--cn-muted);
    font-size: 13px;
    letter-spacing: .04em;
  }

  .cn-lab-readout strong {
    color: var(--cn-rust);
    font-family: var(--cn-mono);
    font-size: clamp(24px, 2.2vw, 31px);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
    letter-spacing: -.04em;
  }

  .cn-lab-readout small {
    margin-left: 3px;
    font-size: .65em;
  }

  .cn-elapsed {
    font-family: var(--cn-mono);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    letter-spacing: .01em;
  }

  .cn-replay {
    min-height: 37px;
    gap: 10px;
    padding: 5px 12px;
    border: 1px solid var(--cn-strong-rule);
    border-radius: 2px;
    color: var(--cn-mid);
    font-size: 13px;
    letter-spacing: .055em;
    white-space: nowrap;
  }

  .cn-replay span {
    color: var(--cn-rust);
    font-size: 19px;
    line-height: 1;
  }

  .cn-replay:hover {
    color: var(--cn-rust);
    border-color: rgba(153, 76, 37, .5);
  }

  .cn-lab-note {
    margin: 16px 0 0;
    color: var(--cn-muted);
    font-size: 12px;
    line-height: 1.85;
    letter-spacing: .03em;
  }

  .cn-diagram {
    margin: clamp(36px, 4.3vw, 60px) 0 0;
  }

  .cn-diagram-frame {
    position: relative;
    display: block;
    width: 100%;
    padding: clamp(13px, 2.3vw, 31px);
    border: 1px solid var(--cn-rule);
    background: var(--cn-sheet);
    cursor: zoom-in;
  }

  .cn-diagram-frame:hover {
    border-color: var(--cn-strong-rule);
  }

  .cn-diagram-frame img {
    display: block;
    width: auto;
    max-width: 100%;
    max-height: min(620px, 70vh);
    height: auto;
    margin: auto;
    object-fit: contain;
  }

  .cn-diagram-expand {
    position: absolute;
    display: grid;
    place-items: center;
    right: 12px;
    bottom: 12px;
    width: 32px;
    height: 32px;
    border: 1px solid var(--cn-rule);
    background: var(--cn-sheet);
    color: var(--cn-muted);
  }

  .cn-diagram-frame:hover .cn-diagram-expand {
    color: var(--cn-rust);
  }

  .cn-diagram figcaption {
    gap: 12px;
    margin-top: 13px;
    color: var(--cn-muted);
    font-size: 12px;
    letter-spacing: .06em;
  }

  .cn-diagram figcaption > span:first-child {
    display: inline-flex;
    align-items: baseline;
    gap: 16px;
  }

  .cn-analysis {
    margin-top: clamp(46px, 5vw, 76px);
  }

  .cn-section-heading {
    display: flex;
    align-items: center;
    gap: 18px;
    margin-bottom: 30px;
  }

  .cn-section-heading h2 {
    margin: 0;
    color: var(--cn-ink);
    font-family: var(--cn-serif);
    font-size: 22px;
    font-weight: 500;
    line-height: 1.5;
    letter-spacing: .09em;
  }

  .cn-section-heading > span:nth-child(2) {
    flex: 1;
    height: 1px;
    background: var(--cn-rule);
  }

  .cn-section-heading > span:last-child {
    color: var(--cn-muted);
    font-family: var(--cn-mono);
    font-size: 10px;
    letter-spacing: .15em;
  }

  .cn-prose {
    color: var(--cn-mid);
    font-family: var(--cn-sans);
    font-size: clamp(15.5px, 1.25vw, 17px);
    font-weight: 400;
    letter-spacing: .025em;
    line-height: 2.02;
    line-break: strict;
    overflow-wrap: anywhere;
  }

  .cn-prose > :first-child {
    margin-top: 0;
  }

  .cn-prose > :last-child {
    margin-bottom: 0;
  }

  .cn-prose :where(h1, h2, h3, h4, h5, h6) {
    margin: 2em 0 .8em;
    color: var(--cn-ink);
    font-family: var(--cn-serif);
    font-weight: 500;
    line-height: 1.55;
    letter-spacing: .055em;
    text-wrap: balance;
  }

  .cn-prose h1 {
    font-size: 1.65em;
  }

  .cn-prose h2 {
    font-size: 1.45em;
  }

  .cn-prose h3 {
    font-size: 1.19em;
  }

  .cn-prose p {
    margin-block: 1.15em;
    text-wrap: pretty;
  }

  .cn-prose a {
    color: var(--cn-rust);
    text-underline-offset: .24em;
    text-decoration-thickness: 1px;
  }

  .cn-prose :where(ul, ol) {
    padding-inline-start: 1.5em;
  }

  .cn-prose li + li {
    margin-top: .42em;
  }

  .cn-prose li::marker {
    color: var(--cn-muted);
    font-family: var(--cn-mono);
  }

  .cn-prose blockquote {
    margin: 1.7em 0;
    padding: 0 0 0 1.25em;
    border-left: 1px solid rgba(153, 76, 37, .55);
    color: var(--cn-muted);
    font-family: var(--cn-serif);
  }

  .cn-prose :not(pre) > code {
    padding: .13em .32em;
    color: var(--cn-mid);
    background: rgba(24, 46, 59, .055);
    font-family: var(--cn-mono);
    font-size: .88em;
    letter-spacing: 0;
  }

  .cn-prose img {
    display: block;
    max-width: 100%;
    height: auto;
    margin: 1.6em auto;
  }

  .cn-prose table {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    border-collapse: collapse;
  }

  .cn-prose :where(td, th) {
    padding: 8px 13px;
    border-bottom: 1px solid var(--cn-rule);
    text-align: left;
  }

  .cn-prose hr {
    margin: 2.5em 0;
    border: 0;
    border-top: 1px solid var(--cn-rule);
  }

  .cn-agent {
    margin-top: clamp(72px, 8.5vw, 120px);
    padding: 27px 0 19px;
    border-top: 1px solid var(--cn-strong-rule);
    border-bottom: 1px solid var(--cn-rule);
    color: var(--cn-muted);
  }

  .cn-agent-head {
    flex-wrap: wrap;
    gap: 12px 24px;
  }

  .cn-agent-head h2 {
    display: inline-flex;
    align-items: center;
    gap: 13px;
    margin: 0;
    color: var(--cn-mid);
    font-family: var(--cn-mono);
    font-size: 11px;
    font-weight: 500;
    line-height: 1.6;
    letter-spacing: .11em;
  }

  .cn-agent-head h2 svg {
    color: var(--cn-muted);
  }

  .cn-agent-status {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    color: var(--cn-muted);
    font-size: 12px;
    line-height: 1.6;
    letter-spacing: .045em;
    white-space: nowrap;
  }

  .cn-agent-status > span {
    display: block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--cn-rust);
  }

  .cn-agent-status[data-connected="true"] > span {
    background: var(--cn-mid);
  }

  .cn-agent-description {
    max-width: 45em;
    margin: 17px 0 14px;
    color: var(--cn-muted);
    font-size: 13.5px;
    line-height: 1.95;
    letter-spacing: .035em;
    text-wrap: pretty;
  }

  .cn-contract {
    position: relative;
    min-width: 0;
  }

  .cn-contract details {
    min-width: 0;
  }

  .cn-contract summary {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    list-style: none;
    color: var(--cn-mid);
    font-size: 13px;
    line-height: 1.65;
    letter-spacing: .03em;
    cursor: pointer;
  }

  .cn-contract summary::-webkit-details-marker {
    display: none;
  }

  .cn-contract summary:hover {
    color: var(--cn-rust);
  }

  .cn-disclosure {
    position: relative;
    width: 12px;
    height: 12px;
    margin-right: 2px;
    color: var(--cn-rust);
  }

  .cn-disclosure::before,
  .cn-disclosure::after {
    position: absolute;
    top: 5.5px;
    left: 1px;
    width: 10px;
    height: 1px;
    content: "";
    background: currentColor;
  }

  .cn-disclosure::after {
    transform: rotate(90deg);
  }

  .cn-contract details[open] .cn-disclosure::after {
    display: none;
  }

  .cn-contract-version {
    font-family: var(--cn-mono);
    font-size: 11px;
    color: var(--cn-muted);
  }

  .cn-contract-sheet {
    min-width: 0;
    padding: 13px 20px 17px;
    margin-top: 12px;
    border: 1px solid var(--cn-rule);
    background: var(--cn-sheet);
  }

  .cn-contract-head {
    gap: 16px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--cn-rule);
  }

  .cn-contract-head > span {
    font-family: var(--cn-mono);
    font-size: 10px;
    color: var(--cn-muted);
    letter-spacing: .12em;
  }

  .cn-contract-head .cn-text-button {
    font-size: 12px;
  }

  .cn-contract-sheet pre {
    margin: 17px 0 12px;
    padding-bottom: 8px;
    color: var(--cn-mid);
    font: 400 12px/1.9 var(--cn-mono);
    letter-spacing: 0;
    scrollbar-color: var(--cn-strong-rule) transparent;
  }

  .cn-contract-sheet code {
    font: inherit;
    white-space: pre;
  }

  .cn-contract-sheet p {
    margin: 0;
    color: var(--cn-muted);
    font-size: 12px;
    line-height: 1.8;
  }

  .cn-agent-test {
    position: absolute;
    right: 0;
    top: 0;
    min-height: 36px;
    font-size: 12px;
    color: var(--cn-muted);
  }

  .cn-empty {
    min-height: 330px;
  }

  .cn-empty-drawing {
    display: block;
    width: min(268px, 77%);
    margin-top: clamp(42px, 6vw, 78px);
    color: var(--cn-muted);
  }

  .cn-empty h1 {
    margin-top: 29px;
    font-size: clamp(32px, 3.25vw, 45px);
  }

  .cn-empty > p {
    margin: 15px 0;
    color: var(--cn-muted);
    font-size: 15px;
    letter-spacing: .04em;
  }

  .cn-empty .cn-text-button {
    color: var(--cn-rust);
  }

  .cn-load-warning {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin-bottom: 18px;
    padding: 8px 0;
    border-bottom: 1px solid var(--cn-rule);
    color: var(--cn-rust);
    font-size: 13px;
  }

  .cn-dialog {
    position: fixed;
    inset: 0;
    max-width: none;
    max-height: none;
    margin: auto;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--cn-ink);
    font-family: var(--cn-sans);
    font-size: 15px;
    line-height: 1.7;
    overflow: visible;
  }

  .cn-dialog::backdrop {
    background: rgba(19, 40, 53, .34);
  }

  .cn-dialog-surface {
    width: 100%;
    height: 100%;
    background: var(--cn-sheet);
  }

  .cn-dialog-editor {
    inset: 0 0 0 auto;
    width: min(680px, 100vw);
    height: 100vh;
    height: 100dvh;
    margin: 0;
  }

  .cn-dialog-editor .cn-dialog-surface {
    border-left: 1px solid var(--cn-rule);
  }

  .cn-editor {
    --cn-drawer-pad: clamp(23px, 4vw, 48px);
    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100%;
  }

  .cn-editor-head {
    flex-shrink: 0;
    gap: 20px;
    padding: 25px var(--cn-drawer-pad) 22px;
    padding-top: max(25px, env(safe-area-inset-top));
    border-bottom: 1px solid var(--cn-rule);
  }

  .cn-eyebrow,
  .cn-editor-origin {
    display: block;
    color: var(--cn-rust);
    font-size: 10.5px;
    line-height: 1.6;
    letter-spacing: .13em;
  }

  .cn-editor-head h2,
  .cn-preview-head h2,
  .cn-confirm h2 {
    margin: 6px 0 0;
    font-family: var(--cn-serif);
    color: var(--cn-ink);
    font-size: 28px;
    font-weight: 500;
    line-height: 1.45;
    letter-spacing: .07em;
  }

  .cn-icon-button {
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    color: var(--cn-mid);
  }

  .cn-icon-button:hover {
    color: var(--cn-rust);
    background: rgba(24, 46, 59, .04);
  }

  .cn-editor-scroll {
    flex: 1 1 auto;
    min-height: 0;
    padding: 0 var(--cn-drawer-pad);
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--cn-strong-rule) transparent;
  }

  .cn-editor-fields {
    display: block;
    min-width: 0;
    padding: 0;
    margin: 0;
    border: 0;
  }

  .cn-editor-section {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 19px;
    padding: 29px 0 33px;
  }

  .cn-editor-section + .cn-editor-section {
    border-top: 1px solid var(--cn-rule);
  }

  .cn-editor-section h3 {
    display: flex;
    align-items: baseline;
    gap: 13px;
    margin: 0 0 2px;
    color: var(--cn-ink);
    font-family: var(--cn-serif);
    font-size: 19px;
    font-weight: 500;
    line-height: 1.5;
    letter-spacing: .065em;
  }

  .cn-editor-section h3 > span {
    color: var(--cn-rust);
    font: 400 11px/1.5 var(--cn-mono);
    letter-spacing: .045em;
  }

  .cn-import-message {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin: -6px 0 0;
    color: var(--cn-mid);
    font-size: 12px;
    line-height: 1.75;
  }

  .cn-import-message svg {
    flex-shrink: 0;
    margin-top: 3px;
    color: var(--cn-rust);
  }

  .cn-field,
  .cn-diagram-upload,
  .cn-writing {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 8px;
  }

  .cn-field > span,
  .cn-field-label,
  .cn-writing-head > span {
    color: var(--cn-mid);
    font-size: 13px;
    font-weight: 450;
    line-height: 1.6;
    letter-spacing: .045em;
  }

  .cn-field small,
  .cn-field-label small,
  .cn-writing-head small {
    margin-left: 7px;
    color: var(--cn-muted);
    font-size: 11px;
    font-weight: 400;
    letter-spacing: .025em;
  }

  .cn-field > input,
  .cn-field > textarea,
  .cn-field > select,
  .cn-analysis-input {
    display: block;
    width: 100%;
    min-width: 0;
    max-width: 100%;
    min-height: 44px;
    margin: 0;
    padding: 10px 13px;
    border: 1px solid var(--cn-strong-rule);
    border-radius: 2px;
    background: var(--cn-sheet);
    color: var(--cn-ink);
    font: 400 14px/1.7 var(--cn-sans);
    letter-spacing: .025em;
    caret-color: var(--cn-rust);
  }

  .cn-field > textarea,
  .cn-analysis-input {
    resize: vertical;
    line-height: 1.85;
  }

  .cn-field > select {
    cursor: pointer;
  }

  .cn-editor :where(input, textarea)::placeholder {
    color: var(--cn-muted);
    opacity: .8;
  }

  .cn-root .cn-field > :where(input, textarea, select):focus,
  .cn-root .cn-analysis-input:focus {
    border-color: var(--cn-rust);
    outline: 1px solid var(--cn-rust);
    outline-offset: -1px;
  }

  .cn-field > .cn-mono-input,
  .cn-writing .cn-mono-input {
    font-family: var(--cn-mono);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0;
    tab-size: 2;
  }

  .cn-field > .cn-source-input {
    padding: 15px 16px;
    background: var(--cn-paper);
    white-space: pre;
    overflow: auto;
    overflow-wrap: normal;
    line-height: 1.8;
  }

  .cn-form-pair {
    display: grid;
    grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr);
    gap: 18px;
  }

  .cn-writing-head {
    gap: 12px;
  }

  .cn-writing-switch {
    display: inline-flex;
    align-items: stretch;
    border-bottom: 1px solid var(--cn-rule);
  }

  .cn-writing-switch .cn-btn {
    min-width: 47px;
    padding: 5px 8px;
    margin-bottom: -1px;
    border-bottom: 1px solid transparent;
    color: var(--cn-muted);
    font-size: 13px;
    line-height: 1.6;
  }

  .cn-writing-switch .cn-btn[aria-pressed="true"] {
    color: var(--cn-rust);
    border-bottom-color: var(--cn-rust);
  }

  .cn-writing-preview {
    min-height: 260px;
    padding: 20px;
    border: 1px solid var(--cn-rule);
    background: var(--cn-paper);
  }

  .cn-writing-preview .cn-prose {
    font-size: 14px;
  }

  .cn-field-hint {
    margin: 0;
    color: var(--cn-muted);
    font-size: 13px;
  }

  .cn-diagram-current {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 11px 15px;
    border: 1px solid var(--cn-rule);
  }

  .cn-diagram-current img {
    width: auto;
    max-width: 54%;
    height: 72px;
    object-fit: contain;
  }

  .cn-featured {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 10px;
    min-height: 36px;
    color: var(--cn-mid);
    font-size: 14px;
    letter-spacing: .04em;
    cursor: pointer;
  }

  .cn-featured input {
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--cn-rust);
    cursor: pointer;
  }

  .cn-editor-foot {
    flex-shrink: 0;
    padding: 16px var(--cn-drawer-pad) max(19px, env(safe-area-inset-bottom));
    border-top: 1px solid var(--cn-rule);
    background: var(--cn-sheet);
  }

  .cn-editor-buttons,
  .cn-confirm-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 13px;
  }

  .cn-editor-origin {
    margin-right: auto;
    color: var(--cn-muted);
  }

  .cn-primary,
  .cn-secondary {
    min-height: 42px;
    padding: 9px 19px;
    border: 1px solid var(--cn-strong-rule);
    border-radius: 2px;
    color: var(--cn-mid);
    font-size: 14px;
    line-height: 1.5;
    letter-spacing: .055em;
    white-space: nowrap;
  }

  .cn-primary {
    gap: 14px;
    border-color: var(--cn-ink);
    background: var(--cn-ink);
    color: var(--cn-sheet);
  }

  .cn-primary:hover:not(:disabled) {
    border-color: var(--cn-mid);
    background: var(--cn-mid);
  }

  .cn-secondary:hover {
    border-color: var(--cn-mid);
  }

  .cn-danger,
  .cn-danger:hover:not(:disabled) {
    border-color: var(--cn-rust);
    background: var(--cn-rust);
    color: var(--cn-sheet);
  }

  .cn-form-error {
    margin: 0 0 12px;
    color: var(--cn-rust);
    font-size: 13px;
    line-height: 1.65;
    letter-spacing: .015em;
  }

  .cn-dialog-delete {
    width: min(440px, calc(100vw - 38px));
    height: auto;
  }

  .cn-confirm {
    max-height: calc(100vh - 48px);
    max-height: calc(100dvh - 48px);
    padding: clamp(25px, 4vw, 40px);
    overflow-y: auto;
  }

  .cn-confirm h2 {
    margin-top: 13px;
    font-size: 26px;
  }

  .cn-confirm > p:not(.cn-form-error) {
    margin: 17px 0 25px;
    color: var(--cn-mid);
    line-height: 1.9;
    letter-spacing: .035em;
  }

  .cn-confirm-actions {
    padding-top: 19px;
    border-top: 1px solid var(--cn-rule);
  }

  .cn-dialog-diagram {
    width: min(1320px, calc(100vw - 64px));
    height: calc(100vh - 64px);
    height: calc(100dvh - 64px);
  }

  .cn-preview {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
    padding: 0 clamp(17px, 2.5vw, 34px) clamp(17px, 2.5vw, 34px);
  }

  .cn-preview-head {
    flex-shrink: 0;
    gap: 16px;
    padding-block: 18px;
  }

  .cn-preview-head > div:first-child {
    min-width: 0;
  }

  .cn-preview-head h2 {
    max-width: 100%;
    margin-top: 3px;
    overflow: hidden;
    font-size: 18px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cn-preview-actions {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    gap: 15px;
  }

  .cn-preview-image {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    border: 1px solid var(--cn-rule);
    overflow: auto;
    overscroll-behavior: contain;
    background: var(--cn-paper);
  }

  .cn-preview-image img {
    display: block;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    object-fit: contain;
  }

  .cn-preview-image[data-actual="true"] img {
    width: auto;
    height: auto;
    margin-inline: auto;
  }

  @media (min-width: 1024px) {
    .cn-layout {
      grid-template-columns: 18rem minmax(0, 48rem);
    }
  }

  @media (max-width: 1023px) and (min-width: 861px) {
    .cn-layout {
      column-gap: 42px;
    }

    .cn-folio {
      gap: 12px;
    }

    .cn-admin {
      padding-left: 12px;
      gap: 11px;
    }

    .cn-lab-parameters {
      gap: 24px;
    }

    .cn-tau-group {
      flex-basis: 185px;
    }

    .cn-decay-plot {
      flex-basis: 163px;
    }
  }

  @media (max-width: 860px) {
    .cn-root {
      max-width: 48rem;
      padding-top: 15px;
    }

    .cn-layout {
      display: block;
    }

    .cn-index {
      position: static;
      display: block;
      max-height: none;
      margin-bottom: clamp(34px, 6.5vw, 54px);
    }

    .cn-index-head {
      min-height: 30px;
    }

    .cn-index-head h2 {
      font-size: 14px;
    }

    .cn-filters {
      flex-wrap: nowrap;
      max-height: none;
      margin: 13px 0 15px;
      padding-bottom: 3px;
      overflow-x: auto;
      overscroll-behavior-inline: contain;
      scrollbar-width: thin;
    }

    .cn-tag {
      flex-shrink: 0;
      min-height: 31px;
      white-space: nowrap;
    }

    .cn-index-nav {
      margin-top: 13px;
      border-bottom: 1px solid var(--cn-rule);
    }

    .cn-index-list {
      display: flex;
      align-items: stretch;
      scroll-snap-type: x proximity;
      overflow-x: auto;
      overflow-y: hidden;
      overscroll-behavior-inline: contain;
      scrollbar-width: thin;
    }

    .cn-index-list > li {
      flex: 0 0 clamp(217px, 44vw, 292px);
      scroll-snap-align: start;
      border-bottom: 0;
    }

    .cn-index-list > li:only-child {
      flex-basis: 100%;
    }

    .cn-index-list > li + li {
      border-left: 1px solid var(--cn-rule);
    }

    .cn-index-entry {
      min-height: 84px;
      height: 100%;
      grid-template-columns: 24px minmax(0, 1fr);
      gap: 7px;
      padding: 16px 19px 16px 16px;
    }

    .cn-index-list > li:first-child .cn-index-entry {
      padding-left: 0;
    }

    .cn-index-entry::before {
      width: 35px;
    }

    .cn-entry-body {
      gap: 7px;
    }

    .cn-entry-title {
      max-width: 100%;
      font-size: 15px;
      white-space: nowrap;
      text-overflow: ellipsis;
      overflow: hidden;
    }

    .cn-entry-caption {
      flex-wrap: nowrap;
      gap: 9px;
    }

    .cn-language {
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .cn-entry-arrow {
      display: none;
    }

    .cn-index-empty {
      margin: 11px 0;
    }

    .cn-article-head h1 {
      font-size: clamp(34px, 6.2vw, 48px);
    }

    .cn-reading {
      scroll-margin-top: 88px;
    }
  }

  @media (max-width: 560px) {
    .cn-root {
      padding-block: 9px 70px;
    }

    .cn-upload-action {
      min-height: 34px;
      padding-inline: 9px;
      font-size: 12px;
      letter-spacing: .015em;
    }

    .cn-index {
      margin-bottom: 32px;
    }

    .cn-index-head h2 {
      gap: 8px;
      font-size: 13px;
    }

    .cn-index-list > li {
      flex-basis: min(78%, 258px);
    }

    .cn-folio {
      min-height: 30px;
      gap: 11px;
      font-size: 10.5px;
    }

    .cn-folio-id {
      gap: 7px;
      letter-spacing: .06em;
    }

    .cn-folio-id svg {
      width: 13px;
      height: 13px;
    }

    .cn-admin {
      gap: 12px;
      padding-left: 11px;
    }

    .cn-admin .cn-text-button {
      font-size: 12px;
    }

    .cn-admin svg {
      display: none;
    }

    .cn-article-head h1 {
      margin-top: 20px;
      font-size: clamp(30px, 8.5vw, 39px);
      line-height: 1.46;
      letter-spacing: .045em;
    }

    .cn-subtitle {
      margin-top: 11px;
      font-size: 14px;
      line-height: 1.9;
    }

    .cn-metadata {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 15px 20px;
      padding-block: 16px;
      margin-top: 24px;
    }

    .cn-metadata > div {
      gap: 3px;
    }

    .cn-metadata .cn-meta-path {
      grid-column: 1 / -1;
    }

    .cn-metadata dt {
      font-size: 9.5px;
    }

    .cn-lead {
      margin-top: 26px;
      font-size: 17px;
      line-height: 1.95;
      letter-spacing: .035em;
    }

    .cn-code-exhibit {
      margin-top: 25px;
    }

    .cn-lab {
      margin-top: 29px;
      padding: 22px 19px 20px;
    }

    .cn-lab-head {
      gap: 9px;
    }

    .cn-figure-title {
      gap: 11px;
    }

    .cn-figure-title h2 {
      font-size: 19px;
    }

    .cn-equation {
      font-size: 12.5px;
    }

    .cn-lab-parameters {
      flex-direction: column;
      align-items: stretch;
      gap: 21px;
      margin-top: 23px;
    }

    .cn-tau-group {
      flex: auto;
    }

    .cn-decay-plot {
      flex: none;
      width: 100%;
      max-width: 261px;
    }

    .cn-track-region {
      margin-top: 0;
      padding-top: 27px;
    }

    .cn-lab-foot {
      gap: 12px 8px;
      margin-top: 5px;
      padding-top: 15px;
    }

    .cn-lab-readout {
      gap: 7px;
      font-size: 12px;
    }

    .cn-lab-readout strong {
      font-size: 23px;
    }

    .cn-elapsed {
      display: none;
    }

    .cn-replay {
      min-height: 36px;
      padding: 5px 10px;
      gap: 6px;
      font-size: 12px;
    }

    .cn-lab-note {
      margin-top: 13px;
      font-size: 12px;
    }

    .cn-diagram {
      margin-top: 35px;
    }

    .cn-diagram-expand {
      right: 8px;
      bottom: 8px;
    }

    .cn-analysis {
      margin-top: 44px;
    }

    .cn-section-heading {
      gap: 14px;
      margin-bottom: 23px;
    }

    .cn-section-heading h2 {
      font-size: 21px;
    }

    .cn-prose {
      font-size: 15.5px;
      line-height: 1.98;
    }

    .cn-agent {
      padding: 23px 0 15px;
      margin-top: 67px;
    }

    .cn-agent-head {
      align-items: flex-start;
      flex-direction: column;
      gap: 11px;
    }

    .cn-agent-head h2 {
      font-size: 10.5px;
    }

    .cn-agent-description {
      margin-top: 15px;
      font-size: 13px;
    }

    .cn-agent-test {
      position: static;
      display: flex;
      margin-top: 4px;
    }

    .cn-contract-sheet {
      padding: 10px 13px 15px;
    }

    .cn-contract-sheet pre {
      font-size: 11.5px;
    }

    .cn-dialog-editor .cn-dialog-surface {
      border-left: 0;
    }

    .cn-editor-head {
      padding-block: max(18px, env(safe-area-inset-top)) 16px;
    }

    .cn-editor-head h2 {
      margin-top: 4px;
      font-size: 24px;
    }

    .cn-editor-section {
      gap: 17px;
      padding-block: 25px 28px;
    }

    .cn-form-pair {
      grid-template-columns: minmax(0, 1fr);
      gap: 17px;
    }

    .cn-field > input,
    .cn-field > textarea,
    .cn-field > select,
    .cn-writing .cn-analysis-input {
      font-size: 16px;
    }

    .cn-field > .cn-mono-input,
    .cn-writing .cn-mono-input {
      font-size: 14px;
    }

    .cn-editor-foot {
      padding-top: 13px;
    }

    .cn-editor-buttons {
      gap: 9px;
    }

    .cn-primary,
    .cn-secondary {
      min-height: 43px;
      padding-inline: 15px;
      font-size: 13px;
    }

    .cn-primary {
      gap: 9px;
    }

    .cn-editor-origin {
      font-size: 10px;
      letter-spacing: .06em;
    }

    .cn-dialog-diagram {
      width: 100vw;
      height: 100vh;
      height: 100dvh;
    }

    .cn-preview {
      padding: 0 14px max(14px, env(safe-area-inset-bottom));
    }

    .cn-preview-head {
      gap: 10px;
      padding-top: max(15px, env(safe-area-inset-top));
      padding-bottom: 14px;
    }

    .cn-preview-head h2 {
      font-size: 16px;
    }

    .cn-preview-actions {
      gap: 6px;
    }

    .cn-preview-actions .cn-text-button {
      font-size: 12px;
    }
  }

  @media (max-width: 380px) {
    .cn-folio {
      gap: 8px;
      font-size: 10px;
    }

    .cn-admin {
      padding-left: 8px;
      gap: 9px;
    }

    .cn-index-entry {
      grid-template-columns: 21px minmax(0, 1fr);
    }

    .cn-lab {
      padding-inline: 16px;
    }

    .cn-figure-number {
      font-size: 10.5px;
    }

    .cn-lab-readout strong {
      font-size: 21px;
    }

    .cn-editor {
      --cn-drawer-pad: 19px;
    }

    .cn-editor-origin {
      display: none;
    }

    .cn-editor-buttons .cn-secondary {
      margin-right: auto;
    }
  }

  @media (max-height: 580px) and (min-width: 861px) {
    .cn-index {
      top: 77px;
      max-height: calc(100vh - 94px);
      max-height: calc(100dvh - 94px);
    }

    .cn-filters {
      max-height: 19vh;
      margin-block: 12px 16px;
    }
  }

  @media (forced-colors: active) {
    .cn-track,
    .cn-track-bead,
    .cn-track-tick,
    .cn-agent-status > span {
      background: CanvasText;
    }

    .cn-range {
      appearance: auto;
    }

    .cn-index-entry[aria-current="true"],
    .cn-tag[aria-pressed="true"] {
      outline: 1px solid Highlight;
      outline-offset: -2px;
    }
  }
`;

export default CodePage;
