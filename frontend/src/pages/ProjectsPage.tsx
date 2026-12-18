import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { InteractiveCanvas } from '../components/InteractiveCanvas';
import { TopicShell } from '../components/TopicShell';
import { UploadDropzone } from '../components/UploadDropzone';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { projectsApi } from '../lib/api';
import { MarkdownView } from '../lib/markdown';
import { useMotionPreference } from '../lib/motion';
import type { Project, ProjectFields } from '../lib/types';

type ProjectStatus = Project['status'];
type StatusFilter = 'all' | ProjectStatus;

interface CatalogueEntry {
  project: Project;
  number: string;
}

type OpenSheet =
  | { kind: 'reading'; entry: CatalogueEntry }
  | { kind: 'studio'; project: Project | null };

interface Administration {
  busy: boolean;
  edit: (project: Project) => void;
  remove: (project: Project) => Promise<void>;
}

const STATUS_LABELS: Record<ProjectStatus, string> = {
  completed: '已完成',
  in_progress: '进行中',
  archived: '归档',
};

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'completed', label: '已完成' },
  { value: 'in_progress', label: '进行中' },
  { value: 'archived', label: '归档' },
];

const EASE: [number, number, number, number] = [0.22, 0.75, 0.25, 1];

const ICONS = {
  right: 'M3 12h17M14 6l6 6-6 6',
  left: 'M21 12H4m6-6-6 6 6 6',
  external: 'M6 18 18 6M7 6h11v11',
  close: 'M5 5l14 14M19 5 5 19',
  edit: 'm15.5 5.5 3 3M4 20l4.3-1L20 7.3a1.5 1.5 0 0 0 0-2.1l-1.2-1.2a1.5 1.5 0 0 0-2.1 0L5 15.7 4 20Z',
  delete: 'M3.5 6.5h17M9 6.5V4h6v2.5M6 6.5l.9 13h10.2l.9-13M10 10v6m4-6v6',
  cursor: 'M4 3.5 19 13l-6.3 1.1L9 20 4 3.5Zm9 11 4 6',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  retry: 'M4 11a8 8 0 1 1 2.4 6.5M4 5v6h6',
  check: 'm4 12 5 5L20 6',
};

