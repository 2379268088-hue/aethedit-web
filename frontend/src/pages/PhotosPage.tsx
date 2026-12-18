import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { motion } from 'motion/react';
import { InteractiveCanvas } from '../components/InteractiveCanvas';
import { TopicShell } from '../components/TopicShell';
import { UploadDropzone } from '../components/UploadDropzone';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { photosApi } from '../lib/api';
import { useMotionPreference } from '../lib/motion';
import type { Photo, PhotoFields, UploadResult } from '../lib/types';

const serif = 'font-[family-name:var(--serif)] font-normal [font-optical-sizing:auto]';
const mono = 'font-[family-name:var(--mono)] tabular-nums';
const rule = 'border-[rgba(24,46,59,0.13)]';
const button = 'inline-flex cursor-pointer items-center justify-center gap-2 focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-current disabled:cursor-not-allowed disabled:opacity-40';
const primary = `${button} min-h-11 bg-[#182e3b] px-6 text-sm tracking-[.08em] text-[#fcfdfe] hover:bg-[#354f5d]`;
const input = `w-full min-w-0 rounded-none border-0 border-b ${rule} bg-transparent py-2 text-base leading-6 text-[#182e3b] outline-none placeholder:text-[#566f7d]/65 focus:border-[#994c25] sm:text-sm`;

const paths = {
  plus: 'M12 4v16M4 12h16',
  wall: 'M3 4h10v9H3zM16 4h5v5h-5zM3 16h10v4H3zM16 12h5v8h-5z',
  single: 'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M7 8h10v8H7z',
  expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6m0 6 7-7',
  close: 'M5 5l14 14M19 5 5 19',
  previous: 'M21 12H3m7-7-7 7 7 7',
  next: 'M3 12h18m-7-7 7 7-7 7',
};

function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

function LakeMark() {
  return (
    <svg viewBox="0 0 228 64" fill="none" aria-hidden="true"
      className="hidden w-[clamp(148px,16vw,228px)] text-[#566f7d] sm:block">
      <circle cx="153" cy="15" r="4.2" fill="#994c25" />
      <g stroke="currentColor" strokeWidth=".8" strokeLinecap="round" strokeLinejoin="round">
        <path opacity=".46" d="M27 35l18-4 11 1 17-6 9 1 15-6 12 5 10-1 19 7 16-2 14 4 20 1" />
        <path opacity=".8" d="M6 37h27l18-3 13 1 10-2 18 3 17-1 13 2h23l15-2 11-1 13-5 14 6 20 2" />
        <path opacity=".52" d="M22 40h75m12 0h15m17 0h63M46 44h31m13 0h52m21 0h19M74 48h35m12 0h11m7 0h20M96 52h27" />
        <path stroke="#994c25" opacity=".65" d="M149 41h8m-6 3h4m-3 3h2" />
      </g>
    </svg>
  );
}

const folio = (value: number) => String(value).padStart(2, '0');
const failure = (error: unknown) => error instanceof Error ? error.message : '请求未能完成，请稍后重试。';

function arrive(moving: boolean, distance = 8) {
  return {
    initial: moving ? { opacity: 0, y: distance } : false,
    animate: { opacity: 1, y: 0 },
    transition: { duration: moving ? 0.42 : 0, ease: 'easeOut' },
  } as const;
}

function ratio(photo: PhotoFields) {
  if (!photo.imageUrl && photo.canvasPreset) return 1120 / 684;
  if (photo.width > 0 && photo.height > 0) return photo.width / photo.height;
  return photo.aspectRatio > 0 ? photo.aspectRatio : 3 / 2;
}

// Balance each spread by its original negative, without cropping or changing reading order.
function mountClass(plates: Photo[], photo: Photo, index: number) {
  const companion = plates[index % 2 === 0 ? index + 1 : index - 1];
  const aspect = ratio(photo);
  if (!companion) {
    return aspect < 1 ? 'md:col-span-6 md:col-start-4' : 'md:col-span-10 md:col-start-2';
  }
  const other = ratio(companion);
  const contrast = Math.max(aspect, other) / Math.min(aspect, other);
  const broad = contrast > 1.2 ? aspect > other : index % 4 === 0 || index % 4 === 3;
  if (contrast > 1.8) return broad ? 'md:col-span-8' : 'md:col-span-4';
  return broad ? 'md:col-span-7' : 'md:col-span-5 md:pt-[clamp(2rem,5vw,5.5rem)]';
}

