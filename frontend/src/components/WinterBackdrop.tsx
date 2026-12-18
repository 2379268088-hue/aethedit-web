import { useEffect, useRef } from 'react';
import { useMotionPreference } from '../lib/motion';
import {
  getWinterScene,
  type RenderWinterScene,
} from '../lib/winterScene';

export interface WinterBackdropProps {
  onLakeReady?: (canvas: HTMLCanvasElement) => void;
}

export type WinterPlate =
  | HTMLCanvasElement
  | HTMLImageElement
  | ImageBitmap
  | OffscreenCanvas;

export type WinterView = 'lake' | 'wind' | 'winter' | 'window' | 'breath';

type PlateSelector = (scene: RenderWinterScene) => WinterPlate | undefined;

interface SnowGrain {
  x: number;
  y: number;
  depth: number;
  offset: number;
  radius: number;
}

const WIDTH = 1920;
const HEIGHT = 1080;
const LOOP_MS = 6000;
const TAU = Math.PI * 2;

const lakePlates = new WeakMap<RenderWinterScene, HTMLCanvasElement>();

let fallbackPlate: HTMLCanvasElement | undefined;

const styles = `
  :where(.aeth-back) {
    position: fixed;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
    background: #e8eff2;
    user-select: none;
  }

  :where(.aeth-back > #lake) {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 50%;
  }

  :where(.aeth-back > .aeth-fog) {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(
      180deg,
      rgba(246, 248, 250, .48) 0%,
      rgba(246, 248, 250, .13) 45%,
      rgba(246, 248, 250, .27) 100%
    );
  }
`;

