import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  createFilm,
  fallbackFilm,
  makePrints,
  type FilmPainter,
} from '../lib/artPrints';
import {
  createGlassLens,
  type GlassLensController,
} from '../lib/glassEngine';
import {
  readMotionPreference,
  useMotionPreference,
  type MotionPreference,
} from '../lib/motion';
import type { TopicId } from '../lib/types';
import {
  getWinterScene,
  type RenderWinterScene,
} from '../lib/winterScene';

const topics = [
  {
    id: 'projects',
    number: '01',
    english: 'Selected Projects',
    title: '个人项目',
    print: 2,
  },
  {
    id: 'code',
    number: '02',
    english: 'Code Notes',
    title: '代码解析',
    print: 0,
  },
  {
    id: 'photos',
    number: '03',
    english: 'Photography',
    title: '摄影作品',
    print: 3,
  },
  {
    id: 'reminder',
    number: '04',
    english: 'Notes to Self',
    title: '关键 Reminder',
    print: 4,
  },
] as const satisfies readonly {
  id: TopicId;
  number: string;
  english: string;
  title: string;
  print: number;
}[];

const N = topics.length;
const ticks = Array.from({ length: N * 6 }, (_, index) => index);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function mod(value: number): number {
  return ((value % N) + N) % N;
}

function fold(value: number): number {
  return mod(value + N / 2) - N / 2;
}

function cubic(value: number): number {
  const n = clamp(value, 0, 1);
  return n * n * (3 - 2 * n);
}

function selectedIndex(hash: string): number {
  const id = hash.slice(1);
  return Math.max(0, topics.findIndex((topic) => topic.id === id));
}

function measureFilm(canvas: HTMLCanvasElement) {
  const fw = Math.max(1, canvas.clientWidth);
  const fh = Math.max(1, canvas.clientHeight);

  return {
    w: fw,
    h: fh,
    fw,
    fh: Math.max(fh, (fw * 684) / 1120),
    cx: fw * 0.5,
    cy: fh * 0.5,
    range: 0.05,
    stride: fh * 1.066,
  };
}

function getCanvasContext(
  canvas: HTMLCanvasElement,
): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('Unable to initialize the winter scene canvas.');
  }

  return context;
}

interface DragState {
  id: number;
  x: number;
  y: number;
  dx: number;
  origin: number;
  last: number;
  time: number;
  vy: number;
  horizontal: boolean;
  moved: boolean;
  hit: Element | null;
}

interface ReelController {
  go: (index: number, direction?: number) => void;
  setMotion: (preference: MotionPreference) => void;
  dispose: () => void;
}