function colophon(photo: PhotoFields) {
  const { camera, lens, focalLength, aperture, shutterSpeed, iso, location, takenAt } = photo;
  const numeric = /^\d+(?:\.\d+)?$/;
  return [
    camera, lens,
    numeric.test(focalLength) ? `${focalLength}mm` : focalLength,
    numeric.test(aperture) ? `f/${aperture}` : aperture,
    /^\d+(?:[/.]\d+)?$/.test(shutterSpeed) ? `${shutterSpeed}s` : shutterSpeed,
    iso && !/^iso/i.test(iso) ? `ISO ${iso}` : iso,
    location, takenAt.replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 '),
  ].map((part) => part.trim()).filter(Boolean).join(' · ');
}

function Artwork({ photo, full = false, lightbox = false, eager = false }: {
  photo: PhotoFields; full?: boolean; lightbox?: boolean; eager?: boolean;
}) {
  const [original, setOriginal] = useState(false);
  const [broken, setBroken] = useState(false);

  if (photo.imageUrl && !broken) {
    const src = full || original ? photo.imageUrl : photo.thumbUrl || photo.imageUrl;
    return (
      <img src={src} alt={photo.title || '摄影作品'} decoding="async"
        loading={eager || full ? 'eager' : 'lazy'}
        width={photo.width || undefined} height={photo.height || undefined}
        className={lightbox ? 'block h-full w-full object-contain' : 'block h-auto w-full object-contain'}
        style={lightbox ? undefined : { aspectRatio: `auto ${ratio(photo)}` }}
        onError={() => src === photo.imageUrl ? setBroken(true) : setOriginal(true)} />
    );
  }

  if (!photo.imageUrl && photo.canvasPreset) {
    return (
      <span className={`relative block w-full ${lightbox ? 'max-w-[163.74cqh]' : ''}`}>
        <InteractiveCanvas preset={photo.canvasPreset} ariaLabel={photo.title || '冬湖取景'} />
        {!lightbox && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 bg-[#fcfdfe]/85 px-2.5 py-1.5 text-[10px] tracking-[.12em] text-[#354f5d] backdrop-blur-sm">
            <Icon name="single" size={13} />冬湖取景
          </span>
        )}
      </span>
    );
  }

  return (
    <span className="flex aspect-[3/2] w-full items-center justify-center gap-3 bg-[#566f7d]/5 text-sm">
      <Icon name="single" />影像暂时无法显示
    </span>
  );
}

function stepKey(event: KeyboardEvent<HTMLElement>, step: (delta: number) => void) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  }
}

function Modal({ label, close, step, children }: {
  label: string; close: () => void; step?: (delta: number) => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} aria-modal="true" aria-label={label}
      className={`fixed inset-0 m-0 h-dvh w-full max-h-none max-w-none overflow-hidden border-0 bg-transparent p-0 font-[family-name:var(--sans)] open:flex backdrop:backdrop-blur-sm ${
        step ? 'text-[#f6f8fa] backdrop:bg-[#0d1d27]/[.96]' : 'text-[#182e3b] backdrop:bg-[#132835]/40'
      }`}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') { event.preventDefault(); close(); }
        else if (step) stepKey(event, step);
      }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      {children}
    </dialog>
  );
}

interface Navigation {
  index: number;
  total: number;
  step: (delta: number) => void;
}

function Pager({ index, total, step, floating = false }: Navigation & { floating?: boolean }) {
  const arrow = `${button} size-10 ${floating ? 'sm:absolute sm:top-1/2 sm:z-10 sm:-translate-y-1/2' : 'hover:text-[#994c25]'}`;
  return (
    <div className="flex items-center gap-1 sm:gap-3" role="group" aria-label="切换作品">
      <button type="button" aria-label="上一幅" disabled={total < 2} onClick={() => step(-1)}
        className={`${arrow} ${floating ? 'sm:left-[2vw]' : ''}`}>
        <Icon name="previous" size={23} />
      </button>
      <span aria-live="polite" aria-atomic="true" className={`${mono} whitespace-nowrap text-xs tracking-[.1em]`}>
        {floating && <span className="mr-4 hidden text-[10px] tracking-[.2em] opacity-60 sm:inline">PLATE</span>}
        {folio(index + 1)} <span className="mx-1 opacity-45">/</span> {folio(total)}
      </span>
      <button type="button" aria-label="下一幅" disabled={total < 2} onClick={() => step(1)}
        className={`${arrow} ${floating ? 'sm:right-[2vw]' : ''}`}>
        <Icon name="next" size={23} />
      </button>
    </div>
  );
}

