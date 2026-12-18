export function traceGlass(canvas: HTMLCanvasElement, w: number, h: number, r: number): void {
  if (!(w > 0) || !(h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) return;

  const dpi = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  canvas.width = Math.max(1, Math.round((w + 36) * dpi));
  canvas.height = Math.max(1, Math.round((h + 36) * dpi));

  const context = canvas.getContext('2d');
  if (!context) return;
  const ctx2d: CanvasRenderingContext2D = context;

  ctx2d.setTransform(dpi, 0, 0, dpi, 0, 0);
  ctx2d.translate(18, 18);

  let seed = 1827;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  ctx2d.lineCap = 'round';
  ctx2d.lineJoin = 'round';
  const passes: ReadonlyArray<readonly [number, number]> = [
    [-1.8, 0.64],
    [-3.35, 0.28],
  ];

  function graphite(
    length: number,
    point: (t: number, y: number) => [number, number],
    weight: number,
    offset: number,
    faint = false,
  ): void {
    let drift = 0;
    let tip = 0;
    const phase = rand() * 60;
    const step = 1.65;

    for (let t = 0; t < length; t += step) {
      const v = t / length;
      tip = 0.78 * tip + 0.22 * (rand() - 0.5);
      drift = 0.935 * drift + tip * 0.42;
      const y =
        offset +
        drift +
        0.47 * Math.sin(t * 0.044 + phase) +
        0.36 * Math.sin(t * 0.015 + phase) +
        0.32 * (rand() - 0.5);
      const pt = point(t, y);

      if (t === 0) {
        ctx2d.beginPath();
        ctx2d.moveTo(...pt);
        continue;
      }

      ctx2d.lineTo(...pt);
      const pressure = Math.max(
        0.15,
        Math.min(
          1,
          0.5 +
            0.32 * Math.sin(t * 0.056 + phase) +
            0.18 * Math.sin(t * 0.28 + phase) +
            0.27 * (rand() - 0.5),
        ),
      );
      ctx2d.globalAlpha = weight * pressure * (faint ? Math.sin(Math.PI * v) ** 0.6 : 1);
      ctx2d.lineWidth = 0.38 + 0.48 * pressure + rand() * 0.37;
      ctx2d.stroke();
      ctx2d.beginPath();
      ctx2d.moveTo(...pt);
    }
  }

  function side(length: number): void {
    const along = length - r * 2;

    for (const [offset, opacity] of passes) {
      graphite(along + 8, (t, y) => [r - 4 + t, y], opacity, offset);
    }

    for (const end of [0, 1]) {
      for (let i = 0; i < 3; i += 1) {
        const start = r * (0.4 + rand() * 0.9);
        const strokeLength = r * (0.8 + rand() * 2);
        const slant = (rand() - 0.5) * 0.04;
        graphite(
          strokeLength,
          (t, y) => [end ? length - t - start : start + t, y + t * slant],
          0.17 + 0.2 * rand(),
          -1.4 - 2.8 * rand(),
          true,
        );
      }

      for (let j = 0; j < 6; j += 1) {
        const x = r * (0.65 + rand() * 1.25);
        const strokeLength = 3 + rand() * 8;
        graphite(
          strokeLength,
          (t, y) => [end ? length - x - t : x + t, y - t * 0.42],
          0.26,
          -0.5 - rand() * 1.4,
          true,
        );
      }
    }

    for (const [offset, opacity] of passes) {
      graphite(
        r * 1.67,
        (t, y) => {
          const angle = -Math.PI * 0.52 + t / r;
          return [
            length - r + (r - y) * Math.cos(angle),
            r + (r - y) * Math.sin(angle),
          ];
        },
        opacity,
        offset,
      );
    }

    ctx2d.translate(length, 0);
    ctx2d.rotate(Math.PI / 2);
  }

  ctx2d.save();
  for (const length of [w, h, w, h]) side(length);
  ctx2d.restore();

  const ink = ctx2d.createLinearGradient(0, 0, w, h);
  ink.addColorStop(0, '#718e9b');
  ink.addColorStop(0.54, '#3b5d70');
  ink.addColorStop(1, '#638499');
  ctx2d.globalCompositeOperation = 'source-in';
  ctx2d.fillStyle = ink;
  ctx2d.fillRect(-18, -18, w + 36, h + 36);
}

export interface GlassLensController {
  resize: () => void;
  sample: () => void;
}

interface GlassMap {
  scale: number;
  sx: number;
  sy: number;
  w: number;
  h: number;
  r: number;
}

function objectPositionOffset(position: string, dimension: number): number {
  const components = position.trim().split(/\s+/);
  const component = components[dimension] ?? components[0] ?? '50%';
  const percent = Number.parseFloat(component);
  return Number.isFinite(percent) ? percent / 100 : 0.5;
}

export function createGlassLens(
  reelEl: HTMLElement,
  glassEl: HTMLElement,
  lightCanvas: HTMLCanvasElement,
  pencilCanvas: HTMLCanvasElement,
  lakeCanvas: HTMLCanvasElement,
): GlassLensController {
  const context = lightCanvas.getContext('2d');
  let map: GlassMap | null = null;

  function resize(): void {
    const box = reelEl.getBoundingClientRect();
    const w = box.width;
    const h = box.height;
    if (!(w > 0) || !(h > 0)) {
      map = null;
      return;
    }

    const lakeRect = lakeCanvas.getBoundingClientRect();
    const lakeWidth = lakeCanvas.width;
    const lakeHeight = lakeCanvas.height;
    if (!(lakeRect.width > 0) || !(lakeRect.height > 0) || !(lakeWidth > 0) || !(lakeHeight > 0)) {
      map = null;
      return;
    }

    const glassStyle = window.getComputedStyle(glassEl);
    const parsedRadius = Number.parseFloat(glassStyle.borderTopLeftRadius);
    const radius = Number.isFinite(parsedRadius) ? parsedRadius : 0;

    traceGlass(pencilCanvas, w, h, radius);

    const scale = Math.max(lakeRect.width / lakeWidth, lakeRect.height / lakeHeight);
    if (!(scale > 0) || !Number.isFinite(scale)) {
      map = null;
      return;
    }

    const lakeStyle = window.getComputedStyle(lakeCanvas);
    const objectPosition = lakeStyle.objectPosition || '50% 50%';
    const ox = objectPositionOffset(objectPosition, 0);
    const oy = objectPositionOffset(objectPosition, 1);
    const sx = box.left - lakeRect.left - (lakeRect.width - lakeWidth * scale) * ox;
    const sy = box.top - lakeRect.top - (lakeRect.height - lakeHeight * scale) * oy;

    const dpi = Math.min(1.25, window.devicePixelRatio || 1);
    lightCanvas.width = Math.max(1, Math.round(w * dpi));
    lightCanvas.height = Math.max(1, Math.round(h * dpi));
    map = { scale, sx, sy, w, h, r: radius };
  }

  function sample(): void {
    if (!context || !map) return;
    const brush = context;

    const { scale, sx, sy, w, h, r } = map;
    brush.setTransform(lightCanvas.width / w, 0, 0, lightCanvas.height / h, 0, 0);
    brush.clearRect(0, 0, w, h);

    if (sy < 0) {
      const gradient = brush.createLinearGradient(0, 0, w, h);
      gradient.addColorStop(0, '#f9fffb78');
      gradient.addColorStop(0.54, '#b4d3e322');
      gradient.addColorStop(1, '#e7f8ff82');
      brush.fillStyle = gradient;
      brush.fillRect(0, 0, w, h);
      return;
    }

    const band = Math.min(r * 0.72, 24);
    for (let i = 0; i <= 12; i += 1) {
      const p = i / 12;
      const t = band * p;
      const bend = band * 0.9 * (1 - p) ** 2 + 3;

      brush.save();
      brush.beginPath();
      brush.roundRect(t, t, w - 2 * t, h - 2 * t, Math.max(0, r - t));
      brush.clip();

      if (i < 12) {
        brush.beginPath();
        brush.rect(0, 0, w, h);
        brush.roundRect(
          t + band / 12 + 1,
          t + band / 12 + 1,
          w - 2 * t - band / 6 - 2,
          h - 2 * t - band / 6 - 2,
          Math.max(0, r - t - band / 12 - 1),
        );
        brush.clip('evenodd');
      }

      brush.drawImage(
        lakeCanvas,
        (sx + bend) / scale,
        (sy + bend) / scale,
        (w - 2 * bend) / scale,
        (h - 2 * bend) / scale,
        0,
        0,
        w,
        h,
      );
      brush.restore();
    }
  }

  return { resize, sample };
}