function mountReel(
  root: HTMLElement,
  lake: HTMLCanvasElement,
  initialIndex: number,
  initialMotion: MotionPreference,
  onCurrent: (index: number) => void,
  onEnter: (id: TopicId) => void,
): ReelController {
  const reel = root.querySelector<HTMLDivElement>('.aeth-window')!;
  const light = root.querySelector<HTMLCanvasElement>('#light')!;
  const pencil = root.querySelector<HTMLCanvasElement>('#pencil')!;
  const pages = Array.from(
    root.querySelectorAll<HTMLAnchorElement>('.aeth-page'),
  );
  const arts = pages.map(
    (page) => page.querySelector<HTMLCanvasElement>('.aeth-artwork')!,
  );
  const marks = Array.from(
    root.querySelectorAll<HTMLElement>('.aeth-ticks i'),
  );
  const output = root.querySelector<HTMLOutputElement>('output')!;

  const events = new AbortController();
  const { signal } = events;
  const body = document.body;
  const previousTitle = document.title;
  const wasHome = body.classList.contains('home');
  const previousData = {
    page: body.dataset.page,
    current: body.dataset.current,
    motion: body.dataset.motion,
    ready: body.dataset.ready,
  };

  document.title = 'Aeth-kiritsugu · 冬湖';
  body.classList.add('home');
  body.dataset.page = 'index';
  body.dataset.motion = initialMotion;
  body.dataset.current = String(initialIndex);
  delete body.dataset.ready;

  let film = document.createElement('canvas');
  let paint: FilmPainter;
  let render: RenderWinterScene;
  let lens: GlassLensController;
  let ctx: CanvasRenderingContext2D;
  let artContexts: CanvasRenderingContext2D[];
  let g: ReturnType<typeof measureFilm>;

  let initialized = false;
  let usingWebGL = false;
  let quiet = initialMotion === 'off';
  let dirty = true;

  let pos = initialIndex;
  let goal = initialIndex;
  let active = -1;
  let ms = 1440;

  let frame: number | null = null;
  let last = 0;
  let priorDraw = -1000;
  let lastLake = -1000;
  let lastGlass = -1000;
  let horizontalAt = -1000;

  let lastInput = 0;
  let lastStep = 0;
  let lastWheel = 0;
  let gestureStart = initialIndex;
  let lockMode = false;
  let needsSnap = false;
  let snapTimer = 0;
  let restTimer = 0;
  let preventTap = 0;

  let mx = 0;
  let my = 0;
  let tx = 0;
  let ty = 0;
  let drag: DragState | null = null;

  function enter(): void {
    const topic = topics[active];
    if (topic) onEnter(topic.id);
  }

  function wake(change = false): void {
    dirty = dirty || change;

    if (
      initialized &&
      !signal.aborted &&
      frame === null &&
      !document.hidden
    ) {
      frame = window.requestAnimationFrame(tick);
    }
  }

  function suspend(): void {
    if (frame !== null) {
      window.cancelAnimationFrame(frame);
      frame = null;
    }

    last = 0;
  }

  function layout(): void {
    g = measureFilm(arts[0]!);

    const ratio = Math.min(
      Math.max(1.4, window.devicePixelRatio || 1),
      2,
      1400 / g.w,
    );

    film.width = Math.round(g.w * ratio);
    film.height = Math.round(g.h * ratio);

    for (const canvas of arts) {
      canvas.width = film.width;
      canvas.height = film.height;
    }

    lens.resize();
    wake(true);
  }

  function setCurrent(index: number, transferFocus: boolean): void {
    if (index === active) return;

    active = index;
    body.dataset.current = String(index);
    onCurrent(index);

    if (transferFocus) {
      pages[index]!.focus({ preventScroll: true });
    }

    window.clearTimeout(restTimer);
    restTimer = window.setTimeout(() => {
      if (!signal.aborted) {
        output.textContent = topics[index]!.title;
      }
    }, 240);
  }

  function show(speed: number, time: number): void {
    const v = quiet ? 0 : Math.tanh(speed * 0.143);
    const current = mod(Math.round(pos));
    const transferFocus =
      active >= 0 &&
      active !== current &&
      pages[active] === document.activeElement;

    for (let i = 0; i < N; i += 1) {
      const d = fold(i - pos);
      const el = pages[i]!;
      const dist = Math.abs(d);

      if (dist > 1.87) {
        el.style.visibility = 'hidden';
        continue;
      }

      const edge = cubic((dist - 0.08) / 0.98);
      const zoom = 1 - 0.133 * edge;
      const dy = d * g.stride * (1 - 0.061 * edge);
      const b = quiet ? 0 : edge * d;

      el.style.visibility = 'visible';
      el.style.opacity = String(1 - 0.28 * edge);
      el.style.zIndex = String(Math.round(100 - 40 * dist));
      el.style.filter =
        edge === 0
          ? 'none'
          : `blur(${(edge * clamp(g.w * 0.0114, 2.5, 6)).toFixed(2)}px)`;

      el.style.transform =
        dist === 0 && v === 0
          ? `translateY(${-Math.round(g.h / 2)}px)`
          : `translate3d(0,calc(-50% + ${dy}px),0) ` +
            `perspective(950px) rotateX(${-b * 19 + v * 5.3}deg) ` +
            `skewY(${v * 1.75}deg) ` +
            `scale(${zoom},${zoom - 0.052 * Math.abs(v)})`;

      // Peripheral prints stay on the reel without repainting at rest.
      if (dirty || dist < 0.85 || Math.abs(v) > 0.01 || quiet) {
        paint(g, topics[i]!.print, v, ms * 0.001, mx, my, quiet, d);

        const context = artContexts[i]!;
        context.clearRect(0, 0, context.canvas.width, context.canvas.height);
        context.drawImage(film, 0, 0);
      }
    }

    setCurrent(current, transferFocus);

    reel.style.setProperty('--lx', `${30 + mx * 46}%`);
    reel.style.setProperty('--ly', `${26 + my * 48}%`);

    for (let j = 0; j < marks.length; j += 1) {
      const mark = marks[j]!;
      const d = Math.abs(fold(j / 6 - pos)) * 6;
      const f = Math.exp(-d * d * 0.4);

      mark.style.transform = `scaleY(${f * 0.79 + (j % 6 === 0 ? 0.52 : 0.28)})`;
      mark.style.opacity = String(0.45 + f * 0.54);
      mark.style.background = f > 0.59 ? 'var(--accent)' : 'var(--ink)';
    }

    if (dirty || time - lastLake > 32) {
      render(ctx, ms % 6000, 0, 0, mx, my);
      lastLake = time;

      if (dirty || time - lastGlass > 88) {
        lens.sample();
        lastGlass = time;
      }
    }

    root.dataset.position = pos.toFixed(4);
    root.dataset.speed = v.toFixed(3);
  }

  function tick(time: number): void {
    frame = null;

    if (signal.aborted || document.hidden) return;

    const dt = last ? clamp((time - last) / 1000, 0.001, 0.05) : 1 / 60;
    last = time;

    const before = pos;

    if (quiet) {
      pos = goal;
    } else {
      const k = 1 - Math.exp(-dt / (drag ? 0.05 : 0.132));
      pos += (goal - pos) * k;

      if (Math.abs(goal - pos) < 0.00055) {
        pos = goal;
      }

      ms += dt * 1000;

      const spring = 1 - Math.exp(-dt / 0.17);
      mx += (tx - mx) * spring;
      my += (ty - my) * spring;
    }

    const speed = (pos - before) / dt;
    const moving = pos !== before;

    if (dirty || moving || time - priorDraw >= 32) {
      show(speed, time);
      priorDraw = time;
      dirty = false;
    }

    // Rebase only at rest so the infinite reel retains subpixel precision.
    if (!moving && !needsSnap && !drag && Math.abs(pos) > N * 12) {
      const base = N * Math.trunc(pos / N);
      pos -= base;
      goal -= base;
    }

    if (!quiet || moving || dirty || Math.abs(pos - goal) > 0.0001) {
      wake();
    }
  }

  function cancelSnap(): void {
    window.clearTimeout(snapTimer);
    snapTimer = 0;
    needsSnap = false;
  }

  function settle(flick = 0): void {
    cancelSnap();

    let next = Math.round(goal + flick);
    const delta = goal - gestureStart;

    if (
      Math.abs(delta) > 0.135 &&
      Math.abs(next - gestureStart) < 0.5
    ) {
      next = gestureStart + Math.sign(delta);
    }

    goal = next;
    wake(true);
  }

  function go(index: number, direction = 0): void {
    cancelSnap();
    drag = null;

    if (!initialized && !direction) {
      pos = index;
      goal = index;
      gestureStart = index;
    } else {
      const current = Math.round(pos);
      const offset = index - mod(current);
      const shortest =
        Math.abs(offset) > N / 2
          ? offset - Math.sign(offset) * N
          : offset;

      goal = direction
        ? Math.round(goal) + direction
        : current + shortest;
    }

    lastWheel = 0;
    lastInput = 0;

    if (quiet) pos = goal;

    wake(true);
  }

  function setMotion(preference: MotionPreference): void {
    quiet = preference === 'off';

    cancelSnap();
    drag = null;
    pos = Math.round(pos);
    goal = pos;
    gestureStart = pos;
    lastWheel = 0;
    lastInput = 0;
    last = 0;

    mx = 0;
    my = 0;
    tx = 0;
    ty = 0;

    body.dataset.motion = preference;
    wake(true);
  }

  function wheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) return;

    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.5) {
      event.preventDefault();

      const now = performance.now();

      if (Math.abs(event.deltaX) > 8 && now - horizontalAt > 460) {
        if (event.deltaX > 0) enter();
        horizontalAt = now;
      }

      return;
    }

    if (
      !initialized ||
      Math.abs(event.deltaY) < Math.abs(event.deltaX) ||
      !event.deltaY
    ) {
      return;
    }

    event.preventDefault();

    const now = performance.now();
    const gap = now - lastWheel;
    lastWheel = now;

    const unit =
      event.deltaMode === 1
        ? 26
        : event.deltaMode === 2
          ? g.stride
          : 1;

    const dy = clamp(event.deltaY * unit, -g.stride, g.stride);

    if (quiet) {
      if (
        (gap > 145 || !lastInput || now - lastInput > 550) &&
        Math.abs(dy) > 1.5
      ) {
        go(0, Math.sign(dy));
        lastInput = now;
        lastWheel = now;
      }

      return;
    }

    if (!needsSnap || gap > 155) {
      gestureStart = Math.round(goal);
      lockMode = false;
    }

    const discrete =
      Math.abs(dy) >= 80 &&
      Math.abs(dy) <= 125 &&
      Number.isInteger(dy) &&
      dy % 10 === 0;

    if (gap > 95 && discrete) {
      goal = Math.round(goal) + Math.sign(dy);
      lockMode = true;
    } else if (lockMode && gap <= 95 && discrete) {
      goal += Math.sign(dy);
    } else {
      goal += dy / clamp(g.stride * 0.76, 280, 520);
    }

    goal = clamp(goal, pos - 3.25, pos + 3.25);

    cancelSnap();
    needsSnap = true;
    snapTimer = window.setTimeout(() => settle(), 125);

    wake();
  }

  function point(event: PointerEvent): void {
    if (!initialized || quiet) return;

    tx = clamp(
      (event.clientX - (reel.offsetLeft + reel.clientWidth * 0.5)) /
        (reel.clientWidth * 0.53),
      -1,
      1,
    );

    ty = clamp(
      (event.clientY - window.innerHeight * 0.5) /
        (window.innerHeight * 0.45),
      -1,
      1,
    );

    wake();
  }

  function pointerDown(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0 || !initialized) return;

    const hit =
      event.target instanceof Element
        ? event.target.closest('button,a')
        : null;

    if (
      hit &&
      event.pointerType === 'mouse' &&
      !hit.classList.contains('aeth-page')
    ) {
      return;
    }

    cancelSnap();
    gestureStart = Math.round(goal);
    goal = pos;

    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dx: 0,
      origin: pos,
      last: event.clientY,
      time: performance.now(),
      vy: 0,
      horizontal: false,
      moved: false,
      hit,
    };

    if (!hit) root.setPointerCapture(event.pointerId);

    point(event);
  }

  function pointerMove(event: PointerEvent): void {
    point(event);

    if (!drag || drag.id !== event.pointerId) return;

    const now = performance.now();
    const dif = drag.y - event.clientY;
    const dx = drag.x - event.clientX;

    if (!drag.moved && Math.max(Math.abs(dx), Math.abs(dif)) < 7) {
      return;
    }

    if (!drag.moved) {
      drag.horizontal = Math.abs(dx) > 1.4 * Math.abs(dif);
      drag.moved = true;

      if (drag.hit) root.setPointerCapture(event.pointerId);
    }

    if (drag.horizontal) {
      drag.dx = dx;
      return;
    }

    drag.vy =
      drag.vy * 0.42 +
      (0.58 * (drag.last - event.clientY)) / Math.max(now - drag.time, 8);

    drag.last = event.clientY;
    drag.time = now;

    if (!quiet) {
      goal = drag.origin + dif / clamp(g.stride * 0.82, 200, 550);
      wake();
    }
  }

  function release(event: PointerEvent): void {
    if (!drag || drag.id !== event.pointerId) return;

    const gesture = drag;
    drag = null;

    if (!gesture.moved) {
      if (!Number.isInteger(goal)) settle();
      return;
    }

    if (gesture.hit) {
      preventTap = performance.now() + 180;
    }

    if (gesture.horizontal) {
      if (gesture.dx > 56 && event.type === 'pointerup') {
        enter();
      } else {
        settle();
      }

      return;
    }

    if (quiet) {
      const diff = gesture.y - gesture.last;

      if (Math.abs(diff) > 30) {
        go(0, Math.sign(diff));
      } else {
        settle();
      }

      return;
    }

    const extra =
      performance.now() - gesture.time < 90
        ? clamp(gesture.vy * 0.16, -0.42, 0.42)
        : 0;

    settle(extra);
  }

  function suppressTap(event: MouseEvent): void {
    if (event.detail > 0 && performance.now() < preventTap) {
      event.preventDefault();
      event.stopPropagation();
      preventTap = 0;
    }
  }

  function keyDown(event: KeyboardEvent): void {
    const target = event.target instanceof Element ? event.target : null;

    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      target?.closest('input,textarea,select,[contenteditable="true"]')
    ) {
      return;
    }

    const interactive = target?.closest('button,a');

    if (
      event.key === 'ArrowRight' ||
      (event.key === 'Enter' && !interactive)
    ) {
      event.preventDefault();
      enter();
      return;
    }

    let direction = 0;

    if (event.key === 'ArrowDown' || event.key === 'PageDown') {
      direction = 1;
    }

    if (
      event.key === 'ArrowUp' ||
      event.key === 'ArrowLeft' ||
      event.key === 'PageUp'
    ) {
      direction = -1;
    }

    if (event.key === ' ' && !interactive) {
      direction = event.shiftKey ? -1 : 1;
    }

    if (direction) {
      event.preventDefault();

      const now = performance.now();

      if (!event.repeat || now - lastStep > 245) {
        go(0, direction);
        lastStep = now;
      }

      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      go(event.key === 'Home' ? 0 : N - 1);
    }
  }

  root.addEventListener('pointerdown', pointerDown, { signal });
  root.addEventListener('pointermove', pointerMove, { signal });
  root.addEventListener('pointerup', release, { signal });
  root.addEventListener('pointercancel', release, { signal });

  root.addEventListener(
    'lostpointercapture',
    (event) => {
      if (event.target === root) release(event);
    },
    { signal },
  );

  root.addEventListener(
    'pointerleave',
    () => {
      tx = 0;
      ty = 0;
    },
    { signal },
  );

  root.addEventListener('click', suppressTap, {
    capture: true,
    signal,
  });

  root.addEventListener('wheel', wheel, {
    passive: false,
    signal,
  });

  window.addEventListener('keydown', keyDown, { signal });

  window.addEventListener(
    'resize',
    () => {
      if (initialized) layout();
    },
    { signal },
  );

  window.addEventListener(
    'pageshow',
    (event) => {
      if (event.persisted) setMotion(readMotionPreference());
    },
    { signal },
  );

  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        suspend();
      } else {
        wake(true);
      }
    },
    { signal },
  );

  async function initialize(): Promise<void> {
    const scene = await getWinterScene();

    // StrictMode may have disposed this mount while the plates were loading.
    if (signal.aborted) return;

    render = scene;
    ctx = getCanvasContext(lake);
    artContexts = arts.map(getCanvasContext);

    const prints = makePrints(render);

    try {
      paint = createFilm(film, prints);
      usingWebGL = true;
    } catch (error) {
      console.warn('WebGL film unavailable; using the canvas renderer.', error);

      // A canvas with a WebGL context cannot be reused as a 2D canvas.
      film = document.createElement('canvas');
      paint = fallbackFilm(film, prints);
    }

    const glass = reel.querySelector<HTMLElement>('.aeth-glass') ?? reel;
    lens = createGlassLens(reel, glass, light, pencil, lake);
    layout();

    // The full-resolution lake must remain the source, not a lens buffer.
    if (lake.width !== 1920 || lake.height !== 1080) {
      lake.width = 1920;
      lake.height = 1080;
      lens = createGlassLens(reel, glass, light, pencil, lake);
      lens.resize();
    }

    initialized = true;
    show(0, 0);
    dirty = false;

    body.dataset.ready = 'yes';

    if (!quiet) wake();
  }

  void initialize().catch((error: unknown) => {
    if (signal.aborted) return;

    initialized = false;
    suspend();
    body.dataset.ready = 'error';
    console.error('Unable to initialize the AethEdit winter reel.', error);
  });

  function dispose(): void {
    if (signal.aborted) return;

    initialized = false;
    events.abort();
    suspend();
    cancelSnap();
    window.clearTimeout(restTimer);

    if (drag && root.hasPointerCapture(drag.id)) {
      root.releasePointerCapture(drag.id);
    }

    drag = null;

    if (usingWebGL) {
      const gl = film.getContext('webgl') ?? film.getContext('webgl2');
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }

    film.width = 0;
    film.height = 0;

    body.classList.toggle('home', wasHome);

    for (const [key, value] of Object.entries(previousData)) {
      if (value === undefined) {
        delete body.dataset[key];
      } else {
        body.dataset[key] = value;
      }
    }

    document.title = previousTitle;
  }

  return { go, setMotion, dispose };
}