function Plate({ photo, index, layout, moving, open, tools, pager }: {
  photo: Photo; index: number; layout: string; moving: boolean;
  open: () => void; tools: ReactNode; pager: ReactNode;
}) {
  const single = Boolean(pager);
  const specs = colophon(photo);
  return (
    <figure className={`min-w-0 ${layout}`}>
      <motion.button type="button" aria-label={`放大观看：${photo.title}`} aria-haspopup="dialog"
        onClick={open} whileHover={moving ? { y: -3, boxShadow: '0 10px 24px rgba(24,46,59,.075)' } : {}}
        transition={{ duration: moving ? 0.32 : 0, ease: 'easeOut' }}
        style={single ? { maxWidth: `${ratio(photo) * 66}svh` } : undefined}
        className={`group/plate relative mx-auto block w-full cursor-zoom-in border ${rule} bg-[#fcfdfe] p-[clamp(5px,.65vw,10px)] text-left focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-[#994c25]`}>
        <motion.span key={photo.id} {...arrive(moving, 0)}
          className="relative block after:pointer-events-none after:absolute after:inset-0 after:border after:border-[#182e3b]/10">
          <Artwork photo={photo} full={single} eager={index < 2} />
        </motion.span>
        <span className="pointer-events-none absolute right-4 top-4 grid size-9 place-items-center bg-[#fcfdfe]/90 text-[#182e3b] opacity-0 group-hover/plate:opacity-100 group-focus-visible/plate:opacity-100">
          <Icon name="expand" size={17} />
        </span>
      </motion.button>
      <figcaption className={`min-w-0 [overflow-wrap:anywhere] ${single ? 'lg:pb-6' : 'mt-5 sm:mt-6'}`}>
        {single && (
          <div className={`mb-6 flex items-center justify-between gap-3 border-b ${rule} pb-4`}>
            {pager}
            {photo.series && <span className="text-right text-xs tracking-[.09em] text-[#566f7d]">{photo.series}</span>}
          </div>
        )}
        <div className="flex items-baseline gap-3">
          {!single && (
            <span className={`${mono} inline-flex shrink-0 items-center gap-2 text-[11px] tracking-[.08em] text-[#994c25]`}>
              {folio(index + 1)}<span className="h-px w-4 bg-[#994c25]/45" />
            </span>
          )}
          <h2 className={`${serif} min-w-0 leading-[1.45] tracking-[.075em] ${single ? 'text-[clamp(1.65rem,2.6vw,2.5rem)]' : 'text-[clamp(1.25rem,1.65vw,1.65rem)]'}`}>
            {photo.title}
          </h2>
          {tools}
        </div>
        {photo.caption && (
          <p className={`mt-2.5 whitespace-pre-line text-sm leading-[1.95] tracking-[.035em] text-[#354f5d] ${single ? '' : 'line-clamp-3'}`}>
            {photo.caption}
          </p>
        )}
        {specs && <p className={`${mono} mt-3 text-[11px] leading-[1.9] tracking-[.015em] text-[#566f7d]`}>{specs}</p>}
      </figcaption>
    </figure>
  );
}

