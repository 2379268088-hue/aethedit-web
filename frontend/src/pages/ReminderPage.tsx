import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { motion } from 'motion/react';
import { TopicShell } from '../components/TopicShell';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { remindersApi } from '../lib/api';
import { useMotionPreference } from '../lib/motion';
import { ApiError, type Reminder, type ReminderFields } from '../lib/types';

const CATEGORIES = ['提醒', '原则', '阶段感悟'];
const serif = 'font-[family-name:var(--serif)] [font-optical-sizing:auto]';
const mono = 'font-[family-name:var(--mono)] tabular-nums';
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#994c25]';
const button = `${focus} cursor-pointer disabled:cursor-default disabled:opacity-50`;
const quietButton = `${button} min-h-10 text-[0.8125rem] tracking-[0.07em] text-[#566f7d] enabled:hover:text-[#994c25]`;
const field = 'min-w-0 rounded-none border-0 border-b border-[rgba(24,46,59,0.18)] bg-transparent px-0 text-[#182e3b] placeholder:text-[#566f7d] focus:border-[#994c25] focus:outline-none';
const checkbox = `${focus} size-3.5 shrink-0 cursor-pointer accent-[#994c25] disabled:cursor-default`;
const rule = 'border-b border-[rgba(24,46,59,0.14)]';

type Panel = { kind: 'create' } | { kind: 'edit' | 'delete'; id: string };

type Change =
  | { kind: 'create'; fields: ReminderFields }
  | { kind: 'edit' | 'pin' | 'archive'; id: string; fields: ReminderFields }
  | { kind: 'delete'; id: string };

function impression(enabled: boolean) {
  return {
    initial: enabled ? { opacity: 0, y: 7 } : false,
    animate: { opacity: 1, y: 0 },
    transition: { duration: enabled ? 0.42 : 0, ease: 'easeOut' },
  } as const;
}

function categoryOf(note: Reminder): string {
  return note.category.trim() || '提醒';
}

function dateOf(note: Reminder): string {
  return note.noteDate.trim() ||
    note.createdAt.match(/^\d{4}-\d{2}-\d{2}/)?.[0]?.replace(/-/g, '.') || '';
}

function fieldsOf(note: Reminder): ReminderFields {
  const { category, title, body, noteDate, pinned, archived, sortOrder } = note;
  return { category, title, body, noteDate, pinned, archived, sortOrder };
}

function newFields(category: string): ReminderFields {
  const now = new Date();
  return {
    category: category || '提醒',
    title: '',
    body: '',
    noteDate: `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}`,
    pinned: false,
    archived: false,
    sortOrder: 0,
  };
}

function position(note: Reminder): number {
  return note.archived ? 2 : note.pinned ? 0 : 1;
}

// A small two-ink frontispiece. Each tree is an impression of the same cut.
const firCut = `
  M-.85 0 -.55 -12 -5.3 -9.8 -4 -12 -12.8 -8.7 -8 -12.8 -14 -11
  -8.8 -14.4 -10 -14.7 -4.8 -17 -1 -21 -7 -17.7 -5.8 -19.8
  -11.9 -17.6 -7.5 -21.2 -10.6 -20.6 -4.3 -24.4 -.8 -28
  -6.1 -25 -5 -27 -10 -25.4 -6 -29.2 -7.9 -29 -3.2 -32.4 -.5 -36
  -4 -33.7 -3.3 -35.6 -7.8 -33.9 -3.3 -38.2 -5.7 -37.5 -.6 -43
  -4.8 -41 -3.4 -43.4 -5.4 -43 -.6 -49 -3.5 -47.7 -1.4 -52
  -2.7 -51.3 0 -63 1.7 -53.7 1 -54 3.9 -48.6 1 -49.8 5.4 -43.9
  2.8 -44.6 4.9 -41.7 .6 -44 1.8 -40.5 7 -35.2 4.6 -36 5.6 -34
  .8 -36.8 3.4 -32.8 8.8 -29.1 6 -29.3 9.9 -25.7 5 -27.6
  6.4 -25.2 .7 -28.7 3.1 -24.5 11 -19.8 8.3 -20.3 12.5 -17
  6 -19.4 7.6 -17.3 .8 -21 3.7 -16.8 9.9 -14.2 8.3 -14
  14.3 -10.7 9 -11.6 12.5 -8.7 4.3 -11.4 5.4 -9.2 .7 -12.4 1 0Z
`;