function fractional(value: number): number {
  return value - Math.floor(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function makeSurface(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * A quiet, locally drawn exposure for an unavailable image asset or renderer.
 * It remains usable offline and never substitutes a remote image.
 */
function getFallbackPlate(): HTMLCanvasElement {
  if (fallbackPlate) return fallbackPlate;

  const canvas = makeSurface(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');

  if (!ctx) return canvas;

  const horizon = HEIGHT * 0.565;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#d6e2e8');
  sky.addColorStop(0.73, '#edf2f4');
  sky.addColorStop(1, '#f4f6f6');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const water = ctx.createLinearGradient(0, horizon, 0, HEIGHT);
  water.addColorStop(0, '#e8eef0');
  water.addColorStop(1, '#c6d6de');
  ctx.fillStyle = water;
  ctx.fillRect(0, horizon, WIDTH, HEIGHT - horizon);

  const drawShore = (offset: number, amplitude: number, color: string) => {
    ctx.beginPath();
    ctx.moveTo(0, horizon + 1);

    for (let x = 0; x <= WIDTH; x += 3) {
      const distance = Math.abs(x / WIDTH - 0.53);
      const elevation =
        0.17 +
        0.4 * distance +
        0.11 * Math.sin(x * 0.005 + offset) +
        0.055 * Math.sin(x * 0.014 + offset) +
        0.018 * Math.sin(x * 0.046 + offset);

      ctx.lineTo(x, horizon - amplitude * elevation);
    }

    ctx.lineTo(WIDTH, horizon + 1);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };

  drawShore(0.7, 320, '#dce5e9');
  drawShore(3.1, 180, '#cbd9df');
  drawShore(5.8, 84, '#b8cbd3');

  ctx.lineWidth = 1;

  for (let i = 0; i < 360; i += 1) {
    const x = fractional(i * 0.61803398875) * WIDTH;
    const distance = fractional(i * 0.41421356237);
    const y = horizon + 3 + distance * (HEIGHT - horizon);
    const length = 9 + 105 * fractional(i * 0.73205080757);

    ctx.strokeStyle = `rgba(252,253,254,${0.12 + distance * 0.24})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length, y);
    ctx.stroke();
  }

  fallbackPlate = canvas;
  return canvas;
}

/**
 * Develop the full-resolution neutral plate once. The expensive scene
 * composition is kept separate from the small, continuously moving layers.
 */
function getLakePlate(scene: RenderWinterScene): HTMLCanvasElement {
  const cached = lakePlates.get(scene);
  if (cached) return cached;

  const canvas = makeSurface(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  if (!ctx) return getFallbackPlate();

  const sizedContext: unknown[] = [ctx, WIDTH, HEIGHT, 0, 0, 0, 0];
  const neutralContext: unknown[] = [ctx, 0, 0, 0, 0];
  const neutralCanvas: unknown[] = [canvas, 0, 0, 0, 0];

  // Keep the renderer boundary local; a scene may own its destination
  // canvas or paint into a supplied, explicitly sized 2D context.
  const exposures =
    scene.length >= 6 || scene.length === 3
      ? [sizedContext, neutralCanvas, neutralContext]
      : [neutralCanvas, neutralContext, sizedContext];

  for (const args of exposures) {
    ctx.save();

    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, WIDTH, HEIGHT);
      Reflect.apply(scene, undefined, args);

      const center = ctx.getImageData(WIDTH / 2, HEIGHT / 2, 1, 1).data;
      if ((center[3] ?? 0) === 0) continue;

      lakePlates.set(scene, canvas);
      return canvas;
    } catch {
      // An incompatible destination must not leave a partially drawn plate.
    } finally {
      ctx.restore();
    }
  }

  return getFallbackPlate();
}

function makeSnow(count: number): SnowGrain[] {
  return Array.from({ length: count }, (_, index) => {
    const i = index + 1;
    const depth = fractional(i * 0.75487766625);

    return {
      x: fractional(i * 0.61803398875),
      y: fractional(i * 0.41421356237),
      depth,
      offset: fractional(i * 0.56984029099),
      radius: 0.55 + depth * 1.65,
    };
  });
}

function drawSnow(
  ctx: CanvasRenderingContext2D,
  grains: SnowGrain[],
  phase: number,
  pointerX: number,
  pointerY: number,
  wind: boolean,
) {
  const { width, height } = ctx.canvas;
  const pixelScale = width / WIDTH;

  ctx.save();
  ctx.fillStyle = '#fcfdfe';

  for (const grain of grains) {
    const age = fractional(phase + grain.offset);
    const opacity = Math.sin(Math.PI * age) ** 2;
    const depth = grain.depth;

    const drift =
      Math.sin(TAU * age + grain.y * TAU) * (0.004 + depth * 0.009) +
      (age - 0.5) * (wind ? 0.22 : 0.035);

    const x =
      fractional(grain.x + drift - pointerX * (0.006 + depth * 0.015)) *
      width;

    const y =
      (grain.y +
        (age - 0.5) * (0.12 + depth * 0.22) -
        pointerY * (0.005 + depth * 0.013)) *
      height;

    if (y < -4 || y > height + 4) continue;

    ctx.globalAlpha = opacity * (0.26 + depth * 0.48);
    ctx.beginPath();
    ctx.arc(x, y, grain.radius * pixelScale, 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

function drawExposure(
  ctx: CanvasRenderingContext2D,
  source: WinterPlate,
  view: WinterView,
  phase: number,
  pointerX: number,
  pointerY: number,
  grains: SnowGrain[],
  moving: boolean,
) {
  const { width, height } = ctx.canvas;
  const sourceWidth =
    source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const sourceHeight =
    source instanceof HTMLImageElement ? source.naturalHeight : source.height;

  if (!sourceWidth || !sourceHeight) return;

  const angle = phase * TAU;
  const breath = moving ? Math.sin(angle) : 0;
  const wind = view === 'wind';
  const windowView = view === 'window';
  const lake = view === 'lake';

  const amplitude = view === 'breath' ? 0.012 : windowView ? 0.003 : 0.005;
  const parallax = lake ? 0.011 : windowView ? 0.009 : 0.017;
  const padding = moving ? parallax * 2 + amplitude + 0.009 : 0;

  const scale =
    Math.max(width / sourceWidth, height / sourceHeight) *
    (1 + padding + breath * amplitude);

  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;

  const driftX = moving
    ? Math.sin(angle) * (wind ? 0.008 : 0.0015)
    : 0;

  const x = (width - drawWidth) / 2 - width * (pointerX * parallax + driftX);
  const y =
    (height - drawHeight) / 2 -
    height * (pointerY * parallax * 0.74 + breath * 0.0018);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, x, y, drawWidth, drawHeight);

  if (grains.length > 0) {
    drawSnow(ctx, grains, phase, pointerX, pointerY, wind);
  }
}

/**
 * Shared motion lifecycle for the lake and the individual photographic prints.
 * Pointer movement is sampled without React renders. Hidden canvases sleep.
 */
export function useWinterCanvas(
  view: WinterView,
  selectPlate?: PlateSelector,
  onReady?: (canvas: HTMLCanvasElement) => void,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const readyCallback = useRef(onReady);
  const delivered = useRef<HTMLCanvasElement | null>(null);
  const [motion] = useMotionPreference();

  useEffect(() => {
    readyCallback.current = onReady;
  }, [onReady]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isLake = view === 'lake';
    const moving = motion === 'on';
    const pointerTarget = isLake ? window : canvas;

    const snowCount =
      view === 'lake'
        ? 152
        : view === 'winter'
          ? 72
          : view === 'wind'
            ? 38
            : 0;

    const grains = makeSnow(snowCount);

    let disposed = false;
    let visible = true;
    let frameId: number | null = null;
    let lastTime: number | null = null;
    let elapsed = 0;
    let source: WinterPlate | undefined;

    let x = 0;
    let y = 0;
    let targetX = 0;
    let targetY = 0;

    const resetPointer = () => {
      targetX = 0;
      targetY = 0;
    };

    const handlePointer = (event: Event) => {
      const pointer = event as PointerEvent;
      if (pointer.pointerType === 'touch') return;

      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      targetX = clamp(((pointer.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      targetY = clamp(((pointer.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    };

    const handleWindowOut = (event: PointerEvent) => {
      if (event.relatedTarget === null) resetPointer();
    };

    const render = () => {
      if (!source || disposed) return;

      drawExposure(
        ctx,
        source,
        view,
        (elapsed % LOOP_MS) / LOOP_MS,
        x,
        y,
        grains,
        moving,
      );

      if (delivered.current !== canvas) {
        delivered.current = canvas;
        readyCallback.current?.(canvas);
      }
    };

    const stop = () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }

      lastTime = null;
    };

    const tick = (now: number) => {
      frameId = null;

      if (disposed || !moving || !visible || document.hidden || !source) {
        lastTime = null;
        return;
      }

      const delta = lastTime === null ? 0 : clamp(now - lastTime, 0, 80);
      lastTime = now;
      elapsed += delta;

      const damping = 1 - Math.exp(-delta / 175);
      x += (targetX - x) * damping;
      y += (targetY - y) * damping;

      render();

      if (!disposed) frameId = window.requestAnimationFrame(tick);
    };

    const syncPlayback = () => {
      if (disposed || !moving || !visible || document.hidden || !source) {
        stop();
        return;
      }

      if (frameId === null) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    const activate = (scene: RenderWinterScene | null) => {
      if (disposed) return;

      if (scene && selectPlate) {
        try {
          source = selectPlate(scene);
        } catch {
          source = undefined;
        }
      }

      if (!source) {
        source = scene ? getLakePlate(scene) : getFallbackPlate();
      }

      render();
      syncPlayback();
    };

    let observer: IntersectionObserver | undefined;

    if (moving) {
      pointerTarget.addEventListener('pointermove', handlePointer, {
        passive: true,
      });
      pointerTarget.addEventListener('pointercancel', resetPointer);
      window.addEventListener('blur', resetPointer);
      document.addEventListener('visibilitychange', syncPlayback);

      if (isLake) {
        window.addEventListener('pointerout', handleWindowOut);
      } else {
        canvas.addEventListener('pointerleave', resetPointer);

        if (typeof IntersectionObserver !== 'undefined') {
          observer = new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (!entry || disposed) return;

              visible = entry.isIntersecting;
              if (!visible) resetPointer();
              syncPlayback();
            },
            { rootMargin: '100px 0px' },
          );

          observer.observe(canvas);
        }
      }
    }

    void getWinterScene().then(activate, () => activate(null));

    return () => {
      disposed = true;
      stop();
      observer?.disconnect();

      pointerTarget.removeEventListener('pointermove', handlePointer);
      pointerTarget.removeEventListener('pointercancel', resetPointer);
      canvas.removeEventListener('pointerleave', resetPointer);
      window.removeEventListener('pointerout', handleWindowOut);
      window.removeEventListener('blur', resetPointer);
      document.removeEventListener('visibilitychange', syncPlayback);

      source = undefined;
    };
  }, [motion, selectPlate, view]);

  return canvasRef;
}

export function WinterBackdrop({ onLakeReady }: WinterBackdropProps) {
  const canvasRef = useWinterCanvas('lake', undefined, onLakeReady);

  return (
    <>
      <style>{styles}</style>
      <div className="aeth-back" aria-hidden="true">
        <canvas id="lake" ref={canvasRef} width={1920} height={1080} />
        <div className="aeth-fog" />
      </div>
    </>
  );
}

export default WinterBackdrop;