function Lightbox({ photo, navigation, moving, tools, close }: {
  photo: Photo; navigation: Navigation; moving: boolean; tools: ReactNode; close: () => void;
}) {
  const specs = colophon(photo);
  return (
    <Modal label="摄影作品 · 大图鉴赏" close={close} step={navigation.step}>
      <motion.figure {...arrive(moving, 0)}
        className="relative grid h-full w-full grid-rows-[auto_minmax(0,1fr)_auto] gap-4 px-4 py-4 sm:gap-7 sm:px-[6.5vw] sm:py-[4vh]">
        <div className="flex items-center justify-between gap-2">
          <Pager {...navigation} floating />
          <div className="flex items-center gap-2 sm:gap-6">
            {tools}
            <button type="button" onClick={close} aria-label="关闭大图" className={`${button} size-10`}>
              <Icon name="close" size={24} />
            </button>
          </div>
        </div>
        <motion.div key={photo.id} {...arrive(moving, 0)}
          className="flex min-h-0 min-w-0 items-center justify-center [container-type:size]">
          <Artwork photo={photo} full lightbox />
        </motion.div>
        <figcaption tabIndex={0} aria-live="polite"
          className="grid max-h-[28dvh] gap-3 overflow-y-auto border-t border-white/15 pt-4 [overflow-wrap:anywhere] focus-visible:outline-1 focus-visible:outline-white/50 sm:grid-cols-[1fr_1fr] sm:gap-12 sm:pt-6">
          <div>
            <h2 className={`${serif} text-[clamp(1.35rem,2vw,2rem)] leading-snug tracking-[.1em]`}>{photo.title}</h2>
            {photo.caption && <p className="mt-2 whitespace-pre-line text-sm leading-7 tracking-wide text-[#d2dfe6]">{photo.caption}</p>}
          </div>
          <div className="self-end sm:text-right">
            {photo.series && <p className="mb-2 text-xs tracking-[.16em] text-[#d2dfe6]">{photo.series}</p>}
            {specs && <p className={`${mono} text-[11px] leading-[2] tracking-[.035em] text-[#b6c9d3] sm:text-xs`}>{specs}</p>}
          </div>
        </figcaption>
      </motion.figure>
    </Modal>
  );
}

interface Draft {
  key: string;
  fields: PhotoFields;
}

function existingDraft({ id, createdAt: _created, updatedAt: _updated, ...fields }: Photo): Draft {
  return { key: id, fields };
}

function uploadDraft(result: UploadResult): Draft {
  return {
    key: result.id,
    fields: {
      title: result.filename.replace(/\.[^.]+$/, '').trim() || '未题名',
      caption: '', series: '', location: '', featured: false, sortOrder: 0,
      imageUrl: result.url, thumbUrl: result.thumbUrl, canvasPreset: null,
      width: result.width, height: result.height, aspectRatio: result.aspectRatio,
      camera: result.exif.camera, lens: result.exif.lens,
      focalLength: result.exif.focalLength, aperture: result.exif.aperture,
      shutterSpeed: result.exif.shutterSpeed, iso: result.exif.iso,
      takenAt: result.exif.takenAt,
    },
  };
}

const exifFields = [
  ['camera', '相机'], ['lens', '镜头'], ['focalLength', '焦距'],
  ['aperture', '光圈'], ['shutterSpeed', '快门'], ['iso', 'ISO'],
] as const;

type TextField = 'title' | 'series' | 'location' | 'takenAt' | typeof exifFields[number][0];