function LakeImpression() {
  const trees = [
    [131, 89, -0.17], [140, 88, 0.27], [147, 87, -0.37], [152, 88, 0.21],
    [161, 85, 0.57], [168, 85, -0.39], [176, 84, -0.82], [183, 85, 0.49],
    [192, 83, 1.13], [201, 84, -0.72], [208, 85, 0.45], [216, 87, -0.58],
    [222, 88, 0.31], [230, 89, -0.19],
  ] as const;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 256 120"
      className="col-start-2 row-start-1 block w-full self-center text-[#354f5d] sm:row-span-2"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="70" cy="43" r="7.6" fill="#994c25" opacity=".91" />
      <path
        fill="currentColor"
        opacity=".085"
        d="M5 80 19 76 31 69 37 70 48 64 58 68 69 66 82 71 91 68 99 62 106 63 121 54 129 55 138 50 151 58 164 62 175 70 190 66 212 74 223 73 249 83H5Z"
      />
      <g stroke="currentColor" strokeWidth=".8">
        <path opacity=".48" d="M4 80 19 76 31 69 37 70 48 64 58 68 69 66 82 71 91 68 99 62 106 63 121 54 129 55 138 50 151 58 164 62 175 70 190 66 212 74 223 73 249 83" />
        <path opacity=".29" d="m18 79 15-7-4 4 14-6-4 4 11-7 6 3m39 1 14-6 7-5-3 5 12-8-4 5 15-9-5 8 8-5 11 6m-20 1 7-3 8 4 10 2" />
        <path opacity=".42" d="M15 82q16-2 28-7l10 1 10-3 14 4 19-2 9-4 9 2 11-4 10 1 10-4 17 4 18 2 15 8 30 1" />
        <path opacity=".44" d="M5 83h125m-103 2h28m5 0h19m11 1h29m-103 3h23m-6 5h35m-47 4h15m51-7h29m-17 5h34M3 91h8m32 10h14m-7 4h31m-12 5h15m10-6h23m4-3h10" />
      </g>
      <g stroke="#994c25" strokeWidth=".85" opacity=".68">
        <path d="M64 85h12m-9 3h6m-12 3h10m3 0h4m-12 4h8m-5 4h3" />
      </g>
      <g fill="currentColor">
        {trees.map(([x, y, scale]) => (
          <path
            key={x}
            d={firCut}
            transform={`translate(${x} ${y}) scale(${scale} ${Math.abs(scale)})`}
            opacity={Math.abs(scale) > 0.6 ? 0.94 : 0.72}
          />
        ))}
        <path d="M111 91q12-1 19-4l8 1 12-4 8 1 12-4 6 1 8-3 14 2 10 3 6-1 12 4 8 1 12 3-35 1-23-1-18 1-27-1Z" />
      </g>
      <path stroke="#f6f8fa" strokeWidth=".9" d="m139 89 17-3 6 1 10-3m4 0 10-2 9 1m-21 5 12-1 6 1m12-2 8 1 8 2" />
      <g stroke="currentColor" strokeWidth=".8">
        <path opacity=".79" d="M104 92h140m-117 3h51m5 0h44m-79 3h14m6 0h34m7 0h10m-75 3h8m7 0h22m5 0h19m6 0h6" />
        <path opacity=".47" d="M157 104h14m4 0h23m4 0h8m-39 3h13m4 0h16m-28 3h5m5 1h10m-9 3h6m-75-7h16m91-10h21m-9 3h6" />
      </g>
    </svg>
  );
}

function PinMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-4 shrink-0 rotate-[32deg]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 3h8m-7 0 .6 6.5L4.5 13h11l-3.1-3.5L13 3M10 13v5" />
    </svg>
  );
}

