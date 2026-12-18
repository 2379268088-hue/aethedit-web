import { useEffect, useRef } from 'react';
import { useMotionPreference } from '../lib/motion';
import { makePrints } from '../lib/artPrints';
import { getWinterScene } from '../lib/winterScene';

export type CanvasPreset = 'wind' | 'winter' | 'window' | 'breath';

export interface InteractiveCanvasProps {
  preset: CanvasPreset;
  className?: string;
  ariaLabel?: string;
}

const PRINT_INDEX: Record<CanvasPreset, number> = {
  wind: 2,
  winter: 1,
  window: 3,
  breath: 1,
};

const PRINT_LABEL: Record<CanvasPreset, string> = {
  wind: '风掠过冬日湖面',
  winter: '冬湖与缓缓落下的雪',
  window: '窗前的冬日风景',
  breath: '湖光的呼吸',
};

function normalizedPosition(offset: number, size: number): number {
  return Math.max(-1, Math.min(1, (offset / size) * 2 - 1));
}

async function runPrint(
  canvas: HTMLCanvasElement,
  preset: CanvasPreset,
  quiet: boolean,
  signal: AbortSignal,
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx || signal.aborted) return;

  const scene = await getWinterScene();
  if (signal.aborted || !scene) return;

  // Each canvas owns its sampler and its mutable frame cache.
  const atlas = makePrints(scene);

  let frameId: number | null = null;
  let lastMs: number | null = null;
  let mx = 0;
  let my = 0;
  let targetX = 0;
  let targetY = 0;

  const trackPointer = (event: PointerEvent) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;

    targetX = normalizedPosition(event.clientX - left, width);
    targetY = normalizedPosition(event.clientY - top, height);
  };

  const resetPointer = () => {
    targetX = 0;
    targetY = 0;
  };

  const stopFrame = () => {
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
      frameId = null;
    }

    lastMs = null;
  };

  const draw = (ms: number) => {
    frameId = null;

    if (signal.aborted || document.hidden) return;

    const dt = lastMs === null ? 0 : Math.max(0, ms - lastMs);
    lastMs = ms;

    const k = 1 - Math.exp(-dt / 160);
    mx += (targetX - mx) * k;
    my += (targetY - my) * k;

    const print = atlas.sample(PRINT_INDEX[preset], ms * 0.001, mx, my, 0, quiet);
    ctx.drawImage(print, 0, 0, 1120, 684);

    if (!quiet && !signal.aborted && !document.hidden) {
      frameId = requestAnimationFrame(draw);
    }
  };

  const syncPlayback = () => {
    stopFrame();

    if (signal.aborted) return;

    if (document.hidden) {
      resetPointer();
      return;
    }

    // Quiet mode still paints the selected print, but never starts a loop.
    draw(quiet ? 0 : performance.now());
  };

  signal.addEventListener('abort', stopFrame, { once: true });

  document.addEventListener('visibilitychange', syncPlayback, { signal });

  if (!quiet) {
    const options = { passive: true, signal };

    canvas.addEventListener('pointerenter', trackPointer, options);
    canvas.addEventListener('pointermove', trackPointer, options);
    canvas.addEventListener('pointerleave', resetPointer, options);
    canvas.addEventListener('pointercancel', resetPointer, options);
  }

  syncPlayback();
}

export function InteractiveCanvas({
  preset,
  className,
  ariaLabel,
}: InteractiveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [motionPreference] = useMotionPreference();
  const quiet = motionPreference === 'off';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const controller = new AbortController();

    void runPrint(canvas, preset, quiet, controller.signal).catch((error: unknown) => {
      if (controller.signal.aborted) return;

      controller.abort();
      console.error('Unable to render the winter print.', error);
    });

    return () => {
      controller.abort();
    };
  }, [preset, quiet]);

  return (
    <canvas
      ref={canvasRef}
      width={1120}
      height={684}
      className={className}
      data-aeth-print={PRINT_INDEX[preset]}
      data-preset={preset}
      role="img"
      aria-label={ariaLabel ?? PRINT_LABEL[preset]}
      style={{
        display: 'block',
        width: '100%',
        maxWidth: '100%',
        aspectRatio: '1120 / 684',
        objectFit: 'cover',
        backgroundColor: '#e8eff2',
      }}
    >
      {ariaLabel ?? PRINT_LABEL[preset]}
    </canvas>
  );
}

export default InteractiveCanvas;