function MetadataForm({ fields, series, change }: {
  fields: PhotoFields; series: string[]; change: (patch: Partial<PhotoFields>) => void;
}) {
  const listId = useId();
  const field = (name: TextField, label: string, placeholder = '') => (
    <label key={name} className="block min-w-0 text-xs tracking-[.06em] text-[#566f7d]">
      {label}{name === 'title' && <span className="ml-1 text-[#994c25]">*</span>}
      <input className={`${input} ${name === 'takenAt' || exifFields.some(([key]) => key === name) ? mono : ''}`}
        name={name} type="text" required={name === 'title'} autoComplete="off"
        list={name === 'series' ? listId : undefined} placeholder={placeholder}
        value={fields[name]} onChange={(event) => change({ [name]: event.target.value })} />
    </label>
  );

  return (
    <div className="mt-6 space-y-6">
      <div className="grid grid-cols-2 gap-5">
        {field('title', '作品标题', '填写标题')}
        {field('series', '系列', '选择或新建系列')}
        <datalist id={listId}>{series.map((item) => <option key={item} value={item} />)}</datalist>
      </div>
      <label className="block text-xs tracking-[.06em] text-[#566f7d]">
        作品说明
        <textarea name="caption" rows={2} className={`${input} block resize-y`}
          value={fields.caption} onChange={(event) => change({ caption: event.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-5">
        {field('location', '拍摄地点')}
        {field('takenAt', '拍摄时间', 'YYYY-MM-DD')}
      </div>
      <div className={`border-t ${rule} pt-5`}>
        <h3 className="mb-5 flex items-baseline gap-3 text-sm tracking-[.08em]">
          拍摄参数<span className={`${mono} text-[10px] tracking-[.18em] text-[#566f7d]`}>EXIF</span>
        </h3>
        <div className="grid grid-cols-2 gap-x-5 gap-y-5">
          {exifFields.map(([name, label]) => field(name, label))}
        </div>
      </div>
      <label className="inline-flex cursor-pointer items-center gap-3 text-sm text-[#354f5d]">
        <input type="checkbox" name="featured" checked={fields.featured} className="size-4 accent-[#994c25]"
          onChange={(event) => change({ featured: event.target.checked })} />
        设为精选作品
      </label>
    </div>
  );
}

function Darkroom({ editing, series, moving, close, commit }: {
  editing: Photo | null; series: string[]; moving: boolean;
  close: () => void; commit: (saved: Photo[]) => void;
}) {
  const [drafts, setDrafts] = useState<Draft[]>(() => editing ? [existingDraft(editing)] : []);
  const [selected, setSelected] = useState('');
  const [saving, setSaving] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState('');
  const current = drafts.find((draft) => draft.key === selected) ?? drafts[0];
  const dismiss = () => { if (!saving) close(); };

  function change(patch: Partial<PhotoFields>) {
    setDrafts((items) => items.map((item) => item.key === current?.key
      ? { ...item, fields: { ...item.fields, ...patch } } : item));
  }

  // Observe the batch before the dropzone clears its input; uploads remain its responsibility.
  function beginBatch(files: FileList | null) {
    if (!files?.length || saving || remaining) return;
    setRemaining(files.length);
    setError('');
  }

  function uploaded(result: UploadResult) {
    const draft = uploadDraft(result);
    setDrafts((items) => items.some((item) => item.key === draft.key) ? items : [...items, draft]);
    setRemaining((count) => Math.max(0, count - 1));
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || remaining || !drafts.length) return;
    const incomplete = drafts.find((draft) => !draft.fields.title.trim());
    if (incomplete) {
      setSelected(incomplete.key);
      setError('请为每一幅作品填写标题。');
      return;
    }
    setSaving(true);
    setError('');
    const saved: Photo[] = [];
    const completed = new Set<string>();
    let firstError = '';

    // A failed plate must not cause already published plates to be submitted twice.
    for (const { key, fields } of drafts) {
      const payload = { ...fields, title: fields.title.trim(), series: fields.series.trim() };
      try {
        const photo = editing
          ? await photosApi.update(editing.id, payload)
          : await photosApi.create(payload);
        saved.push(photo);
        completed.add(key);
      } catch (reason) {
        if (!firstError) firstError = `《${payload.title}》：${failure(reason)}`;
      }
    }

    if (saved.length) commit(saved);
    setSaving(false);
    if (completed.size === drafts.length) {
      close();
    } else {
      setDrafts((items) => items.filter((item) => !completed.has(item.key)));
      setSelected('');
      setError(`${saved.length ? `已发布 ${saved.length} 幅，其余作品已保留。` : ''}${firstError}`);
    }
  }

  return (
    <Modal label={editing ? '编辑摄影作品' : '上传摄影'} close={dismiss}>
      <motion.div initial={moving ? { x: 36, opacity: 0 } : false} animate={{ x: 0, opacity: 1 }}
        transition={{ duration: moving ? 0.32 : 0, ease: 'easeOut' }}
        className="ml-auto h-full w-full max-w-[590px] bg-[#fcfdfe]">
        <form onSubmit={publish} className="flex h-full min-h-0 flex-col">
          <div className={`flex shrink-0 items-center justify-between border-b ${rule} px-6 py-5 sm:px-9 sm:py-7`}>
            <div>
              <p className={`${mono} mb-2 text-[10px] tracking-[.22em] text-[#994c25]`}>DARKROOM</p>
              <h2 className={`${serif} text-2xl tracking-[.1em]`}>{editing ? '编辑作品' : '上传摄影'}</h2>
            </div>
            <button type="button" className={`${button} size-10`} aria-label="关闭摄影暗房" disabled={saving} onClick={dismiss}>
              <Icon name="close" size={23} />
            </button>
          </div>
          <fieldset disabled={saving} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-6 py-6 sm:px-9">
            {!editing && (
              <div className={saving ? 'pointer-events-none' : ''}
                onDropCapture={(event) => beginBatch(event.dataTransfer.files)}
                onChangeCapture={(event) => {
                  if (event.target instanceof HTMLInputElement) beginBatch(event.target.files);
                }}>
                <UploadDropzone category="photo" accept="image/*" multiple compact
                  label="拖入照片，或点击选择" hint="支持批量上传 · 自动读取 EXIF 拍摄信息"
                  onUploaded={uploaded} onError={(reason) => { setRemaining(0); setError(failure(reason)); }} />
              </div>
            )}
            {current && (
              <>
                {!editing && (
                  <div className="mt-6 flex gap-3 overflow-x-auto pb-3" role="group" aria-label="待发布作品">
                    {drafts.map((draft, index) => (
                      <button key={draft.key} type="button" onClick={() => setSelected(draft.key)}
                        aria-pressed={draft.key === current.key} aria-label={`编辑第 ${index + 1} 幅：${draft.fields.title}`}
                        className={`${button} shrink-0 flex-col border-b pb-2 focus-visible:-outline-offset-1 ${
                          draft.key === current.key ? 'border-[#994c25] text-[#994c25]' : 'border-transparent text-[#566f7d]'
                        }`}>
                        <img src={draft.fields.thumbUrl || draft.fields.imageUrl} alt=""
                          className="h-16 w-20 bg-[#f6f8fa] object-contain" />
                        <span className={`${mono} text-[10px]`}>{folio(index + 1)}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex items-center gap-4">
                  {editing && <span className="block w-24 shrink-0"><Artwork photo={current.fields} eager /></span>}
                  <div className={`${mono} text-[11px] leading-6 tracking-[.06em] text-[#566f7d]`}>
                    {current.fields.width > 0 && current.fields.height > 0
                      ? `${current.fields.width} × ${current.fields.height} PX`
                      : current.fields.canvasPreset ? '冬湖取景' : '原始影像'}
                  </div>
                  {!editing && (
                    <button type="button" className={`${button} ml-auto min-h-9 text-xs text-[#994c25]`}
                      onClick={() => setDrafts((items) => items.filter((item) => item.key !== current.key))}>
                      移出此幅
                    </button>
                  )}
                </div>
                <MetadataForm fields={current.fields} series={series} change={change} />
              </>
            )}
          </fieldset>
          <div className={`shrink-0 border-t ${rule} bg-[#fcfdfe] px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-9`}>
            {error && <p role="alert" className="mb-3 text-sm leading-6 text-[#994c25] [overflow-wrap:anywhere]">{error}</p>}
            <div className="flex items-center justify-between gap-4">
              <span aria-live="polite" className={`${mono} text-xs text-[#566f7d]`}>
                {editing ? '01 / 01' : remaining ? `上传中 · ${remaining}` : `${folio(drafts.length)} 幅待发布`}
              </span>
              <button type="submit" disabled={saving || remaining > 0 || !drafts.length} className={primary}>
                {saving ? '正在保存…' : editing ? '保存更改' : '发布至展墙'}
              </button>
            </div>
          </div>
        </form>
      </motion.div>
    </Modal>
  );
}

function DeleteDialog({ photo, moving, close, removed }: {
  photo: Photo; moving: boolean; close: () => void; removed: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      await photosApi.remove(photo.id);
      removed();
    } catch (reason) {
      setError(failure(reason));
      setBusy(false);
    }
  }
  return (
    <Modal label="确认删除摄影作品" close={() => { if (!busy) close(); }}>
      <motion.div {...arrive(moving)} className="m-auto w-[min(420px,calc(100%-40px))] bg-[#fcfdfe] p-7 sm:p-9">
        <h2 className={`${serif} text-2xl tracking-[.08em]`}>删除这幅作品？</h2>
        <p className="mt-4 text-sm leading-7 text-[#354f5d] [overflow-wrap:anywhere]">
          《{photo.title}》将从展墙移除，此操作无法撤销。
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-[#994c25]">{error}</p>}
        <div className={`mt-7 flex justify-end gap-6 border-t ${rule} pt-5`}>
          <button type="button" disabled={busy} className={`${button} min-h-10 text-sm`} onClick={close}>取消</button>
          <button type="button" disabled={busy} onClick={() => void remove()}
            className={`${button} min-h-10 bg-[#994c25] px-5 text-sm text-white`}>
            {busy ? '正在删除…' : '确认删除'}
          </button>
        </div>
      </motion.div>
    </Modal>
  );
}

type AdminAction = { kind: 'create' } | { kind: 'edit' | 'delete'; photo: Photo };

export function PhotosPage() {
  const { authenticated } = useAuth();
  const { showToast } = useToast();
  const [preference] = useMotionPreference();
  const moving = preference === 'on';
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState('');
  const [view, setView] = useState<'wall' | 'single'>('wall');
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const [action, setAction] = useState<AdminAction | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        const collection = new Map<string, Photo>();
        for (let page = 1; active; page += 1) {
          const { items, pagination } = await photosApi.list({ page, pageSize: 50 });
          if (!active) return;
          for (const photo of items) collection.set(photo.id, photo);
          if (!items.length || page >= pagination.totalPages) break;
        }
        if (active) setPhotos(Array.from(collection.values()));
      } catch (reason) {
        if (active) setLoadError(failure(reason));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    if (!authenticated) setAction(null);
  }, [authenticated]);

  const series = Array.from(new Set(photos.map((photo) => photo.series.trim()).filter(Boolean)));
  const activeSeries = series.includes(filter) ? filter : '';
  const plates = activeSeries ? photos.filter((photo) => photo.series.trim() === activeSeries) : photos;
  const index = Math.max(0, plates.findIndex((photo) => photo.id === currentId));
  const current = plates[index];
  const single = view === 'single';
  const visible = single && current ? [current] : plates;
  const modalOpen = Boolean((zoom && current) || (authenticated && action));

  useLayoutEffect(() => {
    if (!modalOpen) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = previous; };
  }, [modalOpen]);

  function step(delta: number) {
    if (plates.length < 2) return;
    setCurrentId(plates[(index + delta + plates.length) % plates.length]?.id ?? null);
  }

  const navigation = { index, total: plates.length, step };

  function tools(photo: Photo) {
    return authenticated ? (
      <span className="ml-auto inline-flex shrink-0 items-center gap-4 text-xs tracking-[.05em]">
        <button type="button" aria-label={`编辑《${photo.title}》`} aria-haspopup="dialog"
          className={`${button} min-h-9 opacity-75 hover:underline hover:opacity-100`}
          onClick={() => setAction({ kind: 'edit', photo })}>编辑</button>
        <button type="button" aria-label={`删除《${photo.title}》`} aria-haspopup="dialog"
          className={`${button} min-h-9 opacity-75 hover:underline hover:opacity-100`}
          onClick={() => setAction({ kind: 'delete', photo })}>删除</button>
      </span>
    ) : null;
  }

  function commit(saved: Photo[]) {
    const first = saved[0];
    if (!first) return;
    if (action?.kind === 'edit') {
      setPhotos((items) => items.map((photo) => photo.id === first.id ? first : photo));
      if (activeSeries && first.series.trim() !== activeSeries) setFilter('');
      showToast('作品信息已更新。', 'success');
    } else {
      setPhotos((items) => [...saved, ...items]);
      setFilter('');
      showToast(`已将 ${saved.length} 幅作品发布至展墙。`, 'success');
    }
    setCurrentId(first.id);
    if (loadError) setAttempt((value) => value + 1);
  }

  function removed(photo: Photo) {
    setPhotos((items) => items.filter((item) => item.id !== photo.id));
    if (current?.id === photo.id) setCurrentId(plates[index + 1]?.id ?? plates[index - 1]?.id ?? null);
    if (plates.length === 1) setFilter('');
    setAction(null);
    setZoom(false);
    showToast('作品已从展墙移除。', 'success');
  }

  return (
    <TopicShell topic="photos" indexLabel="03" enLabel="PHOTOGRAPHY" wide
      actionSlot={authenticated ? (
        <button type="button" disabled={loading} aria-haspopup="dialog" onClick={() => setAction({ kind: 'create' })}
          className={`${button} min-h-10 whitespace-nowrap text-[13px] tracking-[.05em] text-[#994c25] hover:underline`}>
          <Icon name="plus" size={16} />上传摄影
        </button>
      ) : null}>
      <div className="min-w-0 pb-[clamp(5rem,10vw,11rem)] font-[family-name:var(--sans)] text-[#182e3b]">
        <motion.div {...arrive(moving)} className="flex items-end justify-between gap-5 pt-[clamp(2rem,4.6vw,5rem)]">
          <div className="flex flex-wrap items-baseline gap-x-[clamp(1rem,2.5vw,2.75rem)] gap-y-3">
            <h1 className={`${serif} text-[clamp(2.35rem,5vw,4.8rem)] leading-[1.2] tracking-[.12em]`}>摄影作品</h1>
            <span className={`${mono} inline-flex items-center gap-3 text-[11px] tracking-[.15em] text-[#566f7d]`}>
              <span className="h-px w-5 bg-[#994c25]/70 sm:w-9" />
              {loading ? '—' : photos.length} PLATES
            </span>
          </div>
          <LakeMark />
        </motion.div>

        <div className={`mt-[clamp(1.75rem,3.5vw,3.75rem)] flex items-center justify-between gap-4 border-b ${rule}`}>
          <div role="group" aria-label="按摄影系列筛选"
            className="-mb-px flex min-w-0 gap-6 overflow-x-auto [scrollbar-width:none] sm:gap-9">
            {['', ...series].map((item) => (
              <button key={item} type="button" aria-pressed={activeSeries === item}
                onClick={() => { setFilter(item); setCurrentId(null); }}
                className={`${button} relative min-h-14 shrink-0 whitespace-nowrap border-b text-sm tracking-[.08em] focus-visible:-outline-offset-2 ${
                  item === activeSeries ? 'border-[#994c25] text-[#994c25]' : 'border-transparent text-[#566f7d] hover:text-[#182e3b]'
                }`}>
                {item || '全部'}
              </button>
            ))}
          </div>
          <div role="group" aria-label="展览视图" className="flex shrink-0 items-center gap-2 sm:gap-6">
            {([['wall', '画廊展墙'], ['single', '单幅鉴赏']] as const).map(([mode, label]) => (
              <button key={mode} type="button" aria-label={label} title={label} aria-pressed={mode === view}
                onClick={() => setView(mode)}
                className={`${button} min-h-10 min-w-9 text-[13px] tracking-[.05em] ${
                  mode === view ? 'text-[#182e3b]' : 'text-[#566f7d] hover:text-[#994c25]'
                }`}>
                <Icon name={mode} size={18} /><span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>
        </div>

        <section aria-label={activeSeries || '全部摄影作品'} aria-busy={loading}
          onKeyDown={(event) => { if (single) stepKey(event, step); }}
          className="mt-[clamp(2rem,4.5vw,5rem)]">
          {loading || loadError || !plates.length ? (
            <div className="flex min-h-[32vh] flex-col items-center justify-center gap-5 text-center">
              <span className="text-[#566f7d]"><Icon name="single" size={32} /></span>
              <p role={loadError ? 'alert' : 'status'} className={`${serif} text-lg tracking-[.12em] text-[#354f5d]`}>
                {loading ? '正在整理展墙…' : loadError || '展墙暂时留白'}
              </p>
              {loadError && <button type="button" className={`${button} min-h-10 text-sm text-[#994c25] underline underline-offset-4`}
                onClick={() => setAttempt((value) => value + 1)}>重新载入</button>}
            </div>
          ) : (
            <div className={single ? '' : 'grid grid-cols-1 items-center gap-y-16 md:grid-cols-12 md:gap-x-[clamp(2rem,5.5vw,6rem)] md:gap-y-[clamp(5rem,8vw,9rem)]'}>
              {visible.map((photo, offset) => (
                <Plate key={single ? 'single' : photo.id} photo={photo} index={single ? index : offset}
                  moving={moving} tools={tools(photo)} pager={single ? <Pager {...navigation} /> : null}
                  layout={single ? 'grid items-center gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,26%)] lg:gap-[6vw]' : mountClass(plates, photo, offset)}
                  open={() => { setCurrentId(photo.id); setZoom(true); }} />
              ))}
            </div>
          )}
        </section>
      </div>

      {zoom && current && (
        <Lightbox photo={current} navigation={navigation} moving={moving}
          tools={tools(current)} close={() => setZoom(false)} />
      )}
      {authenticated && action && (action.kind === 'delete' ? (
        <DeleteDialog photo={action.photo} moving={moving} close={() => setAction(null)}
          removed={() => removed(action.photo)} />
      ) : (
        <Darkroom editing={action.kind === 'edit' ? action.photo : null} series={series}
          moving={moving} close={() => setAction(null)} commit={commit} />
      ))}
    </TopicShell>
  );
}

export default PhotosPage;