function NoteLeaf({ note, children }: { note: Reminder; children: ReactNode }) {
  const category = categoryOf(note);
  const title = note.title.trim();
  const date = dateOf(note);
  const spotlight = note.pinned && !note.archived;
  const dateLine = date && (
    <span className={`${mono} text-[0.71875rem] leading-5 tracking-[0.075em] text-[#566f7d]`}>
      {date}
    </span>
  );

  const prose = (
    <div className={`${serif} [line-break:strict] [overflow-wrap:anywhere]`}>
      {title && title !== category && (
        <h2 className="mb-2.5 text-[1.1875rem] leading-[1.72] font-semibold tracking-[0.065em]">
          {title}
        </h2>
      )}
      <p className={`whitespace-pre-wrap ${
        spotlight
          ? 'text-[clamp(1.25rem,2.55vw,1.525rem)] leading-[1.95] tracking-[0.045em]'
          : 'text-[1.12rem] leading-[1.98] tracking-[0.025em]'
      }`}>
        {note.body}
      </p>
    </div>
  );

  if (spotlight) {
    return (
      <div className="my-10 border-l-2 border-[#994c25] pl-5 sm:my-14 sm:pr-3 sm:pl-9">
        <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[0.8125rem] tracking-[0.18em] text-[#994c25]">
          <span className="inline-flex items-center gap-2"><PinMark />置顶</span>
          <span aria-hidden="true" className="h-px w-5 bg-[#994c25]/40" />
          <span>{category}</span>
        </div>
        {prose}
        {(date || children) && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 sm:mt-6">
            {children}
            {date && (
              <div className="ml-auto flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className="h-px w-7 shrink-0 bg-[#354f5d]/35" />
                {dateLine}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-y-4 py-8 sm:flex-row sm:py-10">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 sm:w-36 sm:shrink-0 sm:flex-col sm:items-start sm:gap-y-2 sm:pt-1.5 sm:pr-6">
        <span className="max-w-full text-[0.84375rem] leading-6 font-medium tracking-[0.18em] text-[#994c25]">
          {category}
        </span>
        {dateLine}
        {note.archived && (
          <span className="inline-flex items-center gap-1.5 text-[0.71875rem] tracking-[0.1em] text-[#566f7d]">
            {note.pinned && <PinMark />}
            {note.pinned ? '置顶 · 已归档' : '已归档'}
          </span>
        )}
      </div>
      <div className={`min-w-0 flex-1 ${note.archived ? 'text-[#354f5d]' : ''}`}>
        {prose}
        {children && <div className="mt-2 -mb-3 flex justify-end">{children}</div>}
      </div>
    </div>
  );
}

interface EditorProps {
  initial: ReminderFields;
  editing: boolean;
  busy: boolean;
  animated: boolean;
  onCancel: () => void;
  onSave: (fields: ReminderFields) => void;
}

function NoteEditor({ initial, editing, busy, animated, onCancel, onSave }: EditorProps) {
  const { showToast } = useToast();
  const [draft, setDraft] = useState(initial);
  const [custom, setCustom] = useState(!CATEGORIES.includes(initial.category));
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const categoryRef = useRef<HTMLInputElement>(null);
  const headingId = useId();

  useEffect(() => {
    const body = bodyRef.current;
    if (!body || busy) return;
    body.focus({ preventScroll: true });
    body.form?.scrollIntoView?.({ block: 'nearest' });
  }, [busy]);

  function revise(patch: Partial<ReminderFields>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  return (
    <motion.form
      {...impression(animated)}
      aria-labelledby={headingId}
      aria-busy={busy}
      noValidate
      className="my-6 scroll-mt-24 border-y border-[rgba(24,46,59,0.13)] bg-[#fcfdfe] px-4 py-6 sm:my-8 sm:px-8 sm:py-8"
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.key !== 'Enter') return;
        if (event.metaKey || event.ctrlKey) {
          event.preventDefault();
          if (!busy && !event.repeat) event.currentTarget.requestSubmit();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        if (!draft.category.trim()) {
          showToast('请选择分类，或写下自定义分类。', 'error');
          categoryRef.current?.focus();
          return;
        }
        if (!draft.body.trim()) {
          showToast('请先写下正文。', 'error');
          bodyRef.current?.focus();
          return;
        }
        onSave({
          ...draft,
          category: draft.category.trim(),
          title: draft.title.trim(),
          body: draft.body.trimEnd(),
          noteDate: draft.noteDate.trim(),
        });
      }}
    >
      <fieldset disabled={busy} className="min-w-0 border-0 p-0">
        <div className="mb-6 flex items-baseline justify-between gap-3">
          <h2 id={headingId} className={`${serif} text-xl font-semibold tracking-[0.12em]`}>
            {editing ? '编辑手记' : '记下一条'}
          </h2>
          <span className={`${mono} hidden text-[0.6875rem] tracking-[0.06em] text-[#566f7d] sm:inline`}>
            ⌘ / Ctrl + Enter
          </span>
        </div>

        <div role="group" aria-label="手记分类" className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((category) => {
            const selected = !custom && draft.category === category;
            return (
              <button
                type="button"
                key={category}
                aria-pressed={selected}
                className={`${button} min-h-9 rounded-full border px-3 text-[0.8125rem] tracking-[0.065em] ${
                  selected
                    ? 'border-[#994c25]/45 bg-[#994c25]/[0.045] text-[#994c25]'
                    : 'border-[#182e3b]/15 text-[#354f5d] enabled:hover:border-[#994c25]/45'
                }`}
                onClick={() => {
                  setCustom(false);
                  revise({ category });
                }}
              >
                {category}
              </button>
            );
          })}
          <input
            ref={categoryRef}
            type="text"
            aria-label="自定义分类"
            placeholder="自定义分类"
            required={custom}
            value={custom ? draft.category : ''}
            onChange={(event) => {
              setCustom(true);
              revise({ category: event.currentTarget.value });
            }}
            className={`${field} min-h-10 min-w-28 flex-1 basis-32 text-base sm:ml-3 sm:max-w-44 sm:text-sm`}
          />
        </div>

        <input
          type="text"
          aria-label="短标题（选填）"
          placeholder="短标题（选填）"
          value={draft.title}
          onChange={(event) => revise({ title: event.currentTarget.value })}
          className={`${field} ${serif} mt-5 block w-full py-3 text-[1.0625rem] font-medium tracking-[0.055em]`}
        />
        <textarea
          ref={bodyRef}
          aria-label="正文"
          placeholder="写下想留给自己的话……"
          required
          rows={4}
          value={draft.body}
          onChange={(event) => revise({ body: event.currentTarget.value })}
          className={`${field} ${serif} block max-h-[55vh] min-h-36 w-full resize-y py-4 text-[1.12rem] leading-[1.98] tracking-[0.025em] [field-sizing:content]`}
        />

        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-4">
          <label className="inline-flex items-center gap-3 text-[0.8125rem] tracking-[0.07em] text-[#354f5d]">
            日期<span className="sr-only">（选填）</span>
            <input
              type="text"
              placeholder="YYYY.MM"
              value={draft.noteDate}
              onChange={(event) => revise({ noteDate: event.currentTarget.value })}
              className={`${field} ${mono} min-h-10 w-28 text-base tracking-[0.045em] sm:text-sm`}
            />
          </label>
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-[0.8125rem] tracking-[0.07em] text-[#354f5d]">
            <input
              type="checkbox"
              className={checkbox}
              checked={draft.pinned}
              onChange={(event) => revise({ pinned: event.currentTarget.checked })}
            />
            置顶
          </label>
          <div className="ml-auto flex items-center gap-5">
            <button type="button" className={quietButton} onClick={onCancel}>取消</button>
            <button
              type="submit"
              aria-keyshortcuts="Meta+Enter Control+Enter"
              className={`${button} min-h-11 bg-[#182e3b] px-6 text-sm tracking-[0.16em] text-[#fcfdfe] enabled:hover:bg-[#354f5d]`}
            >
              {busy ? (editing ? '保存中…' : '收录中…') : (editing ? '保存' : '收录')}
            </button>
          </div>
        </div>
      </fieldset>
    </motion.form>
  );
}

function ReadingSkeleton({ animated }: { animated: boolean }) {
  return (
    <div role="status" className={animated ? 'animate-pulse' : ''}>
      <span className="sr-only">正在读取手记…</span>
      {['w-5/6', 'w-2/3', 'w-1/2'].map((width) => (
        <div key={width} aria-hidden="true" className={`${rule} flex flex-col gap-y-6 py-10 sm:flex-row`}>
          <div className="flex gap-4 sm:w-36 sm:flex-col">
            <span className="h-2 w-10 bg-[#994c25]/10" />
            <span className="h-1.5 w-16 bg-[#182e3b]/[0.07]" />
          </div>
          <div className="flex flex-1 flex-col gap-5">
            <span className="h-2.5 w-full bg-[#182e3b]/[0.075]" />
            <span className={`h-2.5 bg-[#182e3b]/[0.075] ${width}`} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ReminderPage() {
  const { authenticated, refresh } = useAuth();
  const { showToast } = useToast();
  const [preference] = useMotionPreference();
  const animated = preference === 'on';
  const bookId = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const writing = useRef<Change | null>(null);

  const [notes, setNotes] = useState<Reminder[]>([]);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stale = false;
    setPhase('loading');
    setNotes([]);
    setPanel(null);
    setFilter('');
    setShowArchived(false);
    setBusy(false);

    async function readBook() {
      // Read the complete index so custom categories and pins span every page.
      const collection = new Map<string, Reminder>();
      for (let page = 1; !stale; page += 1) {
        const { items, pagination } = await remindersApi.list({
          page,
          pageSize: 50,
          includeArchived: authenticated || undefined,
        });
        if (stale) return;
        for (const note of items) {
          if (authenticated || !note.archived) collection.set(note.id, note);
        }
        if (!items.length || page >= pagination.totalPages) break;
      }
      if (!stale) {
        setNotes(Array.from(collection.values()));
        setPhase('ready');
      }
    }

    void readBook().catch(() => {
      if (!stale) setPhase('error');
    });

    return () => {
      stale = true;
      writing.current = null;
    };
  }, [authenticated, attempt]);

  const includeArchived = authenticated && showArchived;
  const available = notes.filter((note) => !note.archived || includeArchived);
  const categories = Array.from(new Set([...CATEGORIES, ...available.map(categoryOf)]));
  const selected = categories.includes(filter) ? filter : '';
  const visible = available
    .filter((note) => !selected || categoryOf(note) === selected)
    .sort((a, b) => position(a) - position(b));
  const creating = authenticated && panel?.kind === 'create';
  const locked = busy || panel !== null || phase !== 'ready';

  const returnFocus = useCallback((id?: string, action?: Change['kind']) => {
    window.requestAnimationFrame(() => {
      const row = id ? document.getElementById(`${bookId}-note-${id}`) : null;
      const tool = action && row?.querySelector<HTMLButtonElement>(`[data-tool="${action}"]`);
      (tool || row || addRef.current)?.focus();
    });
  }, [bookId]);

  const cancel = useCallback(() => {
    if (!panel || writing.current) return;
    setPanel(null);
    if (panel.kind === 'create') returnFocus();
    else returnFocus(panel.id, panel.kind);
  }, [panel, returnFocus]);

  useEffect(() => {
    if (!panel) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      cancel();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [panel, cancel]);

  async function commit(change: Change) {
    if (!authenticated || phase !== 'ready' || writing.current) return;
    writing.current = change;
    setBusy(true);

    const index = change.kind === 'create' ? -1 : visible.findIndex((note) => note.id === change.id);
    let focusId = visible[index + 1]?.id ?? visible[index - 1]?.id;
    let focusTool: Change['kind'] | undefined;

    try {
      if (change.kind === 'delete') {
        await remindersApi.remove(change.id);
        if (writing.current !== change) return;
        setNotes((current) => current.filter((note) => note.id !== change.id));
        showToast('已删除这条手记。', 'success');
      } else {
        const saved = change.kind === 'create'
          ? await remindersApi.create(change.fields)
          : await remindersApi.update(change.id, change.fields);
        if (writing.current !== change) return;

        setNotes((current) => change.kind === 'create'
          ? [saved, ...current]
          : current.map((note) => note.id === saved.id ? saved : note));

        if (change.kind === 'create' || change.kind === 'edit') {
          setFilter(selected ? categoryOf(saved) : '');
        }
        if (!saved.archived || includeArchived) {
          focusId = saved.id;
          if (change.kind === 'pin' || change.kind === 'archive') focusTool = change.kind;
        }

        const messages = {
          create: '已收录这条手记。',
          edit: '已保存修改。',
          pin: saved.pinned ? '已置顶。' : '已取消置顶。',
          archive: saved.archived ? '已归档。' : '已恢复。',
        };
        showToast(messages[change.kind], 'success');
      }

      setPanel(null);
      returnFocus(focusId, focusTool);
    } catch (error) {
      if (writing.current !== change) return;
      showToast(error instanceof Error && error.message ? error.message : '操作未完成，请稍后重试。', 'error');
      if (error instanceof ApiError && error.status === 401) void refresh();
    } finally {
      if (writing.current === change) {
        writing.current = null;
        setBusy(false);
      }
    }
  }

  function editor(note?: Reminder) {
    return (
      <NoteEditor
        initial={note ? fieldsOf(note) : newFields(selected)}
        editing={Boolean(note)}
        busy={busy}
        animated={animated}
        onCancel={cancel}
        onSave={(fields) => {
          void commit(note ? { kind: 'edit', id: note.id, fields } : { kind: 'create', fields });
        }}
      />
    );
  }

  function tools(note: Reminder) {
    if (!authenticated) return null;
    const { id } = note;

    if (panel?.kind === 'delete' && panel.id === id) {
      return (
        <div role="group" aria-label="确认删除手记" className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
          <span role="alert" className="text-[0.8125rem] tracking-[0.03em] text-[#994c25]">
            删除后无法恢复。
          </span>
          <button
            type="button"
            disabled={busy}
            className={`${button} min-h-10 text-[0.8125rem] font-medium tracking-[0.06em] text-[#994c25] underline decoration-[#994c25]/40 underline-offset-4`}
            onClick={() => void commit({ kind: 'delete', id })}
          >
            {busy ? '删除中…' : '确认删除'}
          </button>
          <button type="button" autoFocus disabled={busy} className={quietButton} onClick={cancel}>
            取消
          </button>
        </div>
      );
    }

    return (
      <div
        role="group"
        aria-label="管理此条手记"
        className={`flex flex-wrap items-center gap-x-4 gap-y-0.5 sm:gap-x-5
          [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100
          ${animated ? 'transition-opacity duration-200' : ''}`}
      >
        <button
          type="button"
          data-tool="pin"
          disabled={locked}
          className={quietButton}
          onClick={() => void commit({ kind: 'pin', id, fields: { ...fieldsOf(note), pinned: !note.pinned } })}
        >
          {note.pinned ? '取消置顶' : '置顶'}
        </button>
        <button
          type="button"
          data-tool="edit"
          disabled={locked}
          className={quietButton}
          onClick={() => setPanel({ kind: 'edit', id })}
        >
          编辑
        </button>
        <button
          type="button"
          data-tool="archive"
          disabled={locked}
          className={quietButton}
          onClick={() => void commit({ kind: 'archive', id, fields: { ...fieldsOf(note), archived: !note.archived } })}
        >
          {note.archived ? '恢复' : '归档'}
        </button>
        <button
          type="button"
          data-tool="delete"
          disabled={locked}
          className={quietButton}
          onClick={() => setPanel({ kind: 'delete', id })}
        >
          删除
        </button>
      </div>
    );
  }

  return (
    <TopicShell
      topic="reminder"
      indexLabel="04"
      enLabel="NOTES TO SELF"
      actionSlot={authenticated ? (
        <button
          ref={addRef}
          type="button"
          aria-expanded={creating}
          aria-controls={creating ? `${bookId}-composer` : undefined}
          disabled={busy || phase !== 'ready' || (panel !== null && !creating)}
          className={`${button} inline-flex min-h-10 items-center whitespace-nowrap text-[0.8125rem] tracking-[0.055em] text-[#994c25] enabled:hover:text-[#182e3b] ${animated ? 'transition-colors duration-200' : ''}`}
          onClick={() => creating ? cancel() : setPanel({ kind: 'create' })}
        >
          + 记下一条
        </button>
      ) : null}
    >
      <div
        lang="zh-CN"
        className={`mx-auto w-full max-w-3xl pt-[clamp(2.5rem,6.2vw,5.75rem)] pb-[clamp(5rem,11vw,10rem)] font-[family-name:var(--sans)] text-[#182e3b] antialiased [--accent:#994c25] [overflow-wrap:anywhere]
          ${animated ? '[&_button]:transition-colors [&_input]:transition-colors [&_textarea]:transition-colors' : ''}`}
      >
        <motion.header
          {...impression(animated)}
          className="grid grid-cols-[minmax(0,1fr)_30%] items-end gap-y-4 sm:grid-cols-[minmax(0,1fr)_31%] sm:gap-y-5"
        >
          <h1 className={`${serif} -ml-[0.045em] text-[clamp(2.375rem,10.5vw,4.5rem)] leading-[1.17] font-medium tracking-[0.085em] whitespace-nowrap`}>
            写给自己<span className="text-[var(--accent)]">。</span>
          </h1>
          <LakeImpression />
          <p
            lang="en"
            className={`${mono} col-span-2 text-[clamp(0.575rem,2.7vw,0.6875rem)] leading-relaxed tracking-[0.105em] text-[#566f7d] sm:col-span-1 sm:tracking-[0.15em]`}
          >
            NOTES TO SELF · PRINCIPLES &amp; REFLECTIONS
          </p>
        </motion.header>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-x-5 border-b border-[rgba(24,46,59,0.13)] sm:mt-14">
          <div role="group" aria-label="按分类筛选" className="flex min-w-0 flex-wrap items-center gap-x-5 sm:gap-x-8">
            {['', ...categories].map((category) => {
              const active = selected === category;
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={active}
                  aria-controls={`${bookId}-entries`}
                  disabled={locked}
                  onClick={() => setFilter(category)}
                  className={`${focus} relative min-h-12 max-w-full cursor-pointer py-3 text-left text-[0.875rem] tracking-[0.085em] disabled:cursor-default sm:min-h-14 ${
                    active ? 'font-medium text-[#994c25]' : 'text-[#354f5d] enabled:hover:text-[#994c25]'
                  }`}
                >
                  {category || '全部'}
                  {active && (
                    <motion.span
                      aria-hidden="true"
                      layoutId={animated ? `${bookId}-index-mark` : undefined}
                      transition={{ duration: animated ? 0.28 : 0, ease: 'easeOut' }}
                      className="absolute right-0 -bottom-px left-0 h-[2px] bg-[#994c25]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {authenticated && (
            <label className="ml-auto inline-flex min-h-12 cursor-pointer items-center gap-2.5 text-[0.8125rem] tracking-[0.055em] text-[#566f7d]">
              <input
                type="checkbox"
                checked={showArchived}
                disabled={locked}
                className={checkbox}
                onChange={(event) => setShowArchived(event.currentTarget.checked)}
              />
              显示已归档
            </label>
          )}
          <span
            role="status"
            aria-atomic="true"
            className={authenticated ? 'sr-only' : 'ml-auto inline-flex items-baseline gap-1.5 text-xs text-[#566f7d]'}
          >
            {phase === 'ready' && (
              <>
                <span className="sr-only">当前分类共</span>
                <span className={`${mono} tracking-[0.08em]`}>{String(visible.length).padStart(2, '0')}</span>
                则
              </>
            )}
          </span>
        </div>

        {creating && <div id={`${bookId}-composer`}>{editor()}</div>}

        <section
          id={`${bookId}-entries`}
          aria-label={selected ? `${selected}手记` : '全部手记'}
          aria-busy={phase === 'loading' || busy}
        >
          {phase === 'loading' && <ReadingSkeleton animated={animated} />}

          {phase === 'error' && (
            <div role="alert" className={`${rule} py-16 text-center sm:py-24`}>
              <p className={`${serif} text-lg tracking-[0.1em] text-[#354f5d]`}>手记暂时无法读取。</p>
              <button
                type="button"
                className={`${quietButton} mt-4 underline decoration-[#566f7d]/40 underline-offset-4`}
                onClick={() => setAttempt((current) => current + 1)}
              >
                重新读取
              </button>
            </div>
          )}

          {phase === 'ready' && !visible.length && !creating && (
            <motion.div {...impression(animated)} className={`${rule} py-16 text-center sm:py-24`}>
              <div aria-hidden="true" className="mb-6 flex items-center justify-center gap-3">
                <span className="h-px w-8 bg-[#182e3b]/15" />
                <span className="size-1.5 rotate-45 bg-[#994c25]" />
                <span className="h-px w-8 bg-[#182e3b]/15" />
              </div>
              <p className={`${serif} text-[1.125rem] leading-loose tracking-[0.12em] text-[#354f5d]`}>
                {selected ? `「${selected}」下还没有手记。` : '这一页，暂且留白。'}
              </p>
              {selected && (
                <button type="button" className={`${quietButton} mt-3`} onClick={() => setFilter('')}>
                  查看全部
                </button>
              )}
            </motion.div>
          )}

          {phase === 'ready' && visible.map((note) => (
            <motion.article
              {...impression(animated)}
              key={note.id}
              id={`${bookId}-note-${note.id}`}
              tabIndex={-1}
              aria-label={[categoryOf(note), note.title.trim(), dateOf(note)].filter(Boolean).join(' · ')}
              className={`group flow-root min-w-0 scroll-mt-24 ${rule} ${focus}`}
            >
              {authenticated && panel?.kind === 'edit' && panel.id === note.id
                ? editor(note)
                : <NoteLeaf note={note}>{tools(note)}</NoteLeaf>}
            </motion.article>
          ))}
        </section>
      </div>
    </TopicShell>
  );
}

export default ReminderPage;