function Arrow() {
  return (
    <svg
      viewBox="0 0 26 16"
      aria-hidden="true"
      width={24}
      height={16}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
    >
      <path d="M1 8h23m-7-6 7 6-7 6" />
    </svg>
  );
}

export function HomePage() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [motion] = useMotionPreference();

  const [currentIndex, setCurrentIndex] = useState(() =>
    selectedIndex(hash),
  );

  const current = topics[currentIndex]!;
  const currentTopic = current.id;

  const stageRef = useRef<HTMLElement>(null);
  const lakeRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<ReelController | null>(null);
  const inputsRef = useRef({ hash, motion, navigate });

  // Router and preference changes must not recreate the WebGL renderer.
  useLayoutEffect(() => {
    const previous = inputsRef.current;
    inputsRef.current = { hash, motion, navigate };

    if (previous.motion !== motion) {
      controllerRef.current?.setMotion(motion);
    }

    if (previous.hash !== hash) {
      controllerRef.current?.go(selectedIndex(hash));
    }
  }, [hash, motion, navigate]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const lake = lakeRef.current;

    if (!stage || !lake) return;

    const initial = inputsRef.current;
    const controller = mountReel(
      stage,
      lake,
      selectedIndex(initial.hash),
      initial.motion,
      setCurrentIndex,
      (id) => {
        void inputsRef.current.navigate(`/${id}`);
      },
    );

    controllerRef.current = controller;

    return () => {
      controllerRef.current = null;
      controller.dispose();
    };
  }, []);

  return (
    <>
      <div className="aeth-back" aria-hidden="true">
        <canvas
          ref={lakeRef}
          id="lake"
          width={1920}
          height={1080}
        />
        <div className="aeth-fog" />
      </div>

      <header className="aeth-header">
        <Link
          className="aeth-brand"
          to={`/#${currentTopic}`}
          aria-label="Aeth-kiritsugu 首页"
        >
          <img src="/assets/mark.svg" alt="" width={33} height={33} />
          <span>Aeth-kiritsugu</span>
        </Link>

        <nav className="aeth-nav" aria-label="主导航">
          <Link to={`/about?from=${currentTopic}`}>关于</Link>
          <Link to={`/visit?from=${currentTopic}`}>探访</Link>
          <Link to={`/more?from=${currentTopic}`}>更多</Link>
        </nav>
      </header>

      <main
        ref={stageRef}
        id="stage"
        className="home-stage"
        aria-label="滚动浏览四个栏目"
      >
        <div className="aeth-window">
          <div className="aeth-glass" aria-hidden="true">
            <canvas id="light" />
            <div className="aeth-glint" />
          </div>

          <canvas id="pencil" aria-hidden="true" />

          <div className="aeth-slot">
            {topics.map((topic, index) => (
              <Link
                key={topic.id}
                className="aeth-page"
                to={`/${topic.id}`}
                data-id={topic.id}
                data-print={topic.print}
                aria-label={topic.title}
                aria-current={index === currentIndex ? 'true' : undefined}
                tabIndex={index === currentIndex ? 0 : -1}
                draggable={false}
              >
                <canvas className="aeth-artwork" aria-hidden="true" />

                <div className="aeth-lettering">
                  <span className="aeth-index">
                    <i>{topic.number}</i> {topic.english}
                  </span>

                  <strong>
                    {topic.id === 'reminder' ? (
                      <>
                        关键 <em>Reminder</em>
                      </>
                    ) : (
                      topic.title
                    )}
                  </strong>
                </div>

                <span className="aeth-enter" aria-hidden="true">
                  <Arrow />
                </span>
              </Link>
            ))}
          </div>
        </div>

        <footer className="aeth-footer">
          <div className="aeth-meter" aria-hidden="true">
            <span id="idx">{current.number}</span>
            <div className="aeth-ticks">
              {ticks.map((tick) => (
                <i key={tick} />
              ))}
            </div>
            04
          </div>

          <div className="aeth-manual">
            <button
              type="button"
              className="aeth-prev"
              aria-label="上一个栏目"
              onClick={() => controllerRef.current?.go(0, -1)}
            >
              <Arrow />
            </button>

            <button
              type="button"
              className="aeth-next"
              aria-label="下一个栏目"
              onClick={() => controllerRef.current?.go(0, 1)}
            >
              <span className="aeth-wheel-label">滚动浏览</span>
              <span className="aeth-touch-label">上滑浏览</span>
              <Arrow />
            </button>
          </div>
        </footer>

        <output className="sr" aria-live="polite" aria-atomic="true" />
      </main>
    </>
  );
}

export default HomePage;