function Icon({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

function folio(value: number): string {
  return String(value).padStart(2, '0');
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

function webAddress(value: string): string | null {
  const address = value.trim();
  if (!address) return null;

  try {
    const url = new URL(address);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function projectSlug(title: string): string {
  const stem = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 42)
    .replace(/^-+|-+$/g, '');

  return `${stem || 'project'}-${Date.now().toString(36)}`;
}

/* A small, hand-drawn frontispiece: distant ridges, firs and broken reflections. */
function LakeEngraving() {
  return (
    <svg
      className="apj-engraving"
      viewBox="0 0 420 132"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="112" cy="39" r="9.1" fill="#994c25" opacity=".9" />
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M9 88 26 83l12-5 11-1 17-8 8 1 13-7 7 1 14-8 12 3 9-4 11 5 8-2 15 9 13-2 9 4 15-7 9 2 9-7 8 1 15-6 12 5 15-2 9 5 16-8 20 6 19 14 14 7 35 9"
          strokeWidth=".85"
          opacity=".32"
        />
        <path
          d="m42 84 25-6 14 1 19-6 9-1 13-6 17 5 5-1 13 5 12-1 14 6 19-2 13 4 27 4"
          strokeWidth=".8"
          opacity=".25"
        />
        <path
          d="M100 90 123 86l12-5 14 1 12-4 9 1 18-7 15-2 16-7 10-1 9-7 10-2 12-7 7-2 6-5 9 2 12-9 8 1 8-8 4 2 9-8 8 3 6-2 8 8 8 4 9 10 7 2 12 10 6 1 8 7 9 3 8 7 12 5 11 9-35 3Z"
          fill="currentColor"
          fillOpacity=".036"
          strokeWidth="1"
          opacity=".65"
        />
        <g strokeWidth=".75" opacity=".4">
          <path d="m184 78 21-5 14-6 13-2 7-6 10-2 9-6 11-4 6-5" />
          <path d="m237 68 12-7 11-3 7-5 8-2 16-13 4-1 4-4" />
          <path d="m252 69 15-7 12-11 7-1 12-9 8-3 9-9 8-10" />
          <path d="m276 63 10-8 4-1 7-6 6-1 7-7 4-1 8-11 1-9" />
          <path d="m285 61 9-5 3-5 8-1 5-5 6-2 7-11 3-1 5-9" />
          <path d="m305 55 8-6 6-2 6-11 5-2 5-8 2-6" />
          <path d="m319 54 3-6 5-2 5-10 5-4 2-9" />
          <path d="m334 47 3-5 2-6 5-4 1-4" />
          <path d="m349 34 4 8 9 11 5 3 8 8 9 4 10 8" />
          <path d="m343 34 7 12 5 3 2 5 8 6 4 6 12 5" />
          <path d="m337 42 5 4 7 10 7 4 4 5" />
          <path d="m223 73 14-3 9-4m12 7 8-4 6-1 9-5" />
        </g>
        <path
          d="M137 91 173 86l16-3 12 1 22-6 11 1 16-4 13 1 15-5 15 1 12-6 8 1 12-5 11 3 12-3 16 5 14 1 9 5 11 1 14 7 17 6"
          fill="currentColor"
          fillOpacity=".055"
          strokeWidth=".95"
          opacity=".68"
        />
        <g opacity=".72" strokeWidth=".85">
          {[252, 263, 272, 281, 287, 299, 306, 317, 324, 332, 342, 350, 359, 370, 379, 391].map(
            (x, index) => {
              const y = 85 - Math.sin(index * 0.21) * 8;
              const height = 5 + ((index * 7) % 12);
              return (
                <path
                  key={x}
                  d={`M${x} ${y}v-${height}m-2 ${height * 0.6} 2 -${height * 0.36} 2 ${height * 0.36}m-5 2 3 -${height * 0.4} 3 ${height * 0.4}`}
                />
              );
            },
          )}
        </g>
        <path
          d="M207 90 227 87l21 1 19-4 18 1 16-5 12 1 19-4 12 2 19-1 18 5 14 1 14 4"
          strokeWidth="1.1"
          opacity=".72"
        />
        <path d="M5 91h408" strokeWidth=".8" opacity=".65" />
        <g strokeWidth=".8" opacity=".48">
          <path d="M15 95h66m13 0h35m21 0h45m24 0h108m6 0h66" />
          <path d="M57 99h42m26 0h46m70 0h52m11 0h69" />
          <path d="M15 103h25m12 0h29m73 0h67m17 0h28m23 0h92" />
          <path d="M74 107h19m43 0h39m29 0h33m19 0h79m7 0h17" />
          <path d="M22 111h51m77 0h89m21 0h32m7 0h24" />
          <path d="M52 115h45m19 0h54m91 0h31" />
          <path d="M82 119h29m48 0h48m39 0h19" />
          <path d="M108 123h27m11 0h19" />
        </g>
      </g>
      <g stroke="#994c25" strokeWidth=".9" strokeLinecap="round" opacity=".68">
        <path d="M105 95h14m-20 4h17m-8 4h18m-28 4h13m-6 4h14m-8 4h9" />
      </g>
    </svg>
  );
}

/* A lightweight static plate for the index and projects without supplied artwork. */
function GraphicPlate({ preset }: { preset: Project['canvasPreset'] }) {
  if (preset === 'winter') {
    return (
      <svg viewBox="0 0 180 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="180" height="110" fill="#e7eef2" />
        <circle cx="55" cy="33" r="6" fill="#fcfdfe" />
        <path
          d="M0 66 22 57l12 2 28-12 13 6 14-2 21 9 27-17 15-6 28 14v59H0Z"
          fill="#c2d2db"
        />
        <path
          d="m0 78 25-8 18 1 22-6 24 5 20-7 13 1 24-7 34 7v46H0Z"
          fill="#91a9b5"
        />
        <path d="M0 79h180v31H0Z" fill="#d6e3e9" />
        <path d="M0 80h180M0 85h79m15 0h70M21 92h89m12 0h58M4 101h65" stroke="#fcfdfe" />
        {Array.from({ length: 22 }, (_, i) => (
          <circle
            key={i}
            cx={(i * 53 + 17) % 180}
            cy={(i * 29 + 5) % 80}
            r={i % 3 === 0 ? 1.2 : 0.7}
            fill="#fcfdfe"
          />
        ))}
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 540 330" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="540" height="330" fill="#e7eff3" />
      <circle cx="371" cy="87" r="13" fill="#994c25" opacity=".78" />
      <g fill="none" stroke="#354f5d" strokeWidth="1.1">
        {Array.from({ length: 28 }, (_, i) => (
          <path
            key={i}
            opacity={0.24 + (i % 6) * 0.055}
            d={`M-25 ${88 + i * 5.2} C95 ${60 + i * 9}, 137 ${275 - i * 2.6}, 258 ${159 + i * 2.1} S438 ${31 + i * 9.1}, 570 ${126 + i * 5.2}`}
          />
        ))}
      </g>
      <path d="M25 292h40m-20-7v14m430-7h40m-20-7v14" stroke="#566f7d" opacity=".6" />
    </svg>
  );
}

function ProjectArt({ project, full = false }: { project: Project; full?: boolean }) {
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const hasCover = Boolean(project.coverUrl && failedCover !== project.coverUrl);

  return (
    <div className={`apj-art${full ? ' apj-art-full' : ''}`}>
      {hasCover ? (
        <img
          className="apj-cover"
          src={project.coverUrl}
          alt={`${project.title} · 项目封面`}
          decoding="async"
          onError={() => setFailedCover(project.coverUrl)}
        />
      ) : project.canvasPreset ? (
        <>
          <InteractiveCanvas
            preset={project.canvasPreset}
            ariaLabel={`${project.title}，可交互的项目预览`}
          />
          <span className="apj-art-hint">
            <Icon name="cursor" size={15} />
            移动指针交互预览
          </span>
        </>
      ) : (
        <div className="apj-art-fallback" role="img" aria-label={`${project.title} · 线刻图版`}>
          <GraphicPlate preset={null} />
          <span className="apj-mono">{project.year} / STUDY</span>
        </div>
      )}
    </div>
  );
}

function Thumbnail({ project }: { project: Project }) {
  const [failed, setFailed] = useState(false);

  return (
    <span className="apj-thumbnail" aria-hidden="true">
      {project.coverUrl && !failed ? (
        <img
          src={project.coverUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <GraphicPlate preset={project.canvasPreset} />
      )}
    </span>
  );
}

function Status({ status }: { status: ProjectStatus }) {
  return (
    <span className="apj-status" data-status={status}>
      <span aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}

function Tags({ tags, limit }: { tags: string[]; limit?: number }) {
  if (!tags.length) return null;
  const visible = limit ? tags.slice(0, limit) : tags;

  return (
    <span className="apj-tags apj-mono" aria-label="技术与标签">
      {visible.map((tag, index) => (
        <span key={`${tag}-${index}`}>{tag}</span>
      ))}
      {visible.length < tags.length && (
        <span title={tags.slice(visible.length).join('，')}>+{tags.length - visible.length}</span>
      )}
    </span>
  );
}

function ProjectLinks({ project }: { project: Project }) {
  const repo = webAddress(project.repoUrl);
  const demo = webAddress(project.demoUrl);

  return (
    <>
      {repo && (
        <a
          className="apj-link apj-mono"
          href={repo}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${project.title} 的代码仓库，在新窗口打开`}
        >
          Repo <Icon name="external" size={15} />
        </a>
      )}
      {demo && (
        <a
          className="apj-link apj-mono"
          href={demo}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${project.title} 的在线演示，在新窗口打开`}
        >
          Live <Icon name="external" size={15} />
        </a>
      )}
    </>
  );
}

function Switcher({
  entries,
  current,
  onSelect,
}: {
  entries: CatalogueEntry[];
  current: CatalogueEntry;
  onSelect: (id: string) => void;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const position = entries.indexOf(current);

  useLayoutEffect(() => {
    const strip = stripRef.current;
    const selected = strip?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!strip || !selected) return;

    const left = selected.offsetLeft;
    const right = left + selected.offsetWidth;

    if (left < strip.scrollLeft) {
      strip.scrollLeft = Math.max(0, left - 8);
    } else if (right > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = right - strip.clientWidth + 8;
    }
  }, [current.project.id, entries.length]);

  if (entries.length < 2) return null;

  function selectAt(index: number, focus = false) {
    const next = (index + entries.length) % entries.length;
    const entry = entries[next];
    if (!entry) return;

    onSelect(entry.project.id);
    if (focus) {
      stripRef.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus({
        preventScroll: true,
      });
    }
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
    const focused = buttons.findIndex((button) => button === event.target);
    if (focused < 0) return;

    const next =
      event.key === 'ArrowRight'
        ? focused + 1
        : event.key === 'ArrowLeft'
          ? focused - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? entries.length - 1
              : null;

    if (next !== null) {
      event.preventDefault();
      selectAt(next, true);
    }
  }

  return (
    <div className="apj-switcher">
      <div
        ref={stripRef}
        className="apj-strip"
        role="group"
        aria-label="切换展出项目"
        onKeyDown={onKeyDown}
      >
        {entries.map(({ project, number }) => (
          <button
            type="button"
            key={project.id}
            className="apj-btn apj-switch"
            aria-pressed={project.id === current.project.id}
            onClick={() => onSelect(project.id)}
            title={project.title}
          >
            <span className="apj-mono">{number}</span>
            <span className="apj-switch-title">{project.title}</span>
          </button>
        ))}
      </div>
      <div className="apj-arrows">
        <button
          type="button"
          className="apj-btn apj-icon-btn"
          aria-label="上一个项目"
          onClick={() => selectAt(position - 1)}
        >
          <Icon name="left" size={21} />
        </button>
        <button
          type="button"
          className="apj-btn apj-icon-btn"
          aria-label="下一个项目"
          onClick={() => selectAt(position + 1)}
        >
          <Icon name="right" size={21} />
        </button>
      </div>
    </div>
  );
}

function Exhibition({
  entries,
  current,
  animated,
  onSelect,
  onRead,
}: {
  entries: CatalogueEntry[];
  current: CatalogueEntry;
  animated: boolean;
  onSelect: (id: string) => void;
  onRead: (entry: CatalogueEntry) => void;
}) {
  const { project, number } = current;
  const titleId = useId();

  return (
    <section className="apj-stage" aria-labelledby={titleId}>
      <div className="apj-stage-visual">
        <motion.div
          key={project.id}
          initial={animated ? { opacity: 0.48 } : false}
          animate={{ opacity: 1 }}
          transition={{ duration: animated ? 0.46 : 0, ease: EASE }}
        >
          <ProjectArt project={project} />
        </motion.div>
        <Switcher entries={entries} current={current} onSelect={onSelect} />
      </div>

      <motion.div
        className="apj-caption"
        key={project.id}
        initial={animated ? { opacity: 0, y: 9 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: animated ? 0.46 : 0, ease: EASE }}
      >
        <div className="apj-caption-heading">
          <div className="apj-catalogue-line">
            <span className="apj-figure-number apj-mono">FIG. {number}</span>
            <span className="apj-rule" aria-hidden="true" />
            <span className="apj-year apj-mono">{project.year}</span>
            <Status status={project.status} />
          </div>
          <h2 id={titleId} className="apj-serif apj-project-title">
            {project.title}
          </h2>
          {project.subtitle && <p className="apj-subtitle">{project.subtitle}</p>}
        </div>

        <div className="apj-caption-notes">
          {project.summary && <p className="apj-summary">{project.summary}</p>}
          <Tags tags={project.tags} />
          <div className="apj-actions">
            <button
              type="button"
              className="apj-btn apj-primary"
              onClick={() => onRead(current)}
              aria-label={`阅读《${project.title}》详记`}
            >
              阅读详记 <Icon name="right" size={21} />
            </button>
            <ProjectLinks project={project} />
          </div>
        </div>
      </motion.div>

      <span className="apj-sr" aria-live="polite" aria-atomic="true">
        当前展出：{project.title}，{project.year}，{STATUS_LABELS[project.status]}
      </span>
    </section>
  );
}

function AdminActions({
  project,
  admin,
  expanded = false,
}: {
  project: Project;
  admin: Administration;
  expanded?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmId = useId();

  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);

  function cancel() {
    setConfirming(false);
    deleteRef.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <div className={`apj-admin${expanded ? ' apj-admin-expanded' : ''}`}>
        <button
          type="button"
          className="apj-btn apj-icon-btn"
          aria-label={`编辑《${project.title}》`}
          title="编辑项目"
          disabled={admin.busy}
          onClick={() => admin.edit(project)}
        >
          <Icon name="edit" size={17} />
          {expanded && '编辑'}
        </button>
        <button
          ref={deleteRef}
          type="button"
          className="apj-btn apj-icon-btn apj-delete"
          aria-label={`删除《${project.title}》`}
          title="删除项目"
          aria-expanded={confirming}
          aria-controls={confirming ? confirmId : undefined}
          disabled={admin.busy}
          onClick={() => setConfirming((value) => !value)}
        >
          <Icon name="delete" size={17} />
          {expanded && '删除'}
        </button>
      </div>
      {confirming && (
        <div
          id={confirmId}
          className="apj-confirm"
          role="group"
          aria-label="确认删除项目"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !admin.busy) {
              event.preventDefault();
              event.stopPropagation();
              cancel();
            }
          }}
        >
          <p>确定删除《{project.title}》？此操作无法撤销。</p>
          <div>
            <button
              ref={cancelRef}
              type="button"
              className="apj-btn apj-text-btn"
              disabled={admin.busy}
              onClick={cancel}
            >
              取消
            </button>
            <button
              type="button"
              className="apj-btn apj-text-btn apj-danger"
              disabled={admin.busy}
              onClick={() => void admin.remove(project)}
            >
              {admin.busy ? '删除中…' : '确认删除'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function Archive({
  entries,
  admin,
  onRead,
}: {
  entries: CatalogueEntry[];
  admin: Administration | null;
  onRead: (entry: CatalogueEntry) => void;
}) {
  const headingId = useId();

  return (
    <section className="apj-archive" aria-labelledby={headingId}>
      <div className="apj-archive-heading">
        <h2 className="apj-serif" id={headingId}>项目索引</h2>
        <span className="apj-mono">PROJECT INDEX</span>
      </div>
      <ol className="apj-index">
        {entries.map((entry) => {
          const { project, number } = entry;

          return (
            <li key={project.id} className="apj-index-row">
              <button
                type="button"
                className="apj-btn apj-index-open"
                onClick={() => onRead(entry)}
                aria-label={`阅读《${project.title}》详记，${project.year}，${STATUS_LABELS[project.status]}`}
              >
                <span className="apj-index-no apj-mono">{number}</span>
                <Thumbnail project={project} />
                <span className="apj-index-name">
                  <span className="apj-serif">{project.title}</span>
                  {project.subtitle && <span>{project.subtitle}</span>}
                </span>
                <span className="apj-index-tags">
                  <Tags tags={project.tags} limit={3} />
                </span>
                <span className="apj-index-year apj-mono">{project.year}</span>
                <span className="apj-index-arrow"><Icon name="right" size={21} /></span>
              </button>
              {admin && <AdminActions project={project} admin={admin} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function topLayer(node: HTMLElement): boolean {
  const layers = document.querySelectorAll('.apj-layer');
  return layers.item(layers.length - 1) === node;
}

const FOCUSABLE = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'textarea:not(:disabled)',
  'select:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',');

function Layer({
  label,
  animated,
  children,
  onClose,
  onStep,
  locked = false,
  viewer = false,
}: {
  label: string;
  animated: boolean;
  children: ReactNode;
  onClose: () => void;
  onStep?: (delta: number) => void;
  locked?: boolean;
  viewer?: boolean;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const startedOutside = useRef(false);

  useLayoutEffect(() => {
    const node = layerRef.current;
    if (!node) return;

    const previous = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const body = document.body;
    const overflow = body.style.overflow;
    const paddingRight = body.style.paddingRight;

    if (!viewer) {
      const scrollbar = window.innerWidth - document.documentElement.clientWidth;
      if (scrollbar > 0 && document.documentElement.clientWidth > 0) {
        body.style.paddingRight = `${parseFloat(getComputedStyle(body).paddingRight || '0') + scrollbar}px`;
      }
      body.style.overflow = 'hidden';
    }

    const focusStart = () => {
      const first = node.querySelector<HTMLElement>('[data-apj-focus]:not(:disabled)');
      (first ?? node).focus({ preventScroll: true });
    };

    const keepFocus = (event: FocusEvent) => {
      if (topLayer(node) && event.target instanceof Node && !node.contains(event.target)) {
        focusStart();
      }
    };

    focusStart();
    document.addEventListener('focusin', keepFocus);

    return () => {
      document.removeEventListener('focusin', keepFocus);
      if (!viewer) {
        body.style.overflow = overflow;
        body.style.paddingRight = paddingRight;
      }

      const fallback = document.querySelector<HTMLElement>('.apj-filter[aria-pressed="true"]');
      const target = previous?.isConnected && previous !== document.body ? previous : fallback;
      target?.focus({ preventScroll: true });
    };
  }, [viewer]);

  useEffect(() => {
    const node = layerRef.current;
    if (!node) return;

    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !topLayer(node)) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!locked) onClose();
        return;
      }

      if (onStep && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        onStep(event.key === 'ArrowLeft' ? -1 : 1);
        return;
      }

      if (event.key !== 'Tab') return;

      const controls = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.matches(':disabled') &&
          !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
          element.getClientRects().length > 0,
      );

      const first = controls[0];
      const last = controls[controls.length - 1];

      if (!first || !last) {
        event.preventDefault();
        node.focus({ preventScroll: true });
        return;
      }

      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === node || !node.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || active === node || !node.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [locked, onClose, onStep]);

  return createPortal(
    <motion.div
      ref={layerRef}
      className={`apj apj-layer${viewer ? ' apj-viewer-layer' : ''}`}
      data-pj-motion={animated ? 'on' : 'off'}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      initial={animated ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: animated ? 0.23 : 0, ease: EASE }}
      onPointerDown={(event) => {
        startedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (startedOutside.current && event.target === event.currentTarget && !locked) {
          onClose();
        }
      }}
    >
      <motion.div
        className={viewer ? 'apj-viewer' : 'apj-sheet'}
        initial={animated ? (viewer ? { opacity: 0 } : { x: '11%' }) : false}
        animate={{ x: 0, opacity: 1 }}
        exit={viewer ? { opacity: 0 } : { x: '7%' }}
        transition={{ duration: animated ? 0.36 : 0, ease: EASE }}
      >
        {children}
      </motion.div>
    </motion.div>,
    document.body,
  );
}

function SheetHeader({
  label,
  title,
  onClose,
  disabled = false,
}: {
  label: string;
  title: string;
  onClose: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="apj-sheet-header">
      <div>
        <span className="apj-mono">{label}</span>
        <span className="apj-sheet-label">{title}</span>
      </div>
      <button
        type="button"
        className="apj-btn apj-icon-btn apj-close"
        data-apj-focus=""
        aria-label="关闭面板"
        title="关闭（Esc）"
        onClick={onClose}
        disabled={disabled}
      >
        <Icon name="close" size={21} />
      </button>
    </div>
  );
}

function Gallery({
  project,
  animated,
}: {
  project: Project;
  animated: boolean;
}) {
  const [enlarged, setEnlarged] = useState<number | null>(null);
  const urls = project.galleryUrls;
  const galleryId = useId();

  if (!urls.length) return null;

  function step(delta: number) {
    setEnlarged((index) => index === null ? null : (index + delta + urls.length) % urls.length);
  }

  const activeImage = enlarged === null ? null : urls[enlarged];

  return (
    <section className="apj-gallery" aria-labelledby={galleryId}>
      <div className="apj-section-label">
        <h3 id={galleryId} className="apj-serif">影像附录</h3>
        <span className="apj-mono">{folio(urls.length)} PLATES</span>
      </div>
      <div className="apj-gallery-strip">
        {urls.map((url, index) => (
          <button
            type="button"
            key={`${url}-${index}`}
            className="apj-btn apj-gallery-item"
            aria-label={`放大第 ${index + 1} 张图片`}
            onClick={() => setEnlarged(index)}
          >
            <img
              src={url}
              alt={`${project.title} · 附图 ${index + 1}`}
              loading="lazy"
              decoding="async"
            />
            <span className="apj-gallery-zoom"><Icon name="expand" size={15} /></span>
            <span className="apj-mono">{folio(index + 1)}</span>
          </button>
        ))}
      </div>

      <AnimatePresence>
        {enlarged !== null && activeImage && (
          <Layer
            key="gallery"
            viewer
            label={`${project.title} 的大图浏览`}
            animated={animated}
            onClose={() => setEnlarged(null)}
            onStep={step}
          >
            <div className="apj-viewer-header">
              <span className="apj-mono" aria-live="polite">
                {folio(enlarged + 1)} / {folio(urls.length)}
              </span>
              <button
                type="button"
                className="apj-btn apj-icon-btn"
                aria-label="关闭大图"
                data-apj-focus=""
                onClick={() => setEnlarged(null)}
              >
                <Icon name="close" size={24} />
              </button>
            </div>
            <div className="apj-viewer-image">
              <motion.img
                key={activeImage}
                src={activeImage}
                alt={`${project.title} · 附图 ${enlarged + 1}`}
                initial={animated ? { opacity: 0.3 } : false}
                animate={{ opacity: 1 }}
                transition={{ duration: animated ? 0.27 : 0 }}
              />
            </div>
            <div className="apj-viewer-footer">
              <span>{project.title}</span>
              {urls.length > 1 && (
                <div className="apj-arrows">
                  <button
                    type="button"
                    className="apj-btn apj-icon-btn"
                    aria-label="上一张图片"
                    onClick={() => step(-1)}
                  >
                    <Icon name="left" size={24} />
                  </button>
                  <button
                    type="button"
                    className="apj-btn apj-icon-btn"
                    aria-label="下一张图片"
                    onClick={() => step(1)}
                  >
                    <Icon name="right" size={24} />
                  </button>
                </div>
              )}
            </div>
          </Layer>
        )}
      </AnimatePresence>
    </section>
  );
}

function ReadingSheet({
  entry,
  animated,
  admin,
  onClose,
}: {
  entry: CatalogueEntry;
  animated: boolean;
  admin: Administration | null;
  onClose: () => void;
}) {
  const { project, number } = entry;
  const hasLinks = Boolean(webAddress(project.repoUrl) || webAddress(project.demoUrl));

  return (
    <Layer
      label={`项目详记：${project.title}`}
      animated={animated}
      locked={admin?.busy ?? false}
      onClose={onClose}
    >
      <SheetHeader
        label={`FIG. ${number}`}
        title="项目详记"
        disabled={admin?.busy ?? false}
        onClose={onClose}
      />
      <div className="apj-sheet-scroll">
        <article className="apj-reading">
          <header className="apj-reading-heading">
            <p className="apj-mono">CASE STUDY</p>
            <h2 className="apj-serif">{project.title}</h2>
            {project.subtitle && <p className="apj-subtitle">{project.subtitle}</p>}
          </header>

          <ProjectArt project={project} full />

          <div className="apj-reading-meta">
            <span className="apj-mono">{project.year}</span>
            <Status status={project.status} />
            <Tags tags={project.tags} />
          </div>

          {project.summary && <p className="apj-reading-lead apj-serif">{project.summary}</p>}

          {project.contentMd.trim() && (
            <MarkdownView content={project.contentMd} className="apj-prose" />
          )}

          <Gallery project={project} animated={animated} />

          {(hasLinks || admin) && (
            <div className="apj-reading-actions">
              <div className="apj-actions">
                <ProjectLinks project={project} />
              </div>
              {admin && <AdminActions project={project} admin={admin} expanded />}
            </div>
          )}
        </article>
      </div>
    </Layer>
  );
}

type StudioDraft = Omit<ProjectFields, 'tags' | 'year' | 'sortOrder'> & {
  tags: string;
  year: string;
};

function makeDraft(project: Project | null): StudioDraft {
  return {
    title: project?.title ?? '',
    subtitle: project?.subtitle ?? '',
    summary: project?.summary ?? '',
    contentMd: project?.contentMd ?? '',
    tags: project?.tags.join(', ') ?? '',
    year: String(project?.year ?? new Date().getFullYear()),
    status: project?.status ?? 'completed',
    canvasPreset: project?.canvasPreset ?? null,
    coverUrl: project?.coverUrl ?? '',
    galleryUrls: [...(project?.galleryUrls ?? [])],
    repoUrl: project?.repoUrl ?? '',
    demoUrl: project?.demoUrl ?? '',
    featured: project?.featured ?? false,
  };
}

function StudioSection({
  number,
  title,
  children,
}: {
  number: string;
  title: string;
  children: ReactNode;
}) {
  const headingId = useId();

  return (
    <section className="apj-studio-section" aria-labelledby={headingId}>
      <div className="apj-studio-heading">
        <span className="apj-mono">{number}</span>
        <h3 id={headingId} className="apj-serif">{title}</h3>
        <span className="apj-rule" aria-hidden="true" />
      </div>
      {children}
    </section>
  );
}

function Studio({
  project,
  nextOrder,
  busy,
  waiting,
  animated,
  onClose,
  onSave,
}: {
  project: Project | null;
  nextOrder: number;
  busy: boolean;
  waiting: boolean;
  animated: boolean;
  onClose: () => void;
  onSave: (fields: ProjectFields) => Promise<void>;
}) {
  const { showToast } = useToast();
  const [draft, setDraft] = useState<StudioDraft>(() => makeDraft(project));
  const [preview, setPreview] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const editorId = useId();

  function patch(fields: Partial<StudioDraft>) {
    setDraft((current) => ({ ...current, ...fields }));
  }

  function uploadFailed(error: Error) {
    showToast(error.message || '图片上传失败，请重试。', 'error');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || waiting) return;

    if (event.currentTarget.querySelector('progress, [role="progressbar"], [aria-busy="true"]')) {
      showToast('图片仍在上传，请稍候再保存。', 'info');
      return;
    }

    const title = draft.title.trim();
    if (!title) {
      showToast('请填写项目标题。', 'error');
      titleRef.current?.focus();
      return;
    }

    const year = Number(draft.year);
    if (!Number.isInteger(year) || year < 1000 || year > 9999) {
      showToast('请填写有效的四位年份。', 'error');
      return;
    }

    if (
      (draft.repoUrl.trim() && !webAddress(draft.repoUrl)) ||
      (draft.demoUrl.trim() && !webAddress(draft.demoUrl))
    ) {
      showToast('项目链接需使用完整的 http:// 或 https:// 地址。', 'error');
      return;
    }

    const tags = Array.from(
      new Set(draft.tags.split(/[,，、]/).map((tag) => tag.trim()).filter(Boolean)),
    );

    const fields: ProjectFields = {
      ...draft,
      title,
      subtitle: draft.subtitle.trim(),
      summary: draft.summary.trim(),
      tags,
      year,
      repoUrl: draft.repoUrl.trim(),
      demoUrl: draft.demoUrl.trim(),
      sortOrder: project?.sortOrder ?? nextOrder,
    };

    void onSave(fields);
  }

  return (
    <Layer
      label={project ? `编辑项目：${project.title}` : '上传项目'}
      animated={animated}
      locked={busy}
      onClose={onClose}
    >
      <SheetHeader
        label="PROJECT STUDIO"
        title={project ? '编辑项目' : '上传项目'}
        onClose={onClose}
        disabled={busy}
      />

      <form className="apj-studio" onSubmit={submit}>
        <div className="apj-sheet-scroll">
          <fieldset className="apj-studio-fields" disabled={busy}>
            <legend className="apj-sr">项目资料</legend>

            <StudioSection number="01" title="基本资料">
              <label className="apj-field">
                <span>项目标题 <span className="apj-required">必填</span></span>
                <input
                  ref={titleRef}
                  className="apj-control apj-title-input"
                  type="text"
                  name="title"
                  required
                  autoComplete="off"
                  placeholder="为项目命名"
                  value={draft.title}
                  onChange={(event) => patch({ title: event.target.value })}
                />
              </label>

              <label className="apj-field">
                <span>副标题</span>
                <input
                  className="apj-control"
                  type="text"
                  name="subtitle"
                  placeholder="一句话介绍作品"
                  value={draft.subtitle}
                  onChange={(event) => patch({ subtitle: event.target.value })}
                />
              </label>

              <div className="apj-field-pair">
                <label className="apj-field">
                  <span>年份</span>
                  <input
                    className="apj-control apj-mono"
                    type="number"
                    name="year"
                    inputMode="numeric"
                    min={1000}
                    max={9999}
                    step={1}
                    required
                    value={draft.year}
                    onChange={(event) => patch({ year: event.target.value })}
                  />
                </label>
                <label className="apj-field">
                  <span>项目状态</span>
                  <select
                    className="apj-control"
                    name="status"
                    value={draft.status}
                    onChange={(event) => patch({ status: event.target.value as ProjectStatus })}
                  >
                    <option value="completed">已完成</option>
                    <option value="in_progress">进行中</option>
                    <option value="archived">归档</option>
                  </select>
                </label>
              </div>

              <label className="apj-field">
                <span>技术标签 <span className="apj-field-note">以逗号分隔</span></span>
                <input
                  className="apj-control"
                  type="text"
                  name="tags"
                  placeholder="TypeScript, Canvas, AI Agent"
                  value={draft.tags}
                  onChange={(event) => patch({ tags: event.target.value })}
                />
              </label>

              <label className="apj-field">
                <span>项目摘要</span>
                <textarea
                  className="apj-control"
                  name="summary"
                  rows={3}
                  placeholder="简述项目的缘起、体验与实现方式。"
                  value={draft.summary}
                  onChange={(event) => patch({ summary: event.target.value })}
                />
              </label>

              <label className="apj-featured">
                <input
                  type="checkbox"
                  name="featured"
                  checked={draft.featured}
                  onChange={(event) => patch({ featured: event.target.checked })}
                />
                <span>设为精选项目</span>
                <span className="apj-field-note">优先在展台展示</span>
              </label>
            </StudioSection>

            <StudioSection number="02" title="封面与图版">
              <label className="apj-field">
                <span>交互画布</span>
                <select
                  className="apj-control"
                  name="canvasPreset"
                  value={draft.canvasPreset ?? 'none'}
                  onChange={(event) => {
                    const value = event.target.value;
                    patch({ canvasPreset: value === 'wind' || value === 'winter' ? value : null });
                  }}
                >
                  <option value="none">无预设</option>
                  <option value="wind">风的形状 · Wind</option>
                  <option value="winter">六秒的冬天 · Winter</option>
                </select>
                <span className="apj-field-note">上传自定义封面后，将优先展示封面图片。</span>
              </label>

              <div className="apj-upload-group">
                <div className="apj-field-heading">项目封面</div>
                {draft.coverUrl && (
                  <div className="apj-cover-preview">
                    <img src={draft.coverUrl} alt="当前项目封面预览" />
                    <button
                      type="button"
                      className="apj-btn apj-text-btn"
                      onClick={() => patch({ coverUrl: '' })}
                    >
                      <Icon name="close" size={15} /> 移除封面
                    </button>
                  </div>
                )}
                <UploadDropzone
                  category="project"
                  accept="image/*"
                  compact
                  label={draft.coverUrl ? '替换项目封面' : '上传项目封面'}
                  hint="选择或拖入一张图片，建议使用横向原图。"
                  onUploaded={(result) => patch({ coverUrl: result.url })}
                  onError={uploadFailed}
                />
              </div>

              <div className="apj-upload-group">
                <div className="apj-field-heading">
                  影像附录
                  <span className="apj-mono">{folio(draft.galleryUrls.length)}</span>
                </div>
                {draft.galleryUrls.length > 0 && (
                  <div className="apj-upload-plates">
                    {draft.galleryUrls.map((url, index) => (
                      <div className="apj-upload-plate" key={`${url}-${index}`}>
                        <img src={url} alt={`附图 ${index + 1}`} />
                        <span className="apj-mono">{folio(index + 1)}</span>
                        <button
                          type="button"
                          className="apj-btn"
                          aria-label={`移除第 ${index + 1} 张附图`}
                          onClick={() => setDraft((current) => ({
                            ...current,
                            galleryUrls: current.galleryUrls.filter((_, i) => i !== index),
                          }))}
                        >
                          <Icon name="close" size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <UploadDropzone
                  category="project"
                  accept="image/*"
                  multiple
                  compact
                  label="添加附图"
                  hint="可一次选择多张图片，上传后按顺序追加。"
                  onUploaded={(result) => setDraft((current) => ({
                    ...current,
                    galleryUrls: [...current.galleryUrls, result.url],
                  }))}
                  onError={uploadFailed}
                />
              </div>
            </StudioSection>

            <StudioSection number="03" title="项目详记">
              <div className="apj-editor">
                <div className="apj-editor-bar">
                  <span className="apj-mono">MARKDOWN</span>
                  <div role="group" aria-label="正文编辑模式">
                    <button
                      type="button"
                      className="apj-btn"
                      aria-pressed={!preview}
                      onClick={() => setPreview(false)}
                    >
                      编写
                    </button>
                    <button
                      type="button"
                      className="apj-btn"
                      aria-pressed={preview}
                      onClick={() => setPreview(true)}
                    >
                      预览
                    </button>
                  </div>
                </div>
                {preview ? (
                  <div className="apj-editor-preview">
                    {draft.contentMd.trim() ? (
                      <MarkdownView content={draft.contentMd} className="apj-prose" />
                    ) : (
                      <p className="apj-field-note">写下项目详记后，可在这里查看排版。</p>
                    )}
                  </div>
                ) : (
                  <textarea
                    id={editorId}
                    name="contentMd"
                    className="apj-control apj-editor-input apj-mono"
                    aria-label="项目详记 Markdown 正文"
                    spellCheck={false}
                    rows={13}
                    placeholder={'## 项目缘起\n\n从最初的问题写起…'}
                    value={draft.contentMd}
                    onChange={(event) => patch({ contentMd: event.target.value })}
                  />
                )}
              </div>
            </StudioSection>

            <StudioSection number="04" title="外部链接">
              <label className="apj-field">
                <span>代码仓库 <span className="apj-field-note apj-mono">REPO</span></span>
                <input
                  type="url"
                  name="repoUrl"
                  autoComplete="off"
                  className="apj-control apj-mono"
                  placeholder="https://github.com/…"
                  value={draft.repoUrl}
                  onChange={(event) => patch({ repoUrl: event.target.value })}
                />
              </label>
              <label className="apj-field">
                <span>在线演示 <span className="apj-field-note apj-mono">LIVE</span></span>
                <input
                  type="url"
                  name="demoUrl"
                  autoComplete="off"
                  className="apj-control apj-mono"
                  placeholder="https://…"
                  value={draft.demoUrl}
                  onChange={(event) => patch({ demoUrl: event.target.value })}
                />
              </label>
            </StudioSection>
          </fieldset>
        </div>

        <div className="apj-studio-actions">
          <button
            type="button"
            className="apj-btn apj-text-btn"
            onClick={onClose}
            disabled={busy}
          >
            取消
          </button>
          <button
            type="submit"
            className="apj-btn apj-primary"
            disabled={busy || waiting}
          >
            {busy ? '正在保存…' : waiting ? '载入中…' : project ? '保存修改' : '发布项目'}
            {!busy && <Icon name="check" size={19} />}
          </button>
        </div>
      </form>
    </Layer>
  );
}

function LoadingStage() {
  return (
    <div className="apj-stage apj-loading" role="status" aria-label="正在载入项目">
      <div className="apj-stage-visual">
        <div className="apj-skeleton-art" />
        <div className="apj-skeleton-line" />
      </div>
      <div className="apj-caption" aria-hidden="true">
        <div className="apj-skeleton-line" />
        <div className="apj-skeleton-title" />
        <div className="apj-skeleton-line" />
        <div className="apj-skeleton-copy">
          <div className="apj-skeleton-line" />
          <div className="apj-skeleton-line" />
          <div className="apj-skeleton-line" />
        </div>
      </div>
    </div>
  );
}

export function ProjectsPage() {
  const { authenticated } = useAuth();
  const { showToast } = useToast();
  const [preference] = useMotionPreference();
  const animated = preference === 'on';

  const [projects, setProjects] = useState<Project[]>([]);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [busy, setBusy] = useState(false);
  const mutating = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function loadProjects() {
      setPhase('loading');
      setLoadError('');

      try {
        const catalogue = new Map<string, Project>();
        let page = 1;

        while (!cancelled) {
          const response = await projectsApi.list({ page, pageSize: 50 });
          if (cancelled) return;
          for (const item of response.items) catalogue.set(item.id, item);
          if (!response.items.length || page >= response.pagination.totalPages) break;
          page += 1;
        }

        if (cancelled) return;
        setProjects(Array.from(catalogue.values()));
        setPhase('ready');
      } catch (error) {
        if (cancelled) return;
        setLoadError(errorMessage(error, '请检查网络连接后重试。'));
        setPhase('error');
      }
    }

    void loadProjects();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(() => {
    if (!authenticated) {
      setSheet((current) => current?.kind === 'studio' ? null : current);
    }
  }, [authenticated]);

  const catalogue = useMemo<CatalogueEntry[]>(() => {
    return [...projects]
      .sort((a, b) => Number(b.featured) - Number(a.featured) || a.sortOrder - b.sortOrder)
      .map((project, index) => ({ project, number: folio(index + 1) }));
  }, [projects]);

  const entries = useMemo(
    () => filter === 'all'
      ? catalogue
      : catalogue.filter(({ project }) => project.status === filter),
    [catalogue, filter],
  );

  const current = entries.find(({ project }) => project.id === selectedId) ?? entries[0];
  const nextOrder = projects.reduce((max, project) => Math.max(max, project.sortOrder), -1) + 1;

  function openStudio(project: Project | null) {
    if (!authenticated || mutating.current) return;
    setSheet({ kind: 'studio', project });
  }

  function openReading(entry: CatalogueEntry) {
    setSheet({ kind: 'reading', entry });
  }

  function closeSheet() {
    if (!mutating.current) setSheet(null);
  }

  async function save(fields: ProjectFields) {
    if (!authenticated || sheet?.kind !== 'studio' || mutating.current) return;

    const editing = sheet.project;
    mutating.current = true;
    setBusy(true);

    try {
      const saved = editing
        ? await projectsApi.update(editing.id, fields)
        : await projectsApi.create({ ...fields, slug: projectSlug(fields.title) });

      setProjects((items) => {
        const exists = items.some((item) => item.id === saved.id);
        return exists
          ? items.map((item) => item.id === saved.id ? saved : item)
          : [...items, saved];
      });

      if (filter !== 'all' && saved.status !== filter) setFilter('all');
      setSelectedId(saved.id);
      setPhase('ready');
      setSheet(null);
      showToast(editing ? '项目已更新。' : '项目已发布。', 'success');
    } catch (error) {
      showToast(errorMessage(error, '项目保存失败，请重试。'), 'error');
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }

  async function remove(project: Project) {
    if (!authenticated || mutating.current) return;

    mutating.current = true;
    setBusy(true);

    try {
      await projectsApi.remove(project.id);
      setProjects((items) => items.filter((item) => item.id !== project.id));
      setSelectedId((id) => id === project.id ? null : id);
      setSheet(null);
      showToast(`已删除《${project.title}》。`, 'success');
    } catch (error) {
      showToast(errorMessage(error, '项目删除失败，请重试。'), 'error');
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }

  const admin: Administration | null = authenticated
    ? { busy, edit: openStudio, remove }
    : null;

  return (
    <TopicShell
      topic="projects"
      indexLabel="01"
      enLabel="SELECTED PROJECTS"
      wide
      actionSlot={authenticated ? (
        <button
          type="button"
          className="apj apj-btn apj-add"
          data-pj-motion={preference}
          disabled={busy}
          onClick={() => openStudio(null)}
        >
          <span aria-hidden="true">+</span> 上传项目
        </button>
      ) : null}
    >
      <style>{styles}</style>

      <div className="apj apj-page" data-pj-motion={preference}>
        <motion.header
          className="apj-masthead"
          initial={animated ? { opacity: 0, y: 7 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: animated ? 0.55 : 0, ease: EASE }}
        >
          <h1 className="apj-serif">个人项目</h1>
          <p>从交互细节的打磨，到 AI Agent 的工程实践。</p>
          <LakeEngraving />
        </motion.header>

        <div className="apj-ribbon">
          <div className="apj-filters" role="group" aria-label="按项目状态筛选">
            {FILTERS.map(({ value, label }) => (
              <button
                type="button"
                className="apj-btn apj-filter"
                key={value}
                aria-pressed={filter === value}
                onClick={() => {
                  if (filter !== value) {
                    setFilter(value);
                    setSelectedId(null);
                  }
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="apj-count apj-mono" aria-live="polite" aria-atomic="true">
            <span>{phase === 'ready' ? folio(entries.length) : '—'}</span>
            {phase === 'ready' && entries.length === 1 ? 'WORK' : 'WORKS'}
          </span>
        </div>

        {phase === 'loading' ? (
          <LoadingStage />
        ) : phase === 'error' ? (
          <section className="apj-notice" role="alert">
            <span className="apj-mono">CATALOGUE / UNAVAILABLE</span>
            <h2 className="apj-serif">暂时无法载入项目</h2>
            <p>{loadError}</p>
            <button
              type="button"
              className="apj-btn apj-text-btn"
              onClick={() => setAttempt((value) => value + 1)}
            >
              <Icon name="retry" size={16} /> 重新加载
            </button>
          </section>
        ) : current ? (
          <>
            <Exhibition
              entries={entries}
              current={current}
              animated={animated}
              onSelect={setSelectedId}
              onRead={openReading}
            />
            <Archive entries={entries} admin={admin} onRead={openReading} />
          </>
        ) : (
          <section className="apj-notice" role="status">
            <span className="apj-mono">00 / WORKS</span>
            <h2 className="apj-serif">
              {filter === 'all' ? '尚未收录项目' : '此分类暂无项目'}
            </h2>
            {filter !== 'all' ? (
              <button
                type="button"
                className="apj-btn apj-text-btn"
                onClick={() => setFilter('all')}
              >
                查看全部项目 <Icon name="right" size={18} />
              </button>
            ) : authenticated ? (
              <button
                type="button"
                className="apj-btn apj-text-btn"
                onClick={() => openStudio(null)}
              >
                上传第一个项目 <Icon name="right" size={18} />
              </button>
            ) : (
              <p>新的作品将在这里展出。</p>
            )}
          </section>
        )}
      </div>

      <AnimatePresence mode="wait">
        {sheet?.kind === 'reading' && (
          <ReadingSheet
            key={`reading-${sheet.entry.project.id}`}
            entry={sheet.entry}
            animated={animated}
            admin={admin}
            onClose={closeSheet}
          />
        )}
        {sheet?.kind === 'studio' && authenticated && (
          <Studio
            key={`studio-${sheet.project?.id ?? 'create'}`}
            project={sheet.project}
            nextOrder={nextOrder}
            animated={animated}
            busy={busy}
            waiting={phase === 'loading'}
            onClose={closeSheet}
            onSave={save}
          />
        )}
      </AnimatePresence>
    </TopicShell>
  );
}

export default ProjectsPage;

const styles = `
  .apj {
    --pj-paper: #f6f8fa;
    --pj-sheet: #fcfdfe;
    --pj-ink: #182e3b;
    --pj-mid: #354f5d;
    --pj-muted: #566f7d;
    --pj-rust: #994c25;
    --pj-rule: rgba(24, 46, 59, .13);
    --pj-pine: #132835;
    --pj-serif: var(--serif, "Source Han Serif SC"), "Songti SC", STSong, SimSun, serif;
    --pj-sans: var(--sans, "PingFang SC"), "Microsoft YaHei", system-ui, sans-serif;
    --pj-mono: var(--mono, "SFMono-Regular"), Consolas, "Liberation Mono", monospace;
    --pj-ease: cubic-bezier(.22, .75, .25, 1);
    box-sizing: border-box;
    min-width: 0;
    color: var(--pj-ink);
    font-family: var(--pj-sans);
    font-size: 15px;
    font-weight: 400;
    line-height: 1.7;
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }

  .apj *, .apj *::before, .apj *::after { box-sizing: border-box; }
  .apj :where(h1, h2, h3, p, ol, ul, figure, fieldset, legend) { margin: 0; }
  .apj :where(img, svg, canvas) { display: block; }
  .apj svg { flex-shrink: 0; }
  .apj ::selection { background: #dce6eb; color: var(--pj-ink); }
  .apj-serif {
    font-family: var(--pj-serif);
    font-optical-sizing: auto;
    font-weight: 500;
    font-feature-settings: "kern" 1;
  }
  .apj-mono {
    font-family: var(--pj-mono);
    font-variant-numeric: tabular-nums lining-nums;
    font-weight: 400;
  }
  .apj-sr {
    position: absolute !important;
    width: 1px !important;
    height: 1px !important;
    padding: 0 !important;
    margin: -1px !important;
    overflow: hidden !important;
    clip-path: inset(50%) !important;
    white-space: nowrap !important;
    border: 0 !important;
  }
  .apj-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    line-height: 1.5;
    text-align: inherit;
    text-decoration: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .apj-btn:disabled { cursor: default; opacity: .5; }
  .apj :where(button, a, input, select, textarea, [tabindex]):focus-visible,
  .apj-add:focus-visible {
    outline: 1.5px solid var(--pj-rust);
    outline-offset: 4px;
  }
  .apj[data-pj-motion="on"] :where(.apj-btn, .apj-link),
  .apj-add[data-pj-motion="on"] {
    transition: color .22s ease, background-color .25s ease, border-color .25s ease, opacity .25s ease;
  }
  .apj[data-pj-motion="on"] :where(.apj-primary, .apj-link, .apj-index-arrow, .apj-icon-btn) svg {
    transition: transform .35s var(--pj-ease);
  }
  .apj-rule { flex: 1 1 auto; height: 1px; background: var(--pj-rule); }
  .apj-btn.apj-add {
    min-height: 36px;
    gap: 7px;
    padding: 0 15px;
    border: 1px solid rgba(24, 46, 59, .26);
    background: transparent;
    color: var(--pj-mid);
    font-family: var(--pj-sans);
    font-size: 13px;
    letter-spacing: .055em;
    white-space: nowrap;
  }
  .apj-add > span {
    font-family: var(--pj-mono);
    font-size: 17px;
    font-weight: 400;
    line-height: 1;
  }
  .apj-icon-btn {
    width: 40px;
    height: 40px;
    color: var(--pj-mid);
  }
  .apj-primary {
    min-height: 47px;
    gap: 23px;
    padding: 0 20px 0 23px;
    border: 1px solid var(--pj-ink);
    background: var(--pj-ink);
    color: var(--pj-sheet);
    font-size: 14px;
    font-weight: 400;
    letter-spacing: .09em;
    white-space: nowrap;
  }
  .apj-text-btn {
    min-height: 40px;
    gap: 8px;
    color: var(--pj-mid);
    font-size: 14px;
    letter-spacing: .045em;
    white-space: nowrap;
  }
  .apj-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 40px;
    color: var(--pj-mid);
    font-size: 13px;
    line-height: 1;
    letter-spacing: .015em;
    text-decoration: none;
    white-space: nowrap;
  }

  /* Frontispiece and catalogue ribbon */
  .apj-page {
    width: 100%;
    max-width: 1480px;
    margin-inline: auto;
    padding: clamp(22px, 2.7vw, 48px) 0 clamp(76px, 8.6vw, 144px);
  }
  .apj-masthead {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 33%);
    grid-template-rows: auto auto;
    align-items: center;
    column-gap: 30px;
  }
  .apj-masthead h1 {
    grid-column: 1;
    grid-row: 1;
    margin-left: -.045em;
    font-size: clamp(56px, 6.35vw, 104px);
    line-height: 1.16;
    letter-spacing: .065em;
    white-space: nowrap;
  }
  .apj-masthead > p {
    grid-column: 1;
    grid-row: 2;
    margin-top: clamp(13px, 1.35vw, 22px);
    color: var(--pj-mid);
    font-size: clamp(14px, 1.1vw, 17px);
    line-height: 1.9;
    letter-spacing: .045em;
    text-wrap: pretty;
  }
  .apj-engraving {
    grid-column: 2;
    grid-row: 1 / 3;
    align-self: end;
    justify-self: end;
    width: 100%;
    max-width: 420px;
    height: auto;
    color: var(--pj-muted);
    pointer-events: none;
  }
  .apj-ribbon {
    display: flex;
    align-items: stretch;
    justify-content: space-between;
    gap: 16px;
    min-height: 51px;
    margin-top: clamp(25px, 2.6vw, 44px);
    border-bottom: 1px solid var(--pj-rule);
  }
  .apj-filters, .apj-count {
    display: flex;
    align-items: center;
  }
  .apj-filters { gap: clamp(24px, 2.6vw, 43px); }
  .apj-filter {
    position: relative;
    min-height: 50px;
    color: var(--pj-muted);
    font-size: 14px;
    letter-spacing: .055em;
    white-space: nowrap;
  }
  .apj-filter::after {
    position: absolute;
    right: 0;
    bottom: -1px;
    left: 0;
    height: 2px;
    background: var(--pj-ink);
    content: "";
    transform: scaleX(0);
    transform-origin: left center;
  }
  .apj[data-pj-motion="on"] .apj-filter::after {
    transition: transform .34s var(--pj-ease);
  }
  .apj-filter[aria-pressed="true"] { color: var(--pj-ink); font-weight: 500; }
  .apj-filter[aria-pressed="true"]::after { transform: scaleX(1); }
  .apj-count {
    flex-shrink: 0;
    gap: 9px;
    color: var(--pj-muted);
    font-size: 11px;
    letter-spacing: .12em;
    white-space: nowrap;
  }
  .apj-count > span { color: var(--pj-ink); font-size: 13px; letter-spacing: .045em; }

  /* The exhibit and its facing caption */
  .apj-stage {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1.97fr) minmax(302px, 1fr);
    align-items: center;
    gap: clamp(36px, 4.9vw, 86px);
    margin-top: clamp(26px, 2.65vw, 45px);
  }
  .apj-stage-visual, .apj-caption, .apj-caption-heading, .apj-caption-notes { min-width: 0; }
  .apj-art {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    width: 100%;
    aspect-ratio: 1120 / 684;
    background: #e7eff3;
  }
  .apj-art::after, .apj-thumbnail::after, .apj-gallery-item::after {
    position: absolute;
    z-index: 2;
    inset: 0;
    border: 1px solid rgba(24, 46, 59, .14);
    content: "";
    pointer-events: none;
  }
  .apj-art > canvas { width: 100%; height: auto; }
  .apj-cover, .apj-art-fallback, .apj-art-fallback > svg {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .apj[data-pj-motion="on"] .apj-art:not(.apj-art-full) .apj-cover {
    transition: transform 1.15s var(--pj-ease);
  }
  .apj-art-full { aspect-ratio: auto; }
  .apj-art-full .apj-cover { height: auto; object-fit: contain; }
  .apj-art-fallback { position: relative; aspect-ratio: 1120 / 684; }
  .apj-art-fallback > span {
    position: absolute;
    bottom: 8%;
    left: 12%;
    color: var(--pj-mid);
    font-size: 10px;
    letter-spacing: .15em;
  }
  .apj-art-hint {
    position: absolute;
    z-index: 1;
    bottom: clamp(12px, 1.55vw, 24px);
    left: clamp(12px, 1.55vw, 24px);
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 32px;
    padding: 6px 12px 6px 10px;
    border: 1px solid rgba(252, 253, 254, .76);
    background: rgba(246, 248, 250, .86);
    color: var(--pj-mid);
    font-size: 11px;
    line-height: 1.55;
    letter-spacing: .08em;
    pointer-events: none;
    backdrop-filter: blur(9px);
    -webkit-backdrop-filter: blur(9px);
  }
  .apj[data-pj-motion="on"] .apj-art-hint { transition: opacity .32s ease; }
  .apj-switcher {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-top: 9px;
    min-height: 48px;
  }
  .apj-strip {
    position: relative;
    display: flex;
    align-items: stretch;
    gap: clamp(20px, 2.4vw, 38px);
    min-width: 0;
    overflow-x: auto;
    overscroll-behavior-inline: contain;
    scrollbar-width: none;
  }
  .apj-strip::-webkit-scrollbar { display: none; }
  .apj[data-pj-motion="on"] .apj-strip { scroll-behavior: smooth; }
  .apj-switch {
    position: relative;
    gap: 10px;
    min-height: 45px;
    color: var(--pj-muted);
    font-size: 13px;
    line-height: 1.6;
    letter-spacing: .04em;
    white-space: nowrap;
  }
  .apj-switch:focus-visible { outline-offset: -2px; }
  .apj-switch > .apj-mono {
    font-size: 11px;
    letter-spacing: .055em;
  }
  .apj-switch-title {
    display: block;
    max-width: 14em;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .apj-switch[aria-pressed="true"] { color: var(--pj-ink); }
  .apj-switch[aria-pressed="true"] > .apj-mono { color: var(--pj-rust); }
  .apj-switch[aria-pressed="true"]::after {
    position: absolute;
    right: 0;
    bottom: 3px;
    left: 0;
    height: 1px;
    background: var(--pj-ink);
    content: "";
  }
  .apj-arrows { display: flex; align-items: center; flex-shrink: 0; gap: 2px; }
  .apj-switcher > .apj-arrows { margin-right: -8px; }
  .apj-arrows .apj-icon-btn { position: relative; }
  .apj-arrows .apj-icon-btn + .apj-icon-btn::before {
    position: absolute;
    top: 50%;
    left: -1px;
    width: 1px;
    height: 13px;
    background: var(--pj-rule);
    content: "";
    transform: translateY(-50%);
  }
  .apj-caption { padding: 6px 0 clamp(22px, 3vw, 54px); overflow-wrap: anywhere; }
  .apj-catalogue-line {
    display: flex;
    align-items: center;
    gap: 15px;
    color: var(--pj-muted);
    font-size: 12px;
    line-height: 1.5;
  }
  .apj-figure-number {
    color: var(--pj-rust);
    font-size: 12px;
    letter-spacing: .105em;
    white-space: nowrap;
  }
  .apj-catalogue-line .apj-rule { margin-inline: 3px; }
  .apj-year { color: var(--pj-mid); font-size: 13px; letter-spacing: .035em; }
  .apj-status {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: var(--pj-mid);
    font-size: 12px;
    letter-spacing: .055em;
    white-space: nowrap;
  }
  .apj-status > span {
    display: inline-block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--pj-muted);
  }
  .apj-status[data-status="in_progress"] > span { background: var(--pj-rust); }
  .apj-status[data-status="archived"] > span {
    border: 1px solid var(--pj-muted);
    background: transparent;
  }
  .apj-project-title {
    margin: clamp(23px, 2.15vw, 35px) 0 0 -.03em;
    font-size: clamp(35px, 3.25vw, 55px);
    line-height: 1.35;
    letter-spacing: .05em;
    text-wrap: balance;
  }
  .apj-subtitle {
    margin-top: 10px;
    color: var(--pj-muted);
    font-size: clamp(14px, 1.08vw, 16px);
    line-height: 1.85;
    letter-spacing: .035em;
    overflow-wrap: anywhere;
  }
  .apj-summary {
    margin-top: clamp(21px, 2.1vw, 34px);
    color: var(--pj-mid);
    font-size: clamp(14px, 1.08vw, 16px);
    line-height: 2;
    letter-spacing: .035em;
    white-space: pre-line;
    text-wrap: pretty;
  }
  .apj-tags {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 5px 0;
    min-width: 0;
    color: var(--pj-muted);
    font-size: 12px;
    line-height: 1.75;
    letter-spacing: .005em;
    overflow-wrap: anywhere;
  }
  .apj-tags > span { max-width: 100%; }
  .apj-tags > span + span::before {
    display: inline;
    margin: 0 11px;
    color: #9aadb7;
    content: "/";
  }
  .apj-caption-notes > .apj-tags { margin-top: clamp(16px, 1.5vw, 24px); }
  .apj-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px clamp(19px, 1.7vw, 29px);
    min-width: 0;
  }
  .apj-caption-notes > .apj-actions { margin-top: clamp(30px, 3vw, 46px); }

  /* Index, with a continuous baseline rather than individual cards */
  .apj-archive {
    margin-top: clamp(66px, 7.8vw, 128px);
    padding-top: clamp(28px, 3.1vw, 50px);
    border-top: 1px solid var(--pj-rule);
  }
  .apj-archive-heading, .apj-section-label {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 20px;
  }
  .apj-archive-heading { margin-bottom: clamp(23px, 2.15vw, 35px); }
  .apj-archive-heading h2 {
    font-size: clamp(25px, 2.25vw, 36px);
    line-height: 1.4;
    letter-spacing: .095em;
  }
  .apj-archive-heading > .apj-mono, .apj-section-label > .apj-mono {
    color: var(--pj-muted);
    font-size: 11px;
    letter-spacing: .13em;
  }
  .apj-index {
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--pj-rule);
  }
  .apj-index-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    border-bottom: 1px solid var(--pj-rule);
  }
  .apj-index-open {
    display: grid;
    grid-template-columns: 34px clamp(76px, 7.2vw, 108px) minmax(0, 1.4fr) minmax(0, 1fr) 54px 28px;
    grid-template-areas: "no thumb title tags year arrow";
    justify-content: stretch;
    align-items: center;
    gap: clamp(16px, 2.5vw, 42px);
    min-width: 0;
    width: 100%;
    padding: clamp(21px, 2vw, 32px) 0;
    text-align: left;
  }
  .apj-index-no {
    grid-area: no;
    color: var(--pj-muted);
    font-size: 12px;
    letter-spacing: .055em;
  }
  .apj-thumbnail {
    position: relative;
    display: block;
    grid-area: thumb;
    width: 100%;
    aspect-ratio: 1.55;
    overflow: hidden;
    background: #e7eff3;
  }
  .apj-thumbnail > img, .apj-thumbnail > svg {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .apj-index-name {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    grid-area: title;
    gap: 6px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .apj-index-name > .apj-serif {
    color: var(--pj-ink);
    font-size: clamp(20px, 1.65vw, 26px);
    line-height: 1.45;
    letter-spacing: .055em;
  }
  .apj-index-name > span + span {
    color: var(--pj-muted);
    font-size: 13px;
    line-height: 1.65;
    letter-spacing: .025em;
  }
  .apj-index-tags { grid-area: tags; min-width: 0; }
  .apj-index-year {
    grid-area: year;
    justify-self: end;
    color: var(--pj-mid);
    font-size: 13px;
    letter-spacing: .025em;
  }
  .apj-index-arrow {
    display: flex;
    grid-area: arrow;
    justify-self: end;
    color: var(--pj-muted);
  }
  .apj-admin {
    display: flex;
    align-items: center;
    gap: 1px;
    margin-left: clamp(14px, 2.2vw, 36px);
  }
  .apj-admin .apj-icon-btn { color: var(--pj-muted); }
  .apj-admin-expanded { gap: 20px; margin-left: 0; }
  .apj-admin-expanded .apj-icon-btn {
    gap: 7px;
    width: auto;
    min-width: 50px;
    font-size: 13px;
    letter-spacing: .04em;
  }
  .apj-confirm {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 20px;
    padding: 13px 0;
    border-top: 1px solid rgba(153, 76, 37, .22);
    color: var(--pj-mid);
    font-size: 13px;
  }
  .apj-confirm p { overflow-wrap: anywhere; }
  .apj-confirm > div { display: flex; gap: 24px; }
  .apj-confirm .apj-text-btn { font-size: 13px; }
  .apj-danger, .apj-delete[aria-expanded="true"] { color: var(--pj-rust) !important; }

  /* Loading and empty catalogue */
  .apj-loading { pointer-events: none; }
  .apj-skeleton-art, .apj-skeleton-title, .apj-skeleton-line {
    background: rgba(86, 111, 125, .085);
  }
  .apj-skeleton-art {
    width: 100%;
    aspect-ratio: 1120 / 684;
    border: 1px solid rgba(24, 46, 59, .035);
  }
  .apj-skeleton-line { width: 54%; height: 10px; }
  .apj-stage-visual > .apj-skeleton-line { width: 34%; margin-top: 23px; }
  .apj-skeleton-title { width: 68%; height: 43px; margin: 35px 0 17px; }
  .apj-skeleton-copy { display: grid; gap: 14px; margin-top: 43px; }
  .apj-skeleton-copy .apj-skeleton-line { width: 100%; }
  .apj-skeleton-copy .apj-skeleton-line:last-child { width: 75%; }
  .apj-notice {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    min-height: clamp(320px, 37vw, 520px);
    padding-left: min(7vw, 110px);
  }
  .apj-notice > .apj-mono {
    color: var(--pj-rust);
    font-size: 11px;
    letter-spacing: .14em;
  }
  .apj-notice h2 {
    margin-top: 18px;
    font-size: clamp(28px, 3vw, 42px);
    letter-spacing: .075em;
    line-height: 1.5;
  }
  .apj-notice p {
    max-width: 44ch;
    margin-top: 12px;
    color: var(--pj-muted);
    font-size: 14px;
    overflow-wrap: anywhere;
  }
  .apj-notice .apj-text-btn { margin-top: 20px; border-bottom: 1px solid var(--pj-mid); }

  /* Reading room */
  .apj-layer {
    --pj-sheet-gutter: clamp(24px, 5.1vw, 66px);
    position: fixed;
    z-index: 1040;
    inset: 0;
    display: flex;
    justify-content: flex-end;
    width: 100%;
    height: 100%;
    height: 100dvh;
    overflow: hidden;
    background: rgba(19, 40, 53, .32);
    outline: none;
    overscroll-behavior: contain;
  }
  .apj-sheet {
    display: flex;
    flex-direction: column;
    width: min(100%, 48rem);
    max-width: 48rem;
    height: 100%;
    min-width: 0;
    min-height: 0;
    border-left: 1px solid var(--pj-rule);
    background: var(--pj-paper);
  }
  .apj-sheet-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    gap: 14px;
    min-height: 74px;
    padding: max(10px, env(safe-area-inset-top, 0px)) var(--pj-sheet-gutter) 10px;
    border-bottom: 1px solid var(--pj-rule);
    background: var(--pj-sheet);
  }
  .apj-sheet-header > div { display: flex; align-items: center; gap: 17px; }
  .apj-sheet-header .apj-mono {
    color: var(--pj-muted);
    font-size: 11px;
    line-height: 1.5;
    letter-spacing: .115em;
  }
  .apj-sheet-label {
    padding-left: 17px;
    border-left: 1px solid var(--pj-rule);
    color: var(--pj-mid);
    font-size: 13px;
    line-height: 1.25;
    letter-spacing: .08em;
    white-space: nowrap;
  }
  .apj-close { margin-right: -10px; }
  .apj-sheet-scroll {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: rgba(86, 111, 125, .33) transparent;
    -webkit-overflow-scrolling: touch;
  }
  .apj-reading {
    padding: clamp(42px, 5vw, 72px) var(--pj-sheet-gutter) max(72px, env(safe-area-inset-bottom, 0px));
    overflow-wrap: anywhere;
  }
  .apj-reading-heading { margin-bottom: clamp(30px, 3.5vw, 46px); }
  .apj-reading-heading > .apj-mono {
    margin-bottom: 16px;
    color: var(--pj-rust);
    font-size: 11px;
    letter-spacing: .16em;
  }
  .apj-reading-heading h2 {
    margin-left: -.035em;
    font-size: clamp(36px, 4.4vw, 54px);
    line-height: 1.35;
    letter-spacing: .055em;
  }
  .apj-reading-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px 22px;
    padding: 18px 0;
    border-bottom: 1px solid var(--pj-rule);
    color: var(--pj-mid);
    font-size: 13px;
  }
  .apj-reading-meta > .apj-tags { margin-left: auto; }
  .apj-reading-lead {
    margin: 38px 0 0;
    color: var(--pj-mid);
    font-size: clamp(19px, 1.7vw, 22px);
    line-height: 1.95;
    letter-spacing: .045em;
    white-space: pre-line;
    text-wrap: pretty;
  }
  .apj-prose {
    min-width: 0;
    color: var(--pj-mid);
    font-family: var(--pj-sans);
    font-size: 16px;
    line-height: 2;
    letter-spacing: .022em;
    overflow-wrap: anywhere;
  }
  .apj-reading > .apj-prose { margin-top: 42px; }
  .apj-prose > :first-child { margin-top: 0; }
  .apj-prose > :last-child { margin-bottom: 0; }
  .apj-prose :where(h1, h2, h3, h4) {
    margin: 2em 0 .8em;
    color: var(--pj-ink);
    font-family: var(--pj-serif);
    font-weight: 500;
    line-height: 1.55;
    letter-spacing: .055em;
  }
  .apj-prose h1 { font-size: 1.8em; }
  .apj-prose h2 { font-size: 1.55em; }
  .apj-prose h3 { font-size: 1.3em; }
  .apj-prose h4 { font-size: 1.15em; }
  .apj-prose :where(p, ul, ol, blockquote) { margin: 1.15em 0; }
  .apj-prose :where(ul, ol) { padding-left: 1.6em; }
  .apj-prose ul { list-style: disc; }
  .apj-prose ol { list-style: decimal; }
  .apj-prose li { margin-block: .32em; }
  .apj-prose blockquote {
    margin-inline: 0;
    padding: .15em 0 .15em 1.3em;
    border-left: 2px solid #a9bcc5;
    color: var(--pj-muted);
  }
  .apj-prose a {
    color: var(--pj-ink);
    text-decoration: underline;
    text-decoration-color: #99adb8;
    text-underline-offset: .28em;
  }
  .apj-prose img { width: auto; max-width: 100%; height: auto; margin: 1.8em auto; }
  .apj-prose hr { margin: 2.5em 0; border: 0; border-top: 1px solid var(--pj-rule); }
  .apj-prose :where(code, pre) {
    font-family: var(--pj-mono);
    font-size: .88em;
    letter-spacing: 0;
  }
  .apj-prose :not(pre) > code { padding: .15em .35em; background: #e7eef2; }
  .apj-prose pre {
    max-width: 100%;
    overflow-x: auto;
    background: var(--pj-pine);
    color: var(--pj-paper);
    line-height: 1.8;
    overflow-wrap: normal;
  }
  .apj-prose pre code { font-size: inherit; }
  .apj-prose table { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
  .apj-prose :where(td, th) { padding: .6em 1em; border: 1px solid var(--pj-rule); }
  .apj-gallery {
    margin-top: 54px;
    padding-top: 30px;
    border-top: 1px solid var(--pj-rule);
  }
  .apj-section-label h3 { font-size: 24px; letter-spacing: .07em; }
  .apj-gallery-strip {
    display: flex;
    gap: 13px;
    margin-top: 21px;
    padding: 4px 0 13px;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scrollbar-width: thin;
    scrollbar-color: rgba(86, 111, 125, .3) transparent;
  }
  .apj-gallery-item {
    position: relative;
    width: auto;
    min-width: 112px;
    height: clamp(128px, 18vw, 181px);
    max-width: 85%;
    overflow: hidden;
    background: #e7eff3;
    scroll-snap-align: start;
    cursor: zoom-in;
  }
  .apj-gallery-item:focus-visible { outline-offset: -3px; }
  .apj-gallery-item img { width: auto; min-width: 100%; height: 100%; object-fit: cover; }
  .apj-gallery-item > .apj-mono, .apj-gallery-zoom {
    position: absolute;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: rgba(252, 253, 254, .9);
    color: var(--pj-mid);
  }
  .apj-gallery-item > .apj-mono { bottom: 8px; left: 8px; padding: 3px 7px; font-size: 10px; }
  .apj-gallery-zoom { top: 8px; right: 8px; width: 29px; height: 29px; }
  .apj-reading-actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 13px;
    margin-top: 48px;
    padding-top: 22px;
    border-top: 1px solid var(--pj-rule);
  }
  .apj-viewer-layer {
    z-index: 1100;
    align-items: center;
    justify-content: center;
    background: rgba(19, 40, 53, .98);
    color: var(--pj-paper);
  }
  .apj-viewer {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    padding: max(8px, env(safe-area-inset-top, 0px)) clamp(20px, 3.8vw, 70px)
      max(8px, env(safe-area-inset-bottom, 0px));
  }
  .apj-viewer-header, .apj-viewer-footer {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    min-height: 62px;
    color: var(--pj-paper);
    font-size: 13px;
    letter-spacing: .07em;
  }
  .apj-viewer-header .apj-mono { font-size: 12px; letter-spacing: .12em; }
  .apj-viewer-footer > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .apj-viewer .apj-icon-btn { width: 44px; height: 44px; color: var(--pj-paper); }
  .apj-viewer .apj-arrows .apj-icon-btn + .apj-icon-btn::before { background: rgba(246, 248, 250, .3); }
  .apj-viewer-image {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
  }
  .apj-viewer-image img {
    display: block;
    width: auto;
    height: auto;
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  /* Studio */
  .apj-studio {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
  }
  .apj-studio-fields {
    display: block;
    min-width: 0;
    width: 100%;
    padding: 42px var(--pj-sheet-gutter) 60px;
    border: 0;
  }
  .apj-studio-fields:disabled { pointer-events: none; }
  .apj-studio-section + .apj-studio-section { margin-top: 52px; }
  .apj-studio-heading {
    display: flex;
    align-items: center;
    gap: 15px;
    margin-bottom: 24px;
  }
  .apj-studio-heading > .apj-mono {
    color: var(--pj-rust);
    font-size: 12px;
    letter-spacing: .055em;
  }
  .apj-studio-heading h3 { font-size: 24px; letter-spacing: .075em; line-height: 1.5; }
  .apj-studio-heading .apj-rule { margin-left: 7px; }
  .apj-field, .apj-upload-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .apj-studio-section > :where(.apj-field, .apj-field-pair, .apj-upload-group, .apj-featured)
    + :where(.apj-field, .apj-field-pair, .apj-upload-group, .apj-featured) {
    margin-top: 21px;
  }
  .apj-field-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  .apj-field > span:first-child, .apj-field-heading {
    display: inline-flex;
    align-items: baseline;
    gap: 10px;
    color: var(--pj-mid);
    font-size: 13px;
    letter-spacing: .05em;
  }
  .apj-field-heading > .apj-mono, .apj-required {
    color: var(--pj-rust);
    font-size: 11px;
  }
  .apj-field-note {
    color: var(--pj-muted);
    font-size: 12px;
    font-weight: 400;
    line-height: 1.75;
    letter-spacing: .025em;
  }
  .apj-control {
    display: block;
    width: 100%;
    min-width: 0;
    min-height: 45px;
    margin: 0;
    padding: 10px 13px;
    border: 1px solid rgba(24, 46, 59, .2);
    border-radius: 0;
    background: var(--pj-sheet);
    color: var(--pj-ink);
    font-family: var(--pj-sans);
    font-size: 15px;
    font-weight: 400;
    line-height: 1.65;
    letter-spacing: .015em;
  }
  .apj-control.apj-mono { font-family: var(--pj-mono); font-size: 14px; }
  .apj-control.apj-title-input {
    min-height: 56px;
    font-family: var(--pj-serif);
    font-size: 22px;
    letter-spacing: .055em;
  }
  .apj-control::placeholder { color: #6e8491; opacity: 1; }
  .apj[data-pj-motion="on"] .apj-control { transition: border-color .23s ease; }
  .apj-control:focus { border-color: var(--pj-mid); }
  .apj-control:focus-visible { outline: 1px solid var(--pj-mid); outline-offset: 1px; }
  .apj textarea.apj-control { resize: vertical; line-height: 1.9; }
  .apj select.apj-control { cursor: pointer; }
  .apj-featured {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px 10px;
    min-height: 32px;
    color: var(--pj-mid);
    font-size: 14px;
    cursor: pointer;
  }
  .apj-featured input {
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--pj-ink);
    cursor: pointer;
  }
  .apj-upload-group { gap: 12px; }
  .apj-cover-preview {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    min-width: 0;
  }
  .apj-cover-preview img {
    display: block;
    width: 100%;
    max-height: 285px;
    object-fit: contain;
    background: #e7eff3;
  }
  .apj-cover-preview .apj-text-btn { min-height: 32px; font-size: 12px; }
  .apj-upload-plates { display: flex; flex-wrap: wrap; gap: 10px; }
  .apj-upload-plate {
    position: relative;
    width: 108px;
    max-width: 100%;
    height: 78px;
    overflow: hidden;
    border: 1px solid var(--pj-rule);
    background: #e7eff3;
  }
  .apj-upload-plate img { width: 100%; height: 100%; object-fit: cover; }
  .apj-upload-plate .apj-mono, .apj-upload-plate .apj-btn {
    position: absolute;
    background: rgba(252, 253, 254, .94);
    color: var(--pj-mid);
  }
  .apj-upload-plate .apj-mono { bottom: 0; left: 0; padding: 2px 6px; font-size: 10px; }
  .apj-upload-plate .apj-btn { top: 0; right: 0; width: 30px; height: 30px; }
  .apj-upload-plate .apj-btn:focus-visible { outline-offset: -2px; }
  .apj-editor { min-width: 0; border: 1px solid rgba(24, 46, 59, .2); background: var(--pj-sheet); }
  .apj-editor-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 46px;
    padding: 0 17px;
    border-bottom: 1px solid var(--pj-rule);
  }
  .apj-editor-bar > .apj-mono { color: var(--pj-muted); font-size: 11px; letter-spacing: .125em; }
  .apj-editor-bar > div { display: flex; gap: 23px; }
  .apj-editor-bar .apj-btn {
    position: relative;
    min-height: 45px;
    color: var(--pj-muted);
    font-size: 13px;
    letter-spacing: .06em;
  }
  .apj-editor-bar .apj-btn[aria-pressed="true"] { color: var(--pj-ink); }
  .apj-editor-bar .apj-btn[aria-pressed="true"]::after {
    position: absolute;
    right: 0;
    bottom: -1px;
    left: 0;
    height: 2px;
    background: var(--pj-ink);
    content: "";
  }
  .apj-editor .apj-editor-input {
    min-height: 300px;
    padding: 18px;
    border: 0;
    font-size: 14px;
    line-height: 1.9;
  }
  .apj-editor-input:focus-visible { outline-offset: -1px; }
  .apj-editor-preview { min-height: 300px; padding: 22px; }
  .apj-editor-preview .apj-prose { font-size: 15px; }
  .apj-studio-actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: flex-end;
    gap: 30px;
    min-height: 82px;
    padding: 14px var(--pj-sheet-gutter) max(14px, env(safe-area-inset-bottom, 0px));
    border-top: 1px solid var(--pj-rule);
    background: var(--pj-sheet);
  }

  @media (hover: hover) {
    .apj-add:not(:disabled):hover { border-color: var(--pj-ink); background: var(--pj-sheet); }
    .apj-filter:hover, .apj-switch:hover, .apj-icon-btn:not(:disabled):hover,
    .apj-text-btn:not(:disabled):hover { color: var(--pj-ink); }
    .apj-primary:not(:disabled):hover { background: var(--pj-mid); border-color: var(--pj-mid); }
    .apj-link:hover, .apj-admin .apj-delete:not(:disabled):hover,
    .apj-upload-plate .apj-btn:hover { color: var(--pj-rust); }
    .apj-index-open:hover .apj-index-no, .apj-index-open:hover .apj-index-arrow { color: var(--pj-rust); }
    .apj[data-pj-motion="on"] .apj-art:not(.apj-art-full):hover .apj-cover { transform: scale(1.023); }
    .apj[data-pj-motion="on"] .apj-art:hover .apj-art-hint { opacity: .38; }
    .apj[data-pj-motion="on"] .apj-primary:not(:disabled):hover svg,
    .apj[data-pj-motion="on"] .apj-index-open:hover .apj-index-arrow svg { transform: translateX(4px); }
    .apj[data-pj-motion="on"] .apj-link:hover svg { transform: translate(2px, -2px); }
    .apj[data-pj-motion="on"] .apj-arrows > :first-child:hover svg { transform: translateX(-3px); }
    .apj[data-pj-motion="on"] .apj-arrows > :last-child:hover svg { transform: translateX(3px); }
    .apj-viewer .apj-icon-btn:not(:disabled):hover { color: #fff; background: rgba(252, 253, 254, .08); }
    .apj-prose a:hover { color: var(--pj-rust); text-decoration-color: currentColor; }
  }

  @media (min-width: 1100px) and (max-height: 810px) {
    .apj-page { padding-top: 20px; }
    .apj-masthead h1 { font-size: clamp(64px, 5.8vw, 86px); }
    .apj-masthead > p { margin-top: 11px; }
    .apj-engraving { max-width: 356px; }
    .apj-ribbon { margin-top: 23px; }
    .apj-stage { margin-top: 26px; }
  }

  @media (max-width: 1100px) {
    .apj-stage { grid-template-columns: minmax(0, 1.65fr) minmax(290px, 1fr); gap: 38px; }
    .apj-caption { padding-bottom: 18px; }
    .apj-project-title { margin-top: 20px; }
    .apj-summary { margin-top: 18px; }
    .apj-caption-notes > .apj-actions { margin-top: 25px; }
    .apj-actions { column-gap: 17px; }
    .apj-primary { min-height: 45px; gap: 17px; padding-inline: 18px; }
    .apj-index-open {
      grid-template-columns: 26px 76px minmax(0, 1.35fr) minmax(0, 1fr) 47px 22px;
      gap: 22px;
    }
    .apj-index-tags .apj-tags { font-size: 11px; }
    .apj-index-tags .apj-tags > span + span::before { margin-inline: 7px; }
  }

  @media (max-width: 890px) {
    .apj-stage { grid-template-columns: minmax(0, 1fr); gap: 34px; }
    .apj-stage-visual { width: 100%; }
    .apj-caption {
      display: grid;
      grid-template-columns: minmax(0, .95fr) minmax(0, 1.05fr);
      align-items: start;
      gap: 38px;
      padding: 0;
    }
    .apj-caption-notes > .apj-summary { margin-top: 0; }
    .apj-caption-notes > .apj-tags:first-child { margin-top: 0; }
    .apj-loading .apj-caption { display: block; }
    .apj-project-title { font-size: clamp(34px, 4.8vw, 43px); }
    .apj-catalogue-line { gap: 12px; }
    .apj-index-open {
      grid-template-columns: 24px 72px minmax(0, 1fr) 44px 21px;
      grid-template-areas: "no thumb title year arrow" "no thumb tags year arrow";
      column-gap: 19px;
      row-gap: 8px;
    }
    .apj-index-tags:empty { display: none; }
    .apj-index-name { gap: 3px; }
    .apj-index-name > span + span { font-size: 12px; }
    .apj-admin { margin-left: 14px; }
    .apj-admin .apj-icon-btn { width: 36px; }
    .apj-admin-expanded .apj-icon-btn { width: auto; }
  }

  @media (max-width: 670px) {
    .apj-page { padding-top: 25px; }
    .apj-masthead {
      grid-template-columns: auto minmax(0, 1fr);
      column-gap: 20px;
    }
    .apj-masthead h1 { font-size: clamp(43px, 11.6vw, 64px); letter-spacing: .055em; }
    .apj-masthead > p {
      grid-column: 1 / -1;
      margin-top: 15px;
      font-size: 14px;
      letter-spacing: .035em;
    }
    .apj-engraving {
      grid-row: 1;
      align-self: center;
      width: 100%;
      max-width: 210px;
    }
    .apj-ribbon { margin-top: 22px; }
    .apj-filters { gap: clamp(19px, 4.8vw, 30px); }
    .apj-filter { font-size: 13px; }
    .apj-count { gap: 7px; font-size: 10px; }
    .apj-count > span { font-size: 12px; }
    .apj-stage { gap: 30px; margin-top: 23px; }
    .apj-caption { display: block; }
    .apj-caption-notes > .apj-summary { margin-top: 20px; }
    .apj-caption-notes > .apj-tags:first-child { margin-top: 19px; }
    .apj-caption-notes > .apj-actions { margin-top: 27px; }
    .apj-project-title { margin-top: 19px; font-size: clamp(34px, 7.3vw, 43px); }
    .apj-catalogue-line { gap: 14px; }
    .apj-subtitle { margin-top: 7px; }
    .apj-summary { font-size: 15px; }
    .apj-actions { column-gap: 22px; }
    .apj-switcher { gap: 11px; min-height: 43px; margin-top: 7px; }
    .apj-strip { gap: 24px; }
    .apj-switch { gap: 8px; }
    .apj-switch-title { max-width: 10em; }
    .apj-switcher .apj-icon-btn { width: 36px; }
    .apj-archive { margin-top: 65px; }
    .apj-archive-heading { margin-bottom: 20px; }
    .apj-index-row { grid-template-columns: minmax(0, 1fr); }
    .apj-index-open { padding: 22px 0; }
    .apj-index-row > .apj-admin {
      justify-self: end;
      margin: -13px -8px 9px 0;
    }
    .apj-index-row > .apj-admin .apj-icon-btn { width: 40px; }
    .apj-reading-meta { gap: 10px 18px; }
    .apj-reading-meta > .apj-tags { flex-basis: 100%; margin-left: 0; }
    .apj-layer { --pj-sheet-gutter: clamp(22px, 5.5vw, 36px); }
    .apj-sheet { border-left: 0; }
    .apj-sheet-header { min-height: 65px; }
    .apj-reading { padding-top: 36px; }
    .apj-reading-heading { margin-bottom: 27px; }
    .apj-reading-lead { margin-top: 30px; }
    .apj-reading > .apj-prose { margin-top: 30px; }
    .apj-prose { font-size: 15px; }
    .apj-gallery { margin-top: 42px; }
    .apj-reading-actions { margin-top: 35px; }
    .apj-studio-fields { padding-top: 31px; }
    .apj-studio-section + .apj-studio-section { margin-top: 42px; }
    .apj-studio-heading { margin-bottom: 20px; }
    .apj-studio-heading h3 { font-size: 22px; }
    .apj-field-pair { gap: 14px; }
    .apj-control, .apj-control.apj-mono, .apj-editor .apj-editor-input { font-size: 16px; }
    .apj-control.apj-title-input { font-size: 21px; }
    .apj-studio-actions { min-height: 74px; }
  }

  @media (max-width: 480px) {
    .apj-btn.apj-add { gap: 5px; min-height: 34px; padding-inline: 10px; font-size: 12px; }
    .apj-add > span { font-size: 16px; }
    .apj-masthead { column-gap: 12px; }
    .apj-masthead > p { font-size: 13px; letter-spacing: .03em; }
    .apj-ribbon { min-height: 46px; gap: 12px; }
    .apj-filter { min-height: 45px; }
    .apj-filters { gap: clamp(15px, 4.5vw, 22px); }
    .apj-stage { margin-top: 20px; gap: 27px; }
    .apj-art-hint { min-height: 27px; padding: 5px 8px; font-size: 10px; gap: 5px; }
    .apj-art-hint svg { width: 13px; height: 13px; }
    .apj-switcher { margin-top: 4px; gap: 8px; }
    .apj-switcher > .apj-arrows { margin-right: -7px; }
    .apj-switcher .apj-icon-btn { width: 33px; }
    .apj-switcher .apj-icon-btn svg { width: 19px; }
    .apj-strip { gap: 18px; }
    .apj-switch { min-height: 43px; font-size: 12px; gap: 6px; }
    .apj-switch > .apj-mono { font-size: 10px; }
    .apj-switch-title { max-width: 9em; }
    .apj-figure-number { font-size: 11px; }
    .apj-status { font-size: 12px; }
    .apj-summary { font-size: 14px; line-height: 2; }
    .apj-tags { font-size: 11px; }
    .apj-tags > span + span::before { margin-inline: 9px; }
    .apj-actions { column-gap: 18px; }
    .apj-primary { gap: 16px; min-height: 46px; padding-inline: 17px; }
    .apj-archive-heading > .apj-mono { font-size: 10px; }
    .apj-index-open {
      grid-template-columns: 19px 52px minmax(0, 1fr) 38px;
      grid-template-areas: "no thumb title year" "no thumb tags arrow";
      align-items: start;
      gap: 7px 12px;
    }
    .apj-index-no { margin-top: 5px; font-size: 11px; }
    .apj-thumbnail { margin-top: 4px; aspect-ratio: 1.3; }
    .apj-index-name > .apj-serif { font-size: 18px; letter-spacing: .035em; }
    .apj-index-name > span + span { font-size: 12px; }
    .apj-index-year { margin-top: 4px; font-size: 12px; }
    .apj-index-arrow { align-self: end; }
    .apj-index-arrow svg { width: 18px; height: 18px; }
    .apj-index-tags .apj-tags { font-size: 10px; gap: 2px 0; }
    .apj-index-tags .apj-tags > span + span::before { margin-inline: 6px; }
    .apj-notice { padding-left: 0; }
    .apj-reading-actions { grid-template-columns: 1fr; gap: 12px; }
    .apj-reading-actions .apj-actions:empty { display: none; }
    .apj-reading-actions .apj-admin { margin-left: 0; }
    .apj-sheet-header > div { gap: 13px; }
    .apj-sheet-header .apj-mono { font-size: 10px; }
    .apj-sheet-label { padding-left: 13px; }
    .apj-upload-plate { width: calc((100% - 20px) / 3); height: 72px; }
    .apj-editor-bar { padding-inline: 14px; }
    .apj-editor-preview { padding: 16px; }
    .apj-editor .apj-editor-input { padding: 14px; }
    .apj-viewer-header, .apj-viewer-footer { min-height: 56px; }
  }

  @media (max-width: 375px) {
    .apj-masthead h1 { font-size: 41px; }
    .apj-masthead > p { letter-spacing: .01em; }
    .apj-filters { gap: 14px; }
    .apj-filter { letter-spacing: .025em; }
    .apj-count { gap: 5px; letter-spacing: .07em; }
    .apj-actions { column-gap: 15px; }
    .apj-primary { padding-inline: 15px; gap: 13px; }
    .apj-index-open { column-gap: 10px; }
    .apj-field-pair { gap: 10px; }
    .apj-field-pair .apj-control { padding-inline: 9px; }
  }

  @media (forced-colors: active) {
    .apj-filter[aria-pressed="true"], .apj-switch[aria-pressed="true"] {
      text-decoration: underline;
      text-underline-offset: 6px;
    }
    .apj-primary, .apj-status > span { border: 1px solid ButtonText; }
  }
`;
